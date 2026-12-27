import crypto from 'node:crypto';
import { db } from './db.ts';
import {
  AVAILABLE_GAME_ENGINES,
  isSafeMediaUrl,
  slugifyGameTitle,
  type GameEngineKey,
  type GameLibraryRecord,
  type GameLibraryStatus,
  type GameUsageDetails,
} from '../shared/gameLibrary.ts';

const VALID_ENGINE_KEYS = new Set<string>(AVAILABLE_GAME_ENGINES.map((e) => e.key));

function hydrateGameLibraryRow(row: Record<string, unknown>): GameLibraryRecord {
  const gameId = Number(row.id);
  const assignedRows = db
    .prepare(
      `SELECT id, name FROM products WHERE assigned_game_id = ? ORDER BY name ASC LIMIT 50`
    )
    .all(gameId) as Array<{ id: number; name: string }>;

  const activeRunRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM zenze_cart_unlock_runs WHERE selected_game_id = ? AND status = 'active'`
    )
    .get(gameId) as { cnt: number } | undefined;

  return {
    id: gameId,
    slug: String(row.slug || ''),
    title: String(row.title || ''),
    coverImageUrl: String(row.cover_image_url || ''),
    description: String(row.description || ''),
    category: String(row.category || '3D Endless Runner'),
    engineKey: (VALID_ENGINE_KEYS.has(String(row.engine_key))
      ? String(row.engine_key)
      : 'dino_runner') as GameEngineKey,
    engineRef: String(row.engine_ref || ''),
    status: String(row.status) === 'published' ? 'published' : 'draft',
    isSystem: Boolean(row.is_system),
    sortOrder: Number(row.sort_order || 0),
    assignedProductCount: assignedRows.length,
    assignedProductsPreview: assignedRows.slice(0, 6).map((p) => ({
      id: Number(p.id),
      name: String(p.name || ''),
    })),
    activeRunCount: Number(activeRunRow?.cnt || 0),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export function listGameLibrary(options?: { publishedOnly?: boolean }): GameLibraryRecord[] {
  const sql = options?.publishedOnly
    ? `SELECT * FROM zenze_game_library WHERE COALESCE(is_archived, 0) = 0 AND status = 'published' ORDER BY sort_order ASC, id ASC`
    : `SELECT * FROM zenze_game_library WHERE COALESCE(is_archived, 0) = 0 ORDER BY sort_order ASC, id ASC`;
  const rows = db.prepare(sql).all() as Array<Record<string, unknown>>;
  return rows.map(hydrateGameLibraryRow);
}

export function getGameLibraryById(gameId: number): GameLibraryRecord | null {
  if (!Number.isInteger(gameId) || gameId <= 0) return null;
  const row = db
    .prepare(`SELECT * FROM zenze_game_library WHERE id = ?`)
    .get(gameId) as Record<string, unknown> | undefined;
  return row ? hydrateGameLibraryRow(row) : null;
}

export function getDefaultMysteryVaultGameRow(): Record<string, unknown> | null {
  const row = db
    .prepare(
      `SELECT * FROM zenze_game_library
       WHERE COALESCE(is_archived, 0) = 0
         AND engine_key IN ('mystery_mission', 'mystery_shuffled')
         AND status = 'published'
       ORDER BY CASE WHEN engine_key = 'mystery_mission' THEN 0 ELSE 1 END,
                is_system DESC, sort_order ASC, id ASC
       LIMIT 1`
    )
    .get() as Record<string, unknown> | undefined;
  return row ?? null;
}

export function listPublishedGameRows(): Array<Record<string, unknown>> {
  return db
    .prepare(
      `SELECT * FROM zenze_game_library
       WHERE COALESCE(is_archived, 0) = 0
         AND status = 'published'
       ORDER BY sort_order ASC, id ASC`
    )
    .all() as Array<Record<string, unknown>>;
}

/**
 * Selects a published, non-archived game using fair random rotation:
 * - Never returns draft/unpublished/archived games.
 * - Excludes the caller's most recently played game when 2+ published games exist.
 * - Picks uniformly at random among the least-played remaining games via crypto.randomInt.
 */
export function pickFairRandomPublishedGameRow(params: {
  userId?: number | null;
  sessionKey?: string | null;
}): Record<string, unknown> | null {
  const published = listPublishedGameRows();
  if (published.length === 0) return null;
  if (published.length === 1) return published[0];

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();

  let lastGameId: number | null = null;
  const playCounts = new Map<number, number>();

  if (userId || cleanKey) {
    const recentRow = userId
      ? (db
          .prepare(
            `SELECT selected_game_id FROM zenze_cart_unlock_runs
             WHERE user_id = ? AND selected_game_id IS NOT NULL
             ORDER BY id DESC LIMIT 1`
          )
          .get(userId) as { selected_game_id: number } | undefined)
      : (db
          .prepare(
            `SELECT selected_game_id FROM zenze_cart_unlock_runs
             WHERE session_key = ? AND user_id IS NULL AND selected_game_id IS NOT NULL
             ORDER BY id DESC LIMIT 1`
          )
          .get(cleanKey) as { selected_game_id: number } | undefined);

    if (recentRow && Number(recentRow.selected_game_id) > 0) {
      lastGameId = Number(recentRow.selected_game_id);
    }

    const countRows = userId
      ? (db
          .prepare(
            `SELECT selected_game_id, COUNT(*) AS cnt FROM zenze_cart_unlock_runs
             WHERE user_id = ? AND selected_game_id IS NOT NULL
             GROUP BY selected_game_id`
          )
          .all(userId) as Array<{ selected_game_id: number; cnt: number }>)
      : (db
          .prepare(
            `SELECT selected_game_id, COUNT(*) AS cnt FROM zenze_cart_unlock_runs
             WHERE session_key = ? AND user_id IS NULL AND selected_game_id IS NOT NULL
             GROUP BY selected_game_id`
          )
          .all(cleanKey) as Array<{ selected_game_id: number; cnt: number }>);

    for (const r of countRows) {
      playCounts.set(Number(r.selected_game_id), Number(r.cnt || 0));
    }
  }

  const candidates =
    lastGameId !== null && published.length >= 2
      ? published.filter((g) => Number(g.id) !== lastGameId)
      : published;
  const pool = candidates.length > 0 ? candidates : published;

  let minPlays = Infinity;
  for (const g of pool) {
    const cnt = playCounts.get(Number(g.id)) || 0;
    if (cnt < minPlays) minPlays = cnt;
  }
  const leastPlayed = pool.filter((g) => (playCounts.get(Number(g.id)) || 0) === minPlays);
  const chosenIdx = leastPlayed.length > 1 ? crypto.randomInt(0, leastPlayed.length) : 0;
  return leastPlayed[chosenIdx] ?? pool[0];
}

export function resolveProductAssignedGameRow(
  productRow: Record<string, unknown>
): Record<string, unknown> | null {
  const assignedId =
    productRow.assigned_game_id !== null && productRow.assigned_game_id !== undefined
      ? Number(productRow.assigned_game_id)
      : null;

  // Strict single source of truth: ONLY explicitly assigned, published, non-archived games qualify.
  if (assignedId && Number.isInteger(assignedId) && assignedId > 0) {
    const row = db
      .prepare(`SELECT * FROM zenze_game_library WHERE id = ? AND COALESCE(is_archived, 0) = 0`)
      .get(assignedId) as Record<string, unknown> | undefined;
    if (row && String(row.status) === 'published') {
      return row;
    }
  }
  return null;
}

function validateGameInput(raw: {
  title?: unknown;
  coverImageUrl?: unknown;
  description?: unknown;
  category?: unknown;
  engineKey?: unknown;
  engineRef?: unknown;
  status?: unknown;
}): {
  ok: true;
  title: string;
  coverImageUrl: string;
  description: string;
  category: string;
  engineKey: GameEngineKey;
  engineRef: string;
  status: GameLibraryStatus;
} | { ok: false; error: string } {
  const title = String(raw.title || '').trim().slice(0, 120);
  if (title.length < 2) {
    return { ok: false, error: 'Game title must be at least 2 characters.' };
  }

  const coverImageUrl = String(raw.coverImageUrl || '').trim().slice(0, 500);
  if (coverImageUrl && !isSafeMediaUrl(coverImageUrl)) {
    return { ok: false, error: 'Cover image URL must be an uploaded image path or valid http/https URL.' };
  }

  const description = String(raw.description || '').trim().slice(0, 1200);
  const category = String(raw.category || '3D Endless Runner').trim().slice(0, 64) || '3D Endless Runner';

  const engineKeyRaw = String(raw.engineKey || 'dino_runner').trim();
  if (!VALID_ENGINE_KEYS.has(engineKeyRaw)) {
    return { ok: false, error: 'Only ZENZE DINO RUNNER (dino_runner) is allowed in Game Management.' };
  }
  const engineKey = engineKeyRaw as GameEngineKey;
  const engineRef = '';

  const status: GameLibraryStatus =
    String(raw.status || 'draft').trim().toLowerCase() === 'published' ? 'published' : 'draft';

  return {
    ok: true,
    title,
    coverImageUrl,
    description,
    category,
    engineKey,
    engineRef,
    status,
  };
}

function makeUniqueSlug(baseTitle: string, excludeId?: number): string {
  const base = slugifyGameTitle(baseTitle);
  let candidate = base;
  let counter = 2;
  while (true) {
    const existing = excludeId
      ? (db.prepare(`SELECT id FROM zenze_game_library WHERE slug = ? AND id != ?`).get(candidate, excludeId) as
          | { id: number }
          | undefined)
      : (db.prepare(`SELECT id FROM zenze_game_library WHERE slug = ?`).get(candidate) as
          | { id: number }
          | undefined);
    if (!existing) return candidate;
    candidate = `${base}-${counter++}`;
  }
}

export function createGameLibraryEntry(input: Record<string, unknown>): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  game?: GameLibraryRecord;
} {
  const validated = validateGameInput(input);
  if (!validated.ok) {
    return { ok: false, statusCode: 400, error: validated.error };
  }

  const slug = makeUniqueSlug(validated.title);
  const maxOrderRow = db
    .prepare(`SELECT COALESCE(MAX(sort_order), 0) AS mx FROM zenze_game_library`)
    .get() as { mx: number };
  const nextOrder = Number(maxOrderRow?.mx || 0) + 1;

  const info = db
    .prepare(
      `INSERT INTO zenze_game_library (
        slug, title, cover_image_url, description, category, engine_key, engine_ref, status, is_system, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(
      slug,
      validated.title,
      validated.coverImageUrl,
      validated.description,
      validated.category,
      validated.engineKey,
      validated.engineRef,
      validated.status,
      nextOrder
    );

  const created = getGameLibraryById(Number(info.lastInsertRowid));
  return { ok: true, game: created! };
}

export function updateGameLibraryEntry(
  gameId: number,
  input: Record<string, unknown>
): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  game?: GameLibraryRecord;
} {
  if (!Number.isInteger(gameId) || gameId <= 0) {
    return { ok: false, statusCode: 400, error: 'Invalid game ID.' };
  }
  const existing = db
    .prepare(`SELECT * FROM zenze_game_library WHERE id = ?`)
    .get(gameId) as Record<string, unknown> | undefined;
  if (!existing) {
    return { ok: false, statusCode: 404, error: 'Game not found.' };
  }

  const merged = {
    title: input.title !== undefined ? input.title : existing.title,
    coverImageUrl: input.coverImageUrl !== undefined ? input.coverImageUrl : existing.cover_image_url,
    description: input.description !== undefined ? input.description : existing.description,
    category: input.category !== undefined ? input.category : existing.category,
    engineKey: input.engineKey !== undefined ? input.engineKey : existing.engine_key,
    engineRef: input.engineRef !== undefined ? input.engineRef : existing.engine_ref,
    status: input.status !== undefined ? input.status : existing.status,
  };

  const validated = validateGameInput(merged);
  if (!validated.ok) {
    return { ok: false, statusCode: 400, error: validated.error };
  }

  db.prepare(
    `UPDATE zenze_game_library
     SET title = ?,
         cover_image_url = ?,
         description = ?,
         category = ?,
         engine_key = ?,
         engine_ref = ?,
         status = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    validated.title,
    validated.coverImageUrl,
    validated.description,
    validated.category,
    validated.engineKey,
    validated.engineRef,
    validated.status,
    gameId
  );

  const updated = getGameLibraryById(gameId);
  return { ok: true, game: updated! };
}

export function getGameLibraryUsage(gameId: number): GameUsageDetails | null {
  if (!Number.isInteger(gameId) || gameId <= 0) return null;
  const game = db
    .prepare(`SELECT id, title FROM zenze_game_library WHERE id = ?`)
    .get(gameId) as { id: number; title: string } | undefined;
  if (!game) return null;

  const assignedProducts = db
    .prepare(
      `SELECT id, name, slug, is_published FROM products WHERE assigned_game_id = ? ORDER BY name ASC`
    )
    .all(gameId) as Array<{ id: number; name: string; slug: string; is_published: number }>;

  const activeRunRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM zenze_cart_unlock_runs WHERE selected_game_id = ? AND status = 'active'`
    )
    .get(gameId) as { cnt: number };
  const activeRunCount = Number(activeRunRow?.cnt || 0);

  let blockReason: string | null = null;
  if (assignedProducts.length > 0) {
    blockReason = `Cannot delete while assigned to ${assignedProducts.length} product${assignedProducts.length === 1 ? '' : 's'}. Reassign those products first.`;
  } else if (activeRunCount > 0) {
    blockReason = `Cannot delete while ${activeRunCount} active customer game session${activeRunCount === 1 ? ' is' : 's are'} in progress.`;
  }

  return {
    gameId: Number(game.id),
    title: String(game.title || ''),
    assignedProducts: assignedProducts.map((p) => ({
      id: Number(p.id),
      name: String(p.name || ''),
      slug: String(p.slug || ''),
      isPublished: Boolean(p.is_published),
    })),
    activeRunCount,
    canDelete: blockReason === null,
    blockReason,
  };
}

export function deleteGameLibraryEntry(
  gameId: number,
  confirmed: boolean
): { ok: boolean; statusCode?: number; error?: string; usage?: GameUsageDetails } {
  const usage = getGameLibraryUsage(gameId);
  if (!usage) {
    return { ok: false, statusCode: 404, error: 'Game not found.' };
  }
  if (!confirmed) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Confirmation is required before deleting a game.',
      usage,
    };
  }
  if (!usage.canDelete) {
    return {
      ok: false,
      statusCode: 409,
      error: usage.blockReason || 'Game cannot be deleted while in use.',
      usage,
    };
  }

  db.prepare(`DELETE FROM zenze_game_library WHERE id = ?`).run(gameId);
  return { ok: true, usage };
}

export function validateAssignedGameId(raw: unknown): {
  ok: true;
  gameId: number | null;
} | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '' || raw === 'none') {
    return { ok: true, gameId: null };
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    return { ok: false, error: 'Invalid assigned game selection.' };
  }
  const exists = db
    .prepare(`SELECT id FROM zenze_game_library WHERE id = ?`)
    .get(n) as { id: number } | undefined;
  if (!exists) {
    return { ok: false, error: 'Selected game does not exist in Games Management.' };
  }
  return { ok: true, gameId: n };
}

export interface GameAdminProductOption {
  id: number;
  name: string;
  slug: string;
  imageUrl: string;
  sellingPrice: number;
  isPublished: boolean;
  isAssigned: boolean;
  assignedGameId: number | null;
  assignedGameTitle: string | null;
  tasksEnabled: boolean;
  unlockDiscountUnder2m: number;
  dinoRewardEnabled: boolean;
  dinoDiscount700: number;
  dinoDiscount1500: number;
  dinoDiscount2500: number;
  dinoMaxDiscount: number | null;
}

export interface GameAdminDetailStats {
  totalRuns: number;
  completedRuns: number;
  activeRuns: number;
  abandonedOrExpiredRuns: number;
  rewardsUnlocked: number;
  totalDiscountAmount: number;
}

export interface GameAdminDetailResponse {
  game: GameLibraryRecord;
  products: GameAdminProductOption[];
  stats: GameAdminDetailStats;
}

export function getGameAdminDetail(gameId: number): GameAdminDetailResponse | null {
  const game = getGameLibraryById(gameId);
  if (!game) return null;

  const gameRows = db
    .prepare(`SELECT id, title FROM zenze_game_library WHERE COALESCE(is_archived, 0) = 0`)
    .all() as Array<{ id: number; title: string }>;
  const gameTitleById = new Map(gameRows.map((g) => [Number(g.id), String(g.title || '')]));

  const prodRows = db
    .prepare(
      `SELECT p.id, p.name, p.slug, p.is_published, p.tasks_enabled, p.assigned_game_id,
              p.unlock_discount_under_2m,
              p.dino_reward_enabled, p.dino_discount_700, p.dino_discount_1500, p.dino_discount_2500, p.dino_max_discount,
              COALESCE(pp.selling_price, pp.customer_dress_price, 0) AS selling_price,
              (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS image_url
       FROM products p
       LEFT JOIN product_pricing pp ON pp.product_id = p.id
       ORDER BY p.is_published DESC, p.name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const products: GameAdminProductOption[] = prodRows.map((p) => {
    const assignedId =
      p.assigned_game_id !== null && p.assigned_game_id !== undefined
        ? Number(p.assigned_game_id)
        : null;
    const enabled = Boolean(p.tasks_enabled) && Number(p.dino_reward_enabled ?? 1) !== 0;
    return {
      id: Number(p.id),
      name: String(p.name || ''),
      slug: String(p.slug || ''),
      imageUrl: String(p.image_url || ''),
      sellingPrice: Math.round(Number(p.selling_price || 0)),
      isPublished: Boolean(p.is_published),
      isAssigned: assignedId === gameId,
      assignedGameId: assignedId,
      assignedGameTitle: assignedId ? gameTitleById.get(assignedId) || null : null,
      tasksEnabled: Boolean(p.tasks_enabled),
      unlockDiscountUnder2m: Math.round(Number(p.unlock_discount_under_2m || 0)),
      dinoRewardEnabled: enabled,
      dinoDiscount700: Math.round(Number(p.dino_discount_700 ?? 70)),
      dinoDiscount1500: Math.round(Number(p.dino_discount_1500 ?? 150)),
      dinoDiscount2500: Math.round(Number(p.dino_discount_2500 ?? 250)),
      dinoMaxDiscount:
        p.dino_max_discount !== null && p.dino_max_discount !== undefined && Number(p.dino_max_discount) > 0
          ? Math.round(Number(p.dino_max_discount))
          : null,
    };
  });

  const runStats = db
    .prepare(
      `SELECT
         COUNT(*) AS total_runs,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_runs,
         SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_runs,
         SUM(CASE WHEN status IN ('abandoned', 'expired', 'failed') THEN 1 ELSE 0 END) AS ended_runs
       FROM zenze_cart_unlock_runs
       WHERE selected_game_id = ?`
    )
    .get(gameId) as Record<string, number | null>;

  const rewardStats = db
    .prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(r.discount_amount), 0) AS total_discount
       FROM zenze_cart_unlock_rewards r
       INNER JOIN zenze_cart_unlock_runs run ON run.id = r.run_id
       WHERE run.selected_game_id = ?`
    )
    .get(gameId) as { cnt: number; total_discount: number };

  return {
    game,
    products,
    stats: {
      totalRuns: Number(runStats?.total_runs || 0),
      completedRuns: Number(runStats?.completed_runs || 0),
      activeRuns: Number(runStats?.active_runs || 0),
      abandonedOrExpiredRuns: Number(runStats?.ended_runs || 0),
      rewardsUnlocked: Number(rewardStats?.cnt || 0),
      totalDiscountAmount: Math.round(Number(rewardStats?.total_discount || 0)),
    },
  };
}

export function saveGameProductAssignments(
  gameId: number,
  rawProductIds: unknown
): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  assignedProductIds?: number[];
  detail?: GameAdminDetailResponse;
} {
  const gameRow = db
    .prepare(`SELECT id FROM zenze_game_library WHERE id = ? AND COALESCE(is_archived, 0) = 0`)
    .get(gameId) as { id: number } | undefined;
  if (!gameRow) {
    return { ok: false, statusCode: 404, error: 'Game not found in Game Management.' };
  }
  if (!Array.isArray(rawProductIds)) {
    return { ok: false, statusCode: 400, error: 'productIds must be an array of product IDs.' };
  }

  const validRequested = new Set<number>();
  for (const val of rawProductIds) {
    const n = Number(val);
    if (Number.isInteger(n) && n > 0) validRequested.add(n);
  }

  const allProducts = db.prepare(`SELECT id FROM products`).all() as Array<{ id: number }>;
  const existingIds = new Set(allProducts.map((p) => Number(p.id)));
  const finalAssigned = Array.from(validRequested).filter((id) => existingIds.has(id));

  db.exec('BEGIN IMMEDIATE');
  try {
    // Scoped strictly to THIS game: unassign only products previously linked to gameId
    db.prepare(
      `UPDATE products
       SET assigned_game_id = NULL,
           tasks_enabled = 0,
           dino_reward_enabled = 0,
           updated_at = datetime('now')
       WHERE assigned_game_id = ?`
    ).run(gameId);

    // Assign selected products permanently to this game (cleanly moves them if previously on another game)
    const assignStmt = db.prepare(
      `UPDATE products SET assigned_game_id = ?, tasks_enabled = 1, dino_reward_enabled = 1, updated_at = datetime('now') WHERE id = ?`
    );
    for (const pid of finalAssigned) {
      assignStmt.run(gameId, pid);
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      statusCode: 500,
      error: err instanceof Error ? err.message : 'Failed to save product assignments.',
    };
  }

  return {
    ok: true,
    assignedProductIds: finalAssigned,
    detail: getGameAdminDetail(gameId)!,
  };
}
