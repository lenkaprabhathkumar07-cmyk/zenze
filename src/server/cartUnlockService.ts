import crypto from 'node:crypto';
import { db } from './db.ts';
import { calculateCustomerPriceBreakdown } from './pricing.ts';
import { buildCustomerMysterySessionResponse } from './mysteryService.ts';
import { listPublishedGameRows, pickFairRandomPublishedGameRow } from './gameLibraryService.ts';
import { verifySurvivalSprintRunCompletedServerSide } from './survivalSprintService.ts';
import type { CartAssignedGameOption, GameEngineKey } from '../shared/gameLibrary.ts';
import {
  CART_UNLOCK_DEFAULT_MIN_GUARANTEED_REWARD,
  CART_UNLOCK_DURATION_SECONDS,
  CART_UNLOCK_LEVEL_COUNT,
  CART_UNLOCK_MAX_REVIVES_PER_SESSION,
  CART_UNLOCK_MYSTERY_KEY_PREFIX,
  CART_UNLOCK_NO_CHANCES_MESSAGE,
  CART_UNLOCK_OFFER_TTL_HOURS,
  resolveTimeBand,
  type AdminCartUnlockOverview,
  type CartUnlockCombinedTierTotals,
  type CartUnlockDailyGameAssignment,
  type CartUnlockEligibleDressPreview,
  type CartUnlockRewardItem,
  type CartUnlockRunStatus,
  type CartUnlockRunSummary,
  type CartUnlockSavedGameState,
  type CartUnlockSettings,
  type CartUnlockSnapshotItem,
  type CartUnlockStatusResponse,
} from '../shared/cartUnlock.ts';
import type { CustomerMysterySession, ProductType } from '../shared/types.ts';
import {
  calculateDinoCartReward,
  calculateDinoDiscountForProduct,
  DINO_DEFAULT_CART_3PLUS_1500,
  DINO_DEFAULT_CART_3PLUS_2500,
  DINO_DEFAULT_CART_3PLUS_700,
  DINO_DEFAULT_DISCOUNT_1500,
  DINO_DEFAULT_DISCOUNT_2500,
  DINO_DEFAULT_DISCOUNT_700,
  getHighestDinoMilestone,
  isPlausibleDinoRun,
  type DinoCart3PlusConfig,
  type DinoEligibleDressUnit,
  type DinoRewardConfig,
  type DinoRewardSummary,
} from '../shared/dinoRunner.ts';

const SETTINGS_KEY = 'zenze_cart_unlock_settings';

function normalizeMinGuaranteed(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return CART_UNLOCK_DEFAULT_MIN_GUARANTEED_REWARD;
  return Math.min(5000, Math.round(num));
}

function normalizeMaxCap(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.min(50000, Math.round(num));
}

function normalizeCart3PlusAmount(raw: unknown, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.min(50000, Math.round(num));
}

export function getCartUnlockSettings(): CartUnlockSettings {
  const defaults: CartUnlockSettings = {
    offerValidityHours: CART_UNLOCK_OFFER_TTL_HOURS,
    applyDiscountToDelivery: false,
    minGuaranteedRewardAfter7m: CART_UNLOCK_DEFAULT_MIN_GUARANTEED_REWARD,
    maxRewardCap: null,
    dinoCart3Plus700: DINO_DEFAULT_CART_3PLUS_700,
    dinoCart3Plus1500: DINO_DEFAULT_CART_3PLUS_1500,
    dinoCart3Plus2500: DINO_DEFAULT_CART_3PLUS_2500,
  };
  try {
    const row = db
      .prepare(`SELECT value_json FROM admin_settings WHERE key = ?`)
      .get(SETTINGS_KEY) as { value_json: string } | undefined;
    if (!row) return defaults;
    const parsed = JSON.parse(row.value_json) as Partial<CartUnlockSettings>;
    const validity = Number(parsed.offerValidityHours);
    return {
      offerValidityHours:
        Number.isFinite(validity) && validity >= 1 && validity <= 720
          ? Math.round(validity)
          : CART_UNLOCK_OFFER_TTL_HOURS,
      applyDiscountToDelivery: Boolean(parsed.applyDiscountToDelivery),
      minGuaranteedRewardAfter7m:
        parsed.minGuaranteedRewardAfter7m !== undefined
          ? normalizeMinGuaranteed(parsed.minGuaranteedRewardAfter7m)
          : CART_UNLOCK_DEFAULT_MIN_GUARANTEED_REWARD,
      maxRewardCap:
        parsed.maxRewardCap !== undefined ? normalizeMaxCap(parsed.maxRewardCap) : null,
      dinoCart3Plus700:
        parsed.dinoCart3Plus700 !== undefined
          ? normalizeCart3PlusAmount(parsed.dinoCart3Plus700, DINO_DEFAULT_CART_3PLUS_700)
          : DINO_DEFAULT_CART_3PLUS_700,
      dinoCart3Plus1500:
        parsed.dinoCart3Plus1500 !== undefined
          ? normalizeCart3PlusAmount(parsed.dinoCart3Plus1500, DINO_DEFAULT_CART_3PLUS_1500)
          : DINO_DEFAULT_CART_3PLUS_1500,
      dinoCart3Plus2500:
        parsed.dinoCart3Plus2500 !== undefined
          ? normalizeCart3PlusAmount(parsed.dinoCart3Plus2500, DINO_DEFAULT_CART_3PLUS_2500)
          : DINO_DEFAULT_CART_3PLUS_2500,
    };
  } catch {
    return defaults;
  }
}

export function saveCartUnlockSettings(input: Partial<CartUnlockSettings>): CartUnlockSettings {
  const current = getCartUnlockSettings();
  const nextValidityRaw =
    input.offerValidityHours !== undefined ? Number(input.offerValidityHours) : current.offerValidityHours;
  const offerValidityHours =
    Number.isFinite(nextValidityRaw) && nextValidityRaw >= 1 && nextValidityRaw <= 720
      ? Math.round(nextValidityRaw)
      : current.offerValidityHours;
  const applyDiscountToDelivery =
    input.applyDiscountToDelivery !== undefined
      ? Boolean(input.applyDiscountToDelivery)
      : current.applyDiscountToDelivery;
  const minGuaranteedRewardAfter7m =
    input.minGuaranteedRewardAfter7m !== undefined
      ? normalizeMinGuaranteed(input.minGuaranteedRewardAfter7m)
      : current.minGuaranteedRewardAfter7m;
  const maxRewardCap =
    input.maxRewardCap !== undefined
      ? normalizeMaxCap(input.maxRewardCap)
      : current.maxRewardCap;
  const dinoCart3Plus700 =
    input.dinoCart3Plus700 !== undefined
      ? normalizeCart3PlusAmount(input.dinoCart3Plus700, current.dinoCart3Plus700)
      : current.dinoCart3Plus700;
  const dinoCart3Plus1500 =
    input.dinoCart3Plus1500 !== undefined
      ? normalizeCart3PlusAmount(input.dinoCart3Plus1500, current.dinoCart3Plus1500)
      : current.dinoCart3Plus1500;
  const dinoCart3Plus2500 =
    input.dinoCart3Plus2500 !== undefined
      ? normalizeCart3PlusAmount(input.dinoCart3Plus2500, current.dinoCart3Plus2500)
      : current.dinoCart3Plus2500;

  const next: CartUnlockSettings = {
    offerValidityHours,
    applyDiscountToDelivery,
    minGuaranteedRewardAfter7m,
    maxRewardCap,
    dinoCart3Plus700,
    dinoCart3Plus1500,
    dinoCart3Plus2500,
  };
  db.prepare(
    `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`
  ).run(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

export function getKolkataDayKey(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value || String(date.getUTCFullYear());
    const m = parts.find((p) => p.type === 'month')?.value || String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = parts.find((p) => p.type === 'day')?.value || String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function parseIsoMs(raw: unknown): number {
  const s = String(raw || '').trim();
  if (!s) return 0;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : 0;
}

function normalizeProductIds(input: unknown): number[] {
  if (!Array.isArray(input)) {
    if (typeof input === 'string' && input.trim()) {
      return Array.from(
        new Set(
          input
            .split(',')
            .map((v) => Number(v.trim()))
            .filter((n) => Number.isInteger(n) && n > 0)
        )
      );
    }
    return [];
  }
  return Array.from(
    new Set(
      input
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  );
}

function normalizeCartSnapshot(input: unknown, fallbackProductIds?: unknown): CartUnlockSnapshotItem[] {
  if (Array.isArray(input) && input.length > 0) {
    const clean: CartUnlockSnapshotItem[] = [];
    for (const raw of input) {
      if (!raw || typeof raw !== 'object') continue;
      const obj = raw as Record<string, unknown>;
      const productId = Number(obj.productId);
      if (!Number.isInteger(productId) || productId <= 0) continue;
      const quantity = Math.max(1, Math.min(50, Math.floor(Number(obj.quantity) || 1)));
      const variantId = obj.variantId != null && Number.isInteger(Number(obj.variantId)) ? Number(obj.variantId) : null;
      clean.push({
        productId,
        variantId,
        sizeCode: String(obj.sizeCode || '').trim(),
        colorName: String(obj.colorName || '').trim(),
        quantity,
      });
    }
    if (clean.length > 0) return clean;
  }
  return normalizeProductIds(fallbackProductIds).map((productId) => ({
    productId,
    quantity: 1,
  }));
}

function aggregateQtyByProduct(snapshot: CartUnlockSnapshotItem[]): Map<number, number> {
  const map = new Map<number, number>();
  for (const item of snapshot) {
    map.set(item.productId, (map.get(item.productId) || 0) + Math.max(1, item.quantity));
  }
  return map;
}

let isExpiringCartUnlockRecords = false;

export function expireStaleCartUnlockRecords(now: Date = new Date()): void {
  if (isExpiringCartUnlockRecords) return;
  isExpiringCartUnlockRecords = true;
  try {
    const nowIso = now.toISOString();
    // Expire old rewards first so newly awarded timeout checks see accurate active unit counts
    db.prepare(
      `UPDATE zenze_cart_unlock_rewards
       SET status = 'expired'
       WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?`
    ).run(nowIso);

    // Retire any legacy paused runs so no old session can ever be resumed or recovered.
    // The row stays preserved in history with launch_state='confirmed' so the daily attempt remains consumed.
    db.prepare(
      `UPDATE zenze_cart_unlock_runs
       SET status = 'abandoned',
           is_paused = 0,
           paused_at = NULL,
           paused_remaining_sec = NULL,
           completed_at = COALESCE(completed_at, ?),
           discount_tier = CASE WHEN discount_tier = '' OR discount_tier IS NULL THEN 'EXITED' ELSE discount_tier END,
           updated_at = datetime('now')
       WHERE status = 'active'
         AND COALESCE(launch_state, 'confirmed') = 'confirmed'
         AND COALESCE(is_paused, 0) = 1`
    ).run(nowIso);

    const expiredRuns = db
      .prepare(
        `SELECT * FROM zenze_cart_unlock_runs
         WHERE status = 'active'
           AND COALESCE(launch_state, 'confirmed') = 'confirmed'
           AND expires_at <= ?`
      )
      .all(nowIso) as Array<Record<string, unknown>>;

    for (const runRow of expiredRuns) {
      // Award guaranteed minimum (default ₹50) or higher Admin-configured after-5m reward on genuine timer expiry
      const awardedCount = applyAfter7mRewardsIfConfigured(runRow, now);
      const tierLabel = awardedCount > 0 ? 'Guaranteed Reward (5:00 Complete)' : 'After 5:00 / Incomplete';
      const durSec = Math.max(1, Number(runRow.duration_limit_sec || CART_UNLOCK_DURATION_SECONDS));
      db.prepare(
        `UPDATE zenze_cart_unlock_runs
         SET status = 'expired',
             is_paused = 0,
             paused_at = NULL,
             paused_remaining_sec = NULL,
             completed_at = COALESCE(completed_at, ?),
             completion_duration_sec = COALESCE(completion_duration_sec, ?),
             discount_tier = ?,
             updated_at = datetime('now')
         WHERE id = ? AND status = 'active' AND COALESCE(launch_state, 'confirmed') = 'confirmed'`
      ).run(nowIso, durSec, tierLabel, Number(runRow.id));
    }

    // Auto-fail stale unconfirmed 'launching' rows older than 60s and RELEASE their reserved game chance
    const staleLaunchCutoffIso = new Date(now.getTime() - 60_000).toISOString();
    const staleLaunches = db
      .prepare(
        `SELECT id, run_token FROM zenze_cart_unlock_runs
         WHERE launch_state = 'launching' AND started_at <= ?`
      )
      .all(staleLaunchCutoffIso) as Array<{ id: number; run_token: string }>;
    for (const st of staleLaunches) {
      const staleId = Number(st.id);
      releaseUnconsumedChanceForRun(staleId);
      db.prepare(
        `UPDATE zenze_cart_unlock_runs
         SET status = 'abandoned',
             launch_state = 'failed',
             chance_id = NULL,
             discount_tier = CASE WHEN discount_tier = '' OR discount_tier IS NULL THEN 'LAUNCH_FAILED' ELSE discount_tier END,
             is_paused = 0,
             updated_at = datetime('now')
         WHERE id = ? AND launch_state = 'launching'`
      ).run(staleId);
      try {
        db.prepare(`DELETE FROM survival_sprint_attempts WHERE run_token = ? AND status = 'started'`).run(
          String(st.run_token)
        );
      } catch {
        // ignore if table not initialized yet
      }
    }
  } finally {
    isExpiringCartUnlockRecords = false;
  }
}

export function bindGuestCartUnlockRecordsToUser(sessionKey: string | undefined, userId: number): void {
  const cleanKey = String(sessionKey || '').trim();
  if (!cleanKey || !Number.isFinite(userId) || userId <= 0) return;

  db.prepare(
    `UPDATE zenze_cart_unlock_runs
     SET user_id = ?, updated_at = datetime('now')
     WHERE session_key = ? AND user_id IS NULL`
  ).run(userId, cleanKey);

  db.prepare(
    `UPDATE zenze_cart_unlock_rewards
     SET user_id = ?
     WHERE session_key = ? AND user_id IS NULL`
  ).run(userId, cleanKey);

  // Claim any guest cart-addition game chances safely on login/signup (unique event_id prevents conflicts)
  try {
    db.prepare(
      `UPDATE zenze_dino_game_chances
       SET user_id = ?
       WHERE session_key = ? AND user_id IS NULL`
    ).run(userId, cleanKey);
  } catch {
    // ignore if table not yet migrated
  }

  // Merge guest daily game assignments into the authenticated user account without violating unique (user_id, assignment_date)
  const guestAssignments = db
    .prepare(`SELECT id, assignment_date FROM zenze_daily_game_assignments WHERE session_key = ? AND user_id IS NULL`)
    .all(cleanKey) as Array<{ id: number; assignment_date: string }>;
  for (const ga of guestAssignments) {
    const existingForUser = db
      .prepare(`SELECT id FROM zenze_daily_game_assignments WHERE user_id = ? AND assignment_date = ?`)
      .get(userId, ga.assignment_date) as { id: number } | undefined;
    if (existingForUser) {
      db.prepare(`DELETE FROM zenze_daily_game_assignments WHERE id = ?`).run(ga.id);
    } else {
      db.prepare(
        `UPDATE zenze_daily_game_assignments SET user_id = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(userId, ga.id);
    }
  }
}

export interface GameChanceBalances {
  availableChances: number;
  reservedChances: number;
  consumedChances: number;
  grantedChances: number;
}

export function getGameChanceBalances(userId: number | null, sessionKey: string): GameChanceBalances {
  const cleanKey = String(sessionKey || '').trim();
  if (!userId && !cleanKey) {
    return { availableChances: 0, reservedChances: 0, consumedChances: 0, grantedChances: 0 };
  }
  const row = userId
    ? (db
        .prepare(
          `SELECT
             SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS avail,
             SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) AS resv,
             SUM(CASE WHEN status = 'consumed' THEN 1 ELSE 0 END) AS cons,
             SUM(CASE WHEN status IN ('available', 'reserved', 'consumed') THEN 1 ELSE 0 END) AS granted
           FROM zenze_dino_game_chances
           WHERE user_id = ?`
        )
        .get(userId) as { avail?: number; resv?: number; cons?: number; granted?: number } | undefined)
    : (db
        .prepare(
          `SELECT
             SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS avail,
             SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) AS resv,
             SUM(CASE WHEN status = 'consumed' THEN 1 ELSE 0 END) AS cons,
             SUM(CASE WHEN status IN ('available', 'reserved', 'consumed') THEN 1 ELSE 0 END) AS granted
           FROM zenze_dino_game_chances
           WHERE session_key = ? AND user_id IS NULL`
        )
        .get(cleanKey) as { avail?: number; resv?: number; cons?: number; granted?: number } | undefined);

  return {
    availableChances: Number(row?.avail || 0),
    reservedChances: Number(row?.resv || 0),
    consumedChances: Number(row?.cons || 0),
    grantedChances: Number(row?.granted || 0),
  };
}

function releaseUnconsumedChanceForRun(runId: number): boolean {
  const info = db
    .prepare(
      `UPDATE zenze_dino_game_chances
       SET status = 'available', run_id = NULL
       WHERE run_id = ? AND status = 'reserved'`
    )
    .run(runId);
  return info.changes > 0;
}

function consumeChanceForRunAtomic(runId: number, nowIso: string): boolean {
  const chanceInfo = db
    .prepare(
      `UPDATE zenze_dino_game_chances
       SET status = 'consumed', consumed_at = COALESCE(consumed_at, ?)
       WHERE run_id = ? AND status = 'reserved'`
    )
    .run(nowIso, runId);
  const runInfo = db
    .prepare(
      `UPDATE zenze_cart_unlock_runs
       SET chance_consumed = 1, updated_at = datetime('now')
       WHERE id = ? AND COALESCE(chance_consumed, 0) = 0`
    )
    .run(runId);
  return chanceInfo.changes > 0 || runInfo.changes > 0;
}

export function grantCartGameChance(params: {
  eventId: string;
  userId?: number | null;
  sessionKey: string;
  productId: number;
  reason: 'cart_add' | 'qty_increase';
  deltaQty?: number;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  granted: number;
  duplicate: boolean;
  balances: GameChanceBalances;
} {
  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();
  if (!userId && !cleanKey) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Missing session key.',
      granted: 0,
      duplicate: false,
      balances: { availableChances: 0, reservedChances: 0, consumedChances: 0, grantedChances: 0 },
    };
  }
  if (userId && cleanKey) {
    bindGuestCartUnlockRecordsToUser(cleanKey, userId);
  }

  const rawEventId = String(params.eventId || '').trim();
  if (!rawEventId || rawEventId.length > 120 || !/^[a-zA-Z0-9_.:-]+$/.test(rawEventId)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Invalid event ID.',
      granted: 0,
      duplicate: false,
      balances: getGameChanceBalances(userId, cleanKey),
    };
  }

  const productId = Number(params.productId);
  if (!Number.isInteger(productId) || productId <= 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Invalid product ID.',
      granted: 0,
      duplicate: false,
      balances: getGameChanceBalances(userId, cleanKey),
    };
  }

  const reason = params.reason === 'qty_increase' ? 'qty_increase' : params.reason === 'cart_add' ? 'cart_add' : null;
  if (!reason) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Invalid chance reason.',
      granted: 0,
      duplicate: false,
      balances: getGameChanceBalances(userId, cleanKey),
    };
  }

  const deltaQty =
    params.deltaQty === undefined ? 1 : Math.floor(Number(params.deltaQty));
  if (!Number.isFinite(deltaQty) || deltaQty < 1 || deltaQty > 20) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Quantity increase must be between 1 and 20.',
      granted: 0,
      duplicate: false,
      balances: getGameChanceBalances(userId, cleanKey),
    };
  }

  const snap = getProductEligibilitySnapshot(productId, userId);
  if (!snap) {
    return {
      ok: true,
      granted: 0,
      duplicate: false,
      balances: getGameChanceBalances(userId, cleanKey),
    };
  }

  let granted = 0;
  let duplicate = false;
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const insertStmt = db.prepare(
      `INSERT OR IGNORE INTO zenze_dino_game_chances (
         event_id, user_id, session_key, product_id, reason, delta_qty, status, created_at
       ) VALUES (?, ?, ?, ?, ?, 1, 'available', ?)`
    );
    const countToInsert = reason === 'cart_add' ? 1 : deltaQty;
    for (let i = 0; i < countToInsert; i += 1) {
      const unitEventId = countToInsert === 1 ? rawEventId : `${rawEventId}:${i}`;
      const info = insertStmt.run(unitEventId, userId, cleanKey, productId, reason, nowIso);
      if (info.changes > 0) {
        granted += 1;
      } else {
        duplicate = true;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }

  return {
    ok: true,
    granted,
    duplicate: granted === 0 && duplicate,
    balances: getGameChanceBalances(userId, cleanKey),
  };
}

interface DailyGameAssignmentRow {
  id: number;
  user_id: number | null;
  session_key: string;
  assignment_date: string;
  game_id: number;
  game_title: string;
  game_engine_key: string;
  game_engine_ref: string;
  attempts_used: number;
}

function findDailyGameAssignment(
  userId: number | null,
  sessionKey: string,
  dayKey: string
): DailyGameAssignmentRow | undefined {
  if (userId) {
    return db
      .prepare(
        `SELECT id, user_id, session_key, assignment_date, game_id, game_title, game_engine_key, game_engine_ref, attempts_used
         FROM zenze_daily_game_assignments
         WHERE user_id = ? AND assignment_date = ?
         LIMIT 1`
      )
      .get(userId, dayKey) as DailyGameAssignmentRow | undefined;
  }
  if (!sessionKey) return undefined;
  return db
    .prepare(
      `SELECT id, user_id, session_key, assignment_date, game_id, game_title, game_engine_key, game_engine_ref, attempts_used
       FROM zenze_daily_game_assignments
       WHERE session_key = ? AND user_id IS NULL AND assignment_date = ?
       LIMIT 1`
    )
    .get(sessionKey, dayKey) as DailyGameAssignmentRow | undefined;
}

function findFirstConfirmedRunGameToday(
  userId: number | null,
  sessionKey: string,
  dayKey: string
): { selected_game_id: number; selected_game_title: string; selected_game_engine_key: string; selected_game_engine_ref: string } | undefined {
  if (userId) {
    return db
      .prepare(
        `SELECT selected_game_id, selected_game_title, selected_game_engine_key, selected_game_engine_ref
         FROM zenze_cart_unlock_runs
         WHERE user_id = ? AND day_key = ?
           AND COALESCE(launch_state, 'confirmed') = 'confirmed'
           AND selected_game_id IS NOT NULL
         ORDER BY id ASC LIMIT 1`
      )
      .get(userId, dayKey) as
      | { selected_game_id: number; selected_game_title: string; selected_game_engine_key: string; selected_game_engine_ref: string }
      | undefined;
  }
  if (!sessionKey) return undefined;
  return db
    .prepare(
      `SELECT selected_game_id, selected_game_title, selected_game_engine_key, selected_game_engine_ref
       FROM zenze_cart_unlock_runs
       WHERE session_key = ? AND user_id IS NULL AND day_key = ?
         AND COALESCE(launch_state, 'confirmed') = 'confirmed'
         AND selected_game_id IS NOT NULL
       ORDER BY id ASC LIMIT 1`
    )
    .get(sessionKey, dayKey) as
    | { selected_game_id: number; selected_game_title: string; selected_game_engine_key: string; selected_game_engine_ref: string }
    | undefined;
}

function upsertDailyGameAssignment(params: {
  userId: number | null;
  sessionKey: string;
  dayKey: string;
  gameRow: Record<string, unknown>;
  attemptsUsed: number;
}): DailyGameAssignmentRow {
  const gameId = Number(params.gameRow.id);
  const title = String(params.gameRow.title || 'ZENZE Game');
  const engineKey = String(params.gameRow.engine_key || 'mystery_shuffled');
  const engineRef = String(params.gameRow.engine_ref || '');
  const existing = findDailyGameAssignment(params.userId, params.sessionKey, params.dayKey);
  if (existing) {
    if (Number(existing.attempts_used) !== params.attemptsUsed) {
      db.prepare(
        `UPDATE zenze_daily_game_assignments SET attempts_used = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(params.attemptsUsed, existing.id);
    }
    return { ...existing, attempts_used: params.attemptsUsed };
  }
  db.prepare(
    `INSERT OR IGNORE INTO zenze_daily_game_assignments (
       user_id, session_key, assignment_date, game_id, game_title, game_engine_key, game_engine_ref, attempts_used
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(params.userId, params.sessionKey, params.dayKey, gameId, title, engineKey, engineRef, params.attemptsUsed);
  const created = findDailyGameAssignment(params.userId, params.sessionKey, params.dayKey);
  if (created) return created;
  return {
    id: 0,
    user_id: params.userId,
    session_key: params.sessionKey,
    assignment_date: params.dayKey,
    game_id: gameId,
    game_title: title,
    game_engine_key: engineKey,
    game_engine_ref: engineRef,
    attempts_used: params.attemptsUsed,
  };
}

function syncDailyGameAssignmentAttempts(
  userId: number | null,
  sessionKey: string,
  dayKey: string,
  attemptsUsed: number
): DailyGameAssignmentRow | null {
  let row = findDailyGameAssignment(userId, sessionKey, dayKey);
  if (!row) {
    // Backward compatibility: backfill assignment row if customer already completed/started a confirmed run today
    const firstConfirmed = findFirstConfirmedRunGameToday(userId, sessionKey, dayKey);
    if (!firstConfirmed) return null;
    db.prepare(
      `INSERT OR IGNORE INTO zenze_daily_game_assignments (
         user_id, session_key, assignment_date, game_id, game_title, game_engine_key, game_engine_ref, attempts_used
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      userId,
      sessionKey,
      dayKey,
      Number(firstConfirmed.selected_game_id),
      String(firstConfirmed.selected_game_title || 'ZENZE Game'),
      String(firstConfirmed.selected_game_engine_key || 'mystery_shuffled'),
      String(firstConfirmed.selected_game_engine_ref || ''),
      attemptsUsed
    );
    row = findDailyGameAssignment(userId, sessionKey, dayKey);
  }
  if (!row) return null;
  if (Number(row.attempts_used) !== attemptsUsed) {
    db.prepare(
      `UPDATE zenze_daily_game_assignments SET attempts_used = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(attemptsUsed, row.id);
    row = { ...row, attempts_used: attemptsUsed };
  }
  return row;
}

function resolveLockedDailyGameRow(params: {
  userId: number | null;
  sessionKey: string;
  dayKey: string;
  publishedGameRows: Array<Record<string, unknown>>;
  requestedGameId: number | null;
  attemptsUsed: number;
}): Record<string, unknown> | null {
  const { userId, sessionKey, dayKey, publishedGameRows, requestedGameId, attemptsUsed } = params;
  if (publishedGameRows.length === 0) return null;

  const existing = findDailyGameAssignment(userId, sessionKey, dayKey);
  if (existing) {
    const lockedPublished = publishedGameRows.find((g) => Number(g.id) === Number(existing.game_id));
    if (lockedPublished) {
      // Strictly keep today's locked game; ignore any client-requested gameId.
      if (Number(existing.attempts_used) !== attemptsUsed) {
        db.prepare(
          `UPDATE zenze_daily_game_assignments SET attempts_used = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(attemptsUsed, existing.id);
      }
      return lockedPublished;
    }
    // Only if Admin archived/unpublished/deleted the assigned game mid-day, replace with an active published game.
    const replacement = pickFairRandomPublishedGameRow({ userId, sessionKey }) ?? publishedGameRows[0];
    db.prepare(
      `UPDATE zenze_daily_game_assignments
       SET game_id = ?, game_title = ?, game_engine_key = ?, game_engine_ref = ?, attempts_used = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      Number(replacement.id),
      String(replacement.title || 'ZENZE Game'),
      String(replacement.engine_key || 'dino_runner'),
      String(replacement.engine_ref || ''),
      attemptsUsed,
      existing.id
    );
    return replacement;
  }

  // Backward compatibility: lock onto first confirmed run already played earlier today before assignment table existed
  const firstConfirmedToday = findFirstConfirmedRunGameToday(userId, sessionKey, dayKey);
  if (firstConfirmedToday) {
    const matched = publishedGameRows.find((g) => Number(g.id) === Number(firstConfirmedToday.selected_game_id));
    if (matched) {
      upsertDailyGameAssignment({ userId, sessionKey, dayKey, gameRow: matched, attemptsUsed });
      return matched;
    }
  }

  // First game of this Asia/Kolkata calendar day: pick using existing fair rotation logic (or explicit valid gameId on first start)
  const explicitPublished = requestedGameId
    ? publishedGameRows.find((g) => Number(g.id) === requestedGameId)
    : undefined;
  const chosen = explicitPublished ?? pickFairRandomPublishedGameRow({ userId, sessionKey });
  if (!chosen) return null;

  const locked = upsertDailyGameAssignment({ userId, sessionKey, dayKey, gameRow: chosen, attemptsUsed });
  return publishedGameRows.find((g) => Number(g.id) === Number(locked.game_id)) ?? chosen;
}

function hydrateRewardRow(row: Record<string, unknown>): CartUnlockRewardItem {
  const productId = Number(row.product_id);
  const prod = db
    .prepare(`SELECT name, slug FROM products WHERE id = ?`)
    .get(productId) as { name?: string; slug?: string } | undefined;
  const img = db
    .prepare(`SELECT image_url FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order ASC LIMIT 1`)
    .get(productId) as { image_url?: string } | undefined;

  const qtyAllocated = Math.max(1, Number(row.quantity_allocated || 1));
  const qtyRedeemed = Math.max(0, Number(row.quantity_redeemed || 0));
  const discountPerUnit =
    Number(row.discount_per_unit || 0) > 0
      ? Number(row.discount_per_unit)
      : Math.max(0, Number(row.normal_price || 0) - Number(row.unlocked_price || 0));

  return {
    id: Number(row.id),
    runId: Number(row.run_id),
    productId,
    productName: String(prod?.name || `Product #${productId}`),
    productSlug: String(prod?.slug || ''),
    productImageUrl: String(img?.image_url || ''),
    normalPrice: Number(row.normal_price || 0),
    adminSpecialPrice: Number(row.admin_special_price || 0),
    unlockedPrice: Number(row.unlocked_price || 0),
    discountPerUnit,
    discountAmount: Number(row.discount_amount || discountPerUnit * qtyAllocated),
    quantityAllocated: qtyAllocated,
    quantityRedeemed: qtyRedeemed,
    quantityAvailable:
      String(row.status) === 'active' ? Math.max(0, qtyAllocated - qtyRedeemed) : 0,
    rewardMultiplier: Number(row.reward_multiplier || 0),
    discountTier: String(row.discount_tier || ''),
    rewardSource:
      String(row.reward_source || 'completion') === 'dino_runner'
        ? 'dino_runner'
        : String(row.reward_source || 'completion') === 'after_7m'
          ? 'after_7m'
          : String(row.reward_source || 'completion') === 'daily_limit_bonus'
            ? 'daily_limit_bonus'
            : 'completion',
    variantId: row.variant_id != null ? Number(row.variant_id) : null,
    sizeCode: String(row.size_code || ''),
    colorName: String(row.color_name || ''),
    status: String(row.status || 'active') as CartUnlockRewardItem['status'],
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    unlockedAt: String(row.unlocked_at || ''),
    redeemedOrderId: row.redeemed_order_id != null ? Number(row.redeemed_order_id) : null,
  };
}

function sanitizeStringArray(raw: unknown, maxLen = 120): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of raw) {
    if (typeof v !== 'string') continue;
    const trimmed = v.trim().slice(0, 120);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxLen) break;
  }
  return out;
}

function sanitizeLevelArray(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<number>();
  for (const v of raw) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= CART_UNLOCK_LEVEL_COUNT) {
      set.add(n);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

function sanitizeSavedGameState(raw: unknown): CartUnlockSavedGameState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const out: CartUnlockSavedGameState = {};

  if (src.playerPosition && typeof src.playerPosition === 'object') {
    const p = src.playerPosition as Record<string, unknown>;
    const x = Number(p.x);
    const y = Number(p.y);
    const z = Number(p.z);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      out.playerPosition = {
        x: Math.max(-200, Math.min(200, Number(x.toFixed(3)))),
        y: Math.max(-20, Math.min(50, Number(y.toFixed(3)))),
        z: Math.max(-200, Math.min(200, Number(z.toFixed(3)))),
      };
    }
  }
  if (typeof src.cameraYaw === 'number' && Number.isFinite(src.cameraYaw)) {
    out.cameraYaw = Number(src.cameraYaw.toFixed(4));
  }
  if (typeof src.cameraPitch === 'number' && Number.isFinite(src.cameraPitch)) {
    out.cameraPitch = Math.max(-1.5, Math.min(1.5, Number(src.cameraPitch.toFixed(4))));
  }

  const arrFields = [
    'collectedObjects',
    'heldObjects',
    'openedContainers',
    'openedDoors',
    'inspectedDocs',
    'talkedNpcs',
    'toggledSwitches',
    'disarmedTraps',
  ] as const;
  for (const field of arrFields) {
    if (src[field] !== undefined) {
      out[field] = sanitizeStringArray(src[field]);
    }
  }

  if (src.missionProgress && typeof src.missionProgress === 'object') {
    const mp = src.missionProgress as Record<string, unknown>;
    out.missionProgress = {
      completedStepsCount: Math.max(0, Math.min(100, Math.floor(Number(mp.completedStepsCount) || 0))),
      totalStepsCount: Math.max(0, Math.min(100, Math.floor(Number(mp.totalStepsCount) || 0))),
      activeStepId: typeof mp.activeStepId === 'string' ? mp.activeStepId.slice(0, 120) : null,
      doneStepIds: sanitizeStringArray(mp.doneStepIds),
    };
  }

  if (src.puzzleState && typeof src.puzzleState === 'object') {
    const pz = src.puzzleState as Record<string, unknown>;
    out.puzzleState = {
      mechanismSolved: Boolean(pz.mechanismSolved),
      mechanismInput: typeof pz.mechanismInput === 'string' ? pz.mechanismInput.slice(0, 80) : '',
      selectedOptionId: typeof pz.selectedOptionId === 'string' ? pz.selectedOptionId.slice(0, 80) : '',
    };
  }

  if (Number.isInteger(Number(src.currentSlotIndex))) {
    out.currentSlotIndex = Math.max(1, Math.min(CART_UNLOCK_LEVEL_COUNT, Number(src.currentSlotIndex)));
  }
  if (Number.isInteger(Number(src.currentLevel))) {
    out.currentLevel = Math.max(1, Math.min(CART_UNLOCK_LEVEL_COUNT, Number(src.currentLevel)));
  }
  if (src.grandMeridianState && typeof src.grandMeridianState === 'object' && !Array.isArray(src.grandMeridianState)) {
    try {
      const serialized = JSON.stringify(src.grandMeridianState);
      if (serialized.length <= 24000) {
        out.grandMeridianState = JSON.parse(serialized) as Record<string, unknown>;
      }
    } catch {
      // ignore invalid snapshot payload
    }
  }
  if (typeof src.survivalSprintSessionId === 'string') {
    out.survivalSprintSessionId = src.survivalSprintSessionId.trim().slice(0, 80);
  }
  if (Number.isInteger(Number(src.survivalSprintLevel))) {
    out.survivalSprintLevel = Math.max(1, Math.min(50, Number(src.survivalSprintLevel)));
  }

  return out;
}

function getCompletedSlotsForMysterySession(mysterySessionKey: string, primaryProductId: number): number[] {
  try {
    const rows = db
      .prepare(
        `SELECT slot_index FROM customer_mystery_level_states
         WHERE session_key = ? AND target_type = 'product' AND target_id = ? AND status = 'Completed'
         ORDER BY slot_index ASC`
      )
      .all(mysterySessionKey, primaryProductId) as Array<{ slot_index: number }>;
    return sanitizeLevelArray(rows.map((r) => Number(r.slot_index)));
  } catch {
    return [];
  }
}

function hydrateRunRow(row: Record<string, unknown>, nowMs: number = Date.now()): CartUnlockRunSummary {
  const runId = Number(row.id);
  const expiresMs = parseIsoMs(row.expires_at);
  const rawStatus = String(row.status || 'active') as CartUnlockRunStatus;
  const launchState = String(row.launch_state || 'confirmed');
  const isLaunching = launchState === 'launching';
  const isLaunchFailed = launchState === 'failed';
  const isPaused = !isLaunching && !isLaunchFailed && rawStatus === 'active' && Boolean(row.is_paused);
  const status: CartUnlockRunStatus = isLaunching
    ? 'launching'
    : isLaunchFailed
      ? 'launch_failed'
      : isPaused
        ? 'paused'
        : rawStatus;
  const durationLimitSec = Number(row.duration_limit_sec || CART_UNLOCK_DURATION_SECONDS);
  const pausedRemainingSec =
    row.paused_remaining_sec !== null && row.paused_remaining_sec !== undefined
      ? Math.max(0, Math.min(durationLimitSec, Math.floor(Number(row.paused_remaining_sec))))
      : null;

  const remainingSec = isLaunching
    ? durationLimitSec
    : isPaused
      ? (pausedRemainingSec ?? (expiresMs > 0 ? Math.max(0, Math.ceil((expiresMs - nowMs) / 1000)) : durationLimitSec))
      : rawStatus === 'active' && expiresMs > 0
        ? Math.max(0, Math.ceil((expiresMs - nowMs) / 1000))
        : 0;

  let eligibleProductIds: number[] = [];
  try {
    eligibleProductIds = normalizeProductIds(JSON.parse(String(row.eligible_product_ids_json || '[]')));
  } catch {
    eligibleProductIds = [];
  }

  let cartSnapshot: CartUnlockSnapshotItem[] = [];
  try {
    cartSnapshot = normalizeCartSnapshot(JSON.parse(String(row.cart_snapshot_json || '[]')), eligibleProductIds);
  } catch {
    cartSnapshot = normalizeCartSnapshot([], eligibleProductIds);
  }

  let storedCompletedLevels: number[] = [];
  try {
    storedCompletedLevels = sanitizeLevelArray(JSON.parse(String(row.completed_levels_json || '[]')));
  } catch {
    storedCompletedLevels = [];
  }
  const dbCompletedLevels = getCompletedSlotsForMysterySession(
    String(row.mystery_session_key),
    Number(row.primary_product_id)
  );
  const completedLevels = Array.from(new Set([...storedCompletedLevels, ...dbCompletedLevels])).sort((a, b) => a - b);

  let savedState: CartUnlockSavedGameState | null = null;
  try {
    savedState = sanitizeSavedGameState(JSON.parse(String(row.saved_state_json || '{}')));
  } catch {
    savedState = null;
  }

  const currentSlotIndex = Math.max(
    1,
    Math.min(CART_UNLOCK_LEVEL_COUNT, Number(row.current_slot_index || savedState?.currentSlotIndex || 1))
  );
  const currentLevel = Math.max(
    1,
    Math.min(CART_UNLOCK_LEVEL_COUNT, Number(row.current_level || savedState?.currentLevel || currentSlotIndex))
  );

  const rewardRows = db
    .prepare(`SELECT * FROM zenze_cart_unlock_rewards WHERE run_id = ? ORDER BY id ASC`)
    .all(runId) as Array<Record<string, unknown>>;

  return {
    runToken: String(row.run_token),
    dayKey: String(row.day_key),
    status,
    cartId: String(row.cart_id || ''),
    selectedGameId:
      row.selected_game_id !== null && row.selected_game_id !== undefined
        ? Number(row.selected_game_id)
        : null,
    selectedGameTitle: String(row.selected_game_title || ''),
    selectedGameEngineKey: (String(row.selected_game_engine_key || 'dino_runner') as GameEngineKey),
    selectedGameEngineRef: String(row.selected_game_engine_ref || ''),
    primaryProductId: Number(row.primary_product_id),
    primaryProductSlug: String(row.primary_product_slug),
    eligibleProductIds,
    cartSnapshot,
    mysterySessionKey: String(row.mystery_session_key),
    durationLimitSec,
    startedAt: String(row.started_at),
    expiresAt: String(row.expires_at),
    remainingSec,
    currentLevel,
    currentSlotIndex,
    completedLevels,
    pausedRemainingSec,
    pausedAt: row.paused_at ? String(row.paused_at) : null,
    savedState,
    completedAt: row.completed_at ? String(row.completed_at) : null,
    completionDurationSec:
      row.completion_duration_sec !== null && row.completion_duration_sec !== undefined
        ? Number(row.completion_duration_sec)
        : null,
    discountTier: String(row.discount_tier || ''),
    rewardMultiplier: Number(row.reward_multiplier || 0),
    dinoScore: Math.max(0, Math.floor(Number(row.dino_score || 0))),
    dinoMilestone: Math.max(0, Math.floor(Number(row.dino_milestone || 0))),
    dinoRewardSummary:
      String(row.selected_game_engine_key || 'dino_runner') === 'dino_runner' && status === 'completed'
        ? computeDinoSummaryForSnapshot({
            verifiedScore: Math.max(0, Math.floor(Number(row.dino_score || 0))),
            items: cartSnapshot,
            userId: row.user_id ? Number(row.user_id) : null,
          })
        : null,
    rewards: rewardRows.map(hydrateRewardRow),
    deathCount: Number(row.death_count || 0),
    reviveCount: Math.max(0, Number(row.revive_count || 0)),
    maxRevives: CART_UNLOCK_MAX_REVIVES_PER_SESSION,
    revivesRemaining: Math.max(0, CART_UNLOCK_MAX_REVIVES_PER_SESSION - Math.max(0, Number(row.revive_count || 0))),
    lastRevivedAt: row.last_revived_at ? String(row.last_revived_at) : null,
    enemiesDefeated: Math.max(0, Math.min(10, Number(row.enemies_defeated || 0))),
  };
}

interface ProductEligibilitySnapshot {
  productRow: Record<string, unknown>;
  productId: number;
  slug: string;
  name: string;
  normalPrice: number;
  adminSpecialPrice: number;
  bands: {
    under2m: number;
    between2And5m: number;
    between5And6m: number;
    between6And7m: number;
    after7m: number;
    hasExplicitBands: boolean;
  };
  dinoRewards: DinoRewardConfig;
}

function getDinoRewardConfigFromRow(prod: Record<string, unknown>): DinoRewardConfig {
  const enabled =
    Boolean(prod.tasks_enabled) &&
    (prod.dino_reward_enabled === undefined || prod.dino_reward_enabled === null
      ? true
      : Number(prod.dino_reward_enabled) !== 0);
  const discountAt700 =
    prod.dino_discount_700 === undefined || prod.dino_discount_700 === null
      ? DINO_DEFAULT_DISCOUNT_700
      : Math.max(0, Math.round(Number(prod.dino_discount_700)));
  const discountAt1500 =
    prod.dino_discount_1500 === undefined || prod.dino_discount_1500 === null
      ? DINO_DEFAULT_DISCOUNT_1500
      : Math.max(0, Math.round(Number(prod.dino_discount_1500)));
  const discountAt2500 =
    prod.dino_discount_2500 === undefined || prod.dino_discount_2500 === null
      ? DINO_DEFAULT_DISCOUNT_2500
      : Math.max(0, Math.round(Number(prod.dino_discount_2500)));
  const maxDiscount =
    prod.dino_max_discount === undefined ||
    prod.dino_max_discount === null ||
    Number(prod.dino_max_discount) <= 0
      ? null
      : Math.max(0, Math.round(Number(prod.dino_max_discount)));
  return {
    enabled,
    discountAt700,
    discountAt1500,
    discountAt2500,
    maxDiscount,
  };
}

function getProductEligibilitySnapshot(productId: number, userId: number | null): ProductEligibilitySnapshot | null {
  const prod = db
    .prepare(`SELECT * FROM products WHERE id = ? AND is_published = 1`)
    .get(productId) as Record<string, unknown> | undefined;
  if (!prod) return null;
  if (!Boolean(prod.tasks_enabled)) return null;

  const dinoRewards = getDinoRewardConfigFromRow(prod);
  if (!dinoRewards.enabled) return null;

  const settings = getCartUnlockSettings();
  const normalBreakdown = calculateCustomerPriceBreakdown({
    productId: Number(prod.id),
    productType: prod.product_type as ProductType,
    categoryId: Number(prod.category_id),
    advancePercentage: Number(prod.advance_percentage),
    quantity: 1,
    includeDelivery: false,
    userId,
    taskUnlockedSpecialPrice: false,
  });
  const normalPrice = normalBreakdown.unitTotal;
  if (normalPrice <= 0) return null;

  const under2m = Math.min(normalPrice, Math.max(0, Math.round(Number(prod.unlock_discount_under_2m || 0))));
  const between2And5m = Math.min(normalPrice, Math.max(0, Math.round(Number(prod.unlock_discount_2_to_5m || 0))));
  const between5And6m = Math.min(normalPrice, Math.max(0, Math.round(Number(prod.unlock_discount_5_to_6m || 0))));
  const between6And7m = Math.min(normalPrice, Math.max(0, Math.round(Number(prod.unlock_discount_6_to_7m || 0))));
  const after7m = Math.min(normalPrice, Math.max(0, Math.round(Number(prod.unlock_discount_after_7m || 0))));
  const hasExplicitBands = under2m > 0 || between2And5m > 0 || between5And6m > 0 || between6And7m > 0 || after7m > 0;

  let adminSpecialPrice = 0;
  const rawSpecial = prod.task_completion_price;
  if (rawSpecial !== null && rawSpecial !== undefined && Number(rawSpecial) > 0) {
    const specialBreakdown = calculateCustomerPriceBreakdown({
      productId: Number(prod.id),
      productType: prod.product_type as ProductType,
      categoryId: Number(prod.category_id),
      advancePercentage: Number(prod.advance_percentage),
      quantity: 1,
      includeDelivery: false,
      userId,
      taskUnlockedSpecialPrice: true,
    });
    adminSpecialPrice = Math.min(normalPrice, Math.max(0, specialBreakdown.unitTotal));
  }

  const maxDinoDiscount = Math.max(
    calculateDinoDiscountForProduct(700, dinoRewards, normalPrice).discount,
    calculateDinoDiscountForProduct(1500, dinoRewards, normalPrice).discount,
    calculateDinoDiscountForProduct(2500, dinoRewards, normalPrice).discount
  );

  if (maxDinoDiscount > 0) {
    adminSpecialPrice = Math.max(0, normalPrice - maxDinoDiscount);
  } else if (hasExplicitBands) {
    const maxBandDiscount = Math.max(under2m, between2And5m, between5And6m, between6And7m, after7m);
    if (maxBandDiscount <= 0 && settings.minGuaranteedRewardAfter7m <= 0) return null;
    adminSpecialPrice = Math.max(0, normalPrice - maxBandDiscount);
  } else if (adminSpecialPrice <= 0 || adminSpecialPrice >= normalPrice) {
    if (settings.minGuaranteedRewardAfter7m <= 0) return null;
    adminSpecialPrice = normalPrice;
  }

  return {
    productRow: prod,
    productId: Number(prod.id),
    slug: String(prod.slug || ''),
    name: String(prod.name || ''),
    normalPrice,
    adminSpecialPrice,
    bands: {
      under2m,
      between2And5m,
      between5And6m,
      between6And7m,
      after7m,
      hasExplicitBands,
    },
    dinoRewards,
  };
}

function computeProductRewardForBand(
  snap: ProductEligibilitySnapshot,
  completionDurationSec: number | null,
  timedOutOrIncomplete: boolean,
  settingsOverride?: CartUnlockSettings
): { discountPerUnit: number; unlockedPrice: number; tier: string; multiplier: number; source: 'completion' | 'after_7m' } {
  const settings = settingsOverride || getCartUnlockSettings();
  const band = resolveTimeBand(completionDurationSec, timedOutOrIncomplete);
  const source: 'completion' | 'after_7m' = band.key === 'after7m' ? 'after_7m' : 'completion';

  let discountPerUnit = 0;
  let tier = band.tier;
  if (source === 'completion') {
    if (snap.bands.hasExplicitBands) {
      discountPerUnit =
        band.key === 'between5And6m'
          ? Math.max(snap.bands.between5And6m, snap.bands.between6And7m)
          : snap.bands[band.key];
    } else if (snap.adminSpecialPrice < snap.normalPrice) {
      const maxSavings = Math.max(0, snap.normalPrice - snap.adminSpecialPrice);
      discountPerUnit = Math.round(maxSavings * band.fallbackMultiplier);
    } else {
      discountPerUnit = 0;
    }
  } else {
    // Full 5:00 timer completed: award guaranteed minimum (default ₹50) OR higher Admin-configured after5m (never stack!)
    const guaranteedMin = Math.max(0, settings.minGuaranteedRewardAfter7m);
    discountPerUnit = Math.max(guaranteedMin, snap.bands.after7m);
    if (discountPerUnit > 0) {
      tier =
        discountPerUnit === guaranteedMin && guaranteedMin > snap.bands.after7m
          ? `Guaranteed ₹${discountPerUnit} OFF (5:00 Complete)`
          : 'After 5:00 Reward';
    }
  }

  // Respect optional Admin global max reward cap
  if (settings.maxRewardCap !== null && settings.maxRewardCap >= 0) {
    discountPerUnit = Math.min(discountPerUnit, settings.maxRewardCap);
  }

  // Strictly clamp so product price never goes negative or above normalPrice
  discountPerUnit = Math.min(snap.normalPrice, Math.max(0, Math.round(discountPerUnit)));
  const unlockedPrice = Math.max(0, Math.round(snap.normalPrice - discountPerUnit));
  const multiplier = snap.normalPrice > 0 ? Math.round((discountPerUnit / snap.normalPrice) * 100) / 100 : 0;

  return {
    discountPerUnit,
    unlockedPrice,
    tier,
    multiplier,
    source,
  };
}

export function getActiveCartUnlockRewardsForCaller(params: {
  userId?: number | null;
  sessionKey?: string | null;
}): CartUnlockRewardItem[] {
  expireStaleCartUnlockRecords();
  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();
  if (!userId && !cleanKey) return [];

  const nowIso = new Date().toISOString();
  const rows = userId
    ? (db
        .prepare(
          `SELECT r.*
           FROM zenze_cart_unlock_rewards r
           JOIN products p ON p.id = r.product_id
           WHERE r.user_id = ?
             AND r.status = 'active'
             AND r.quantity_allocated > r.quantity_redeemed
             AND (r.expires_at IS NULL OR r.expires_at > ?)
             AND p.is_published = 1
             AND p.tasks_enabled = 1
           ORDER BY r.discount_per_unit DESC, r.id ASC`
        )
        .all(userId, nowIso) as Array<Record<string, unknown>>)
    : (db
        .prepare(
          `SELECT r.*
           FROM zenze_cart_unlock_rewards r
           JOIN products p ON p.id = r.product_id
           WHERE r.session_key = ?
             AND r.user_id IS NULL
             AND r.status = 'active'
             AND r.quantity_allocated > r.quantity_redeemed
             AND (r.expires_at IS NULL OR r.expires_at > ?)
             AND p.is_published = 1
             AND p.tasks_enabled = 1
           ORDER BY r.discount_per_unit DESC, r.id ASC`
        )
        .all(cleanKey, nowIso) as Array<Record<string, unknown>>);

  return rows.map(hydrateRewardRow).filter((r) => r.quantityAvailable > 0);
}

/**
 * Computes how many units of each product already have an active saved offer
 * OR were already rewarded in a completed run (so re-adding removed products
 * cannot grant duplicate offers from a new game session).
 */
function getActiveUnitCountsByProduct(params: {
  userId?: number | null;
  sessionKey?: string | null;
}): Map<number, number> {
  const counts = new Map<number, number>();
  for (const r of getActiveCartUnlockRewardsForCaller(params)) {
    counts.set(r.productId, (counts.get(r.productId) || 0) + r.quantityAvailable);
  }
  return counts;
}

function getBlockedProductIdsForDuplicateGuard(params: {
  userId?: number | null;
  sessionKey?: string | null;
}): Set<number> {
  const blocked = new Set<number>();
  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();

  if (userId) {
    const legacy = db
      .prepare(
        `SELECT DISTINCT target_id AS product_id
         FROM customer_mystery_assignments
         WHERE target_type = 'product' AND user_id = ? AND unlocked_special_price = 1`
      )
      .all(userId) as Array<{ product_id: number }>;
    for (const r of legacy) blocked.add(Number(r.product_id));
  } else if (cleanKey) {
    const legacy = db
      .prepare(
        `SELECT DISTINCT target_id AS product_id
         FROM customer_mystery_assignments
         WHERE target_type = 'product' AND session_key = ? AND user_id IS NULL AND unlocked_special_price = 1`
      )
      .all(cleanKey) as Array<{ product_id: number }>;
    for (const r of legacy) blocked.add(Number(r.product_id));
  }
  return blocked;
}

export function getActiveCartUnlockRewardForProduct(params: {
  productId: number;
  userId?: number | null;
  sessionKey?: string | null;
}): CartUnlockRewardItem | null {
  const rewards = getActiveCartUnlockRewardsForCaller({
    userId: params.userId,
    sessionKey: params.sessionKey,
  });
  return rewards.find((r) => r.productId === Number(params.productId)) || null;
}

/**
 * Returns total discount for up to `quantity` units of a product, strictly
 * limited by the available rewarded unit count (never transfers across products
 * and never exceeds the product line total).
 */
export function calculateCartUnlockDiscountForLine(params: {
  productId: number;
  quantity: number;
  unitNormalPrice: number;
  userId?: number | null;
  sessionKey?: string | null;
}): {
  discountedUnits: number;
  totalDiscount: number;
  discountPerUnit: number;
  reward: CartUnlockRewardItem | null;
} {
  const qty = Math.max(1, Math.floor(params.quantity || 1));
  // Dino Runner rewards are evaluated strictly at the cart level via calculateDinoCartDiscountForCaller
  // (never summed or multiplied per line). Only legacy non-Dino rewards flow through line calculation.
  const rewards = getActiveCartUnlockRewardsForCaller({
    userId: params.userId,
    sessionKey: params.sessionKey,
  }).filter(
    (r) =>
      r.rewardSource !== 'dino_runner' &&
      r.productId === Number(params.productId) &&
      r.quantityAvailable > 0
  );

  if (rewards.length === 0) {
    return { discountedUnits: 0, totalDiscount: 0, discountPerUnit: 0, reward: null };
  }

  let remaining = qty;
  let totalDiscount = 0;
  let discountedUnits = 0;

  for (const r of rewards) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, r.quantityAvailable);
    const perUnit = Math.min(params.unitNormalPrice, Math.max(0, r.discountPerUnit));
    totalDiscount += perUnit * take;
    discountedUnits += take;
    remaining -= take;
  }

  totalDiscount = Math.min(params.unitNormalPrice * qty, Math.round(totalDiscount));
  const avgPerUnit = discountedUnits > 0 ? Math.round((totalDiscount / discountedUnits) * 100) / 100 : 0;
  return {
    discountedUnits,
    totalDiscount,
    discountPerUnit: avgPerUnit,
    reward: rewards[0],
  };
}

export function getActiveCartUnlockRewardProductIds(params: {
  userId?: number | null;
  sessionKey?: string | null;
}): Set<number> {
  const set = new Set<number>();
  for (const r of getActiveCartUnlockRewardsForCaller(params)) {
    set.add(r.productId);
  }
  return set;
}

function countUsedAttemptsToday(userId: number | null, sessionKey: string, dayKey: string): number {
  if (userId) {
    const row = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM zenze_cart_unlock_runs
         WHERE user_id = ? AND day_key = ? AND COALESCE(launch_state, 'confirmed') = 'confirmed'`
      )
      .get(userId, dayKey) as { cnt: number };
    return Number(row?.cnt || 0);
  }
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM zenze_cart_unlock_runs
       WHERE session_key = ? AND user_id IS NULL AND day_key = ? AND COALESCE(launch_state, 'confirmed') = 'confirmed'`
    )
    .get(sessionKey, dayKey) as { cnt: number };
  return Number(row?.cnt || 0);
}

function findActiveRun(userId: number | null, sessionKey: string): Record<string, unknown> | undefined {
  if (userId) {
    return db
      .prepare(
        `SELECT * FROM zenze_cart_unlock_runs
         WHERE user_id = ? AND status = 'active' AND COALESCE(launch_state, 'confirmed') = 'confirmed'
         ORDER BY id DESC LIMIT 1`
      )
      .get(userId) as Record<string, unknown> | undefined;
  }
  return db
    .prepare(
      `SELECT * FROM zenze_cart_unlock_runs
       WHERE session_key = ? AND user_id IS NULL AND status = 'active' AND COALESCE(launch_state, 'confirmed') = 'confirmed'
       ORDER BY id DESC LIMIT 1`
    )
    .get(sessionKey) as Record<string, unknown> | undefined;
}

function findLastCompletedRun(userId: number | null, sessionKey: string): Record<string, unknown> | undefined {
  if (userId) {
    return db
      .prepare(
        `SELECT * FROM zenze_cart_unlock_runs
         WHERE user_id = ? AND status = 'completed'
         ORDER BY id DESC LIMIT 1`
      )
      .get(userId) as Record<string, unknown> | undefined;
  }
  return db
    .prepare(
      `SELECT * FROM zenze_cart_unlock_runs
       WHERE session_key = ? AND user_id IS NULL AND status = 'completed'
       ORDER BY id DESC LIMIT 1`
    )
    .get(sessionKey) as Record<string, unknown> | undefined;
}

function applyAfter7mRewardsIfConfigured(runRow: Record<string, unknown>, now: Date): number {
  const runId = Number(runRow.id);
  const existingRewardCnt = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM zenze_cart_unlock_rewards WHERE run_id = ?`).get(runId) as { cnt: number }
  ).cnt;
  if (existingRewardCnt > 0) return existingRewardCnt;

  const settings = getCartUnlockSettings();
  const effectiveUserId = runRow.user_id ? Number(runRow.user_id) : null;
  const effectiveSessionKey = String(runRow.session_key);
  const legacyBlocked = getBlockedProductIdsForDuplicateGuard({
    userId: effectiveUserId,
    sessionKey: effectiveSessionKey,
  });
  let snapshot: CartUnlockSnapshotItem[] = [];
  try {
    snapshot = normalizeCartSnapshot(JSON.parse(String(runRow.cart_snapshot_json || '[]')));
  } catch {
    snapshot = [];
  }
  if (snapshot.length === 0) {
    try {
      const ids = normalizeProductIds(JSON.parse(String(runRow.eligible_product_ids_json || '[]')));
      snapshot = ids.map((productId) => ({ productId, quantity: 1 }));
    } catch {
      snapshot = [];
    }
  }

  const offerExpiresAt = new Date(now.getTime() + settings.offerValidityHours * 3600 * 1000).toISOString();
  const activeUnitCounts = getActiveUnitCountsByProduct({
    userId: effectiveUserId,
    sessionKey: effectiveSessionKey,
  });

  const insertReward = db.prepare(
    `INSERT OR IGNORE INTO zenze_cart_unlock_rewards (
      run_id, user_id, session_key, product_id,
      normal_price, admin_special_price, unlocked_price, discount_amount,
      discount_per_unit, quantity_allocated, quantity_redeemed,
      variant_id, size_code, color_name,
      reward_multiplier, discount_tier, reward_source, status, expires_at, unlocked_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'after_7m', 'active', ?, ?)`
  );

  let inserted = 0;
  for (const item of snapshot) {
    if (legacyBlocked.has(item.productId)) continue;
    const snap = getProductEligibilitySnapshot(item.productId, effectiveUserId);
    if (!snap) continue;
    const calc = computeProductRewardForBand(snap, null, true, settings);
    if (calc.discountPerUnit <= 0) continue;

    // Duplicate prevention: do not allocate more reward units than unrewarded units in this run snapshot
    const alreadyActive = activeUnitCounts.get(item.productId) || 0;
    const qtyRequested = Math.max(1, item.quantity);
    const allocQty = Math.max(0, qtyRequested - alreadyActive);
    if (allocQty <= 0) continue;

    const info = insertReward.run(
      runId,
      effectiveUserId,
      effectiveSessionKey,
      item.productId,
      snap.normalPrice,
      snap.adminSpecialPrice,
      calc.unlockedPrice,
      calc.discountPerUnit * allocQty,
      calc.discountPerUnit,
      allocQty,
      item.variantId ?? null,
      item.sizeCode || '',
      item.colorName || '',
      calc.multiplier,
      calc.tier,
      offerExpiresAt,
      now.toISOString()
    );
    if (info.changes > 0) {
      inserted += 1;
      activeUnitCounts.set(item.productId, alreadyActive + allocQty);
    }
  }
  return inserted;
}

/**
 * Automatically unlocks a guaranteed minimum ₹50 OFF offer (or Admin-configured
 * minGuaranteedRewardAfter7m) when the customer has consumed all 7 daily game attempts.
 * Never stacks on top of an existing active reward and never duplicates on refresh.
 */
function ensureDailyLimitGuaranteedReward(params: {
  userId: number | null;
  sessionKey: string;
  dayKey: string;
  snapshot: CartUnlockSnapshotItem[];
  now: Date;
  settings: CartUnlockSettings;
}): { unlocked: boolean; amount: number; insertedCount: number } {
  const { userId, sessionKey, dayKey, snapshot, now, settings } = params;
  const baseAmount = Math.max(0, Number(settings.minGuaranteedRewardAfter7m ?? CART_UNLOCK_DEFAULT_MIN_GUARANTEED_REWARD));
  if (baseAmount <= 0) {
    return { unlocked: false, amount: 0, insertedCount: 0 };
  }

  // Check if a daily_limit_bonus reward was already granted today for this caller
  const existingTodayRows = userId
    ? (db
        .prepare(
          `SELECT rw.product_id, rw.discount_per_unit
           FROM zenze_cart_unlock_rewards rw
           JOIN zenze_cart_unlock_runs r ON r.id = rw.run_id
           WHERE rw.user_id = ?
             AND r.day_key = ?
             AND rw.reward_source = 'daily_limit_bonus'`
        )
        .all(userId, dayKey) as Array<{ product_id: number; discount_per_unit: number }>)
    : (db
        .prepare(
          `SELECT rw.product_id, rw.discount_per_unit
           FROM zenze_cart_unlock_rewards rw
           JOIN zenze_cart_unlock_runs r ON r.id = rw.run_id
           WHERE rw.session_key = ?
             AND rw.user_id IS NULL
             AND r.day_key = ?
             AND rw.reward_source = 'daily_limit_bonus'`
        )
        .all(sessionKey, dayKey) as Array<{ product_id: number; discount_per_unit: number }>);

  const alreadyClaimedProducts = new Set<number>(existingTodayRows.map((r) => Number(r.product_id)));
  const alreadyUnlockedAny = existingTodayRows.length > 0;

  // Pick the latest run from today to attach newly unlocked daily bonus rows (FK safe)
  const latestRun = userId
    ? (db
        .prepare(
          `SELECT id, user_id, session_key FROM zenze_cart_unlock_runs
           WHERE user_id = ? AND day_key = ?
           ORDER BY id DESC LIMIT 1`
        )
        .get(userId, dayKey) as { id: number; user_id: number | null; session_key: string } | undefined)
    : (db
        .prepare(
          `SELECT id, user_id, session_key FROM zenze_cart_unlock_runs
           WHERE session_key = ? AND user_id IS NULL AND day_key = ?
           ORDER BY id DESC LIMIT 1`
        )
        .get(sessionKey, dayKey) as { id: number; user_id: number | null; session_key: string } | undefined);

  if (!latestRun) {
    return { unlocked: alreadyUnlockedAny, amount: baseAmount, insertedCount: 0 };
  }

  const activeUnitCounts = getActiveUnitCountsByProduct({ userId, sessionKey });
  const legacyBlocked = getBlockedProductIdsForDuplicateGuard({ userId, sessionKey });
  const offerExpiresAt = new Date(now.getTime() + settings.offerValidityHours * 3600 * 1000).toISOString();

  // Only attempt to grant for eligible unrewarded products currently in cart snapshot
  const insertReward = db.prepare(
    `INSERT OR IGNORE INTO zenze_cart_unlock_rewards (
      run_id, user_id, session_key, product_id,
      normal_price, admin_special_price, unlocked_price, discount_amount,
      discount_per_unit, quantity_allocated, quantity_redeemed,
      variant_id, size_code, color_name,
      reward_multiplier, discount_tier, reward_source, status, expires_at, unlocked_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 1, ?, 'daily_limit_bonus', 'active', ?, ?)`
  );

  let inserted = 0;
  for (const item of snapshot) {
    if (alreadyClaimedProducts.has(item.productId) || legacyBlocked.has(item.productId)) continue;
    const snap = getProductEligibilitySnapshot(item.productId, userId);
    if (!snap || snap.normalPrice <= 0) continue;

    // Never stack with an already-active reward for this product unit
    const alreadyActive = activeUnitCounts.get(item.productId) || 0;
    const qtyRequested = Math.max(1, item.quantity);
    const allocQty = Math.max(0, qtyRequested - alreadyActive);
    if (allocQty <= 0) continue;

    let discountPerUnit = baseAmount;
    if (settings.maxRewardCap !== null && settings.maxRewardCap >= 0) {
      discountPerUnit = Math.min(discountPerUnit, settings.maxRewardCap);
    }
    discountPerUnit = Math.max(0, Math.min(snap.normalPrice, Math.round(discountPerUnit)));
    if (discountPerUnit <= 0) continue;

    const unlockedPrice = Math.max(0, snap.normalPrice - discountPerUnit);
    const info = insertReward.run(
      Number(latestRun.id),
      userId,
      sessionKey,
      item.productId,
      snap.normalPrice,
      snap.adminSpecialPrice,
      unlockedPrice,
      discountPerUnit * allocQty,
      discountPerUnit,
      allocQty,
      item.variantId ?? null,
      item.sizeCode || '',
      item.colorName || '',
      'Daily Attempts Bonus (7/7)',
      offerExpiresAt,
      now.toISOString()
    );
    if (info.changes > 0) {
      inserted += 1;
      alreadyClaimedProducts.add(item.productId);
      activeUnitCounts.set(item.productId, alreadyActive + allocQty);
    }
  }

  return {
    unlocked: alreadyUnlockedAny || inserted > 0,
    amount: baseAmount,
    insertedCount: inserted,
  };
}

export function finalizeTimedOutCartUnlockRun(params: {
  runToken: string;
  userId?: number | null;
  sessionKey?: string | null;
}): {
  ok: boolean;
  run?: CartUnlockRunSummary;
  status?: CartUnlockStatusResponse;
} {
  const now = new Date();
  const token = String(params.runToken || '').trim();
  if (!token) return { ok: false };

  const row = db
    .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
    .get(token) as Record<string, unknown> | undefined;
  if (!row) return { ok: false };

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim() || String(row.session_key);
  const rowUserId = row.user_id ? Number(row.user_id) : null;
  const isOwner =
    (userId !== null && rowUserId === userId) ||
    (rowUserId === null && String(row.session_key) === cleanKey);
  if (!isOwner) return { ok: false };

  // Only award guaranteed timeout rewards when the run actually reached its 5:00 server timer
  const expiresMs = parseIsoMs(row.expires_at);
  const serverTimerReached = expiresMs > 0 && now.getTime() >= expiresMs - 3000;
  const currentStatus = String(row.status);
  if (currentStatus === 'failed' || currentStatus === 'abandoned' || currentStatus === 'completed') {
    const run = hydrateRunRow(row, now.getTime());
    return {
      ok: true,
      run,
      status: getCartUnlockStatus({
        userId: rowUserId ?? userId,
        sessionKey: String(row.session_key),
        productIds: run.eligibleProductIds,
      }),
    };
  }
  if (!serverTimerReached && currentStatus === 'active') {
    return { ok: false };
  }

  const runId = Number(row.id);
  const awardedCount = applyAfter7mRewardsIfConfigured(row, now);
  const durSec = Math.max(1, Number(row.duration_limit_sec || CART_UNLOCK_DURATION_SECONDS));
  const rewardsSnapshot = (
    db.prepare(`SELECT * FROM zenze_cart_unlock_rewards WHERE run_id = ? ORDER BY id ASC`).all(runId) as Array<
      Record<string, unknown>
    >
  ).map(hydrateRewardRow);
  const tierLabel =
    rewardsSnapshot.length > 0 || awardedCount > 0
      ? 'Guaranteed Reward (5:00 Complete)'
      : 'After 5:00 / Incomplete';

  db.prepare(
    `UPDATE zenze_cart_unlock_runs
     SET status = 'expired',
         is_paused = 0,
         paused_at = NULL,
         completed_at = COALESCE(completed_at, ?),
         completion_duration_sec = COALESCE(completion_duration_sec, ?),
         discount_tier = ?,
         rewards_json = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(now.toISOString(), durSec, tierLabel, JSON.stringify(rewardsSnapshot), runId);

  const updatedRow = db.prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE id = ?`).get(runId) as Record<string, unknown>;
  const run = hydrateRunRow(updatedRow, now.getTime());
  return {
    ok: true,
    run,
    status: getCartUnlockStatus({
      userId: rowUserId ?? userId,
      sessionKey: String(row.session_key),
      productIds: run.eligibleProductIds,
    }),
  };
}

export function getCartUnlockStatus(params: {
  userId?: number | null;
  sessionKey: string;
  productIds?: unknown;
  cartSnapshot?: unknown;
}): CartUnlockStatusResponse {
  const now = new Date();
  expireStaleCartUnlockRecords(now);
  const settings = getCartUnlockSettings();
  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim() || `zk_ts_${crypto.randomBytes(8).toString('hex')}`;
  if (userId) {
    bindGuestCartUnlockRecordsToUser(cleanKey, userId);
  }
  const dayKey = getKolkataDayKey(now);
  const usedToday = countUsedAttemptsToday(userId, cleanKey, dayKey);
  const chanceBalances = getGameChanceBalances(userId, cleanKey);
  const assignedRow = syncDailyGameAssignmentAttempts(userId, cleanKey, dayKey, usedToday);
  const dailyAssignedGame: CartUnlockDailyGameAssignment | null = assignedRow
    ? {
        gameId: Number(assignedRow.game_id),
        title: String(assignedRow.game_title || 'ZENZE Game'),
        engineKey: String(assignedRow.game_engine_key || 'dino_runner') as GameEngineKey,
        assignmentDate: String(assignedRow.assignment_date),
        attemptsUsed: usedToday,
      }
    : null;

  const snapshot = normalizeCartSnapshot(params.cartSnapshot, params.productIds);
  const qtyByProduct = aggregateQtyByProduct(snapshot);

  const activeUnitCounts = getActiveUnitCountsByProduct({ userId, sessionKey: cleanKey });
  const legacyBlocked = getBlockedProductIdsForDuplicateGuard({ userId, sessionKey: cleanKey });

  const publishedGameRows = listPublishedGameRows();
  const hasPublishedGames = publishedGameRows.length > 0;

  const eligibleProductIds: number[] = [];
  const alreadyRewardedProductIds: number[] = [];
  const unrewardedEligibleProductIds: number[] = [];
  let unrewardedEligibleUnits = 0;
  const eligibleDressPreviews: CartUnlockEligibleDressPreview[] = [];
  const availableGamesMap = new Map<number, CartAssignedGameOption>();

  const imgStmt = db.prepare(
    `SELECT image_url FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order ASC, id ASC LIMIT 1`
  );

  for (const [pid, qty] of qtyByProduct.entries()) {
    if (!hasPublishedGames) continue;
    const snap = getProductEligibilitySnapshot(pid, userId);
    if (!snap) continue;

    eligibleProductIds.push(pid);
    const isLegacyBlocked = legacyBlocked.has(pid);
    const existingRewardUnits = activeUnitCounts.get(pid) || 0;
    // For Dino Runner: each distinct eligible dress earns AT MOST 1 milestone reward (never multiplied by qty)
    const coveredQty = isLegacyBlocked ? 1 : existingRewardUnits > 0 ? 1 : 0;
    const newUnits = isLegacyBlocked || existingRewardUnits > 0 ? 0 : 1;

    if (coveredQty > 0) {
      alreadyRewardedProductIds.push(pid);
    }
    if (newUnits > 0) {
      unrewardedEligibleProductIds.push(pid);
      unrewardedEligibleUnits += 1;
    }

    const imgRow = imgStmt.get(pid) as { image_url: string } | undefined;
    const at700Calc = calculateDinoDiscountForProduct(700, snap.dinoRewards, snap.normalPrice);
    const at1500Calc = calculateDinoDiscountForProduct(1500, snap.dinoRewards, snap.normalPrice);
    const at2500Calc = calculateDinoDiscountForProduct(2500, snap.dinoRewards, snap.normalPrice);
    const after7Calc = computeProductRewardForBand(snap, null, true, settings);

    eligibleDressPreviews.push({
      productId: pid,
      productName: snap.name,
      productImageUrl: String(imgRow?.image_url || ''),
      normalPrice: Math.round(snap.normalPrice),
      quantity: qty,
      unrewardedQty: newUnits,
      under2m: at2500Calc.discount,
      between2And5m: at1500Calc.discount,
      between5And7m: at700Calc.discount,
      after7m: after7Calc.discountPerUnit,
      dinoEnabled: snap.dinoRewards.enabled,
      at700: at700Calc.discount,
      at1500: at1500Calc.discount,
      at2500: at2500Calc.discount,
      maxDiscount: snap.dinoRewards.maxDiscount,
    });
  }

  // Expose published games count (only ZENZE DINO RUNNER)
  if (eligibleProductIds.length > 0) {
    for (const gameRow of publishedGameRows) {
      const gid = Number(gameRow.id);
      availableGamesMap.set(gid, {
        gameId: gid,
        slug: String(gameRow.slug || ''),
        title: String(gameRow.title || 'ZENZE DINO RUNNER'),
        coverImageUrl: String(gameRow.cover_image_url || ''),
        description: String(gameRow.description || ''),
        category: String(gameRow.category || '3D Endless Runner'),
        engineKey: 'dino_runner',
        engineRef: '',
        eligibleProductIds: [...eligibleProductIds],
        unrewardedProductIds: [...unrewardedEligibleProductIds],
        alreadyRewardedProductIds: [...alreadyRewardedProductIds],
        unrewardedUnits: unrewardedEligibleUnits,
        productNames: eligibleDressPreviews.map((d) => d.productName),
        unrewardedProductNames: eligibleDressPreviews
          .filter((d) => d.unrewardedQty > 0)
          .map((d) => d.productName),
      });
    }
  }
  const availableGames = Array.from(availableGamesMap.values());

  const previewSource =
    eligibleDressPreviews.some((d) => d.unrewardedQty > 0)
      ? eligibleDressPreviews.filter((d) => d.unrewardedQty > 0)
      : eligibleDressPreviews;
  // IMPORTANT: Sum each eligible dress ONCE (never multiply reward by item quantity)
  const combinedTierTotals: CartUnlockCombinedTierTotals = previewSource.reduce(
    (acc, d) => ({
      under2m: acc.under2m + (d.at2500 ?? d.under2m),
      between2And5m: acc.between2And5m + (d.at1500 ?? d.between2And5m),
      between5And7m: acc.between5And7m + (d.at700 ?? d.between5And7m),
      at700: (acc.at700 ?? 0) + (d.at700 ?? 0),
      at1500: (acc.at1500 ?? 0) + (d.at1500 ?? 0),
      at2500: (acc.at2500 ?? 0) + (d.at2500 ?? 0),
      originalTotal: acc.originalTotal + d.normalPrice * d.quantity,
    }),
    { under2m: 0, between2And5m: 0, between5And7m: 0, at700: 0, at1500: 0, at2500: 0, originalTotal: 0 }
  );

  // Global rule: NEVER expose old active or paused game sessions to customers for resume/recovery.
  const lastCompletedRow = findLastCompletedRun(userId, cleanKey);
  const lastCompletedRun = lastCompletedRow ? hydrateRunRow(lastCompletedRow, now.getTime()) : null;
  const activeRewards = getActiveCartUnlockRewardsForCaller({ userId, sessionKey: cleanKey });

  let canStartNewRun = true;
  let startDisabledReason: string | null = null;
  let exhaustedMessage: string | null = null;

  if (!hasPublishedGames) {
    canStartNewRun = false;
    startDisabledReason = 'No published ZENZE UNLOCK games are currently available.';
  } else if (eligibleProductIds.length === 0) {
    canStartNewRun = false;
    startDisabledReason = 'Add an eligible ready-made dress to your cart to unlock an offer.';
  } else if (chanceBalances.availableChances <= 0) {
    canStartNewRun = false;
    exhaustedMessage = CART_UNLOCK_NO_CHANCES_MESSAGE;
    startDisabledReason = CART_UNLOCK_NO_CHANCES_MESSAGE;
  }

  return {
    availableChances: chanceBalances.availableChances,
    grantedChances: chanceBalances.grantedChances,
    consumedChances: chanceBalances.consumedChances,
    reservedChances: chanceBalances.reservedChances,
    dayKey,
    serverNow: now.toISOString(),
    offerValidityHours: settings.offerValidityHours,
    applyDiscountToDelivery: settings.applyDiscountToDelivery,
    minGuaranteedRewardAfter7m: settings.minGuaranteedRewardAfter7m,
    maxRewardCap: settings.maxRewardCap,
    eligibleProductIds,
    unrewardedEligibleProductIds,
    alreadyRewardedProductIds,
    unrewardedEligibleUnits,
    eligibleDressPreviews,
    combinedTierTotals,
    publishedGameCount: publishedGameRows.length,
    availableGames,
    activeRun: null,
    pausedRun: null,
    activeRewards,
    lastCompletedRun,
    canStartNewRun,
    startDisabledReason,
    exhaustedMessage,
    dailyAssignedGame,
    dinoCart3Plus700: settings.dinoCart3Plus700,
    dinoCart3Plus1500: settings.dinoCart3Plus1500,
    dinoCart3Plus2500: settings.dinoCart3Plus2500,
    dinoRewardSummary: calculateDinoCartDiscountForCaller({
      userId,
      sessionKey: cleanKey,
      items: snapshot.map((s) => ({ productId: s.productId, quantity: s.quantity })),
    }).summary,
  };
}

export function startCartUnlockRun(params: {
  userId?: number | null;
  sessionKey: string;
  cartId?: string | null;
  gameId?: number | null;
  productIds?: unknown;
  cartSnapshot?: unknown;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  resumed?: boolean;
  run?: CartUnlockRunSummary;
  session?: CustomerMysterySession;
  status?: CartUnlockStatusResponse;
} {
  const now = new Date();
  expireStaleCartUnlockRecords(now);
  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim() || `zk_ts_${crypto.randomBytes(8).toString('hex')}`;
  const cleanCartId = String(params.cartId || cleanKey).trim().slice(0, 120);
  if (userId) {
    bindGuestCartUnlockRecordsToUser(cleanKey, userId);
  }
  const dayKey = getKolkataDayKey(now);

  // Global rule: No daily attempt limit. Check available cart-addition game chances instead.
  // Release any leftover open confirmed run (from refresh, closed tab, or disconnect) so a fresh session starts.
  const leftoverActive = findActiveRun(userId, cleanKey);
  if (leftoverActive) {
    const leftoverId = Number(leftoverActive.id);
    const leftoverToken = String(leftoverActive.run_token || '');
    consumeChanceForRunAtomic(leftoverId, now.toISOString());
    db.prepare(
      `UPDATE zenze_cart_unlock_runs
       SET status = 'abandoned',
           is_paused = 0,
           paused_at = NULL,
           paused_remaining_sec = NULL,
           completed_at = COALESCE(completed_at, ?),
           discount_tier = CASE WHEN discount_tier = '' OR discount_tier IS NULL THEN 'EXITED' ELSE discount_tier END,
           updated_at = datetime('now')
       WHERE id = ? AND status = 'active' AND COALESCE(launch_state, 'confirmed') = 'confirmed'`
    ).run(now.toISOString(), leftoverId);
    if (leftoverToken) {
      try {
        db.prepare(
          `UPDATE survival_sprint_attempts
           SET status = 'failed',
               fail_reason = 'abandoned',
               completed_at = COALESCE(completed_at, ?)
           WHERE run_token = ? AND status = 'started'`
        ).run(now.toISOString(), leftoverToken);
      } catch {
        // ignore if table not initialized
      }
    }
  }

  // Atomic selection strictly scoped to eligible products in the cart
  const incomingSnapshot = normalizeCartSnapshot(params.cartSnapshot, params.productIds);
  const qtyByProduct = aggregateQtyByProduct(incomingSnapshot);
  const activeUnitCounts = getActiveUnitCountsByProduct({ userId, sessionKey: cleanKey });
  const legacyBlocked = getBlockedProductIdsForDuplicateGuard({ userId, sessionKey: cleanKey });

  const requestedGameId =
    params.gameId !== undefined && params.gameId !== null && Number.isInteger(Number(params.gameId)) && Number(params.gameId) > 0
      ? Number(params.gameId)
      : null;

  const publishedGameRows = listPublishedGameRows();
  if (publishedGameRows.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'No published ZENZE UNLOCK games are currently available.',
      status: getCartUnlockStatus({
        userId,
        sessionKey: cleanKey,
        productIds: params.productIds,
        cartSnapshot: params.cartSnapshot,
      }),
    };
  }

  // Collect ALL eligible dresses in cart into a single session snapshot (allow replay with a newly granted chance)
  let primarySnap: ProductEligibilitySnapshot | null = null;
  const eligibleUnitSnapshot: CartUnlockSnapshotItem[] = [];

  for (const [pid, qty] of qtyByProduct.entries()) {
    const snap = getProductEligibilitySnapshot(pid, userId);
    if (!snap) continue;
    if (!primarySnap) primarySnap = snap;
    const matchingLines = incomingSnapshot.filter((i) => i.productId === pid);
    if (matchingLines.length > 0) {
      for (const line of matchingLines) {
        eligibleUnitSnapshot.push({
          productId: pid,
          variantId: line.variantId ?? null,
          sizeCode: line.sizeCode || '',
          colorName: line.colorName || '',
          quantity: Math.max(1, line.quantity),
        });
      }
    } else {
      eligibleUnitSnapshot.push({ productId: pid, quantity: Math.max(1, qty) });
    }
  }

  if (!primarySnap || eligibleUnitSnapshot.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Add at least one eligible ready-made dress to your cart before starting ZENZE UNLOCK.',
      status: getCartUnlockStatus({
        userId,
        sessionKey: cleanKey,
        productIds: params.productIds,
        cartSnapshot: params.cartSnapshot,
      }),
    };
  }

  const runToken = `cu_${crypto.randomBytes(12).toString('hex')}`;
  const mysterySessionKey = `${CART_UNLOCK_MYSTERY_KEY_PREFIX}${runToken}`;
  const startedAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + CART_UNLOCK_DURATION_SECONDS * 1000).toISOString();
  const eligibleIds = Array.from(new Set(eligibleUnitSnapshot.map((s) => s.productId)));

  let selectedGameId = 0;
  let selectedGameTitle = 'ZENZE DINO RUNNER';
  let selectedGameEngineKey: GameEngineKey = 'dino_runner';
  let selectedGameEngineRef = '';
  let noGameAvailable = false;
  let noChancesAvailable = false;
  let concurrentActive: Record<string, unknown> | undefined;

  db.exec('BEGIN IMMEDIATE');
  try {
    concurrentActive = findActiveRun(userId, cleanKey);
    if (!concurrentActive) {
      // Clear any previous stale unconfirmed 'launching' rows for this caller and release their reserved chances
      const prevLaunching = userId
        ? (db
            .prepare(`SELECT id, run_token FROM zenze_cart_unlock_runs WHERE user_id = ? AND launch_state = 'launching'`)
            .all(userId) as Array<{ id: number; run_token: string }>)
        : (db
            .prepare(
              `SELECT id, run_token FROM zenze_cart_unlock_runs
               WHERE session_key = ? AND user_id IS NULL AND launch_state = 'launching'`
            )
            .all(cleanKey) as Array<{ id: number; run_token: string }>);
      for (const pl of prevLaunching) {
        const prevId = Number(pl.id);
        releaseUnconsumedChanceForRun(prevId);
        db.prepare(
          `UPDATE zenze_cart_unlock_runs
           SET status = 'abandoned',
               launch_state = 'failed',
               chance_id = NULL,
               discount_tier = CASE WHEN discount_tier = '' OR discount_tier IS NULL THEN 'LAUNCH_FAILED' ELSE discount_tier END,
               is_paused = 0,
               updated_at = datetime('now')
           WHERE id = ? AND launch_state = 'launching'`
        ).run(prevId);
        try {
          db.prepare(`DELETE FROM survival_sprint_attempts WHERE run_token = ? AND status = 'started'`).run(
            String(pl.run_token)
          );
        } catch {
          // ignore if table not initialized yet
        }
      }

      // Atomically claim one available cart-addition game chance (no daily limit!)
      const availableChance = userId
        ? (db
            .prepare(
              `SELECT id FROM zenze_dino_game_chances
               WHERE user_id = ? AND status = 'available' AND run_id IS NULL
               ORDER BY id ASC LIMIT 1`
            )
            .get(userId) as { id: number } | undefined)
        : (db
            .prepare(
              `SELECT id FROM zenze_dino_game_chances
               WHERE session_key = ? AND user_id IS NULL AND status = 'available' AND run_id IS NULL
               ORDER BY id ASC LIMIT 1`
            )
            .get(cleanKey) as { id: number } | undefined);

      if (!availableChance) {
        noChancesAvailable = true;
      } else {
        const usedNow = countUsedAttemptsToday(userId, cleanKey, dayKey);
        const selectedGameRow = resolveLockedDailyGameRow({
          userId,
          sessionKey: cleanKey,
          dayKey,
          publishedGameRows,
          requestedGameId,
          attemptsUsed: usedNow,
        });
        if (!selectedGameRow) {
          noGameAvailable = true;
        } else {
          selectedGameId = Number(selectedGameRow.id);
          selectedGameTitle = String(selectedGameRow.title || 'ZENZE Game');
          selectedGameEngineKey = String(selectedGameRow.engine_key || 'dino_runner') as GameEngineKey;
          selectedGameEngineRef = String(selectedGameRow.engine_ref || '');

          // Insert fresh session with status='active', launch_state='launching', chance_id linked & unconsumed.
          const insertRes = db
            .prepare(
              `INSERT INTO zenze_cart_unlock_runs (
                run_token, user_id, session_key, day_key, cart_id,
                selected_game_id, selected_game_title, selected_game_engine_key, selected_game_engine_ref,
                primary_product_id, primary_product_slug, eligible_product_ids_json,
                cart_snapshot_json, mystery_session_key, status, launch_state, is_paused, paused_remaining_sec,
                duration_limit_sec, started_at, expires_at, chance_id, chance_consumed
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'launching', 1, ?, ?, ?, ?, ?, 0)`
            )
            .run(
              runToken,
              userId,
              cleanKey,
              dayKey,
              cleanCartId,
              selectedGameId,
              selectedGameTitle,
              selectedGameEngineKey,
              selectedGameEngineRef,
              primarySnap.productId,
              primarySnap.slug,
              JSON.stringify(eligibleIds),
              JSON.stringify(eligibleUnitSnapshot),
              mysterySessionKey,
              CART_UNLOCK_DURATION_SECONDS,
              CART_UNLOCK_DURATION_SECONDS,
              startedAt,
              expiresAt,
              Number(availableChance.id)
            );
          const createdRunId = Number(insertRes.lastInsertRowid);
          const reserveRes = db
            .prepare(
              `UPDATE zenze_dino_game_chances
               SET status = 'reserved', run_id = ?
               WHERE id = ? AND status = 'available' AND run_id IS NULL`
            )
            .run(createdRunId, Number(availableChance.id));
          if (reserveRes.changes !== 1) {
            throw new Error('Could not reserve game chance atomically.');
          }
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }

  if (noGameAvailable) {
    return {
      ok: false,
      statusCode: 400,
      error: 'No published ZENZE UNLOCK games are currently available.',
      status: getCartUnlockStatus({
        userId,
        sessionKey: cleanKey,
        productIds: params.productIds,
        cartSnapshot: params.cartSnapshot,
      }),
    };
  }

  if (concurrentActive) {
    const run = hydrateRunRow(concurrentActive, now.getTime());
    const prod = db
      .prepare(`SELECT * FROM products WHERE id = ? AND is_published = 1`)
      .get(run.primaryProductId) as Record<string, unknown> | undefined;
    const runEngineStr = String(run.selectedGameEngineKey || 'dino_runner');
    const isStandalone3D =
      runEngineStr === 'dino_runner' ||
      runEngineStr === 'grand_meridian' ||
      runEngineStr === 'survival_sprint';
    const session =
      !isStandalone3D && prod
        ? buildCustomerMysterySessionResponse({
            productRow: prod,
            sessionKey: run.mysterySessionKey,
            userId,
          })
        : undefined;
    return {
      ok: true,
      resumed: true,
      run,
      session,
      status: getCartUnlockStatus({
        userId,
        sessionKey: cleanKey,
        productIds: params.productIds,
        cartSnapshot: params.cartSnapshot,
      }),
    };
  }

  if (noChancesAvailable) {
    return {
      ok: false,
      statusCode: 400,
      error: CART_UNLOCK_NO_CHANCES_MESSAGE,
      status: getCartUnlockStatus({
        userId,
        sessionKey: cleanKey,
        productIds: params.productIds,
        cartSnapshot: params.cartSnapshot,
      }),
    };
  }

  const selectedEngineStr = String(selectedGameEngineKey || 'dino_runner');
  const session =
    selectedEngineStr === 'dino_runner' ||
    selectedEngineStr === 'grand_meridian' ||
    selectedEngineStr === 'survival_sprint'
      ? undefined
      : buildCustomerMysterySessionResponse({
          productRow: primarySnap.productRow,
          sessionKey: mysterySessionKey,
          userId,
        });

  const createdRow = db
    .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
    .get(runToken) as Record<string, unknown>;

  return {
    ok: true,
    resumed: false,
    run: hydrateRunRow(createdRow, now.getTime()),
    session,
    status: getCartUnlockStatus({
      userId,
      sessionKey: cleanKey,
      productIds: params.productIds,
      cartSnapshot: params.cartSnapshot,
    }),
  };
}

export function confirmCartUnlockLaunch(params: {
  runToken: string;
  userId?: number | null;
  sessionKey?: string | null;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  alreadyActive?: boolean;
  run?: CartUnlockRunSummary;
  status?: CartUnlockStatusResponse;
} {
  const now = new Date();
  const nowIso = now.toISOString();
  expireStaleCartUnlockRecords(now);

  const token = String(params.runToken || '').trim();
  if (!token) {
    return { ok: false, statusCode: 400, error: 'Missing game session token.' };
  }

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();
  const dayKey = getKolkataDayKey(now);

  let errCode: number | undefined;
  let errMsg: string | undefined;
  let alreadyActive = false;
  let effectiveUserId: number | null = userId;
  let effectiveSessionKey = cleanKey;

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db
      .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
      .get(token) as Record<string, unknown> | undefined;

    if (!row) {
      errCode = 404;
      errMsg = 'Game session not found.';
    } else {
      const rowUserId = row.user_id ? Number(row.user_id) : null;
      const isOwner =
        (userId !== null && rowUserId === userId) ||
        (rowUserId === null && cleanKey !== '' && String(row.session_key) === cleanKey);
      if (!isOwner) {
        errCode = 403;
        errMsg = 'Not authorized to confirm this game session.';
      } else {
        effectiveUserId = rowUserId ?? userId;
        effectiveSessionKey = String(row.session_key);
        const rawStatus = String(row.status || '');
        const launchState = String(row.launch_state || 'confirmed');
        if (rawStatus === 'active' && launchState === 'confirmed') {
          // Idempotent: reconnect/refresh/duplicate callback MUST NOT reset timer or add another attempt
          alreadyActive = true;
        } else if (launchState === 'launching') {
          const runIdNum = Number(row.id);
          const durSec = Math.max(1, Number(row.duration_limit_sec || CART_UNLOCK_DURATION_SECONDS));
          const expiresIso = new Date(now.getTime() + durSec * 1000).toISOString();
          db.prepare(
            `UPDATE zenze_cart_unlock_runs
             SET status = 'active',
                 launch_state = 'confirmed',
                 day_key = ?,
                 is_paused = 0,
                 paused_at = NULL,
                 paused_remaining_sec = NULL,
                 started_at = ?,
                 expires_at = ?,
                 updated_at = datetime('now')
             WHERE id = ? AND launch_state = 'launching'`
          ).run(dayKey, nowIso, expiresIso, runIdNum);

          // Atomically consume this run's single reserved game chance exactly once upon gameplay start.
          consumeChanceForRunAtomic(runIdNum, nowIso);

          // Keep linked Survival Sprint attempt strictly synced to the confirmed 5:00 window
          try {
            db.prepare(
              `UPDATE survival_sprint_attempts
               SET started_at = ?, expires_at = ?, day_key = ?
               WHERE run_token = ? AND status = 'started'`
            ).run(nowIso, expiresIso, dayKey, token);
          } catch {
            // ignore if table not initialized yet
          }

          syncDailyGameAssignmentAttempts(
            effectiveUserId,
            effectiveSessionKey,
            dayKey,
            countUsedAttemptsToday(effectiveUserId, effectiveSessionKey, dayKey)
          );
        } else {
          errCode = 409;
          errMsg = 'This game session is no longer available to start.';
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }

  if (errCode) {
    return {
      ok: false,
      statusCode: errCode,
      error: errMsg,
      status: getCartUnlockStatus({
        userId: effectiveUserId,
        sessionKey: effectiveSessionKey,
      }),
    };
  }

  const updatedRow = db
    .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
    .get(token) as Record<string, unknown>;
  const run = hydrateRunRow(updatedRow, now.getTime());

  return {
    ok: true,
    alreadyActive,
    run,
    status: getCartUnlockStatus({
      userId: effectiveUserId,
      sessionKey: effectiveSessionKey,
      productIds: run.eligibleProductIds,
    }),
  };
}

export function failCartUnlockLaunch(params: {
  runToken: string;
  userId?: number | null;
  sessionKey?: string | null;
  reason?: string | null;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  ignoredBecauseActive?: boolean;
  run?: CartUnlockRunSummary;
  status?: CartUnlockStatusResponse;
} {
  const now = new Date();
  expireStaleCartUnlockRecords(now);

  const token = String(params.runToken || '').trim();
  if (!token) {
    return { ok: false, statusCode: 400, error: 'Missing game session token.' };
  }

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();

  let errCode: number | undefined;
  let errMsg: string | undefined;
  let ignoredBecauseActive = false;
  let effectiveUserId: number | null = userId;
  let effectiveSessionKey = cleanKey;

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db
      .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
      .get(token) as Record<string, unknown> | undefined;

    if (!row) {
      errCode = 404;
      errMsg = 'Game session not found.';
    } else {
      const rowUserId = row.user_id ? Number(row.user_id) : null;
      const isOwner =
        (userId !== null && rowUserId === userId) ||
        (rowUserId === null && cleanKey !== '' && String(row.session_key) === cleanKey);
      if (!isOwner) {
        errCode = 403;
        errMsg = 'Not authorized to update this game session.';
      } else {
        effectiveUserId = rowUserId ?? userId;
        effectiveSessionKey = String(row.session_key);
        const launchState = String(row.launch_state || 'confirmed');
        if (launchState === 'launching' && !Number(row.chance_consumed || 0)) {
          const runIdNum = Number(row.id);
          // Game failed to initialize before gameplay started — DO NOT consume the chance!
          releaseUnconsumedChanceForRun(runIdNum);
          db.prepare(
            `UPDATE zenze_cart_unlock_runs
             SET status = 'abandoned',
                 launch_state = 'failed',
                 chance_id = NULL,
                 discount_tier = CASE WHEN discount_tier = '' OR discount_tier IS NULL THEN 'LAUNCH_FAILED' ELSE discount_tier END,
                 is_paused = 0,
                 paused_at = NULL,
                 updated_at = datetime('now')
             WHERE id = ? AND launch_state = 'launching'`
          ).run(runIdNum);
          try {
            db.prepare(`DELETE FROM survival_sprint_attempts WHERE run_token = ? AND status = 'started'`).run(token);
          } catch {
            // ignore
          }
        } else {
          // NEVER refund or mark failed once gameplay has already started ('active' or terminal)
          ignoredBecauseActive = true;
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }

  if (errCode) {
    return { ok: false, statusCode: errCode, error: errMsg };
  }

  const updatedRow = db
    .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
    .get(token) as Record<string, unknown>;
  const run = hydrateRunRow(updatedRow, now.getTime());

  return {
    ok: true,
    ignoredBecauseActive,
    run,
    status: getCartUnlockStatus({
      userId: effectiveUserId,
      sessionKey: effectiveSessionKey,
      productIds: run.eligibleProductIds,
    }),
  };
}

export function getCartUnlockRunByToken(params: {
  runToken: string;
  userId?: number | null;
  sessionKey?: string | null;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  run?: CartUnlockRunSummary;
  session?: CustomerMysterySession;
} {
  const now = new Date();
  expireStaleCartUnlockRecords(now);
  const token = String(params.runToken || '').trim();
  const row = db
    .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
    .get(token) as Record<string, unknown> | undefined;
  if (!row) {
    return { ok: false, statusCode: 404, error: 'Game session not found.' };
  }

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();
  const rowUserId = row.user_id ? Number(row.user_id) : null;
  const isOwner =
    (userId !== null && rowUserId === userId) ||
    (rowUserId === null && cleanKey !== '' && String(row.session_key) === cleanKey);
  if (!isOwner) {
    return { ok: false, statusCode: 403, error: 'Not authorized to access this game session.' };
  }

  const run = hydrateRunRow(row, now.getTime());
  const prod = db
    .prepare(`SELECT * FROM products WHERE id = ? AND is_published = 1`)
    .get(run.primaryProductId) as Record<string, unknown> | undefined;
  const session = prod
    ? buildCustomerMysterySessionResponse({
        productRow: prod,
        sessionKey: run.mysterySessionKey,
        userId,
      })
    : undefined;

  return { ok: true, run, session };
}

export function pauseCartUnlockRun(_params: {
  runToken: string;
  userId?: number | null;
  sessionKey?: string | null;
  currentLevel?: unknown;
  currentSlotIndex?: unknown;
  completedLevels?: unknown;
  savedState?: unknown;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  run?: CartUnlockRunSummary;
  status?: CartUnlockStatusResponse;
} {
  return {
    ok: false,
    statusCode: 410,
    error: 'Pause is disabled across all ZENZE games. Use EXIT GAME to return directly to your cart.',
  };
}

export function resumeCartUnlockRun(_params: {
  runToken: string;
  userId?: number | null;
  sessionKey?: string | null;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  run?: CartUnlockRunSummary;
  session?: CustomerMysterySession;
  status?: CartUnlockStatusResponse;
} {
  return {
    ok: false,
    statusCode: 410,
    error: 'Resume is disabled across all ZENZE games. Start a new game session if you have available game chances.',
  };
}

export function reviveCartUnlockRun(params: {
  runToken: string;
  userId?: number | null;
  sessionKey?: string | null;
}): {
  ok: boolean;
  statusCode?: number;
  expired?: boolean;
  error?: string;
  run?: CartUnlockRunSummary;
  status?: CartUnlockStatusResponse;
} {
  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  expireStaleCartUnlockRecords(now);

  const token = String(params.runToken || '').trim();
  if (!token) {
    return { ok: false, statusCode: 400, error: 'Missing game session token.' };
  }

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();

  let errCode: number | undefined;
  let errMsg: string | undefined;
  let expiredFlag = false;
  let effectiveUserId: number | null = userId;
  let effectiveSessionKey = cleanKey;

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db
      .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
      .get(token) as Record<string, unknown> | undefined;

    if (!row) {
      errCode = 404;
      errMsg = 'Game session not found.';
    } else {
      const rowUserId = row.user_id ? Number(row.user_id) : null;
      const isOwner =
        (userId !== null && rowUserId === userId) ||
        (rowUserId === null && cleanKey !== '' && String(row.session_key) === cleanKey);
      if (!isOwner) {
        errCode = 403;
        errMsg = 'Not authorized to revive in this game session.';
      } else {
        effectiveUserId = rowUserId ?? userId;
        effectiveSessionKey = String(row.session_key);
        const runId = Number(row.id);
        const rawStatus = String(row.status || 'active');
        const engineKey = String(row.selected_game_engine_key || '');

        if (rawStatus !== 'active') {
          if (rawStatus === 'expired') {
            expiredFlag = true;
            errCode = 403;
            errMsg = 'Time limit expired (5:00). Mission ended.';
          } else {
            errCode = 409;
            errMsg = 'This game session is already finished and cannot be revived.';
          }
        } else if (engineKey !== 'grand_meridian' && engineKey !== 'survival_sprint') {
          errCode = 400;
          errMsg = 'Revive is not supported for this game mode.';
        } else {
          const currentRevives = Math.max(0, Number(row.revive_count || 0));
          const isPaused = Boolean(row.is_paused);
          const durationLimitSec = Number(row.duration_limit_sec || CART_UNLOCK_DURATION_SECONDS);
          const expiresMs = parseIsoMs(row.expires_at);
          const remainingSec = isPaused
            ? Math.max(
                0,
                Math.min(
                  durationLimitSec,
                  Math.floor(
                    row.paused_remaining_sec !== null && row.paused_remaining_sec !== undefined
                      ? Number(row.paused_remaining_sec)
                      : durationLimitSec
                  )
                )
              )
            : Math.max(0, Math.ceil((expiresMs - nowMs) / 1000));

          if (currentRevives >= CART_UNLOCK_MAX_REVIVES_PER_SESSION) {
            errCode = 409;
            errMsg = 'No revives remaining for this game session (5/5 used).';
          } else if (remainingSec <= 0) {
            applyAfter7mRewardsIfConfigured(row, now);
            db.prepare(
              `UPDATE zenze_cart_unlock_runs
               SET status = 'expired',
                   is_paused = 0,
                   paused_remaining_sec = 0,
                   discount_tier = CASE WHEN discount_tier = '' THEN 'After 5:00 / Incomplete' ELSE discount_tier END,
                   updated_at = datetime('now')
               WHERE id = ? AND status = 'active'`
            ).run(runId);
            expiredFlag = true;
            errCode = 403;
            errMsg = 'Time limit expired (5:00). Mission ended.';
          } else if (isPaused) {
            // Preserve paused remaining seconds strictly (never reset to 300)
            const nextExpiresAt = new Date(nowMs + remainingSec * 1000).toISOString();
            db.prepare(
              `UPDATE zenze_cart_unlock_runs
               SET death_count = COALESCE(death_count, 0) + 1,
                   revive_count = COALESCE(revive_count, 0) + 1,
                   last_revived_at = ?,
                   enemies_defeated = CASE WHEN selected_game_engine_key = 'grand_meridian' THEN 0 ELSE enemies_defeated END,
                   saved_state_json = CASE WHEN selected_game_engine_key = 'grand_meridian' THEN '{}' ELSE saved_state_json END,
                   is_paused = 0,
                   paused_at = NULL,
                   paused_remaining_sec = ?,
                   expires_at = ?,
                   updated_at = datetime('now')
               WHERE id = ? AND status = 'active' AND COALESCE(revive_count, 0) < ?`
            ).run(nowIso, remainingSec, nextExpiresAt, runId, CART_UNLOCK_MAX_REVIVES_PER_SESSION);
          } else {
            // Active run: NEVER modify started_at, expires_at, or duration_limit_sec.
            // Reset enemy objective to 0/10 for Grand Meridian so pre-revive kills cannot be replayed.
            db.prepare(
              `UPDATE zenze_cart_unlock_runs
               SET death_count = COALESCE(death_count, 0) + 1,
                   revive_count = COALESCE(revive_count, 0) + 1,
                   last_revived_at = ?,
                   enemies_defeated = CASE WHEN selected_game_engine_key = 'grand_meridian' THEN 0 ELSE enemies_defeated END,
                   saved_state_json = CASE WHEN selected_game_engine_key = 'grand_meridian' THEN '{}' ELSE saved_state_json END,
                   is_paused = 0,
                   paused_at = NULL,
                   updated_at = datetime('now')
               WHERE id = ? AND status = 'active' AND COALESCE(revive_count, 0) < ?`
            ).run(nowIso, runId, CART_UNLOCK_MAX_REVIVES_PER_SESSION);
          }
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }

  const updatedRow = db
    .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
    .get(token) as Record<string, unknown> | undefined;
  const run = updatedRow && errCode !== 403 && errCode !== 404
    ? hydrateRunRow(updatedRow, nowMs)
    : updatedRow && expiredFlag
      ? hydrateRunRow(updatedRow, nowMs)
      : undefined;

  if (errCode) {
    const status =
      expiredFlag && run
        ? getCartUnlockStatus({
            userId: effectiveUserId,
            sessionKey: effectiveSessionKey,
            productIds: run.eligibleProductIds,
          })
        : undefined;
    return {
      ok: false,
      statusCode: errCode,
      expired: expiredFlag || undefined,
      error: errMsg,
      run,
      status,
    };
  }

  const finalRun = hydrateRunRow(updatedRow!, nowMs);
  return {
    ok: true,
    run: finalRun,
    status: getCartUnlockStatus({
      userId: effectiveUserId,
      sessionKey: effectiveSessionKey,
      productIds: finalRun.eligibleProductIds,
    }),
  };
}

export function abandonCartUnlockRun(params: {
  runToken: string;
  userId?: number | null;
  sessionKey?: string | null;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  run?: CartUnlockRunSummary;
  status?: CartUnlockStatusResponse;
} {
  const now = new Date();
  expireStaleCartUnlockRecords(now);

  const token = String(params.runToken || '').trim();
  if (!token) {
    return { ok: false, statusCode: 400, error: 'Missing game session token.' };
  }

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();

  let errCode: number | undefined;
  let errMsg: string | undefined;
  let effectiveUserId: number | null = userId;
  let effectiveSessionKey = cleanKey;

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db
      .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
      .get(token) as Record<string, unknown> | undefined;

    if (!row) {
      errCode = 404;
      errMsg = 'Game session not found.';
    } else {
      const rowUserId = row.user_id ? Number(row.user_id) : null;
      const isOwner =
        (userId !== null && rowUserId === userId) ||
        (rowUserId === null && cleanKey !== '' && String(row.session_key) === cleanKey);
      if (!isOwner) {
        errCode = 403;
        errMsg = 'Not authorized to exit this game session.';
      } else {
        effectiveUserId = rowUserId ?? userId;
        effectiveSessionKey = String(row.session_key);
        const rawStatus = String(row.status || 'active');
        if (rawStatus === 'active') {
          const runIdNum = Number(row.id);
          const nowIso = now.toISOString();
          consumeChanceForRunAtomic(runIdNum, nowIso);
          db.prepare(
            `UPDATE zenze_cart_unlock_runs
             SET status = 'abandoned',
                 launch_state = CASE WHEN launch_state = 'launching' THEN 'confirmed' ELSE launch_state END,
                 discount_tier = CASE WHEN discount_tier = '' OR discount_tier IS NULL THEN 'EXITED' ELSE discount_tier END,
                 completed_at = COALESCE(completed_at, ?),
                 is_paused = 0,
                 paused_at = NULL,
                 paused_remaining_sec = NULL,
                 updated_at = datetime('now')
             WHERE id = ? AND status = 'active'`
          ).run(nowIso, runIdNum);
          try {
            db.prepare(
              `UPDATE survival_sprint_attempts
               SET status = 'failed',
                   fail_reason = 'abandoned',
                   completed_at = COALESCE(completed_at, ?)
               WHERE run_token = ? AND status = 'started'`
            ).run(now.toISOString(), token);
          } catch {
            // ignore if table not initialized
          }
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }

  if (errCode) {
    return { ok: false, statusCode: errCode, error: errMsg };
  }

  const updatedRow = db
    .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
    .get(token) as Record<string, unknown>;
  const run = hydrateRunRow(updatedRow, now.getTime());

  return {
    ok: true,
    run,
    status: getCartUnlockStatus({
      userId: effectiveUserId,
      sessionKey: effectiveSessionKey,
      productIds: run.eligibleProductIds,
    }),
  };
}

export function assertCartUnlockMysteryRunActive(mysterySessionKey: string): {
  ok: boolean;
  error?: string;
  statusCode?: number;
  expiresAt?: string;
} {
  const clean = String(mysterySessionKey || '').trim();
  if (!clean.startsWith(CART_UNLOCK_MYSTERY_KEY_PREFIX)) {
    return { ok: true };
  }
  const now = new Date();
  expireStaleCartUnlockRecords(now);
  const row = db
    .prepare(`SELECT status, launch_state, is_paused, expires_at FROM zenze_cart_unlock_runs WHERE mystery_session_key = ?`)
    .get(clean) as { status: string; launch_state?: string; is_paused?: number; expires_at: string } | undefined;
  if (!row) {
    return { ok: false, statusCode: 404, error: 'Game session not found.' };
  }
  const launchState = String(row.launch_state || 'confirmed');
  if (launchState === 'launching') {
    return { ok: true, expiresAt: row.expires_at };
  }
  if (launchState === 'failed') {
    return { ok: false, statusCode: 409, error: 'Game failed to launch. Please try again.' };
  }
  if (row.status === 'abandoned' || (row.status === 'active' && Boolean(row.is_paused))) {
    return {
      ok: false,
      statusCode: 409,
      error: 'This game session has ended and cannot be continued.',
      expiresAt: row.expires_at,
    };
  }
  if (row.status === 'expired' || parseIsoMs(row.expires_at) <= now.getTime()) {
    return {
      ok: false,
      statusCode: 403,
      error: 'Time limit expired (5:00). Your previously earned valid offers remain saved.',
      expiresAt: row.expires_at,
    };
  }
  return { ok: true, expiresAt: row.expires_at };
}

export function completeCartUnlockRun(params: {
  runToken: string;
  userId?: number | null;
  sessionKey?: string | null;
  grandMeridianResult?: {
    enemiesDefeated?: number;
    heroHp?: number;
    ammoCollected?: number;
  } | null;
  dinoResult?: {
    score?: number;
    obstaclesCleared?: number;
    gemsCollected?: number;
    runElapsedMs?: number;
    endedReason?: 'collision' | 'completed' | 'exit';
  } | null;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  run?: CartUnlockRunSummary;
  status?: CartUnlockStatusResponse;
} {
  const now = new Date();
  expireStaleCartUnlockRecords(now);
  const settings = getCartUnlockSettings();
  const token = String(params.runToken || '').trim();
  const row = db
    .prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE run_token = ?`)
    .get(token) as Record<string, unknown> | undefined;
  if (!row) {
    return { ok: false, statusCode: 404, error: 'Game session not found.' };
  }

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim() || String(row.session_key);
  const rowUserId = row.user_id ? Number(row.user_id) : null;
  const isOwner =
    (userId !== null && rowUserId === userId) ||
    (rowUserId === null && String(row.session_key) === cleanKey);
  if (!isOwner) {
    return { ok: false, statusCode: 403, error: 'Not authorized to finalize this game session.' };
  }

  const runId = Number(row.id);
  const currentStatus = String(row.status);
  if (currentStatus === 'completed' || currentStatus === 'expired' || currentStatus === 'abandoned') {
    const run = hydrateRunRow(row, now.getTime());
    return {
      ok: true,
      run,
      status: getCartUnlockStatus({
        userId: rowUserId ?? userId,
        sessionKey: String(row.session_key),
        productIds: run.eligibleProductIds,
      }),
    };
  }

  const isCurrentlyPaused = currentStatus === 'active' && Boolean(row.is_paused);
  const expiresMs = parseIsoMs(row.expires_at);
  const runEngineKey = String(row.selected_game_engine_key || 'dino_runner');

  // ==================== ZENZE DINO RUNNER (3D Milestone Rewards) ====================
  if (runEngineKey === 'dino_runner') {
    if (!params.dinoResult) {
      return { ok: false, statusCode: 400, error: 'Missing Dino Runner result payload.' };
    }
    const rawScore = Math.floor(Number(params.dinoResult.score ?? 0));
    const startedMs = parseIsoMs(row.started_at);
    const serverElapsedMs = Math.max(0, now.getTime() - startedMs);
    const plausibility = isPlausibleDinoRun({
      score: rawScore,
      elapsedMs: serverElapsedMs,
    });
    if (!plausibility.ok) {
      return {
        ok: false,
        statusCode: 400,
        error: plausibility.reason || 'Score could not be validated by the server.',
      };
    }

    const milestone = getHighestDinoMilestone(rawScore);
    const completionDurationSec = Math.max(1, Math.round(serverElapsedMs / 1000));
    const effectiveUserId = rowUserId ?? userId;
    const effectiveSessionKey = String(row.session_key);
    const nowIso = now.toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      const freshRow = db
        .prepare(`SELECT status, chance_consumed FROM zenze_cart_unlock_runs WHERE id = ?`)
        .get(runId) as { status: string; chance_consumed?: number } | undefined;
      if (!freshRow || freshRow.status !== 'active') {
        db.exec('COMMIT');
        const alreadyFinalRow = db.prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE id = ?`).get(runId) as Record<string, unknown>;
        const alreadyFinalRun = hydrateRunRow(alreadyFinalRow, now.getTime());
        return {
          ok: true,
          run: alreadyFinalRun,
          status: getCartUnlockStatus({
            userId: effectiveUserId,
            sessionKey: effectiveSessionKey,
            productIds: alreadyFinalRun.eligibleProductIds,
          }),
        };
      }

      // Atomically consume this run's single reserved chance (no-op if already consumed on confirmLaunch)
      consumeChanceForRunAtomic(runId, nowIso);

      let snapshot: CartUnlockSnapshotItem[] = [];
      try {
        snapshot = normalizeCartSnapshot(JSON.parse(String(row.cart_snapshot_json || '[]')));
      } catch {
        snapshot = [];
      }
      if (snapshot.length === 0) {
        try {
          const ids = normalizeProductIds(JSON.parse(String(row.eligible_product_ids_json || '[]')));
          snapshot = ids.map((productId) => ({ productId, quantity: 1 }));
        } catch {
          snapshot = [];
        }
      }

      const legacyBlocked = getBlockedProductIdsForDuplicateGuard({
        userId: effectiveUserId,
        sessionKey: effectiveSessionKey,
      });
      const activeUnitCounts = getActiveUnitCountsByProduct({
        userId: effectiveUserId,
        sessionKey: effectiveSessionKey,
      });
      const offerExpiresAt = new Date(now.getTime() + settings.offerValidityHours * 3600 * 1000).toISOString();

      // Unified cart-level Dino reward calculation:
      // - score < 700 → Guaranteed ₹50 OFF (regardless of 1, 2, or 3+ eligible dresses)
      // - 1 eligible dress unit → individual dress reward config
      // - 2 eligible dress units → higher of the two (applied once)
      // - 3+ eligible dress units → cart-level 3+ reward config (default ₹150/₹200/₹270)
      const dinoSummary = computeDinoSummaryForSnapshot({
        verifiedScore: rawScore,
        items: snapshot,
        userId: effectiveUserId,
      });

      const insertDinoReward = db.prepare(
        `INSERT OR IGNORE INTO zenze_cart_unlock_rewards (
          run_id, user_id, session_key, product_id,
          normal_price, admin_special_price, unlocked_price, discount_amount,
          discount_per_unit, quantity_allocated, quantity_redeemed,
          variant_id, size_code, color_name,
          reward_multiplier, discount_tier, reward_source, status, expires_at, unlocked_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?, ?, ?, 'dino_runner', 'active', ?, ?)`
      );

      if (dinoSummary.eligibleDressCount > 0 && dinoSummary.discountAmount > 0 && dinoSummary.selectedProductId) {
        const primaryItem =
          snapshot.find((s) => s.productId === dinoSummary.selectedProductId) || snapshot[0];
        const unlockedTotal = Math.max(0, dinoSummary.eligiblePayableTotal - dinoSummary.discountAmount);
        const multiplier =
          dinoSummary.eligiblePayableTotal > 0
            ? Math.round((dinoSummary.discountAmount / dinoSummary.eligiblePayableTotal) * 100) / 100
            : 0;

        insertDinoReward.run(
          runId,
          effectiveUserId,
          effectiveSessionKey,
          dinoSummary.selectedProductId,
          dinoSummary.eligiblePayableTotal,
          unlockedTotal,
          unlockedTotal,
          dinoSummary.discountAmount,
          dinoSummary.discountAmount,
          primaryItem?.variantId ?? null,
          primaryItem?.sizeCode || '',
          primaryItem?.colorName || '',
          multiplier,
          dinoSummary.calculationLabel,
          offerExpiresAt,
          nowIso
        );
      }

      const rewardsSnapshot = (
        db.prepare(`SELECT * FROM zenze_cart_unlock_rewards WHERE run_id = ? ORDER BY id ASC`).all(runId) as Array<
          Record<string, unknown>
        >
      ).map(hydrateRewardRow);

      const tierLabel = dinoSummary.eligibleDressCount > 0
        ? dinoSummary.calculationLabel
        : milestone > 0
          ? `Score ${milestone}+`
          : 'Guaranteed ₹50 Reward';
      db.prepare(
        `UPDATE zenze_cart_unlock_runs
         SET status = 'completed',
             launch_state = CASE WHEN launch_state = 'launching' THEN 'confirmed' ELSE launch_state END,
             chance_consumed = 1,
             is_paused = 0,
             paused_at = NULL,
             completed_at = ?,
             completion_duration_sec = ?,
             discount_tier = ?,
             reward_multiplier = ?,
             dino_score = ?,
             dino_milestone = ?,
             dino_elapsed_ms = ?,
             rewards_json = ?,
             updated_at = datetime('now')
         WHERE id = ? AND status = 'active'`
      ).run(
        nowIso,
        completionDurationSec,
        tierLabel,
        milestone === 2500 ? 1 : milestone === 1500 ? 0.6 : milestone === 700 ? 0.28 : 0,
        rawScore,
        milestone,
        serverElapsedMs,
        JSON.stringify(rewardsSnapshot),
        runId
      );
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }

    const updatedRow = db.prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE id = ?`).get(runId) as Record<string, unknown>;
    const run = hydrateRunRow(updatedRow, now.getTime());
    return {
      ok: true,
      run,
      status: getCartUnlockStatus({
        userId: effectiveUserId,
        sessionKey: effectiveSessionKey,
        productIds: run.eligibleProductIds,
      }),
    };
  }

  if (!isCurrentlyPaused && now.getTime() > expiresMs - 3000) {
    const awardedCount = applyAfter7mRewardsIfConfigured(row, now);
    const durSec = Math.max(1, Number(row.duration_limit_sec || CART_UNLOCK_DURATION_SECONDS));
    const expiredRewards = (
      db.prepare(`SELECT * FROM zenze_cart_unlock_rewards WHERE run_id = ? ORDER BY id ASC`).all(runId) as Array<
        Record<string, unknown>
      >
    ).map(hydrateRewardRow);
    const tierLabel =
      expiredRewards.length > 0 || awardedCount > 0
        ? 'Guaranteed Reward (5:00 Complete)'
        : 'After 5:00 / Incomplete';
    db.prepare(
      `UPDATE zenze_cart_unlock_runs
       SET status = 'expired',
           is_paused = 0,
           completed_at = COALESCE(completed_at, ?),
           completion_duration_sec = COALESCE(completion_duration_sec, ?),
           discount_tier = ?,
           rewards_json = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(now.toISOString(), durSec, tierLabel, JSON.stringify(expiredRewards), runId);
    const expiredRow = db.prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE id = ?`).get(runId) as Record<string, unknown>;
    const run = hydrateRunRow(expiredRow, now.getTime());
    return {
      ok: true,
      run,
      status: getCartUnlockStatus({
        userId: rowUserId ?? userId,
        sessionKey: String(row.session_key),
        productIds: run.eligibleProductIds,
      }),
    };
  }

  // Legacy engine completion guards (kept safe for historical runs)
  if (runEngineKey === 'grand_meridian') {
    const gmRes = params.grandMeridianResult;
    const defeated = Number(gmRes?.enemiesDefeated ?? 0);
    const hpLeft = Number(gmRes?.heroHp ?? 0);
    if (!Number.isFinite(defeated) || defeated < 10 || !Number.isFinite(hpLeft) || hpLeft <= 0) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Defeat all 10 enemies with health remaining to complete Grand Meridian: Solo Survivor.',
      };
    }
  } else if (runEngineKey === 'survival_sprint') {
    const verified = verifySurvivalSprintRunCompletedServerSide(token);
    if (!verified.ok) {
      return {
        ok: false,
        statusCode: 400,
        error: verified.error || 'Complete SURVIVAL SPRINT before claiming rewards.',
      };
    }
  } else {
    // Verify ALL 5 levels were genuinely completed on the server
    const completedLevelsRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM customer_mystery_level_states
         WHERE session_key = ? AND target_type = 'product' AND target_id = ? AND status = 'Completed'`
      )
      .get(String(row.mystery_session_key), Number(row.primary_product_id)) as { cnt: number };

    if (Number(completedLevelsRow?.cnt || 0) < CART_UNLOCK_LEVEL_COUNT) {
      return {
        ok: false,
        statusCode: 400,
        error: `Complete all ${CART_UNLOCK_LEVEL_COUNT} levels before claiming rewards.`,
      };
    }
  }

  // Exclude paused duration: compute active elapsed seconds from remaining server time
  const durationLimitSec = Number(row.duration_limit_sec || CART_UNLOCK_DURATION_SECONDS);
  const remainingSecNow = isCurrentlyPaused
    ? Math.max(
        0,
        Math.min(
          durationLimitSec,
          Math.floor(
            row.paused_remaining_sec !== null && row.paused_remaining_sec !== undefined
              ? Number(row.paused_remaining_sec)
              : durationLimitSec
          )
        )
      )
    : Math.max(0, Math.ceil((expiresMs - now.getTime()) / 1000));
  const completionDurationSec = Math.min(
    durationLimitSec,
    Math.max(1, durationLimitSec - remainingSecNow)
  );
  const band = resolveTimeBand(completionDurationSec, false);

  let snapshot: CartUnlockSnapshotItem[] = [];
  try {
    snapshot = normalizeCartSnapshot(JSON.parse(String(row.cart_snapshot_json || '[]')));
  } catch {
    snapshot = [];
  }
  if (snapshot.length === 0) {
    try {
      const ids = normalizeProductIds(JSON.parse(String(row.eligible_product_ids_json || '[]')));
      snapshot = ids.map((productId) => ({ productId, quantity: 1 }));
    } catch {
      snapshot = [];
    }
  }

  const effectiveUserId = rowUserId ?? userId;
  const effectiveSessionKey = String(row.session_key);
  const legacyBlocked = getBlockedProductIdsForDuplicateGuard({
    userId: effectiveUserId,
    sessionKey: effectiveSessionKey,
  });
  const offerExpiresAt = new Date(now.getTime() + settings.offerValidityHours * 3600 * 1000).toISOString();

  const insertReward = db.prepare(
    `INSERT OR IGNORE INTO zenze_cart_unlock_rewards (
      run_id, user_id, session_key, product_id,
      normal_price, admin_special_price, unlocked_price, discount_amount,
      discount_per_unit, quantity_allocated, quantity_redeemed,
      variant_id, size_code, color_name,
      reward_multiplier, discount_tier, reward_source, status, expires_at, unlocked_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'completion', 'active', ?, ?)`
  );

  for (const item of snapshot) {
    if (legacyBlocked.has(item.productId)) continue;
    const snap = getProductEligibilitySnapshot(item.productId, effectiveUserId);
    if (!snap) continue;
    const calc = computeProductRewardForBand(snap, completionDurationSec, false);
    if (calc.discountPerUnit <= 0) continue;

    const qty = Math.max(1, item.quantity);
    insertReward.run(
      runId,
      effectiveUserId,
      effectiveSessionKey,
      item.productId,
      snap.normalPrice,
      snap.adminSpecialPrice,
      calc.unlockedPrice,
      calc.discountPerUnit * qty,
      calc.discountPerUnit,
      qty,
      item.variantId ?? null,
      item.sizeCode || '',
      item.colorName || '',
      calc.multiplier,
      calc.tier,
      offerExpiresAt,
      now.toISOString()
    );
  }

  const rewardsSnapshot = (
    db.prepare(`SELECT * FROM zenze_cart_unlock_rewards WHERE run_id = ? ORDER BY id ASC`).all(runId) as Array<
      Record<string, unknown>
    >
  ).map(hydrateRewardRow);

  const avgMultiplier =
    rewardsSnapshot.length > 0
      ? Math.round(
          (rewardsSnapshot.reduce((s, r) => s + r.rewardMultiplier, 0) / rewardsSnapshot.length) * 100
        ) / 100
      : band.fallbackMultiplier;

  const finalEnemiesDefeated = runEngineKey === 'grand_meridian' ? 10 : Number(row.enemies_defeated || 0);
  db.prepare(
    `UPDATE zenze_cart_unlock_runs
     SET status = 'completed',
         is_paused = 0,
         paused_at = NULL,
         completed_at = ?,
         completion_duration_sec = ?,
         discount_tier = ?,
         reward_multiplier = ?,
         rewards_json = ?,
         enemies_defeated = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    now.toISOString(),
    completionDurationSec,
    band.tier,
    avgMultiplier,
    JSON.stringify(rewardsSnapshot),
    finalEnemiesDefeated,
    runId
  );

  const updatedRow = db.prepare(`SELECT * FROM zenze_cart_unlock_runs WHERE id = ?`).get(runId) as Record<string, unknown>;
  const run = hydrateRunRow(updatedRow, now.getTime());

  return {
    ok: true,
    run,
    status: getCartUnlockStatus({
      userId: effectiveUserId,
      sessionKey: effectiveSessionKey,
      productIds: run.eligibleProductIds,
    }),
  };
}

export function computeDinoSummaryForSnapshot(params: {
  verifiedScore: number;
  items: Array<{ productId: number; quantity: number; unitNormalPrice?: number }>;
  userId?: number | null;
}): DinoRewardSummary {
  const settings = getCartUnlockSettings();
  const cart3PlusConfig: DinoCart3PlusConfig = {
    discountAt700: settings.dinoCart3Plus700,
    discountAt1500: settings.dinoCart3Plus1500,
    discountAt2500: settings.dinoCart3Plus2500,
  };
  const eligibleUnits: DinoEligibleDressUnit[] = [];
  for (const item of params.items) {
    const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
    if (qty <= 0) continue;
    const snap = getProductEligibilitySnapshot(Number(item.productId), params.userId ?? null);
    if (!snap || !snap.dinoRewards.enabled) continue;
    const unitPrice =
      item.unitNormalPrice !== undefined && Number(item.unitNormalPrice) > 0
        ? Number(item.unitNormalPrice)
        : snap.normalPrice;
    if (unitPrice <= 0) continue;
    for (let i = 0; i < qty; i += 1) {
      eligibleUnits.push({
        productId: snap.productId,
        productName: snap.name,
        unitNormalPrice: unitPrice,
        dinoRewards: snap.dinoRewards,
      });
    }
  }
  return calculateDinoCartReward({
    verifiedScore: params.verifiedScore,
    eligibleUnits,
    cart3PlusConfig,
  });
}

/**
 * Authoritative live cart-level Dino Runner discount calculator.
 * Uses verified server-stored run scores (`zenze_cart_unlock_runs.dino_score`),
 * live product reward settings, live Admin 3+ cart reward settings, and current cart quantities.
 * Picks the single best active unredeemed Dino run (never stacks multiple runs).
 */
export function calculateDinoCartDiscountForCaller(params: {
  userId?: number | null;
  sessionKey?: string | null;
  items: Array<{ productId: number; quantity: number; unitNormalPrice?: number }>;
}): {
  runId: number | null;
  discountAmount: number;
  summary: DinoRewardSummary | null;
} {
  const nowIso = new Date().toISOString();
  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();
  if (!userId && !cleanKey) {
    return { runId: null, discountAmount: 0, summary: null };
  }
  if (!Array.isArray(params.items) || params.items.length === 0) {
    return { runId: null, discountAmount: 0, summary: null };
  }

  const candidateRuns = userId
    ? (db
        .prepare(
          `SELECT r.id AS run_id, r.dino_score
           FROM zenze_cart_unlock_runs r
           WHERE r.selected_game_engine_key = 'dino_runner'
             AND r.status = 'completed'
             AND (r.user_id = ? ${cleanKey ? `OR (r.user_id IS NULL AND r.session_key = ?)` : ''})
             AND EXISTS (
               SELECT 1 FROM zenze_cart_unlock_rewards rw
               WHERE rw.run_id = r.id
                 AND rw.reward_source = 'dino_runner'
                 AND rw.status = 'active'
                 AND rw.quantity_redeemed < rw.quantity_allocated
                 AND (rw.expires_at IS NULL OR rw.expires_at > ?)
             )
           ORDER BY r.id DESC`
        )
        .all(...(cleanKey ? [userId, cleanKey, nowIso] : [userId, nowIso])) as Array<{
        run_id: number;
        dino_score: number;
      }>)
    : (db
        .prepare(
          `SELECT r.id AS run_id, r.dino_score
           FROM zenze_cart_unlock_runs r
           WHERE r.selected_game_engine_key = 'dino_runner'
             AND r.status = 'completed'
             AND r.user_id IS NULL
             AND r.session_key = ?
             AND EXISTS (
               SELECT 1 FROM zenze_cart_unlock_rewards rw
               WHERE rw.run_id = r.id
                 AND rw.reward_source = 'dino_runner'
                 AND rw.status = 'active'
                 AND rw.quantity_redeemed < rw.quantity_allocated
                 AND (rw.expires_at IS NULL OR rw.expires_at > ?)
             )
           ORDER BY r.id DESC`
        )
        .all(cleanKey, nowIso) as Array<{ run_id: number; dino_score: number }>);

  if (candidateRuns.length === 0) {
    return { runId: null, discountAmount: 0, summary: null };
  }

  let bestRunId: number | null = null;
  let bestSummary: DinoRewardSummary | null = null;
  for (const run of candidateRuns) {
    const summary = computeDinoSummaryForSnapshot({
      verifiedScore: Math.max(0, Math.floor(Number(run.dino_score || 0))),
      items: params.items,
      userId,
    });
    if (!bestSummary || summary.discountAmount > bestSummary.discountAmount) {
      bestRunId = Number(run.run_id);
      bestSummary = summary;
    }
  }

  return {
    runId: bestRunId,
    discountAmount: bestSummary ? bestSummary.discountAmount : 0,
    summary: bestSummary,
  };
}

/**
 * Atomically marks a single completed Dino Runner run's active reward row(s) as redeemed.
 * Returns { ok: false } if already redeemed or unauthorized so caller can abort/prevent duplicates.
 */
export function redeemDinoCartRewardForOrderAtomic(params: {
  runId: number;
  orderId: number;
  userId?: number | null;
  sessionKey?: string | null;
}): { ok: boolean; rowsUpdated: number } {
  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();
  if (!params.runId || !params.orderId) {
    return { ok: false, rowsUpdated: 0 };
  }

  const info = userId
    ? db
        .prepare(
          `UPDATE zenze_cart_unlock_rewards
           SET quantity_redeemed = quantity_allocated,
               status = 'redeemed',
               redeemed_order_id = ?
           WHERE run_id = ?
             AND reward_source = 'dino_runner'
             AND status = 'active'
             AND quantity_redeemed < quantity_allocated
             AND (user_id = ? ${cleanKey ? `OR (user_id IS NULL AND session_key = ?)` : ''})`
        )
        .run(...(cleanKey ? [params.orderId, params.runId, userId, cleanKey] : [params.orderId, params.runId, userId]))
    : db
        .prepare(
          `UPDATE zenze_cart_unlock_rewards
           SET quantity_redeemed = quantity_allocated,
               status = 'redeemed',
               redeemed_order_id = ?
           WHERE run_id = ?
             AND reward_source = 'dino_runner'
             AND status = 'active'
             AND quantity_redeemed < quantity_allocated
             AND user_id IS NULL
             AND session_key = ?`
        )
        .run(params.orderId, params.runId, cleanKey);

  const rowsUpdated = Number(info.changes || 0);
  return { ok: rowsUpdated > 0, rowsUpdated };
}

export function redeemCartUnlockRewardForOrder(params: {
  productId: number;
  quantity?: number;
  orderId: number;
  userId?: number | null;
  sessionKey?: string | null;
}): void {
  let remaining = Math.max(1, Math.floor(params.quantity || 1));
  const rewards = getActiveCartUnlockRewardsForCaller({
    userId: params.userId,
    sessionKey: params.sessionKey,
  }).filter(
    (r) =>
      r.rewardSource !== 'dino_runner' &&
      r.productId === Number(params.productId) &&
      r.quantityAvailable > 0
  );

  for (const r of rewards) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, r.quantityAvailable);
    const nextRedeemed = r.quantityRedeemed + take;
    const nextStatus = nextRedeemed >= r.quantityAllocated ? 'redeemed' : 'active';
    db.prepare(
      `UPDATE zenze_cart_unlock_rewards
       SET quantity_redeemed = ?, status = ?, redeemed_order_id = ?
       WHERE id = ? AND status = 'active'`
    ).run(nextRedeemed, nextStatus, params.orderId, r.id);
    remaining -= take;
  }
}

export function getAdminCartUnlockOverview(): AdminCartUnlockOverview {
  const now = new Date();
  expireStaleCartUnlockRecords(now);
  const dayKey = getKolkataDayKey(now);
  const settings = getCartUnlockSettings();

  const runStats = db
    .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
           SUM(CASE WHEN status IN ('expired', 'abandoned') THEN 1 ELSE 0 END) AS expired_failed,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active
         FROM zenze_cart_unlock_runs
         WHERE COALESCE(launch_state, 'confirmed') = 'confirmed'`
    )
    .get() as { total: number; completed: number; expired_failed: number; active: number };

  const rewardStats = db
    .prepare(
      `SELECT
         COALESCE(SUM(discount_amount), 0) AS total_discounts,
         SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS waiting,
         SUM(CASE WHEN status = 'expired' THEN 1 ELSE 0 END) AS expired,
         SUM(CASE WHEN status = 'redeemed' THEN 1 ELSE 0 END) AS redeemed
       FROM zenze_cart_unlock_rewards`
    )
    .get() as { total_discounts: number; waiting: number; expired: number; redeemed: number };

  const ordersUsingRow = db
    .prepare(`SELECT COUNT(DISTINCT redeemed_order_id) AS cnt FROM zenze_cart_unlock_rewards WHERE redeemed_order_id IS NOT NULL`)
    .get() as { cnt: number };

  const customerRows = db
    .prepare(
      `SELECT
         r.user_id,
         COALESCE(u.name, 'Guest Visitor') AS customer_name,
         COALESCE(u.email, r.session_key) AS customer_email,
         SUM(CASE WHEN r.day_key = ? THEN 1 ELSE 0 END) AS used_today,
         SUM(CASE WHEN r.day_key = ? AND r.status = 'completed' THEN 1 ELSE 0 END) AS completed_today,
         SUM(CASE WHEN r.day_key = ? AND r.status IN ('expired', 'abandoned') THEN 1 ELSE 0 END) AS expired_today,
         COUNT(*) AS lifetime_attempts
       FROM zenze_cart_unlock_runs r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE COALESCE(r.launch_state, 'confirmed') = 'confirmed'
       GROUP BY COALESCE(CAST(r.user_id AS TEXT), r.session_key)
       ORDER BY used_today DESC, lifetime_attempts DESC
       LIMIT 50`
    )
    .all(dayKey, dayKey, dayKey) as Array<Record<string, unknown>>;

  const productRows = db
    .prepare(
      `SELECT
         rw.product_id,
         COALESCE(p.name, 'Product #' || rw.product_id) AS product_name,
         COUNT(*) AS offer_count,
         COALESCE(SUM(rw.discount_amount), 0) AS total_discount,
         SUM(CASE WHEN rw.status = 'redeemed' THEN 1 ELSE 0 END) AS redeemed_cnt,
         SUM(CASE WHEN rw.status = 'active' THEN 1 ELSE 0 END) AS active_cnt,
         SUM(CASE WHEN rw.status = 'expired' THEN 1 ELSE 0 END) AS expired_cnt
       FROM zenze_cart_unlock_rewards rw
       LEFT JOIN products p ON p.id = rw.product_id
       GROUP BY rw.product_id
       ORDER BY total_discount DESC
       LIMIT 50`
    )
    .all() as Array<Record<string, unknown>>;

  const recentRunsRaw = db
    .prepare(
      `SELECT
         r.*,
         COALESCE(u.email, r.session_key) AS customer_label,
         (SELECT COUNT(*) FROM zenze_cart_unlock_rewards rw WHERE rw.run_id = r.id) AS reward_cnt,
         (SELECT COALESCE(SUM(discount_amount), 0) FROM zenze_cart_unlock_rewards rw WHERE rw.run_id = r.id) AS total_disc
       FROM zenze_cart_unlock_runs r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE COALESCE(r.launch_state, 'confirmed') = 'confirmed'
       ORDER BY r.id DESC
       LIMIT 40`
    )
    .all() as Array<Record<string, unknown>>;

  const orderRows = db
    .prepare(
      `SELECT DISTINCT
         o.id AS order_id,
         o.order_number,
         o.customer_name,
         o.customer_email,
         o.total_amount,
         o.discount_total,
         o.created_at
       FROM orders o
       JOIN zenze_cart_unlock_rewards rw ON rw.redeemed_order_id = o.id
       ORDER BY o.id DESC
       LIMIT 40`
    )
    .all() as Array<Record<string, unknown>>;

  return {
    settings,
    dayKey,
    totals: {
      totalAttempts: Number(runStats?.total || 0),
      completedGames: Number(runStats?.completed || 0),
      expiredOrFailedGames: Number(runStats?.expired_failed || 0),
      activeGames: Number(runStats?.active || 0),
      totalDiscountsEarned: Math.round(Number(rewardStats?.total_discounts || 0)),
      activeWaitingOffers: Number(rewardStats?.waiting || 0),
      expiredOffers: Number(rewardStats?.expired || 0),
      redeemedOffers: Number(rewardStats?.redeemed || 0),
      ordersUsingUnlock: Number(ordersUsingRow?.cnt || 0),
    },
    customerDailyUsage: customerRows.map((c) => {
      const usedToday = Number(c.used_today || 0);
      return {
        userId: c.user_id != null ? Number(c.user_id) : null,
        customerName: String(c.customer_name || 'Guest'),
        customerEmail: String(c.customer_email || ''),
        dayKey,
        usedToday,
        remainingToday: 0,
        completedToday: Number(c.completed_today || 0),
        expiredToday: Number(c.expired_today || 0),
        totalLifetimeAttempts: Number(c.lifetime_attempts || 0),
      };
    }),
    productDiscountsSummary: productRows.map((p) => ({
      productId: Number(p.product_id),
      productName: String(p.product_name || ''),
      offerCount: Number(p.offer_count || 0),
      totalDiscountAmount: Math.round(Number(p.total_discount || 0)),
      redeemedCount: Number(p.redeemed_cnt || 0),
      activeCount: Number(p.active_cnt || 0),
      expiredCount: Number(p.expired_cnt || 0),
    })),
    recentRuns: recentRunsRaw.map((r) => ({
      id: Number(r.id),
      runToken: String(r.run_token),
      customerLabel: String(r.customer_label || ''),
      dayKey: String(r.day_key),
      status: (String(r.status) === 'active' && Boolean(r.is_paused) ? 'paused' : String(r.status)) as CartUnlockRunStatus,
      completionDurationSec:
        r.completion_duration_sec !== null && r.completion_duration_sec !== undefined
          ? Number(r.completion_duration_sec)
          : null,
      discountTier: String(r.discount_tier || ''),
      rewardCount: Number(r.reward_cnt || 0),
      totalDiscount: Math.round(Number(r.total_disc || 0)),
      startedAt: String(r.started_at || ''),
      completedAt: r.completed_at ? String(r.completed_at) : null,
    })),
    ordersWithUnlock: orderRows.map((o) => ({
      orderId: Number(o.order_id),
      orderNumber: String(o.order_number || ''),
      customerName: String(o.customer_name || ''),
      customerEmail: String(o.customer_email || ''),
      totalAmount: Number(o.total_amount || 0),
      discountTotal: Number(o.discount_total || 0),
      createdAt: String(o.created_at || ''),
    })),
  };
}
