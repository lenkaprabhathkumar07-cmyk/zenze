import crypto from 'node:crypto';
import { db } from './db.ts';
import {
  applyMysteryHint,
  applyMysteryInteractiveAction,
  evaluateMysterySubmission,
  generateMysteryLevel,
  type GeneratedMysteryLevel,
} from './mysteryGameEngine.ts';
import { getVerifiedCompletedMissionStepIds } from '../shared/missionTracker.ts';
import { isSafeMediaUrl } from '../shared/gameLibrary.ts';
import { MYSTERY_GAME_MAP } from '../shared/mysteryGames.ts';
import {
  MYSTERY_MISSION_DEFAULT_CATEGORY,
  MYSTERY_MISSION_DEFAULT_COVER,
  MYSTERY_MISSION_DEFAULT_DESCRIPTION,
  MYSTERY_MISSION_LEVELS,
  MYSTERY_MISSION_SLUG,
  MYSTERY_MISSION_TITLE,
  type MissionDifficultyLabel,
  type MysteryMissionAdminOverview,
  type MysteryMissionLevelAdminRecord,
  type MysteryMissionProductOption,
} from '../shared/mysteryMission.ts';
import type {
  CustomerMysterySession,
  CustomerMysterySlotItem,
  Mystery3DItemSpec,
  MysteryDifficultyTier,
  MysteryJournalEntry,
  MysteryLevelPublicConfig,
  MysteryLevelStatus,
} from '../shared/types.ts';

export function getMysteryMissionGameRow(): Record<string, unknown> | null {
  const row = db
    .prepare(
      `SELECT * FROM zenze_game_library
       WHERE (slug = ? OR engine_key = 'mystery_mission') AND COALESCE(is_archived, 0) = 0
       ORDER BY id ASC
       LIMIT 1`
    )
    .get(MYSTERY_MISSION_SLUG) as Record<string, unknown> | undefined;
  return row ?? null;
}

export function getMysteryMissionLevels(): MysteryMissionLevelAdminRecord[] {
  const rows = db
    .prepare(`SELECT * FROM zenze_mystery_mission_levels ORDER BY level_number ASC`)
    .all() as Array<Record<string, unknown>>;

  const rowMap = new Map(rows.map((r) => [Number(r.level_number), r]));

  return MYSTERY_MISSION_LEVELS.map((def) => {
    const row = rowMap.get(def.levelNumber);
    let inspiredByLocations: string[] = [...def.inspiredByLocations];
    if (row?.inspired_by_json) {
      try {
        const parsed = JSON.parse(String(row.inspired_by_json));
        if (Array.isArray(parsed) && parsed.length > 0) {
          inspiredByLocations = parsed.map((s) => String(s));
        }
      } catch {
        // use default
      }
    }
    let hints: string[] = [];
    if (row?.custom_hints_json) {
      try {
        const parsed = JSON.parse(String(row.custom_hints_json));
        if (Array.isArray(parsed)) {
          hints = parsed.map((h) => String(h || '').trim()).filter(Boolean).slice(0, 3);
        }
      } catch {
        hints = [];
      }
    }
    return {
      levelNumber: def.levelNumber,
      title: String(row?.title || def.defaultTitle),
      description: String(row?.description || def.defaultDescription),
      difficultyLabel: (String(row?.difficulty_label || def.difficultyLabel)) as MissionDifficultyLabel,
      difficultyTier: (String(row?.difficulty_tier || def.difficultyTier)) as MysteryDifficultyTier,
      sourceGameId: Number(row?.source_game_id || def.sourceGameId),
      sourceEngineLevel: Number(row?.source_engine_level || def.sourceEngineLevel),
      storyIntro: String(row?.story_intro || def.storyIntro),
      storyOutro: String(row?.story_outro || def.storyOutro),
      inspiredByLocations,
      hints,
      isActive: row ? Boolean(row.is_active) : true,
      updatedAt: String(row?.updated_at || ''),
    };
  });
}

function getFirstProductImage(productId: number): string {
  const row = db
    .prepare(
      `SELECT image_url FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order ASC, id ASC LIMIT 1`
    )
    .get(productId) as { image_url?: string } | undefined;
  return String(row?.image_url || '');
}

export function getMysteryMissionAdminOverview(): MysteryMissionAdminOverview | null {
  const gameRow = getMysteryMissionGameRow();
  if (!gameRow) return null;
  const missionGameId = Number(gameRow.id);
  const levels = getMysteryMissionLevels();

  const prodRows = db
    .prepare(
      `SELECT p.id, p.name, p.slug, p.is_published, p.tasks_enabled, p.assigned_game_id,
              p.unlock_discount_under_2m,
              COALESCE(pp.selling_price, pp.customer_dress_price, 0) AS selling_price
       FROM products p
       LEFT JOIN product_pricing pp ON pp.product_id = p.id
       ORDER BY p.is_published DESC, p.name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const products: MysteryMissionProductOption[] = prodRows.map((p) => {
    const pid = Number(p.id);
    const assignedId = p.assigned_game_id !== null && p.assigned_game_id !== undefined
      ? Number(p.assigned_game_id)
      : null;
    return {
      id: pid,
      name: String(p.name || ''),
      slug: String(p.slug || ''),
      imageUrl: getFirstProductImage(pid),
      sellingPrice: Math.round(Number(p.selling_price || 0)),
      isPublished: Boolean(p.is_published),
      isAssigned: assignedId === missionGameId,
      tasksEnabled: Boolean(p.tasks_enabled),
      unlockDiscountUnder2m: Math.round(Number(p.unlock_discount_under_2m || 0)),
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
       WHERE selected_game_id = ? OR selected_game_engine_key IN ('mystery_mission', 'mystery_shuffled')`
    )
    .get(missionGameId) as Record<string, number | null>;

  const rewardStats = db
    .prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(discount_amount), 0) AS total_discount
       FROM zenze_cart_unlock_rewards`
    )
    .get() as { cnt: number; total_discount: number };

  const histAssign = db
    .prepare(`SELECT COUNT(*) AS cnt FROM customer_mystery_assignments`)
    .get() as { cnt: number };
  const histDone = db
    .prepare(`SELECT COUNT(*) AS cnt FROM customer_mystery_level_states WHERE status = 'Completed'`)
    .get() as { cnt: number };
  const archivedCount = db
    .prepare(`SELECT COUNT(*) AS cnt FROM mystery_games WHERE is_active = 0`)
    .get() as { cnt: number };

  return {
    game: {
      id: missionGameId,
      slug: String(gameRow.slug || MYSTERY_MISSION_SLUG),
      title: String(gameRow.title || MYSTERY_MISSION_TITLE),
      coverImageUrl: String(gameRow.cover_image_url || MYSTERY_MISSION_DEFAULT_COVER),
      description: String(gameRow.description || MYSTERY_MISSION_DEFAULT_DESCRIPTION),
      category: String(gameRow.category || MYSTERY_MISSION_DEFAULT_CATEGORY),
      status: String(gameRow.status) === 'published' ? 'published' : 'draft',
      totalLevels: 5,
      assignedProductCount: products.filter((p) => p.isAssigned).length,
      createdAt: String(gameRow.created_at || ''),
      updatedAt: String(gameRow.updated_at || ''),
    },
    levels,
    products,
    stats: {
      totalRuns: Number(runStats?.total_runs || 0),
      completedRuns: Number(runStats?.completed_runs || 0),
      activeRuns: Number(runStats?.active_runs || 0),
      abandonedOrExpiredRuns: Number(runStats?.ended_runs || 0),
      rewardsUnlocked: Number(rewardStats?.cnt || 0),
      totalDiscountAmount: Math.round(Number(rewardStats?.total_discount || 0)),
      historicalAssignments: Number(histAssign?.cnt || 0),
      historicalLevelCompletions: Number(histDone?.cnt || 0),
      archivedLegacyGamesCount: Number(archivedCount?.cnt || 0),
    },
  };
}

export function updateMysteryMissionGame(input: {
  title?: unknown;
  coverImageUrl?: unknown;
  description?: unknown;
  status?: unknown;
}): { ok: boolean; statusCode?: number; error?: string; overview?: MysteryMissionAdminOverview } {
  const row = getMysteryMissionGameRow();
  if (!row) return { ok: false, statusCode: 404, error: 'ZENZE MYSTERY MISSION record not found.' };
  const id = Number(row.id);

  const title =
    input.title !== undefined
      ? String(input.title || '').trim().slice(0, 120)
      : String(row.title || MYSTERY_MISSION_TITLE);
  if (title.length < 2) {
    return { ok: false, statusCode: 400, error: 'Game name must be at least 2 characters.' };
  }

  const coverImageUrl =
    input.coverImageUrl !== undefined
      ? String(input.coverImageUrl || '').trim().slice(0, 500)
      : String(row.cover_image_url || '');
  if (coverImageUrl && !isSafeMediaUrl(coverImageUrl)) {
    return { ok: false, statusCode: 400, error: 'Cover image must be an uploaded path or valid http/https URL.' };
  }

  const description =
    input.description !== undefined
      ? String(input.description || '').trim().slice(0, 1500)
      : String(row.description || '');

  const status =
    input.status !== undefined
      ? String(input.status).toLowerCase() === 'published' || String(input.status).toLowerCase() === 'active'
        ? 'published'
        : 'draft'
      : String(row.status) === 'published'
        ? 'published'
        : 'draft';

  db.prepare(
    `UPDATE zenze_game_library
     SET title = ?, cover_image_url = ?, description = ?, status = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(title, coverImageUrl, description, status, id);

  const overview = getMysteryMissionAdminOverview();
  return { ok: true, overview: overview! };
}

export function updateMysteryMissionLevel(
  levelNumber: number,
  input: {
    title?: unknown;
    description?: unknown;
    storyIntro?: unknown;
    storyOutro?: unknown;
    hints?: unknown;
    isActive?: unknown;
  }
): { ok: boolean; statusCode?: number; error?: string; level?: MysteryMissionLevelAdminRecord } {
  const lvl = Math.round(Number(levelNumber));
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > 5) {
    return { ok: false, statusCode: 400, error: 'Level number must be between 1 and 5.' };
  }
  const existing = db
    .prepare(`SELECT * FROM zenze_mystery_mission_levels WHERE level_number = ?`)
    .get(lvl) as Record<string, unknown> | undefined;
  if (!existing) {
    return { ok: false, statusCode: 404, error: 'Level not found.' };
  }

  const nextTitle =
    input.title !== undefined
      ? String(input.title || '').trim().slice(0, 140)
      : String(existing.title || '');
  if (nextTitle.length < 2) {
    return { ok: false, statusCode: 400, error: 'Level name must be at least 2 characters.' };
  }

  const nextDescription =
    input.description !== undefined
      ? String(input.description || '').trim().slice(0, 1000)
      : String(existing.description || '');
  const nextStoryIntro =
    input.storyIntro !== undefined
      ? String(input.storyIntro || '').trim().slice(0, 1000)
      : String(existing.story_intro || '');
  const nextStoryOutro =
    input.storyOutro !== undefined
      ? String(input.storyOutro || '').trim().slice(0, 1000)
      : String(existing.story_outro || '');

  const nextHintsJson = Array.isArray(input.hints)
    ? JSON.stringify(input.hints.slice(0, 3).map((h) => String(h || '').trim()).filter(Boolean))
    : String(existing.custom_hints_json || '[]');

  const nextActive =
    input.isActive !== undefined ? (input.isActive ? 1 : 0) : Number(existing.is_active ?? 1);

  db.prepare(
    `UPDATE zenze_mystery_mission_levels
     SET title = ?, description = ?, story_intro = ?, story_outro = ?,
         custom_hints_json = ?, is_active = ?, updated_at = datetime('now')
     WHERE level_number = ?`
  ).run(nextTitle, nextDescription, nextStoryIntro, nextStoryOutro, nextHintsJson, nextActive, lvl);

  const updated = getMysteryMissionLevels().find((l) => l.levelNumber === lvl);
  return { ok: true, level: updated! };
}

export function saveMysteryMissionProductAssignments(rawProductIds: unknown): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  assignedProductIds?: number[];
  overview?: MysteryMissionAdminOverview;
} {
  const gameRow = getMysteryMissionGameRow();
  if (!gameRow) {
    return { ok: false, statusCode: 404, error: 'ZENZE MYSTERY MISSION record not found.' };
  }
  const missionGameId = Number(gameRow.id);

  if (!Array.isArray(rawProductIds)) {
    return { ok: false, statusCode: 400, error: 'productIds must be an array of product IDs.' };
  }

  const validRequested = new Set<number>();
  for (const val of rawProductIds) {
    const n = Number(val);
    if (Number.isInteger(n) && n > 0) validRequested.add(n);
  }

  // Ensure every requested ID actually exists in products table
  const allProducts = db.prepare(`SELECT id FROM products`).all() as Array<{ id: number }>;
  const existingIds = new Set(allProducts.map((p) => Number(p.id)));
  const finalAssigned = Array.from(validRequested).filter((id) => existingIds.has(id));

  db.exec('BEGIN IMMEDIATE');
  try {
    // Scoped strictly to ZENZE MYSTERY MISSION so assignments to other games (e.g. Grand Meridian) stay intact
    db.prepare(
      `UPDATE products
       SET assigned_game_id = NULL,
           tasks_enabled = 0,
           updated_at = datetime('now')
       WHERE assigned_game_id = ?`
    ).run(missionGameId);

    // Assign selected products permanently
    const assignStmt = db.prepare(
      `UPDATE products SET assigned_game_id = ?, tasks_enabled = 1, updated_at = datetime('now') WHERE id = ?`
    );
    for (const pid of finalAssigned) {
      assignStmt.run(missionGameId, pid);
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
    overview: getMysteryMissionAdminOverview()!,
  };
}

/**
 * Generates one of the 5 curated levels of ZENZE MYSTERY MISSION with
 * Admin-edited title, description, story intro/outro, and hints applied.
 */
export function buildEnrichedMissionLevel(slotIndex: number) {
  const levels = getMysteryMissionLevels();
  const lvl = levels[Math.max(0, Math.min(4, slotIndex - 1))];
  const customHints = lvl.hints.length > 0 ? lvl.hints : null;
  const generated = generateMysteryLevel(lvl.sourceGameId, lvl.sourceEngineLevel, customHints);

  // Overlay consolidated story title, description & difficulty label
  generated.difficultyTier = lvl.difficultyTier;
  generated.missionSummary = `${lvl.difficultyLabel} · ${lvl.description}`;
  generated.publicState = {
    ...generated.publicState,
    promptTitle: lvl.title,
    promptText: `${lvl.storyIntro} ${lvl.description}`,
  };
  return { levelMeta: lvl, generated };
}

// ==================== ADMIN IN-MEMORY PLAYTEST ENGINE ====================
// Completely isolated from customer tables — ZERO attempts consumed, ZERO rewards created.

interface PlaytestSlotState {
  slotIndex: number;
  levelMeta: MysteryMissionLevelAdminRecord;
  levelData: GeneratedMysteryLevel;
  runtimeState: Record<string, unknown>;
  hintsUsed: number;
  attemptsUsed: number;
  maxAttempts: number;
  status: MysteryLevelStatus;
  completedSummary: string;
  feedbackNote: string;
  startedAt: string | null;
  completedAt: string | null;
  completionDurationSec: number | null;
}

interface AdminPlaytestSession {
  sessionKey: string;
  adminUserId: number;
  createdAtMs: number;
  slots: Map<number, PlaytestSlotState>;
  journal: MysteryJournalEntry[];
  nextJournalId: number;
}

const ADMIN_PLAYTEST_TTL_MS = 2 * 60 * 60 * 1000;
const adminPlaytestSessions = new Map<string, AdminPlaytestSession>();

function prunePlaytestSessions(): void {
  const cutoff = Date.now() - ADMIN_PLAYTEST_TTL_MS;
  for (const [k, s] of adminPlaytestSessions.entries()) {
    if (s.createdAtMs < cutoff) adminPlaytestSessions.delete(k);
  }
}

function toStrArray(val: unknown): string[] {
  return Array.isArray(val) ? val.map((x) => String(x)) : [];
}

function formatPlaytestResponse(sess: AdminPlaytestSession): CustomerMysterySession {
  const gameRow = getMysteryMissionGameRow();
  const missionTitle = String(gameRow?.title || MYSTERY_MISSION_TITLE);
  const missionCover = String(gameRow?.cover_image_url || MYSTERY_MISSION_DEFAULT_COVER);

  const slots: CustomerMysterySlotItem[] = [];
  for (let i = 1; i <= 5; i++) {
    const st = sess.slots.get(i)!;
    const rt = st.runtimeState;
    const pub = st.levelData.publicState;
    const gameMeta = MYSTERY_GAME_MAP.get(st.levelMeta.sourceGameId);

    const collectedItemIds = toStrArray(rt.collectedItemIds);
    const consumedItemIds = toStrArray(rt.consumedItemIds);
    const droppedItems: Record<string, { x: number; y: number; z: number }> =
      rt.droppedItems && typeof rt.droppedItems === 'object'
        ? (rt.droppedItems as Record<string, { x: number; y: number; z: number }>)
        : {};
    const craftedItems: Mystery3DItemSpec[] = Array.isArray(rt.craftedItems)
      ? (rt.craftedItems as Mystery3DItemSpec[])
      : [];
    const discoveredLockInfo: Record<string, string> =
      rt.discoveredLockInfo && typeof rt.discoveredLockInfo === 'object'
        ? (rt.discoveredLockInfo as Record<string, string>)
        : {};
    const openedContainerIds = toStrArray(rt.openedContainerIds);
    const openedDoorIds = toStrArray(rt.openedDoorIds);
    const unlockedDoorIds = Array.from(new Set([...toStrArray(rt.unlockedDoorIds), ...openedDoorIds]));
    const lockedDoorIds = toStrArray(rt.lockedDoorIds);
    const consSet = new Set(consumedItemIds);
    const heldItemIds = Array.from(new Set([...collectedItemIds, ...craftedItems.map((c) => c.id)])).filter(
      (id) => !consSet.has(id) && !Object.prototype.hasOwnProperty.call(droppedItems, id)
    );
    const hintsRevealed = Array.isArray(rt.hintsRevealed) ? (rt.hintsRevealed as string[]).slice(0, 3) : [];
    const verifiedSteps = getVerifiedCompletedMissionStepIds(
      pub.scene3d,
      rt,
      st.status === 'Completed'
    );

    const publicConfig: MysteryLevelPublicConfig = {
      ...pub,
      gameId: st.levelMeta.sourceGameId,
      gameSlug: MYSTERY_MISSION_SLUG,
      gameTitle: `${missionTitle} · Level ${i}: ${st.levelMeta.difficultyLabel}`,
      category: MYSTERY_MISSION_DEFAULT_CATEGORY,
      mechanic: gameMeta?.mechanic || pub.mechanic,
      variantKey: gameMeta?.variantKey || pub.variantKey,
      levelNumber: st.levelMeta.levelNumber,
      difficultyTier: st.levelMeta.difficultyTier,
      promptTitle: st.levelMeta.title,
      promptText: `${st.levelMeta.storyIntro} ${st.levelMeta.description}`,
      rulesSummary: st.levelMeta.description,
      collectedItemIds,
      heldItemIds,
      droppedItems,
      consumedItemIds,
      craftedItems,
      openedContainerIds,
      openedDoorIds,
      unlockedDoorIds,
      lockedDoorIds,
      discoveredLockInfo,
      flashlightPowered: Boolean(rt.flashlightPowered),
      flashlightOn: Boolean(rt.flashlightOn),
      journalEntries: sess.journal.filter((j) => j.levelNumber === i),
      revealedSecretIds: toStrArray(rt.revealedSecretIds),
      inspectedDocIds: toStrArray(rt.inspectedDocIds),
      talkedNpcIds: toStrArray(rt.talkedNpcIds),
      toggledSwitchIds: toStrArray(rt.toggledSwitchIds),
      disarmedTrapIds: toStrArray(rt.disarmedTrapIds),
      mechanismSolved: Boolean(rt.mechanismSolved),
      completedMissionStepIds: verifiedSteps,
      trapHits: typeof rt.trapHits === 'number' ? rt.trapHits : 0,
      hintsTotal: 3,
      hintsUsed: hintsRevealed.length,
      hintsRevealed,
      attemptsUsed: st.attemptsUsed,
      maxAttempts: st.maxAttempts,
      estimatedTimeSec: Number(pub.estimatedTimeSec || 90),
    };

    slots.push({
      slotIndex: i,
      gameId: st.levelMeta.sourceGameId,
      gameSlug: MYSTERY_MISSION_SLUG,
      gameTitle: `${st.levelMeta.title} (${st.levelMeta.difficultyLabel})`,
      category: MYSTERY_MISSION_DEFAULT_CATEGORY,
      mechanic: publicConfig.mechanic,
      levelNumber: st.levelMeta.levelNumber,
      difficultyTier: st.levelMeta.difficultyTier,
      status: st.status,
      isUnlocked: true, // Admin can freely test ALL 5 levels
      lockReason: null,
      hintsUsed: st.hintsUsed,
      hintsTotal: 3,
      attemptsUsed: st.attemptsUsed,
      maxAttempts: st.maxAttempts,
      completedSummary: st.completedSummary,
      feedbackNote: st.feedbackNote,
      startedAt: st.startedAt,
      completedAt: st.completedAt,
      completionDurationSec: st.completionDurationSec,
      publicConfig,
    });
  }

  const completedCount = slots.filter((s) => s.status === 'Completed').length;
  return {
    sessionKey: sess.sessionKey,
    targetType: 'product',
    targetId: 0,
    productId: 0,
    productSlug: MYSTERY_MISSION_SLUG,
    productName: `${missionTitle} (Admin Test Play)`,
    productImageUrl: missionCover,
    tasksEnabled: true,
    normalPrice: 0,
    specialPrice: null,
    hasSpecialOffer: false,
    unlockedSpecialPrice: false, // Never unlocks customer rewards
    unlockedAt: null,
    totalRequired: 5,
    completedCount,
    assignedGameId: gameRow ? Number(gameRow.id) : undefined,
    assignedGameTitle: missionTitle,
    slots,
  };
}

function getOwnedPlaytestSession(sessionKey: string, adminUserId: number): AdminPlaytestSession | null {
  prunePlaytestSessions();
  const s = adminPlaytestSessions.get(sessionKey);
  if (!s || s.adminUserId !== adminUserId) return null;
  return s;
}

export function createAdminPlaytestSession(adminUserId: number): {
  sessionKey: string;
  session: CustomerMysterySession;
} {
  prunePlaytestSessions();
  const sessionKey = `admin_pt_${adminUserId}_${crypto.randomBytes(6).toString('hex')}`;
  const slots = new Map<number, PlaytestSlotState>();

  for (let i = 1; i <= 5; i++) {
    const { levelMeta, generated } = buildEnrichedMissionLevel(i);
    slots.set(i, {
      slotIndex: i,
      levelMeta,
      levelData: generated,
      runtimeState: { ...generated.runtimeState },
      hintsUsed: 0,
      attemptsUsed: 0,
      maxAttempts: Math.max(6, generated.publicState.maxAttempts || 12),
      status: 'Not Started',
      completedSummary: '',
      feedbackNote: '',
      startedAt: null,
      completedAt: null,
      completionDurationSec: null,
    });
  }

  const sess: AdminPlaytestSession = {
    sessionKey,
    adminUserId,
    createdAtMs: Date.now(),
    slots,
    journal: [],
    nextJournalId: 1,
  };
  adminPlaytestSessions.set(sessionKey, sess);
  return { sessionKey, session: formatPlaytestResponse(sess) };
}

export function startAdminPlaytestSlot(sessionKey: string, adminUserId: number, slotIndex: number) {
  const sess = getOwnedPlaytestSession(sessionKey, adminUserId);
  if (!sess) return { ok: false, statusCode: 404, error: 'Admin test session expired. Please launch again.' };
  const st = sess.slots.get(slotIndex);
  if (!st) return { ok: false, statusCode: 400, error: 'Invalid level (must be 1–5).' };
  if (st.status === 'Not Started') {
    st.status = 'In Progress';
    st.startedAt = new Date().toISOString();
  }
  return { ok: true, started: true, session: formatPlaytestResponse(sess) };
}

export function performAdminPlaytestAction(
  sessionKey: string,
  adminUserId: number,
  slotIndex: number,
  action: string,
  payload: Record<string, unknown>
) {
  const sess = getOwnedPlaytestSession(sessionKey, adminUserId);
  if (!sess) return { ok: false, statusCode: 404, error: 'Admin test session expired. Please launch again.' };
  const st = sess.slots.get(slotIndex);
  if (!st) return { ok: false, statusCode: 400, error: 'Invalid level (must be 1–5).' };

  const res = applyMysteryInteractiveAction({
    levelData: st.levelData,
    runtimeState: st.runtimeState,
    action,
    payload,
  });
  st.runtimeState = res.runtimeState;
  st.feedbackNote = res.feedback || '';
  if (st.status === 'Not Started') {
    st.status = 'In Progress';
    st.startedAt = new Date().toISOString();
  }
  if (Array.isArray(res.autoJournal) && res.autoJournal.length > 0) {
    for (const j of res.autoJournal) {
      const exists = sess.journal.some(
        (existing) => existing.levelNumber === slotIndex && existing.title === j.title && existing.content === j.content
      );
      if (!exists) {
        sess.journal.unshift({
          id: sess.nextJournalId++,
          gameId: st.levelMeta.sourceGameId,
          levelNumber: slotIndex,
          entryType: j.entryType,
          title: j.title,
          content: j.content,
          createdAt: new Date().toISOString(),
        });
      }
    }
  }
  if (res.solved && st.status !== 'Completed') {
    st.status = 'Completed';
    st.completedAt = new Date().toISOString();
    st.completedSummary = st.levelMeta.storyOutro;
  }
  return {
    ok: res.ok,
    solved: res.solved,
    feedback: res.feedback,
    session: formatPlaytestResponse(sess),
  };
}

export function revealAdminPlaytestHint(sessionKey: string, adminUserId: number, slotIndex: number) {
  const sess = getOwnedPlaytestSession(sessionKey, adminUserId);
  if (!sess) return { ok: false, statusCode: 404, error: 'Admin test session expired. Please launch again.' };
  const st = sess.slots.get(slotIndex);
  if (!st) return { ok: false, statusCode: 400, error: 'Invalid level (must be 1–5).' };

  const res = applyMysteryHint({
    levelData: st.levelData,
    runtimeState: st.runtimeState,
  });
  st.hintsUsed = res.hintsUsed;
  st.runtimeState = res.runtimeState;
  return {
    ok: !res.error,
    revealedNow: res.revealedNow,
    hintsUsed: res.hintsUsed,
    hintsRemaining: Math.max(0, 3 - res.hintsUsed),
    error: res.error,
    session: formatPlaytestResponse(sess),
  };
}

export function submitAdminPlaytestAnswer(
  sessionKey: string,
  adminUserId: number,
  slotIndex: number,
  body: Record<string, unknown>
) {
  const sess = getOwnedPlaytestSession(sessionKey, adminUserId);
  if (!sess) return { ok: false, statusCode: 404, error: 'Admin test session expired. Please launch again.' };
  const st = sess.slots.get(slotIndex);
  if (!st) return { ok: false, statusCode: 400, error: 'Invalid level (must be 1–5).' };

  const evalRes = evaluateMysterySubmission({
    levelData: st.levelData,
    runtimeState: st.runtimeState,
    body,
  });
  st.attemptsUsed += 1;
  st.runtimeState = evalRes.runtimeState;
  st.feedbackNote = evalRes.feedback;
  if (evalRes.passed) {
    st.status = 'Completed';
    st.completedAt = new Date().toISOString();
    st.completedSummary = st.levelMeta.storyOutro || evalRes.summary;
    if (st.startedAt) {
      st.completionDurationSec = Math.max(1, Math.round((Date.now() - Date.parse(st.startedAt)) / 1000));
    }
  }
  return {
    ok: true,
    passed: evalRes.passed,
    mechanismUnlocked: Boolean(evalRes.mechanismUnlocked),
    feedback: evalRes.feedback,
    session: formatPlaytestResponse(sess),
  };
}

export function addAdminPlaytestJournalNote(
  sessionKey: string,
  adminUserId: number,
  slotIndex: number,
  title: string,
  content: string
) {
  const sess = getOwnedPlaytestSession(sessionKey, adminUserId);
  if (!sess) return { ok: false, statusCode: 404, error: 'Admin test session expired.' };
  const cleanContent = String(content || '').trim().slice(0, 1000);
  if (!cleanContent) return { ok: false, statusCode: 400, error: 'Note content required.' };
  sess.journal.unshift({
    id: sess.nextJournalId++,
    gameId: 1,
    levelNumber: slotIndex,
    entryType: 'player_note',
    title: String(title || '').trim().slice(0, 120) || `Test Note (Lvl ${slotIndex})`,
    content: cleanContent,
    createdAt: new Date().toISOString(),
  });
  return { ok: true, session: formatPlaytestResponse(sess) };
}

export function deleteAdminPlaytestJournalNote(
  sessionKey: string,
  adminUserId: number,
  noteId: number
) {
  const sess = getOwnedPlaytestSession(sessionKey, adminUserId);
  if (!sess) return { ok: false, statusCode: 404, error: 'Admin test session expired.' };
  sess.journal = sess.journal.filter((j) => j.id !== noteId);
  return { ok: true, session: formatPlaytestResponse(sess) };
}
