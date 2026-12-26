import crypto from 'node:crypto';
import { db } from './db.ts';
import { calculateCustomerPriceBreakdown } from './pricing.ts';
import {
  getLevelDifficultyTier,
  MYSTERY_GAME_MAP,
  MYSTERY_GAMES_CATALOG,
  type MysteryMechanicFamily,
} from '../shared/mysteryGames.ts';
import { getVerifiedCompletedMissionStepIds } from '../shared/missionTracker.ts';
import { verifyUniqueStageCompletionPayload } from '../shared/uniqueGames/proof.ts';
import {
  applyMysteryHint,
  applyMysteryInteractiveAction,
  evaluateMysterySubmission,
  generateMysteryLevel,
  selectFiveShuffledMysteryLevels,
  type ShuffledLevelAssignmentSlot,
} from './mysteryGameEngine.ts';
import {
  buildEnrichedMissionLevel,
  getMysteryMissionGameRow,
  getMysteryMissionLevels,
} from './mysteryMissionService.ts';
import {
  MYSTERY_MISSION_DEFAULT_CATEGORY,
  MYSTERY_MISSION_SLUG,
  MYSTERY_MISSION_TITLE,
} from '../shared/mysteryMission.ts';
import type {
  AdminMysteryAssignmentRecord,
  AdminMysteryGameRecord,
  AdminMysteryLevelPreview,
  CustomerMysterySession,
  CustomerMysterySlotItem,
  Mystery3DItemSpec,
  MysteryDifficultyTier,
  MysteryJournalEntry,
  MysteryLevelPublicConfig,
  MysteryLevelStatus,
  ProductType,
} from '../shared/types.ts';

function parseSqlMs(ts: unknown): number | null {
  if (!ts) return null;
  const raw = String(ts).trim();
  if (!raw) return null;
  const normalized = raw.includes('T') ? (raw.endsWith('Z') ? raw : `${raw}Z`) : `${raw.replace(' ', 'T')}Z`;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : null;
}

function elapsedSec(startedAt: unknown): number {
  const ms = parseSqlMs(startedAt);
  if (!ms) return 0;
  return Math.max(0, Math.round((Date.now() - ms) / 1000));
}

function getGameOverrideHints(gameId: number, levelNumber: number): string[] | null {
  const row = db
    .prepare(
      `SELECT custom_hints_json FROM mystery_game_level_overrides WHERE game_id = ? AND level_number = ?`
    )
    .get(gameId, levelNumber) as { custom_hints_json?: string } | undefined;
  if (!row?.custom_hints_json) return null;
  try {
    const parsed = JSON.parse(String(row.custom_hints_json));
    if (Array.isArray(parsed) && parsed.some((h) => String(h || '').trim().length > 0)) {
      return parsed.map((h) => String(h || '').trim());
    }
  } catch {
    // ignore
  }
  return null;
}

function getActiveMysteryPool(): {
  activeGameIds: number[];
  disabledLevelsByGame: Map<number, Set<number>>;
} {
  const gameRows = db
    .prepare(`SELECT id FROM mystery_games WHERE is_active = 1 ORDER BY id ASC`)
    .all() as Array<{ id: number }>;
  const activeGameIds =
    gameRows.length > 0 ? gameRows.map((r) => Number(r.id)) : MYSTERY_GAMES_CATALOG.map((g) => g.id);

  const overrideRows = db
    .prepare(`SELECT game_id, level_number FROM mystery_game_level_overrides WHERE is_active = 0`)
    .all() as Array<{ game_id: number; level_number: number }>;
  const disabledLevelsByGame = new Map<number, Set<number>>();
  for (const r of overrideRows) {
    const gid = Number(r.game_id);
    const set = disabledLevelsByGame.get(gid) || new Set<number>();
    set.add(Number(r.level_number));
    disabledLevelsByGame.set(gid, set);
  }
  return { activeGameIds, disabledLevelsByGame };
}

export function getGameMysteryJournalEntries(params: {
  sessionKey: string;
  userId?: number | null;
  gameId: number;
}): MysteryJournalEntry[] {
  const rows = db
    .prepare(
      `SELECT id, game_id, level_number, entry_type, title, content, created_at
       FROM customer_mystery_journals
       WHERE game_id = ?
         AND (session_key = ? OR (? IS NOT NULL AND user_id = ?))
       ORDER BY id DESC
       LIMIT 150`
    )
    .all(params.gameId, params.sessionKey, params.userId ?? null, params.userId ?? null) as Array<{
    id: number;
    game_id: number;
    level_number: number;
    entry_type: string;
    title: string;
    content: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: Number(r.id),
    gameId: Number(r.game_id),
    levelNumber: Number(r.level_number),
    entryType: String(r.entry_type) as MysteryJournalEntry['entryType'],
    title: String(r.title || ''),
    content: String(r.content || ''),
    createdAt: String(r.created_at || ''),
  }));
}

function upsertAutoMysteryJournalEntry(params: {
  sessionKey: string;
  userId?: number | null;
  gameId: number;
  levelNumber: number;
  entryType: 'auto_clue' | 'code' | 'door_lock' | 'item_note';
  title: string;
  content: string;
}): void {
  const cleanTitle = String(params.title || '').trim().slice(0, 140);
  const cleanContent = String(params.content || '').trim().slice(0, 1000);
  if (!cleanContent) return;

  const existing = db
    .prepare(
      `SELECT id FROM customer_mystery_journals
       WHERE game_id = ?
         AND (session_key = ? OR (? IS NOT NULL AND user_id = ?))
         AND title = ?
         AND content = ?
       LIMIT 1`
    )
    .get(
      params.gameId,
      params.sessionKey,
      params.userId ?? null,
      params.userId ?? null,
      cleanTitle,
      cleanContent
    ) as { id: number } | undefined;

  if (!existing) {
    db.prepare(
      `INSERT INTO customer_mystery_journals (
         session_key, user_id, game_id, level_number, entry_type, title, content
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      params.sessionKey,
      params.userId ?? null,
      params.gameId,
      params.levelNumber,
      params.entryType,
      cleanTitle,
      cleanContent
    );
  }
}

export const SEQUENTIAL_LOCK_MESSAGE = 'Complete the previous level to unlock this level.';

export function addPlayerMysteryJournalNote(params: {
  sessionKey: string;
  targetType: 'product' | 'tailor_design';
  targetId: number;
  slotIndex: number;
  userId?: number | null;
  title?: string;
  content: string;
}): { ok: boolean; entry?: MysteryJournalEntry; error?: string; statusCode?: number } {
  const startRes = startMysterySlot({
    sessionKey: params.sessionKey,
    targetType: params.targetType,
    targetId: params.targetId,
    slotIndex: params.slotIndex,
    userId: params.userId,
  });
  if (!startRes.ok) {
    return {
      ok: false,
      error: startRes.error || SEQUENTIAL_LOCK_MESSAGE,
      statusCode: startRes.statusCode || 403,
    };
  }
  const canonicalKey = startRes.sessionKey || params.sessionKey;

  const row = db
    .prepare(
      `SELECT game_id, level_number FROM customer_mystery_level_states
       WHERE session_key = ? AND target_type = ? AND target_id = ? AND slot_index = ?`
    )
    .get(canonicalKey, params.targetType, params.targetId, params.slotIndex) as
    | { game_id: number; level_number: number }
    | undefined;

  if (!row) return { ok: false, error: 'Level slot not found.' };

  const cleanContent = String(params.content || '').trim().slice(0, 1000);
  if (!cleanContent) {
    return { ok: false, error: 'Please enter a note before saving.' };
  }
  const cleanTitle =
    String(params.title || '').trim().slice(0, 120) ||
    `Field Note (Lvl ${Number(row.level_number)})`;

  const info = db
    .prepare(
      `INSERT INTO customer_mystery_journals (
         session_key, user_id, game_id, level_number, entry_type, title, content
       ) VALUES (?, ?, ?, ?, 'player_note', ?, ?)`
    )
    .run(
      canonicalKey,
      params.userId ?? null,
      Number(row.game_id),
      Number(row.level_number),
      cleanTitle,
      cleanContent
    );

  const inserted = db
    .prepare(
      `SELECT id, game_id, level_number, entry_type, title, content, created_at
       FROM customer_mystery_journals WHERE id = ?`
    )
    .get(Number(info.lastInsertRowid)) as {
    id: number;
    game_id: number;
    level_number: number;
    entry_type: string;
    title: string;
    content: string;
    created_at: string;
  };

  return {
    ok: true,
    entry: {
      id: Number(inserted.id),
      gameId: Number(inserted.game_id),
      levelNumber: Number(inserted.level_number),
      entryType: 'player_note',
      title: String(inserted.title),
      content: String(inserted.content),
      createdAt: String(inserted.created_at),
    },
  };
}

export function deletePlayerMysteryJournalNote(params: {
  sessionKey: string;
  userId?: number | null;
  noteId: number;
}): { ok: boolean; error?: string } {
  const row = db
    .prepare(
      `SELECT id, entry_type, session_key, user_id FROM customer_mystery_journals WHERE id = ?`
    )
    .get(params.noteId) as
    | { id: number; entry_type: string; session_key: string; user_id: number | null }
    | undefined;

  if (!row) {
    return { ok: false, error: 'Note not found.' };
  }
  const owned =
    String(row.session_key) === params.sessionKey ||
    (params.userId && row.user_id && Number(row.user_id) === params.userId);
  if (!owned) {
    return { ok: false, error: 'Unauthorized note access.' };
  }
  if (row.entry_type !== 'player_note') {
    return { ok: false, error: 'Auto-logged evidence notes cannot be deleted.' };
  }

  db.prepare(`DELETE FROM customer_mystery_journals WHERE id = ?`).run(params.noteId);
  return { ok: true };
}

function mergeVerifiedMissionSteps(params: {
  sceneCfg: MysteryLevelPublicConfig['scene3d'];
  runtimeState: Record<string, unknown>;
  solution?: { mode?: string; answer?: string };
  completed: boolean;
}): string[] {
  const toStrArray = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : []);
  const collectedItemIds = toStrArray(params.runtimeState.collectedItemIds);
  const consumedSet = new Set(toStrArray(params.runtimeState.consumedItemIds));
  const droppedItems =
    params.runtimeState.droppedItems && typeof params.runtimeState.droppedItems === 'object'
      ? (params.runtimeState.droppedItems as Record<string, unknown>)
      : {};
  const craftedItems = Array.isArray(params.runtimeState.craftedItems)
    ? (params.runtimeState.craftedItems as Array<{ id: string }>)
    : [];
  const heldItemIds = Array.from(
    new Set([...collectedItemIds, ...craftedItems.map((c) => String(c.id))])
  ).filter((id) => !consumedSet.has(id) && !Object.prototype.hasOwnProperty.call(droppedItems, id));
  const toggledSwitchIds = toStrArray(params.runtimeState.toggledSwitchIds);
  const saved = new Set<string>(toStrArray(params.runtimeState.completedMissionStepIds));

  // Verify grid_puzzle switch_pattern server-side without ever exposing the decoy switch to the client
  if (params.solution?.mode === 'switch_pattern') {
    const expected = String(params.solution.answer || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .sort()
      .join(',');
    const actual = toggledSwitchIds
      .map((id) => id.trim().toUpperCase())
      .filter((id) => id.startsWith('SW_NODE_'))
      .sort()
      .join(',');
    if (expected && actual === expected) {
      saved.add('toggle_switches');
    }
  }

  return getVerifiedCompletedMissionStepIds(
    params.sceneCfg,
    {
      openedContainerIds: toStrArray(params.runtimeState.openedContainerIds),
      collectedItemIds,
      heldItemIds,
      unlockedDoorIds: toStrArray(params.runtimeState.unlockedDoorIds),
      openedDoorIds: toStrArray(params.runtimeState.openedDoorIds),
      inspectedDocIds: toStrArray(params.runtimeState.inspectedDocIds),
      revealedSecretIds: toStrArray(params.runtimeState.revealedSecretIds),
      toggledSwitchIds,
      mechanismSolved: Boolean(params.runtimeState.mechanismSolved),
      completedMissionStepIds: Array.from(saved),
    },
    params.completed
  );
}

function hydrateSlotPublicConfig(params: {
  gameId: number;
  levelNumber: number;
  basePublicJson: string;
  runtimeJson: string;
  attemptsUsed: number;
  maxAttempts: number;
  slotCompleted?: boolean;
  sessionKey?: string;
  userId?: number | null;
}): MysteryLevelPublicConfig {
  const gameMeta = MYSTERY_GAME_MAP.get(params.gameId) || MYSTERY_GAMES_CATALOG[0];
  let pub: Partial<MysteryLevelPublicConfig> = {};
  let rt: Record<string, unknown> = {};
  try {
    pub = JSON.parse(params.basePublicJson || '{}') as Partial<MysteryLevelPublicConfig>;
  } catch {
    pub = {};
  }
  try {
    rt = JSON.parse(params.runtimeJson || '{}') as Record<string, unknown>;
  } catch {
    rt = {};
  }

  // Merge live DB game title / tagline updates
  const dbGame = db
    .prepare(`SELECT title, category, rules_summary FROM mystery_games WHERE id = ?`)
    .get(params.gameId) as { title?: string; category?: string; rules_summary?: string } | undefined;

  const toStrArray = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : []);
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
  const unlockedDoorSet = new Set<string>([...toStrArray(rt.unlockedDoorIds), ...openedDoorIds]);
  const lockedDoorIds = toStrArray(rt.lockedDoorIds);
  const lockedDoorSet = new Set<string>(lockedDoorIds);
  const revealedSecretIds = toStrArray(rt.revealedSecretIds);
  const inspectedDocIds = toStrArray(rt.inspectedDocIds);
  const talkedNpcIds = toStrArray(rt.talkedNpcIds);
  const toggledSwitchIds = toStrArray(rt.toggledSwitchIds);
  const disarmedTrapIds = toStrArray(rt.disarmedTrapIds);
  const mechanismSolved = Boolean(rt.mechanismSolved);
  const flashlightPowered = Boolean(rt.flashlightPowered);
  const flashlightOn = Boolean(rt.flashlightOn);
  const trapHits = typeof rt.trapHits === 'number' ? rt.trapHits : 0;

  const consSet = new Set(consumedItemIds);
  const colSet = new Set(collectedItemIds);
  const craftedSet = new Set(craftedItems.map((c) => c.id));
  const heldItemIds = Array.from(new Set([...collectedItemIds, ...craftedItems.map((c) => c.id)])).filter(
    (id) => !consSet.has(id) && !Object.prototype.hasOwnProperty.call(droppedItems, id)
  );

  const hintsRevealed = Array.isArray(rt.hintsRevealed) ? (rt.hintsRevealed as string[]).slice(0, 3) : [];
  const journalEntries = params.sessionKey
    ? getGameMysteryJournalEntries({
        sessionKey: params.sessionKey,
        userId: params.userId ?? null,
        gameId: params.gameId,
      })
    : [];

  const merged: MysteryLevelPublicConfig = {
    gameId: params.gameId,
    gameSlug: gameMeta.slug,
    gameTitle: dbGame?.title ? String(dbGame.title) : gameMeta.title,
    category: dbGame?.category ? String(dbGame.category) : gameMeta.category,
    mechanic: gameMeta.mechanic,
    variantKey: gameMeta.variantKey,
    levelNumber: params.levelNumber,
    difficultyTier: getLevelDifficultyTier(params.levelNumber),
    promptTitle: String(pub.promptTitle || gameMeta.title),
    promptText: String(pub.promptText || gameMeta.tagline),
    rulesSummary: dbGame?.rules_summary ? String(dbGame.rules_summary) : gameMeta.rulesSummary,
    ...pub,
    collectedItemIds,
    heldItemIds,
    droppedItems,
    consumedItemIds,
    craftedItems,
    openedContainerIds,
    openedDoorIds,
    unlockedDoorIds: Array.from(unlockedDoorSet),
    lockedDoorIds,
    discoveredLockInfo,
    flashlightPowered,
    flashlightOn,
    journalEntries,
    revealedSecretIds,
    inspectedDocIds,
    talkedNpcIds,
    toggledSwitchIds,
    disarmedTrapIds,
    mechanismSolved,
    completedMissionStepIds: mergeVerifiedMissionSteps({
      sceneCfg: pub.scene3d,
      runtimeState: rt,
      completed: Boolean(params.slotCompleted),
    }),
    trapHits,
    hintsTotal: 3,
    hintsUsed: hintsRevealed.length,
    hintsRevealed,
    attemptsUsed: params.attemptsUsed,
    maxAttempts: params.maxAttempts,
    estimatedTimeSec: Number(pub.estimatedTimeSec || 90),
  };

  if (merged.scene3d) {
    const tallCeilingBiomes = new Set([
      'garage', 'factory', 'airport', 'warehouse', 'power_plant',
      'church', 'chapel', 'mall', 'ruined_mall', 'theatre',
      'museum', 'underground_city', 'circus', 'water_facility', 'railway',
    ]);
    const ceilingH = gameMeta.isOutdoor
      ? 8.0
      : tallCeilingBiomes.has(gameMeta.biome)
        ? 5.8
        : gameMeta.biome === 'mansion' || gameMeta.biome === 'library'
          ? 5.0
          : 4.4;
    const actTail = merged.scene3d.worldTitle.includes('—')
      ? merged.scene3d.worldTitle.split('—').slice(1).join('—').trim()
      : `Level ${params.levelNumber}`;
    merged.scene3d = {
      ...merged.scene3d,
      biome: gameMeta.biome,
      locationId: gameMeta.id,
      environmentCategory: gameMeta.environmentCategory,
      isOutdoor: gameMeta.isOutdoor,
      skyTopHex: gameMeta.skyTopHex,
      skyHorizonHex: gameMeta.skyHorizonHex,
      groundOuterHex: gameMeta.groundOuterHex,
      hasWater: gameMeta.hasWater,
      hasWaterfall: gameMeta.hasWaterfall,
      weatherEffect: gameMeta.weatherEffect,
      worldTitle: `${gameMeta.title} — ${actTail}`,
      storyHook: gameMeta.tagline,
      musicProfile: gameMeta.musicProfile,
      theme: {
        ...merged.scene3d.theme,
        wallHex: gameMeta.palette.wallHex,
        floorHex: gameMeta.palette.floorHex,
        ceilingHex: gameMeta.palette.ceilingHex,
        accentHex: gameMeta.palette.accentHex,
        fogHex: gameMeta.palette.fogHex,
        fogDensity: gameMeta.isOutdoor ? 0.008 : 0.006,
        ambientHex: gameMeta.palette.ambientHex,
        keyLightHex: gameMeta.palette.keyLightHex,
        floorPattern: gameMeta.floorPattern,
      },
      rooms: merged.scene3d.rooms.map((r) => ({
        ...r,
        h: r.id === 'room_main' || r.id === 'room_vault' ? ceilingH : Math.max(4.1, ceilingH - 0.5),
      })),
      items: merged.scene3d.items.map((it) =>
        it.id === 'key_brass' ? { ...it, label: gameMeta.artifactMotif, colorHex: gameMeta.palette.accentHex } : it
      ),
    };
  }
  merged.gameTitle = dbGame?.title ? String(dbGame.title) : gameMeta.title;
  merged.category = dbGame?.category ? String(dbGame.category) : gameMeta.category;
  merged.promptTitle = gameMeta.title;
  merged.promptText = gameMeta.tagline;

  if (merged.scene3d) {
    const contSet = new Set(openedContainerIds);
    const doorSet = new Set(openedDoorIds);
    const secSet = new Set(revealedSecretIds);
    const docSet = new Set(inspectedDocIds);
    const npcSet = new Set(talkedNpcIds);
    const swSet = new Set(toggledSwitchIds);
    const trSet = new Set(disarmedTrapIds);

    const existingItemIds = new Set(merged.scene3d.items.map((it) => it.id));
    const allItems = [
      ...merged.scene3d.items,
      ...craftedItems.filter((ci) => !existingItemIds.has(ci.id)),
    ];

    merged.scene3d = {
      ...merged.scene3d,
      items: allItems.map((it) => {
        const dropPos = droppedItems[it.id];
        const isHeldOrPicked = colSet.has(it.id) || craftedSet.has(it.id) || it.collected;
        const isConsumed = consSet.has(it.id);
        return {
          ...it,
          x: dropPos ? dropPos.x : it.x,
          y: dropPos ? dropPos.y : it.y,
          z: dropPos ? dropPos.z : it.z,
          parentContainerId: dropPos ? null : it.parentContainerId,
          collected: isConsumed || (isHeldOrPicked && !dropPos),
        };
      }),
      containers: merged.scene3d.containers.map((c) => ({ ...c, opened: c.opened || contSet.has(c.id) })),
      doors: merged.scene3d.doors.map((d) => {
        const isOpen = d.isOpen || doorSet.has(d.id);
        const isLocked = d.lockedByMechanism
          ? !mechanismSolved
          : d.lockedBySwitchId
            ? !swSet.has(d.lockedBySwitchId)
            : d.lockedByItemId
              ? lockedDoorSet.has(d.id) || !unlockedDoorSet.has(d.id)
              : false;
        return { ...d, isOpen, isLocked };
      }),
      secretPassages: merged.scene3d.secretPassages.map((s) => ({
        ...s,
        revealed: s.revealed || secSet.has(s.id),
      })),
      documents: merged.scene3d.documents.map((doc) => ({ ...doc, inspected: doc.inspected || docSet.has(doc.id) })),
      npcs: merged.scene3d.npcs.map((n) => ({ ...n, talked: n.talked || npcSet.has(n.id) })),
      switches: merged.scene3d.switches.map((sw) => ({ ...sw, toggled: sw.toggled || swSet.has(sw.id) })),
      traps: merged.scene3d.traps.map((tr) => ({ ...tr, active: tr.active && !trSet.has(tr.id) })),
      mechanism: {
        ...merged.scene3d.mechanism,
        solved: merged.scene3d.mechanism.solved || mechanismSolved,
      },
      exitPortal: {
        ...merged.scene3d.exitPortal,
        unlocked: merged.scene3d.exitPortal.unlocked || mechanismSolved,
      },
    };
  }

  return merged;
}

export function bindGuestMysterySessionToUser(sessionKey: string | undefined, userId: number): void {
  const cleanKey = String(sessionKey || '').trim();
  if (!cleanKey || !Number.isFinite(userId) || userId <= 0) return;
  if (cleanKey.startsWith('zk_cu_')) {
    db.prepare(
      `UPDATE customer_mystery_assignments SET user_id = ?, updated_at = datetime('now') WHERE session_key = ? AND user_id IS NULL`
    ).run(userId, cleanKey);
    db.prepare(
      `UPDATE customer_mystery_level_states SET user_id = ? WHERE session_key = ? AND user_id IS NULL`
    ).run(userId, cleanKey);
    db.prepare(
      `UPDATE customer_mystery_journals SET user_id = ? WHERE session_key = ? AND user_id IS NULL`
    ).run(userId, cleanKey);
    return;
  }

  const guestAssignments = db
    .prepare(
      `SELECT * FROM customer_mystery_assignments
       WHERE session_key = ? AND (user_id IS NULL OR user_id = ?)`
    )
    .all(cleanKey, userId) as Array<Record<string, unknown>>;

  for (const ga of guestAssignments) {
    const targetType = String(ga.target_type || 'product');
    const targetId = Number(ga.target_id);
    const existingUserAssign = db
      .prepare(
        `SELECT * FROM customer_mystery_assignments
         WHERE user_id = ? AND target_type = ? AND target_id = ? AND session_key != ?
         ORDER BY unlocked_special_price DESC, updated_at DESC LIMIT 1`
      )
      .get(userId, targetType, targetId, cleanKey) as Record<string, unknown> | undefined;

    if (!existingUserAssign) {
      db.prepare(`UPDATE customer_mystery_assignments SET user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
        userId,
        Number(ga.id)
      );
    } else {
      const guestCompleted = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM customer_mystery_level_states
             WHERE session_key = ? AND target_type = ? AND target_id = ? AND status = 'Completed'`
          )
          .get(cleanKey, targetType, targetId) as { cnt: number }
      ).cnt;
      const userCompleted = (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM customer_mystery_level_states
             WHERE session_key = ? AND target_type = ? AND target_id = ? AND status = 'Completed'`
          )
          .get(String(existingUserAssign.session_key), targetType, targetId) as { cnt: number }
      ).cnt;

      if (guestCompleted > userCompleted && !existingUserAssign.unlocked_special_price) {
        db.prepare(`UPDATE customer_mystery_assignments SET user_id = NULL WHERE id = ?`).run(
          Number(existingUserAssign.id)
        );
        db.prepare(`UPDATE customer_mystery_assignments SET user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
          userId,
          Number(ga.id)
        );
      }
    }
  }

  db.prepare(
    `UPDATE customer_mystery_level_states SET user_id = ? WHERE session_key = ? AND user_id IS NULL`
  ).run(userId, cleanKey);
  db.prepare(
    `UPDATE customer_mystery_journals SET user_id = ? WHERE session_key = ? AND user_id IS NULL`
  ).run(userId, cleanKey);
}

function getOrCreateMysteryAssignment(params: {
  sessionKey: string;
  targetType: 'product' | 'tailor_design';
  targetId: number;
  userId?: number | null;
}): {
  cleanKey: string;
  assignmentRow: Record<string, unknown>;
  slots: ShuffledLevelAssignmentSlot[];
  slotStates: Map<number, Record<string, unknown>>;
} {
  let cleanKey = String(params.sessionKey || '').trim() || `zk_ts_${crypto.randomBytes(8).toString('hex')}`;

  let assignmentRow = db
    .prepare(
      `SELECT * FROM customer_mystery_assignments
       WHERE session_key = ? AND target_type = ? AND target_id = ?`
    )
    .get(cleanKey, params.targetType, params.targetId) as Record<string, unknown> | undefined;

  // Guard against cross-user contamination on shared devices
  if (params.userId && assignmentRow && assignmentRow.user_id && Number(assignmentRow.user_id) !== params.userId) {
    assignmentRow = undefined;
    cleanKey = `zk_ts_${crypto.randomBytes(8).toString('hex')}`;
  }

  // Cart-unlock challenge runs (zk_cu_*) always keep an isolated 5-level 3D session
  if (params.userId && !cleanKey.startsWith('zk_cu_')) {
    const existingUserRow = db
      .prepare(
        `SELECT * FROM customer_mystery_assignments
         WHERE user_id = ? AND target_type = ? AND target_id = ?
         ORDER BY unlocked_special_price DESC, updated_at DESC LIMIT 1`
      )
      .get(params.userId, params.targetType, params.targetId) as Record<string, unknown> | undefined;

    if (!assignmentRow && existingUserRow) {
      assignmentRow = existingUserRow;
      cleanKey = String(existingUserRow.session_key);
    } else if (assignmentRow && existingUserRow && String(existingUserRow.session_key) !== cleanKey) {
      const currStats = db
        .prepare(
          `SELECT
             SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_cnt,
             SUM(CASE WHEN status != 'Not Started' THEN 1 ELSE 0 END) AS started_cnt
           FROM customer_mystery_level_states
           WHERE session_key = ? AND target_type = ? AND target_id = ?`
        )
        .get(cleanKey, params.targetType, params.targetId) as { completed_cnt: number | null; started_cnt: number | null };
      const prevStats = db
        .prepare(
          `SELECT
             SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_cnt,
             SUM(CASE WHEN status != 'Not Started' THEN 1 ELSE 0 END) AS started_cnt
           FROM customer_mystery_level_states
           WHERE session_key = ? AND target_type = ? AND target_id = ?`
        )
        .get(String(existingUserRow.session_key), params.targetType, params.targetId) as {
        completed_cnt: number | null;
        started_cnt: number | null;
      };
      const currCompleted = Number(currStats?.completed_cnt || 0);
      const prevCompleted = Number(prevStats?.completed_cnt || 0);
      const currStarted = Number(currStats?.started_cnt || 0);
      const prevStarted = Number(prevStats?.started_cnt || 0);
      if (
        Boolean(existingUserRow.unlocked_special_price) ||
        prevCompleted > currCompleted ||
        (currStarted === 0 && prevStarted > 0)
      ) {
        assignmentRow = existingUserRow;
        cleanKey = String(existingUserRow.session_key);
      }
    }
  }

  let slots: ShuffledLevelAssignmentSlot[] = [];
  let isNewMissionAssignment = false;
  if (!assignmentRow) {
    // New assignments always use the unified 5-level ZENZE MYSTERY MISSION (EASY -> EXTREME).
    const missionLevels = getMysteryMissionLevels();
    slots = missionLevels.map((lvl) => ({
      slotIndex: lvl.levelNumber,
      gameId: lvl.sourceGameId,
      levelNumber: lvl.sourceEngineLevel,
      difficultyTier: lvl.difficultyTier,
    }));
    isNewMissionAssignment = true;

    db.prepare(
      `INSERT INTO customer_mystery_assignments (session_key, target_type, target_id, user_id, slots_json, unlocked_special_price)
       VALUES (?, ?, ?, ?, ?, 0)`
    ).run(cleanKey, params.targetType, params.targetId, params.userId ?? null, JSON.stringify(slots));

    assignmentRow = db
      .prepare(
        `SELECT * FROM customer_mystery_assignments WHERE session_key = ? AND target_type = ? AND target_id = ?`
      )
      .get(cleanKey, params.targetType, params.targetId) as Record<string, unknown>;
  } else {
    try {
      const parsed = JSON.parse(String(assignmentRow.slots_json || '[]')) as ShuffledLevelAssignmentSlot[];
      if (Array.isArray(parsed) && parsed.length === 5) {
        slots = parsed;
      }
    } catch {
      slots = [];
    }
    if (slots.length !== 5) {
      const missionLevels = getMysteryMissionLevels();
      slots = missionLevels.map((lvl) => ({
        slotIndex: lvl.levelNumber,
        gameId: lvl.sourceGameId,
        levelNumber: lvl.sourceEngineLevel,
        difficultyTier: lvl.difficultyTier,
      }));
      isNewMissionAssignment = true;
      db.prepare(`UPDATE customer_mystery_assignments SET slots_json = ?, updated_at = datetime('now') WHERE id = ?`).run(
        JSON.stringify(slots),
        Number(assignmentRow.id)
      );
    }
    if (params.userId && !assignmentRow.user_id) {
      db.prepare(`UPDATE customer_mystery_assignments SET user_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
        params.userId,
        Number(assignmentRow.id)
      );
    }
  }

  // Ensure all 5 customer_mystery_level_states rows exist
  const existingStates = db
    .prepare(
      `SELECT * FROM customer_mystery_level_states
       WHERE session_key = ? AND target_type = ? AND target_id = ?
       ORDER BY slot_index ASC`
    )
    .all(cleanKey, params.targetType, params.targetId) as Array<Record<string, unknown>>;

  const stateBySlot = new Map<number, Record<string, unknown>>(
    existingStates.map((s) => [Number(s.slot_index), s])
  );

  for (const slot of slots) {
    if (!stateBySlot.has(slot.slotIndex)) {
      const generated = isNewMissionAssignment
        ? buildEnrichedMissionLevel(slot.slotIndex).generated
        : generateMysteryLevel(slot.gameId, slot.levelNumber, getGameOverrideHints(slot.gameId, slot.levelNumber));
      db.prepare(
        `INSERT OR IGNORE INTO customer_mystery_level_states (
          session_key, target_type, target_id, slot_index, game_id, level_number, user_id,
          public_state_json, solution_json, runtime_state_json, hints_used, attempts_used, max_attempts, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'Not Started')`
      ).run(
        cleanKey,
        params.targetType,
        params.targetId,
        slot.slotIndex,
        slot.gameId,
        slot.levelNumber,
        params.userId ?? null,
        JSON.stringify(generated.publicState),
        JSON.stringify(generated.solution),
        JSON.stringify(generated.runtimeState),
        generated.publicState.maxAttempts
      );
      const inserted = db
        .prepare(
          `SELECT * FROM customer_mystery_level_states
           WHERE session_key = ? AND target_type = ? AND target_id = ? AND slot_index = ?`
        )
        .get(cleanKey, params.targetType, params.targetId, slot.slotIndex) as Record<string, unknown>;
      stateBySlot.set(slot.slotIndex, inserted);
    }
  }

  return { cleanKey, assignmentRow, slots, slotStates: stateBySlot };
}

export function buildCustomerMysterySessionResponse(params: {
  productRow: Record<string, unknown>;
  sessionKey: string;
  userId?: number | null;
}): CustomerMysterySession {
  const productId = Number(params.productRow.id);
  const incomingKey = String(params.sessionKey || '').trim() || `zk_ts_${crypto.randomBytes(8).toString('hex')}`;

  const normalBreakdown = calculateCustomerPriceBreakdown({
    productId,
    productType: params.productRow.product_type as ProductType,
    categoryId: Number(params.productRow.category_id),
    advancePercentage: Number(params.productRow.advance_percentage),
    quantity: 1,
    includeDelivery: false,
    userId: params.userId ?? null,
    taskUnlockedSpecialPrice: false,
  });

  const primaryImgRow = db
    .prepare(`SELECT image_url FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order ASC LIMIT 1`)
    .get(productId) as { image_url: string } | undefined;
  const primaryImageUrl = primaryImgRow ? String(primaryImgRow.image_url) : '';

  const isTasksEnabled = Boolean(params.productRow.tasks_enabled);
  const rawSpecial = params.productRow.task_completion_price;
  const hasSpecialNum = isTasksEnabled && rawSpecial !== null && rawSpecial !== undefined && Number(rawSpecial) > 0;
  const hasUnlockDiscountBands =
    isTasksEnabled &&
    (Number(params.productRow.unlock_discount_under_2m || 0) > 0 ||
      Number(params.productRow.unlock_discount_2_to_5m || 0) > 0 ||
      Number(params.productRow.unlock_discount_5_to_6m || 0) > 0 ||
      Number(params.productRow.unlock_discount_6_to_7m || 0) > 0 ||
      Number(params.productRow.unlock_discount_after_7m || 0) > 0);
  const isCartUnlockRunKey = incomingKey.startsWith('zk_cu_');

  if (!isTasksEnabled || (!hasSpecialNum && !hasUnlockDiscountBands && !isCartUnlockRunKey)) {
    return {
      sessionKey: incomingKey,
      targetType: 'product',
      targetId: productId,
      productId,
      productName: String(params.productRow.name),
      productSlug: String(params.productRow.slug || ''),
      productImageUrl: primaryImageUrl,
      tasksEnabled: isTasksEnabled,
      normalPrice: normalBreakdown.unitTotal,
      specialPrice: null,
      hasSpecialOffer: false,
      unlockedSpecialPrice: false,
      unlockedAt: null,
      totalRequired: 0,
      completedCount: 0,
      slots: [],
    };
  }

  const { cleanKey, assignmentRow, slots, slotStates } = getOrCreateMysteryAssignment({
    sessionKey: incomingKey,
    targetType: 'product',
    targetId: productId,
    userId: params.userId ?? null,
  });

  const missionGameRow = getMysteryMissionGameRow();
  const missionTitle = String(missionGameRow?.title || MYSTERY_MISSION_TITLE);
  const missionLevels = getMysteryMissionLevels();

  const orderedSlots = [...slots].sort((a, b) => a.slotIndex - b.slotIndex);
  const slotItems: CustomerMysterySlotItem[] = orderedSlots.map((s, idx) => {
    const row = slotStates.get(s.slotIndex)!;
    const prevRow = idx > 0 ? slotStates.get(orderedSlots[idx - 1].slotIndex) : undefined;
    const isUnlocked = idx === 0 || String(prevRow?.status || '') === 'Completed';
    const gameId = Number(row.game_id);
    const levelNumber = Number(row.level_number);
    const missionMeta = missionLevels[idx];
    const isMissionSlot =
      missionMeta &&
      gameId === missionMeta.sourceGameId &&
      levelNumber === missionMeta.sourceEngineLevel;

    const publicConfig = hydrateSlotPublicConfig({
      gameId,
      levelNumber,
      basePublicJson: String(row.public_state_json || '{}'),
      runtimeJson: String(row.runtime_state_json || '{}'),
      attemptsUsed: Number(row.attempts_used || 0),
      maxAttempts: Number(row.max_attempts || 6),
      slotCompleted: String(row.status) === 'Completed',
      sessionKey: cleanKey,
      userId: params.userId ?? null,
    });

    if (isMissionSlot && missionMeta) {
      publicConfig.gameSlug = MYSTERY_MISSION_SLUG;
      publicConfig.gameTitle = `${missionTitle} · Level ${missionMeta.levelNumber}: ${missionMeta.difficultyLabel}`;
      publicConfig.category = MYSTERY_MISSION_DEFAULT_CATEGORY;
      publicConfig.difficultyTier = missionMeta.difficultyTier;
      publicConfig.promptTitle = missionMeta.title;
      publicConfig.promptText = `${missionMeta.storyIntro} ${missionMeta.description}`;
      publicConfig.rulesSummary = missionMeta.description;
    }

    return {
      slotIndex: Number(row.slot_index),
      gameId,
      gameSlug: isMissionSlot ? MYSTERY_MISSION_SLUG : publicConfig.gameSlug,
      gameTitle:
        isMissionSlot && missionMeta
          ? `${missionMeta.title} (${missionMeta.difficultyLabel})`
          : publicConfig.gameTitle,
      category: isMissionSlot ? MYSTERY_MISSION_DEFAULT_CATEGORY : publicConfig.category,
      mechanic: publicConfig.mechanic,
      levelNumber: isMissionSlot && missionMeta ? missionMeta.levelNumber : levelNumber,
      difficultyTier: isMissionSlot && missionMeta ? missionMeta.difficultyTier : publicConfig.difficultyTier,
      status: String(row.status || 'Not Started') as MysteryLevelStatus,
      isUnlocked,
      lockReason: isUnlocked ? null : SEQUENTIAL_LOCK_MESSAGE,
      hintsUsed: Number(row.hints_used || 0),
      hintsTotal: 3,
      attemptsUsed: Number(row.attempts_used || 0),
      maxAttempts: Number(row.max_attempts || 6),
      completedSummary: String(row.completed_summary || ''),
      feedbackNote: String(row.feedback_note || ''),
      startedAt: row.started_at ? String(row.started_at) : null,
      completedAt: row.completed_at ? String(row.completed_at) : null,
      completionDurationSec:
        row.completion_duration_sec !== null && row.completion_duration_sec !== undefined
          ? Number(row.completion_duration_sec)
          : null,
      publicConfig,
    };
  });

  const completedCount = slotItems.filter((item) => item.status === 'Completed').length;
  const allCompleted = slotItems.length === 5 && completedCount === 5;
  const currentlyUnlocked = Boolean(assignmentRow.unlocked_special_price);

  if (!cleanKey.startsWith('zk_cu_') && allCompleted !== currentlyUnlocked) {
    db.prepare(
      `UPDATE customer_mystery_assignments
       SET unlocked_special_price = ?,
           unlocked_at = CASE WHEN ? = 1 THEN COALESCE(unlocked_at, datetime('now')) ELSE NULL END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(allCompleted ? 1 : 0, allCompleted ? 1 : 0, Number(assignmentRow.id));
  }

  const specialBreakdown = calculateCustomerPriceBreakdown({
    productId,
    productType: params.productRow.product_type as ProductType,
    categoryId: Number(params.productRow.category_id),
    advancePercentage: Number(params.productRow.advance_percentage),
    quantity: 1,
    includeDelivery: false,
    userId: params.userId ?? null,
    taskUnlockedSpecialPrice: true,
  });
  const specialPrice = specialBreakdown.unitTotal;

  return {
    sessionKey: cleanKey,
    targetType: 'product',
    targetId: productId,
    productId,
    productName: String(params.productRow.name),
    productSlug: String(params.productRow.slug || ''),
    productImageUrl: primaryImageUrl,
    tasksEnabled: true,
    normalPrice: normalBreakdown.unitTotal,
    specialPrice,
    hasSpecialOffer: Boolean(specialPrice > 0 && specialPrice < normalBreakdown.unitTotal),
    unlockedSpecialPrice: allCompleted,
    unlockedAt: allCompleted
      ? assignmentRow.unlocked_at
        ? String(assignmentRow.unlocked_at)
        : new Date().toISOString()
      : null,
    totalRequired: 5,
    completedCount,
    assignedGameId: missionGameRow ? Number(missionGameRow.id) : slotItems[0]?.gameId,
    assignedGameTitle: missionTitle,
    slots: slotItems,
  };
}

export function buildTailorDesignMysterySessionResponse(params: {
  designRow: Record<string, unknown>;
  sessionKey: string;
  userId?: number | null;
}): CustomerMysterySession {
  const tailorDesignId = Number(params.designRow.id);
  const incomingKey = String(params.sessionKey || '').trim() || `zk_td_${crypto.randomBytes(8).toString('hex')}`;

  const fabricPrice = Number(
    params.designRow.fabric_price !== undefined && params.designRow.fabric_price !== null
      ? params.designRow.fabric_price
      : params.designRow.starting_price || 0
  );
  const stitchingCharges = Number(params.designRow.stitching_charges || 0);
  const normalPrice =
    Number(params.designRow.total_price || 0) > 0
      ? Number(params.designRow.total_price)
      : Math.max(0, fabricPrice + stitchingCharges);

  let primaryImageUrl = '';
  try {
    const imgs = JSON.parse(String(params.designRow.images_json || '[]')) as string[];
    if (Array.isArray(imgs) && imgs[0]) primaryImageUrl = String(imgs[0]);
  } catch {
    primaryImageUrl = '';
  }

  const isTasksEnabled = Boolean(params.designRow.tasks_enabled);
  const rawSpecial = params.designRow.task_completion_price;
  const parsedSpecial =
    rawSpecial !== null && rawSpecial !== undefined && Number(rawSpecial) > 0 ? Number(rawSpecial) : null;
  const hasValidSpecial = isTasksEnabled && parsedSpecial !== null && parsedSpecial < normalPrice;

  if (!isTasksEnabled || !hasValidSpecial || parsedSpecial === null) {
    return {
      sessionKey: incomingKey,
      targetType: 'tailor_design',
      targetId: tailorDesignId,
      productId: tailorDesignId,
      tailorDesignId,
      productName: String(params.designRow.title || 'Custom Tailor Design'),
      productSlug: String(params.designRow.design_code || ''),
      productImageUrl: primaryImageUrl,
      tasksEnabled: isTasksEnabled,
      normalPrice,
      specialPrice: null,
      hasSpecialOffer: false,
      unlockedSpecialPrice: false,
      unlockedAt: null,
      totalRequired: 0,
      completedCount: 0,
      slots: [],
    };
  }

  const { cleanKey, assignmentRow, slots, slotStates } = getOrCreateMysteryAssignment({
    sessionKey: incomingKey,
    targetType: 'tailor_design',
    targetId: tailorDesignId,
    userId: params.userId ?? null,
  });

  const orderedSlots = [...slots].sort((a, b) => a.slotIndex - b.slotIndex);
  const slotItems: CustomerMysterySlotItem[] = orderedSlots.map((s, idx) => {
    const row = slotStates.get(s.slotIndex)!;
    const prevRow = idx > 0 ? slotStates.get(orderedSlots[idx - 1].slotIndex) : undefined;
    const isUnlocked = idx === 0 || String(prevRow?.status || '') === 'Completed';
    const gameId = Number(row.game_id);
    const levelNumber = Number(row.level_number);
    const publicConfig = hydrateSlotPublicConfig({
      gameId,
      levelNumber,
      basePublicJson: String(row.public_state_json || '{}'),
      runtimeJson: String(row.runtime_state_json || '{}'),
      attemptsUsed: Number(row.attempts_used || 0),
      maxAttempts: Number(row.max_attempts || 6),
      slotCompleted: String(row.status) === 'Completed',
      sessionKey: cleanKey,
      userId: params.userId ?? null,
    });
    return {
      slotIndex: Number(row.slot_index),
      gameId,
      gameSlug: publicConfig.gameSlug,
      gameTitle: publicConfig.gameTitle,
      category: publicConfig.category,
      mechanic: publicConfig.mechanic,
      levelNumber,
      difficultyTier: publicConfig.difficultyTier,
      status: String(row.status || 'Not Started') as MysteryLevelStatus,
      isUnlocked,
      lockReason: isUnlocked ? null : SEQUENTIAL_LOCK_MESSAGE,
      hintsUsed: Number(row.hints_used || 0),
      hintsTotal: 3,
      attemptsUsed: Number(row.attempts_used || 0),
      maxAttempts: Number(row.max_attempts || 6),
      completedSummary: String(row.completed_summary || ''),
      feedbackNote: String(row.feedback_note || ''),
      startedAt: row.started_at ? String(row.started_at) : null,
      completedAt: row.completed_at ? String(row.completed_at) : null,
      completionDurationSec:
        row.completion_duration_sec !== null && row.completion_duration_sec !== undefined
          ? Number(row.completion_duration_sec)
          : null,
      publicConfig,
    };
  });

  const completedCount = slotItems.filter((item) => item.status === 'Completed').length;
  const allCompleted = slotItems.length === 5 && completedCount === 5;
  const currentlyUnlocked = Boolean(assignmentRow.unlocked_special_price);

  if (allCompleted !== currentlyUnlocked) {
    db.prepare(
      `UPDATE customer_mystery_assignments
       SET unlocked_special_price = ?,
           unlocked_at = CASE WHEN ? = 1 THEN COALESCE(unlocked_at, datetime('now')) ELSE NULL END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(allCompleted ? 1 : 0, allCompleted ? 1 : 0, Number(assignmentRow.id));
  }

  return {
    sessionKey: cleanKey,
    targetType: 'tailor_design',
    targetId: tailorDesignId,
    productId: tailorDesignId,
    tailorDesignId,
    productName: String(params.designRow.title || 'Custom Tailor Design'),
    productSlug: String(params.designRow.design_code || ''),
    productImageUrl: primaryImageUrl,
    tasksEnabled: true,
    normalPrice,
    specialPrice: parsedSpecial,
    hasSpecialOffer: true,
    unlockedSpecialPrice: allCompleted,
    unlockedAt: allCompleted
      ? assignmentRow.unlocked_at
        ? String(assignmentRow.unlocked_at)
        : new Date().toISOString()
      : null,
    totalRequired: 5,
    completedCount,
    assignedGameId: slotItems[0]?.gameId,
    assignedGameTitle: slotItems[0]?.gameTitle,
    slots: slotItems,
  };
}

// ==================== SLOT GAMEPLAY MUTATIONS ====================

function verifySequentialSlotAccess(params: {
  sessionKey: string;
  targetType: 'product' | 'tailor_design';
  targetId: number;
  slotIndex: number;
  userId?: number | null;
}): {
  ok: boolean;
  sessionKey: string;
  error?: string;
  statusCode?: number;
} {
  const { cleanKey, slots, slotStates } = getOrCreateMysteryAssignment({
    sessionKey: params.sessionKey,
    targetType: params.targetType,
    targetId: params.targetId,
    userId: params.userId,
  });

  const orderedSlots = [...slots].sort((a, b) => a.slotIndex - b.slotIndex);
  const pos = orderedSlots.findIndex((s) => s.slotIndex === params.slotIndex);
  if (pos === -1) {
    return { ok: false, sessionKey: cleanKey, error: 'Level slot not found.', statusCode: 404 };
  }
  if (pos > 0) {
    const prevSlot = orderedSlots[pos - 1];
    const prevRow = slotStates.get(prevSlot.slotIndex);
    if (!prevRow || String(prevRow.status || '') !== 'Completed') {
      return {
        ok: false,
        sessionKey: cleanKey,
        error: SEQUENTIAL_LOCK_MESSAGE,
        statusCode: 403,
      };
    }
  }
  return { ok: true, sessionKey: cleanKey };
}

export function startMysterySlot(params: {
  sessionKey: string;
  targetType: 'product' | 'tailor_design';
  targetId: number;
  slotIndex: number;
  userId?: number | null;
}): { ok: boolean; sessionKey: string; error?: string; statusCode?: number } {
  const access = verifySequentialSlotAccess(params);
  if (!access.ok) return access;

  db.prepare(
    `UPDATE customer_mystery_level_states
     SET status = CASE WHEN status = 'Not Started' THEN 'In Progress' ELSE status END,
         started_at = COALESCE(started_at, datetime('now')),
         user_id = COALESCE(user_id, ?),
         updated_at = datetime('now')
     WHERE session_key = ? AND target_type = ? AND target_id = ? AND slot_index = ?`
  ).run(params.userId ?? null, access.sessionKey, params.targetType, params.targetId, params.slotIndex);
  return { ok: true, sessionKey: access.sessionKey };
}

export function revealMysterySlotHint(params: {
  sessionKey: string;
  targetType: 'product' | 'tailor_design';
  targetId: number;
  slotIndex: number;
  userId?: number | null;
}): {
  revealedNow: string | null;
  hintsUsed: number;
  hintsRevealed: string[];
  error?: string;
  statusCode?: number;
} {
  const startRes = startMysterySlot(params);
  if (!startRes.ok) {
    return {
      revealedNow: null,
      hintsUsed: 0,
      hintsRevealed: [],
      error: startRes.error || SEQUENTIAL_LOCK_MESSAGE,
      statusCode: startRes.statusCode || 403,
    };
  }
  const canonicalKey = startRes.sessionKey;

  const row = db
    .prepare(
      `SELECT * FROM customer_mystery_level_states
       WHERE session_key = ? AND target_type = ? AND target_id = ? AND slot_index = ?`
    )
    .get(canonicalKey, params.targetType, params.targetId, params.slotIndex) as Record<string, unknown> | undefined;
  if (!row) {
    return { revealedNow: null, hintsUsed: 0, hintsRevealed: [], error: 'Level slot not found.' };
  }

  const gameId = Number(row.game_id);
  const levelNumber = Number(row.level_number);
  const overrideHints = getGameOverrideHints(gameId, levelNumber);
  const levelData = generateMysteryLevel(gameId, levelNumber, overrideHints);
  const runtime = JSON.parse(String(row.runtime_state_json || '{}')) as Record<string, unknown>;

  const hintOutcome = applyMysteryHint({ levelData, runtimeState: runtime });
  if (hintOutcome.error) {
    return {
      revealedNow: null,
      hintsUsed: hintOutcome.hintsUsed,
      hintsRevealed: hintOutcome.hintsRevealed,
      error: hintOutcome.error,
    };
  }

  db.prepare(
    `UPDATE customer_mystery_level_states
     SET runtime_state_json = ?,
         hints_used = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(JSON.stringify(hintOutcome.runtimeState), hintOutcome.hintsUsed, Number(row.id));

  if (hintOutcome.revealedNow) {
    upsertAutoMysteryJournalEntry({
      sessionKey: canonicalKey,
      userId: params.userId ?? null,
      gameId,
      levelNumber,
      entryType: 'auto_clue',
      title: `Field Hint #${hintOutcome.hintsUsed} (Lvl ${levelNumber})`,
      content: hintOutcome.revealedNow,
    });
  }

  return {
    revealedNow: hintOutcome.revealedNow,
    hintsUsed: hintOutcome.hintsUsed,
    hintsRevealed: hintOutcome.hintsRevealed,
  };
}

export function performMysterySlotAction(params: {
  sessionKey: string;
  targetType: 'product' | 'tailor_design';
  targetId: number;
  slotIndex: number;
  action: string;
  payload: Record<string, unknown>;
  userId?: number | null;
}): {
  ok: boolean;
  solved: boolean;
  feedback: string;
  error?: string;
  statusCode?: number;
} {
  const startRes = startMysterySlot(params);
  if (!startRes.ok) {
    return {
      ok: false,
      solved: false,
      feedback: '',
      error: startRes.error || SEQUENTIAL_LOCK_MESSAGE,
      statusCode: startRes.statusCode || 403,
    };
  }
  const canonicalKey = startRes.sessionKey;

  const row = db
    .prepare(
      `SELECT * FROM customer_mystery_level_states
       WHERE session_key = ? AND target_type = ? AND target_id = ? AND slot_index = ?`
    )
    .get(canonicalKey, params.targetType, params.targetId, params.slotIndex) as Record<string, unknown> | undefined;

  if (!row) {
    return { ok: false, solved: false, feedback: '', error: 'Level slot not found.' };
  }

  const gameId = Number(row.game_id);
  const levelNumber = Number(row.level_number);
  const overrideHints = getGameOverrideHints(gameId, levelNumber);
  const levelData = generateMysteryLevel(gameId, levelNumber, overrideHints);
  const runtime = JSON.parse(String(row.runtime_state_json || '{}')) as Record<string, unknown>;

  const result = applyMysteryInteractiveAction({
    levelData,
    runtimeState: runtime,
    action: params.action,
    payload: params.payload,
  });
  if (!result.ok) {
    return { ok: false, solved: false, feedback: '', error: result.error };
  }

  const verifiedStepIds = mergeVerifiedMissionSteps({
    sceneCfg: levelData.publicState.scene3d,
    runtimeState: result.runtimeState,
    solution: levelData.solution,
    completed: Boolean(result.solved || String(row.status) === 'Completed'),
  });
  const nextRuntimeState = {
    ...result.runtimeState,
    completedMissionStepIds: verifiedStepIds,
  };

  if (result.solved && String(row.status) !== 'Completed') {
    const dur = Math.max(1, elapsedSec(row.started_at));
    db.prepare(
      `UPDATE customer_mystery_level_states
       SET runtime_state_json = ?,
           status = 'Completed',
           completed_summary = ?,
           feedback_note = ?,
           completed_at = COALESCE(completed_at, datetime('now')),
           completion_duration_sec = COALESCE(completion_duration_sec, ?),
           updated_at = datetime('now')
       WHERE id = ? AND status != 'Completed'`
    ).run(
      JSON.stringify(nextRuntimeState),
      result.feedback,
      result.feedback,
      dur,
      Number(row.id)
    );
  } else {
    db.prepare(
      `UPDATE customer_mystery_level_states
       SET runtime_state_json = ?,
           feedback_note = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(JSON.stringify(nextRuntimeState), result.feedback, Number(row.id));
  }

  if (Array.isArray(result.autoJournal)) {
    for (const jEntry of result.autoJournal) {
      upsertAutoMysteryJournalEntry({
        sessionKey: canonicalKey,
        userId: params.userId ?? null,
        gameId,
        levelNumber,
        entryType: jEntry.entryType,
        title: jEntry.title,
        content: jEntry.content,
      });
    }
  }

  return {
    ok: true,
    solved: result.solved,
    feedback: result.feedback,
  };
}

export function submitMysterySlotAnswer(params: {
  sessionKey: string;
  targetType: 'product' | 'tailor_design';
  targetId: number;
  slotIndex: number;
  body: Record<string, unknown>;
  userId?: number | null;
}): {
  passed: boolean;
  mechanismUnlocked?: boolean;
  feedback: string;
  error?: string;
  statusCode?: number;
} {
  const startRes = startMysterySlot(params);
  if (!startRes.ok) {
    return {
      passed: false,
      mechanismUnlocked: false,
      feedback: startRes.error || SEQUENTIAL_LOCK_MESSAGE,
      error: startRes.error || SEQUENTIAL_LOCK_MESSAGE,
      statusCode: startRes.statusCode || 403,
    };
  }
  const canonicalKey = startRes.sessionKey;

  const row = db
    .prepare(
      `SELECT * FROM customer_mystery_level_states
       WHERE session_key = ? AND target_type = ? AND target_id = ? AND slot_index = ?`
    )
    .get(canonicalKey, params.targetType, params.targetId, params.slotIndex) as Record<string, unknown> | undefined;

  if (!row) {
    return { passed: false, feedback: 'Level slot not found.' };
  }

  if (String(row.status) === 'Completed') {
    return { passed: true, mechanismUnlocked: true, feedback: String(row.completed_summary || 'Already completed.') };
  }

  const gameId = Number(row.game_id);
  const levelNumber = Number(row.level_number);
  const overrideHints = getGameOverrideHints(gameId, levelNumber);
  const levelData = generateMysteryLevel(gameId, levelNumber, overrideHints);
  const runtime = JSON.parse(String(row.runtime_state_json || '{}')) as Record<string, unknown>;

  const evaluation = evaluateMysterySubmission({
    levelData,
    runtimeState: runtime,
    body: params.body,
  });

  const evalVerifiedStepIds = mergeVerifiedMissionSteps({
    sceneCfg: levelData.publicState.scene3d,
    runtimeState: evaluation.runtimeState,
    solution: levelData.solution,
    completed: Boolean(evaluation.passed),
  });
  const nextEvalRuntime = {
    ...evaluation.runtimeState,
    completedMissionStepIds: evalVerifiedStepIds,
  };

  if (evaluation.passed) {
    const dur = Math.max(1, elapsedSec(row.started_at));
    db.prepare(
      `UPDATE customer_mystery_level_states
       SET runtime_state_json = ?,
           status = 'Completed',
           completed_summary = ?,
           feedback_note = ?,
           completed_at = COALESCE(completed_at, datetime('now')),
           completion_duration_sec = COALESCE(completion_duration_sec, ?),
           updated_at = datetime('now')
       WHERE id = ? AND status != 'Completed'`
    ).run(
      JSON.stringify(nextEvalRuntime),
      evaluation.summary,
      evaluation.feedback,
      dur,
      Number(row.id)
    );
    return { passed: true, mechanismUnlocked: true, feedback: evaluation.feedback };
  }

  if (evaluation.mechanismUnlocked) {
    db.prepare(
      `UPDATE customer_mystery_level_states
       SET runtime_state_json = ?,
           feedback_note = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(JSON.stringify(nextEvalRuntime), evaluation.feedback, Number(row.id));
    return { passed: false, mechanismUnlocked: true, feedback: evaluation.feedback };
  }

  const nextAttempts = Number(row.attempts_used || 0) + 1;
  db.prepare(
    `UPDATE customer_mystery_level_states
     SET runtime_state_json = ?,
         attempts_used = ?,
         feedback_note = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(JSON.stringify(nextEvalRuntime), nextAttempts, evaluation.feedback, Number(row.id));

  return { passed: false, mechanismUnlocked: false, feedback: evaluation.feedback };
}

export function resetMysterySlot(params: {
  sessionKey: string;
  targetType: 'product' | 'tailor_design';
  targetId: number;
  slotIndex: number;
  userId?: number | null;
}): { ok: boolean; error?: string; statusCode?: number } {
  const access = verifySequentialSlotAccess(params);
  if (!access.ok) return access;

  const row = db
    .prepare(
      `SELECT * FROM customer_mystery_level_states
       WHERE session_key = ? AND target_type = ? AND target_id = ? AND slot_index = ?`
    )
    .get(access.sessionKey, params.targetType, params.targetId, params.slotIndex) as Record<string, unknown> | undefined;
  if (!row || String(row.status) === 'Completed') return { ok: true };

  const gameId = Number(row.game_id);
  const levelNumber = Number(row.level_number);
  const overrideHints = getGameOverrideHints(gameId, levelNumber);
  const fresh = generateMysteryLevel(gameId, levelNumber, overrideHints);
  const prevRt = JSON.parse(String(row.runtime_state_json || '{}')) as Record<string, unknown>;
  const preservedHints = Array.isArray(prevRt.hintsRevealed) ? prevRt.hintsRevealed : [];

  const nextRt = {
    ...fresh.runtimeState,
    hintsUsed: preservedHints.length,
    hintsRevealed: preservedHints,
  };

  db.prepare(
    `UPDATE customer_mystery_level_states
     SET runtime_state_json = ?,
         attempts_used = 0,
         feedback_note = 'Board reset cleanly.',
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(JSON.stringify(nextRt), Number(row.id));
  return { ok: true };
}

export function completeUniqueMysteryStage(params: {
  sessionKey: string;
  targetType: 'product' | 'tailor_design';
  targetId: number;
  slotIndex: number;
  payload: Record<string, unknown>;
  userId?: number | null;
}): {
  passed: boolean;
  feedback: string;
  error?: string;
  statusCode?: number;
} {
  const startRes = startMysterySlot({
    sessionKey: params.sessionKey,
    targetType: params.targetType,
    targetId: params.targetId,
    slotIndex: params.slotIndex,
    userId: params.userId,
  });
  if (!startRes.ok) {
    return {
      passed: false,
      feedback: startRes.error || SEQUENTIAL_LOCK_MESSAGE,
      error: startRes.error || SEQUENTIAL_LOCK_MESSAGE,
      statusCode: startRes.statusCode || 403,
    };
  }
  const canonicalKey = startRes.sessionKey;

  const row = db
    .prepare(
      `SELECT * FROM customer_mystery_level_states
       WHERE session_key = ? AND target_type = ? AND target_id = ? AND slot_index = ?`
    )
    .get(canonicalKey, params.targetType, params.targetId, params.slotIndex) as Record<string, unknown> | undefined;

  if (!row) {
    return { passed: false, feedback: 'Level slot not found.', error: 'Level slot not found.', statusCode: 404 };
  }

  if (String(row.status) === 'Completed') {
    return { passed: true, feedback: String(row.completed_summary || 'Level already completed.') };
  }

  const gameId = Number(row.game_id);
  const levelNumber = Number(row.level_number);
  const verified = verifyUniqueStageCompletionPayload({
    gameId,
    slotIndex: params.slotIndex,
    levelNumber,
    payload: params.payload,
  });

  if (!verified.ok) {
    const nextAttempts = Number(row.attempts_used || 0) + 1;
    db.prepare(
      `UPDATE customer_mystery_level_states
       SET attempts_used = ?,
           feedback_note = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextAttempts, verified.error || 'Verification failed.', Number(row.id));
    return {
      passed: false,
      feedback: verified.error || 'Please finish the level challenge to unlock it.',
      error: verified.error || 'Please finish the level challenge to unlock it.',
      statusCode: 400,
    };
  }

  const prevRt = (() => {
    try {
      return JSON.parse(String(row.runtime_state_json || '{}')) as Record<string, unknown>;
    } catch {
      return {};
    }
  })();
  const nextRt = {
    ...prevRt,
    mechanismSolved: true,
    uniqueStageEngine: String(params.payload.engine || ''),
    uniqueStageCompletedAt: new Date().toISOString(),
  };
  const dur = Math.max(1, elapsedSec(row.started_at));

  db.prepare(
    `UPDATE customer_mystery_level_states
     SET runtime_state_json = ?,
         status = 'Completed',
         completed_summary = ?,
         feedback_note = ?,
         completed_at = COALESCE(completed_at, datetime('now')),
         completion_duration_sec = COALESCE(completion_duration_sec, ?),
         updated_at = datetime('now')
     WHERE id = ? AND status != 'Completed'`
  ).run(JSON.stringify(nextRt), verified.summary, verified.summary, dur, Number(row.id));

  upsertAutoMysteryJournalEntry({
    sessionKey: canonicalKey,
    userId: params.userId ?? null,
    gameId,
    levelNumber,
    entryType: 'auto_clue',
    title: `Stage ${params.slotIndex}/5 Cleared`,
    content: verified.summary,
  });

  // Automatically unlock special price once all 5 slots are Completed
  const completedCountRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM customer_mystery_level_states
       WHERE session_key = ? AND target_type = ? AND target_id = ? AND status = 'Completed'`
    )
    .get(canonicalKey, params.targetType, params.targetId) as { cnt: number };

  if (Number(completedCountRow.cnt) >= 5) {
    db.prepare(
      `UPDATE customer_mystery_assignments
       SET unlocked_special_price = 1,
           unlocked_at = COALESCE(unlocked_at, datetime('now')),
           updated_at = datetime('now')
       WHERE session_key = ? AND target_type = ? AND target_id = ?`
    ).run(canonicalKey, params.targetType, params.targetId);
  }

  return { passed: true, feedback: verified.summary };
}

// ==================== ADMIN MYSTERY GAME MANAGEMENT ====================

export function listAdminMysteryGames(): AdminMysteryGameRecord[] {
  const gameRows = db.prepare(`SELECT * FROM mystery_games ORDER BY id ASC`).all() as Array<Record<string, unknown>>;

  const overrideCounts = db
    .prepare(
      `SELECT game_id, COUNT(*) AS disabled_cnt
       FROM mystery_game_level_overrides WHERE is_active = 0 GROUP BY game_id`
    )
    .all() as Array<{ game_id: number; disabled_cnt: number }>;
  const disabledByGame = new Map(overrideCounts.map((r) => [Number(r.game_id), Number(r.disabled_cnt)]));

  const statRows = db
    .prepare(
      `SELECT game_id,
              COUNT(*) AS total_assigned,
              SUM(CASE WHEN started_at IS NOT NULL OR status != 'Not Started' THEN 1 ELSE 0 END) AS started_cnt,
              SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_cnt,
              COALESCE(SUM(hints_used), 0) AS hints_cnt
       FROM customer_mystery_level_states
       GROUP BY game_id`
    )
    .all() as Array<{
    game_id: number;
    total_assigned: number;
    started_cnt: number;
    completed_cnt: number;
    hints_cnt: number;
  }>;
  const statsMap = new Map(statRows.map((s) => [Number(s.game_id), s]));

  return gameRows.map((g) => {
    const id = Number(g.id);
    const catalogMeta = MYSTERY_GAME_MAP.get(id) || MYSTERY_GAMES_CATALOG[0];
    const disabled = disabledByGame.get(id) || 0;
    const st = statsMap.get(id);
    const started = Number(st?.started_cnt || 0);
    const completed = Number(st?.completed_cnt || 0);
    return {
      id,
      slug: String(g.slug),
      title: String(g.title),
      category: String(g.category),
      mechanic: String(g.mechanic) as MysteryMechanicFamily,
      variantKey: String(g.variant_key),
      biome: catalogMeta.biome,
      tagline: String(g.tagline || ''),
      rulesSummary: String(g.rules_summary || ''),
      isActive: Boolean(g.is_active),
      totalLevels: 50,
      activeLevelsCount: Math.max(0, 50 - disabled),
      totalStarted: started,
      totalCompleted: completed,
      totalHintsUsed: Number(st?.hints_cnt || 0),
      completionRate: started > 0 ? Math.round((completed / started) * 100) : 0,
      updatedAt: String(g.updated_at || ''),
    };
  });
}

export function getAdminMysteryGameLevels(gameId: number): AdminMysteryLevelPreview[] {
  const overrideRows = db
    .prepare(`SELECT * FROM mystery_game_level_overrides WHERE game_id = ?`)
    .all(gameId) as Array<{
    level_number: number;
    is_active: number;
    custom_hints_json: string;
  }>;
  const overrideMap = new Map(overrideRows.map((r) => [Number(r.level_number), r]));

  const levels: AdminMysteryLevelPreview[] = [];
  for (let lvl = 1; lvl <= 50; lvl++) {
    const ov = overrideMap.get(lvl);
    let customHints: string[] | null = null;
    let hasCustomHints = false;
    if (ov?.custom_hints_json) {
      try {
        const parsed = JSON.parse(String(ov.custom_hints_json));
        if (Array.isArray(parsed) && parsed.some((h) => String(h || '').trim().length > 0)) {
          customHints = parsed.map((h) => String(h || '').trim());
          hasCustomHints = true;
        }
      } catch {
        customHints = null;
      }
    }

    const generated = generateMysteryLevel(gameId, lvl, customHints);

    levels.push({
      gameId,
      levelNumber: lvl,
      difficultyTier: getLevelDifficultyTier(lvl) as MysteryDifficultyTier,
      isActive: ov ? Boolean(ov.is_active) : true,
      hasCustomHints,
      promptTitle: generated.publicState.promptTitle,
      promptText: generated.publicState.promptText,
      missionSummary: generated.missionSummary,
      hints: generated.hints,
      solutionSummary: generated.solutionSummary,
      publicConfig: generated.publicState,
    });
  }
  return levels;
}

export function updateAdminMysteryGame(
  gameId: number,
  input: { title?: string; tagline?: string; rulesSummary?: string; isActive?: boolean }
): AdminMysteryGameRecord | null {
  const existing = db.prepare(`SELECT * FROM mystery_games WHERE id = ?`).get(gameId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return null;

  db.prepare(
    `UPDATE mystery_games
     SET title = ?, tagline = ?, rules_summary = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    input.title !== undefined ? String(input.title).trim() || String(existing.title) : String(existing.title),
    input.tagline !== undefined ? String(input.tagline).trim() : String(existing.tagline),
    input.rulesSummary !== undefined ? String(input.rulesSummary).trim() : String(existing.rules_summary),
    input.isActive !== undefined ? (input.isActive ? 1 : 0) : Number(existing.is_active),
    gameId
  );

  return listAdminMysteryGames().find((g) => g.id === gameId) || null;
}

export function updateAdminMysteryLevelOverride(params: {
  gameId: number;
  levelNumber: number;
  isActive?: boolean;
  hints?: string[];
}): AdminMysteryLevelPreview | null {
  if (params.levelNumber < 1 || params.levelNumber > 50) return null;
  const existing = db
    .prepare(`SELECT * FROM mystery_game_level_overrides WHERE game_id = ? AND level_number = ?`)
    .get(params.gameId, params.levelNumber) as Record<string, unknown> | undefined;

  const nextActive =
    params.isActive !== undefined ? (params.isActive ? 1 : 0) : existing ? Number(existing.is_active) : 1;
  const nextHintsJson = Array.isArray(params.hints)
    ? JSON.stringify(params.hints.slice(0, 3).map((h) => String(h || '').trim()))
    : existing
      ? String(existing.custom_hints_json || '[]')
      : '[]';

  db.prepare(
    `INSERT INTO mystery_game_level_overrides (game_id, level_number, is_active, custom_hints_json, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(game_id, level_number) DO UPDATE SET
       is_active = excluded.is_active,
       custom_hints_json = excluded.custom_hints_json,
       updated_at = datetime('now')`
  ).run(params.gameId, params.levelNumber, nextActive, nextHintsJson);

  return getAdminMysteryGameLevels(params.gameId).find((l) => l.levelNumber === params.levelNumber) || null;
}

export function listAdminMysteryAssignments(): AdminMysteryAssignmentRecord[] {
  const rows = db
    .prepare(
      `SELECT cma.*,
              u.name AS customer_name, u.email AS customer_email,
              p.name AS product_name,
              td.title AS tailor_design_title
       FROM customer_mystery_assignments cma
       LEFT JOIN users u ON u.id = cma.user_id
       LEFT JOIN products p ON cma.target_type = 'product' AND p.id = cma.target_id
       LEFT JOIN tailor_designs td ON cma.target_type = 'tailor_design' AND td.id = cma.target_id
       ORDER BY cma.updated_at DESC
       LIMIT 100`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => {
    const sessKey = String(r.session_key);
    const targetType = String(r.target_type || 'product') as 'product' | 'tailor_design';
    const targetId = Number(r.target_id);
    const levelRows = db
      .prepare(
        `SELECT ls.*, mg.title AS game_title
         FROM customer_mystery_level_states ls
         LEFT JOIN mystery_games mg ON mg.id = ls.game_id
         WHERE ls.session_key = ? AND ls.target_type = ? AND ls.target_id = ?
         ORDER BY ls.slot_index ASC`
      )
      .all(sessKey, targetType, targetId) as Array<Record<string, unknown>>;

    const slots = levelRows.map((lr) => ({
      slotIndex: Number(lr.slot_index),
      gameId: Number(lr.game_id),
      gameTitle: String(lr.game_title || `Mystery Game #${lr.game_id}`),
      levelNumber: Number(lr.level_number),
      difficultyTier: getLevelDifficultyTier(Number(lr.level_number)),
      status: String(lr.status || 'Not Started') as MysteryLevelStatus,
      hintsUsed: Number(lr.hints_used || 0),
    }));

    return {
      id: Number(r.id),
      sessionKey: sessKey,
      targetType,
      targetId,
      targetName:
        targetType === 'tailor_design'
          ? String(r.tailor_design_title || `Tailor Design #${targetId}`)
          : String(r.product_name || `Product #${targetId}`),
      userId: r.user_id ? Number(r.user_id) : null,
      customerName: String(r.customer_name || 'Guest Visitor'),
      customerEmail: String(r.customer_email || 'Guest Session'),
      unlockedSpecialPrice: Boolean(r.unlocked_special_price),
      unlockedAt: r.unlocked_at ? String(r.unlocked_at) : null,
      completedCount: slots.filter((s) => s.status === 'Completed').length,
      totalSlots: slots.length,
      totalHintsUsed: slots.reduce((sum, s) => sum + s.hintsUsed, 0),
      assignedGameId: slots[0]?.gameId || 1,
      assignedGameTitle: slots[0]?.gameTitle || 'Mystery Game',
      slots,
      updatedAt: String(r.updated_at || ''),
    };
  });
}

export function reshuffleAdminMysteryAssignment(assignmentId: number): {
  ok: boolean;
  error?: string;
} {
  const row = db.prepare(`SELECT * FROM customer_mystery_assignments WHERE id = ?`).get(assignmentId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return { ok: false, error: 'Assignment not found.' };
  if (Boolean(row.unlocked_special_price)) {
    return { ok: false, error: 'Cannot reshuffle an assignment that has already unlocked the special price.' };
  }

  const sessKey = String(row.session_key);
  const targetType = String(row.target_type || 'product') as 'product' | 'tailor_design';
  const targetId = Number(row.target_id);
  const userId = row.user_id ? Number(row.user_id) : null;

  const { activeGameIds, disabledLevelsByGame } = getActiveMysteryPool();
  const nextSlots = selectFiveShuffledMysteryLevels({
    activeGameIds,
    levelOverridesByGame: disabledLevelsByGame,
  });

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(
      `DELETE FROM customer_mystery_level_states
       WHERE session_key = ? AND target_type = ? AND target_id = ?`
    ).run(sessKey, targetType, targetId);

    db.prepare(
      `UPDATE customer_mystery_assignments
       SET slots_json = ?, unlocked_special_price = 0, unlocked_at = NULL, updated_at = datetime('now')
       WHERE id = ?`
    ).run(JSON.stringify(nextSlots), assignmentId);

    for (const s of nextSlots) {
      const overrideHints = getGameOverrideHints(s.gameId, s.levelNumber);
      const gen = generateMysteryLevel(s.gameId, s.levelNumber, overrideHints);
      db.prepare(
        `INSERT INTO customer_mystery_level_states (
          session_key, target_type, target_id, slot_index, game_id, level_number, user_id,
          public_state_json, solution_json, runtime_state_json, hints_used, attempts_used, max_attempts, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'Not Started')`
      ).run(
        sessKey,
        targetType,
        targetId,
        s.slotIndex,
        s.gameId,
        s.levelNumber,
        userId,
        JSON.stringify(gen.publicState),
        JSON.stringify(gen.solution),
        JSON.stringify(gen.runtimeState),
        gen.publicState.maxAttempts
      );
    }
    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      /* ignore */
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to reshuffle.' };
  }
  return { ok: true };
}

export function computeMysteryAnalytics() {
  const assignAgg = db
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN unlocked_special_price = 1 THEN 1 ELSE 0 END) AS unlocked
       FROM customer_mystery_assignments`
    )
    .get() as { total: number; unlocked: number | null };

  const games = listAdminMysteryGames();
  const totalAssignments = Number(assignAgg?.total || 0);
  const unlockedAssignments = Number(assignAgg?.unlocked || 0);
  const totalLevelStarts = games.reduce((s, g) => s + g.totalStarted, 0);
  const totalLevelCompletions = games.reduce((s, g) => s + g.totalCompleted, 0);
  const totalHintsUsed = games.reduce((s, g) => s + g.totalHintsUsed, 0);

  return {
    totalAssignments,
    unlockedAssignments,
    unlockRate: totalAssignments > 0 ? Math.round((unlockedAssignments / totalAssignments) * 100) : 0,
    totalLevelStarts,
    totalLevelCompletions,
    totalHintsUsed,
    averageHintsPerLevel:
      totalLevelStarts > 0 ? Number((totalHintsUsed / totalLevelStarts).toFixed(2)) : 0,
    games,
  };
}

// ==================== UNIQUE GAMES HINT, TUTORIAL & DIFFICULTY SETTINGS ====================

import {
  DEFAULT_UNIQUE_GAME_SETTINGS,
  getSettingsOverrideKey,
  sanitizeUniqueGameSettings,
  UNIQUE_DIFFICULTY_OPTIONS,
  type UniqueDifficultyLabel,
  type UniqueGameGlobalSettings,
  type UniqueGameSettingsBundle,
  type UniqueLevelSettingsOverride,
} from '../shared/uniqueGames/hints.ts';

const UNIQUE_GAME_SETTINGS_KEY = 'zenze_unique_games_settings_v1';

export function getUniqueGameSettingsBundle(): UniqueGameSettingsBundle {
  try {
    const row = db
      .prepare(`SELECT value_json FROM admin_settings WHERE key = ?`)
      .get(UNIQUE_GAME_SETTINGS_KEY) as { value_json?: string } | undefined;
    if (!row?.value_json) {
      return {
        global: { ...DEFAULT_UNIQUE_GAME_SETTINGS.global },
        overrides: {},
      };
    }
    return sanitizeUniqueGameSettings(JSON.parse(row.value_json));
  } catch {
    return {
      global: { ...DEFAULT_UNIQUE_GAME_SETTINGS.global },
      overrides: {},
    };
  }
}

function saveUniqueGameSettingsBundle(bundle: UniqueGameSettingsBundle): UniqueGameSettingsBundle {
  const clean = sanitizeUniqueGameSettings(bundle);
  db.prepare(
    `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at)
     VALUES (?, ?, datetime('now'))`
  ).run(UNIQUE_GAME_SETTINGS_KEY, JSON.stringify(clean));
  return clean;
}

export function updateUniqueGameGlobalSettings(
  patch: Partial<UniqueGameGlobalSettings>
): UniqueGameSettingsBundle {
  const current = getUniqueGameSettingsBundle();
  const nextHintsPerLevel =
    patch.hintsPerLevel === 1 || patch.hintsPerLevel === 2 || patch.hintsPerLevel === 3
      ? patch.hintsPerLevel
      : current.global.hintsPerLevel;
  const nextGlobal: UniqueGameGlobalSettings = {
    hintsEnabled:
      typeof patch.hintsEnabled === 'boolean' ? patch.hintsEnabled : current.global.hintsEnabled,
    tutorialEnabled:
      typeof patch.tutorialEnabled === 'boolean'
        ? patch.tutorialEnabled
        : current.global.tutorialEnabled,
    hintsPerLevel: nextHintsPerLevel,
    hintAffectsReward:
      typeof patch.hintAffectsReward === 'boolean'
        ? patch.hintAffectsReward
        : current.global.hintAffectsReward,
  };
  return saveUniqueGameSettingsBundle({
    global: nextGlobal,
    overrides: current.overrides,
  });
}

export function updateUniqueGameLevelSettings(params: {
  gameId: number;
  level: number;
  hintsEnabled?: boolean;
  difficultyLabel?: string;
  hints?: string[];
}): UniqueGameSettingsBundle {
  const current = getUniqueGameSettingsBundle();
  const key = getSettingsOverrideKey(params.gameId, params.level);
  const existing = current.overrides[key] || {};
  const nextEntry: UniqueLevelSettingsOverride = { ...existing };

  if (typeof params.hintsEnabled === 'boolean') {
    nextEntry.hintsEnabled = params.hintsEnabled;
  }
  if (
    typeof params.difficultyLabel === 'string' &&
    (UNIQUE_DIFFICULTY_OPTIONS as string[]).includes(params.difficultyLabel)
  ) {
    nextEntry.difficultyLabel = params.difficultyLabel as UniqueDifficultyLabel;
  }
  if (Array.isArray(params.hints)) {
    nextEntry.hints = [
      String(params.hints[0] ?? '').trim().slice(0, 500),
      String(params.hints[1] ?? '').trim().slice(0, 500),
      String(params.hints[2] ?? '').trim().slice(0, 600),
    ];
  }

  return saveUniqueGameSettingsBundle({
    global: current.global,
    overrides: {
      ...current.overrides,
      [key]: nextEntry,
    },
  });
}

export function resetUniqueGameLevelSettings(
  gameId: number,
  level: number
): UniqueGameSettingsBundle {
  const current = getUniqueGameSettingsBundle();
  const key = getSettingsOverrideKey(gameId, level);
  const nextOverrides = { ...current.overrides };
  delete nextOverrides[key];
  return saveUniqueGameSettingsBundle({
    global: current.global,
    overrides: nextOverrides,
  });
}

