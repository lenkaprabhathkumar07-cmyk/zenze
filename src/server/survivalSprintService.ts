import crypto from 'node:crypto';
import { db } from './db.ts';
import { getKolkataDayKey } from './cartUnlockService.ts';
import {
  DEFAULT_SURVIVAL_SPRINT_LEVELS,
  DEFAULT_SURVIVAL_SPRINT_SETTINGS,
  SURVIVAL_SPRINT_COLLECTIBLE_COUNT,
  SURVIVAL_SPRINT_DEFAULT_TIME_LIMIT_SEC,
  SURVIVAL_SPRINT_LEVEL_COUNT,
  SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION,
  SURVIVAL_SPRINT_THEMES,
  getDifficultyForLevel,
  type SurvivalSprintAdminOverview,
  type SurvivalSprintAnalytics,
  type SurvivalSprintAttemptRecord,
  type SurvivalSprintAttemptStatus,
  type SurvivalSprintDifficulty,
  type SurvivalSprintFailReason,
  type SurvivalSprintGlobalSettings,
  type SurvivalSprintLevelConfig,
  type SurvivalSprintPublicCatalog,
  type SurvivalSprintThemeKey,
} from '../shared/survivalSprint.ts';
import { isSafeMediaUrl } from '../shared/gameLibrary.ts';

const SETTINGS_KEY = 'zenze_survival_sprint_settings_v1';
const HMAC_SECRET =
  process.env.SURVIVAL_SPRINT_HMAC_SECRET ||
  process.env.SESSION_SECRET ||
  crypto.randomBytes(32).toString('hex');

const VALID_DIFFICULTIES = new Set<SurvivalSprintDifficulty>([
  'Hard',
  'Very Hard',
  'Expert',
  'Extreme',
  'Nightmare',
]);
const VALID_FAIL_REASONS = new Set<SurvivalSprintFailReason>([
  'timeout',
  'fell_into_void',
  'death_zone',
  'health_zero',
  'abandoned',
]);
const VALID_THEMES = new Set<string>(Object.keys(SURVIVAL_SPRINT_THEMES));

let initialized = false;

export function ensureSurvivalSprintSchema(): void {
  if (initialized) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS survival_sprint_levels (
      level_number INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      difficulty TEXT NOT NULL DEFAULT 'Hard',
      is_active INTEGER NOT NULL DEFAULT 1,
      time_limit_sec INTEGER NOT NULL DEFAULT 300,
      reward_points INTEGER NOT NULL DEFAULT 100,
      obstacle_speed_mult REAL NOT NULL DEFAULT 1.0,
      theme_key TEXT NOT NULL DEFAULT 'obsidian_vault',
      door_code_seed TEXT NOT NULL DEFAULT '4821',
      subtitle TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      route_signature TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS survival_sprint_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL UNIQUE,
      run_token TEXT,
      user_id INTEGER,
      session_key TEXT NOT NULL,
      cart_id TEXT,
      level_number INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'started',
      fail_reason TEXT,
      stage_reached INTEGER NOT NULL DEFAULT 1,
      collectibles_found INTEGER NOT NULL DEFAULT 0,
      puzzle_solved INTEGER NOT NULL DEFAULT 0,
      door_code TEXT NOT NULL,
      completion_nonce TEXT NOT NULL,
      started_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      ended_at TEXT,
      completion_duration_sec INTEGER,
      reward_points_earned INTEGER NOT NULL DEFAULT 0,
      day_key TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_ss_attempts_user_day ON survival_sprint_attempts(user_id, day_key);
    CREATE INDEX IF NOT EXISTS idx_ss_attempts_sess_day ON survival_sprint_attempts(session_key, day_key);
    CREATE INDEX IF NOT EXISTS idx_ss_attempts_run_token ON survival_sprint_attempts(run_token);
    CREATE INDEX IF NOT EXISTS idx_ss_attempts_level_status ON survival_sprint_attempts(level_number, status);
  `);

  // Safe schema evolution for 5-revive per session tracking
  try {
    db.exec(`ALTER TABLE survival_sprint_attempts ADD COLUMN revive_count INTEGER NOT NULL DEFAULT 0`);
  } catch {
    // Column already exists
  }
  try {
    db.exec(`ALTER TABLE survival_sprint_attempts ADD COLUMN last_revived_at TEXT`);
  } catch {
    // Column already exists
  }

  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM survival_sprint_levels`)
    .get() as { cnt: number };
  if (Number(countRow?.cnt || 0) < SURVIVAL_SPRINT_LEVEL_COUNT) {
    const insertLevel = db.prepare(`
      INSERT OR IGNORE INTO survival_sprint_levels (
        level_number, title, difficulty, is_active, time_limit_sec, reward_points,
        obstacle_speed_mult, theme_key, door_code_seed, subtitle, description, route_signature
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const lvl of DEFAULT_SURVIVAL_SPRINT_LEVELS) {
      insertLevel.run(
        lvl.levelNumber,
        lvl.title,
        lvl.difficulty,
        lvl.isActive ? 1 : 0,
        lvl.timeLimitSec,
        lvl.rewardPoints,
        lvl.obstacleSpeedMult,
        lvl.themeKey,
        lvl.doorCodeSeed,
        lvl.subtitle,
        lvl.description,
        lvl.routeSignature
      );
    }
  }
  initialized = true;
}

export function getSurvivalSprintGameLibraryRow(): Record<string, unknown> | undefined {
  return db
    .prepare(
      `SELECT * FROM zenze_game_library
       WHERE COALESCE(is_archived, 0) = 0
         AND (engine_key = 'survival_sprint' OR slug = 'survival-sprint')
       ORDER BY id ASC LIMIT 1`
    )
    .get() as Record<string, unknown> | undefined;
}

export function getSurvivalSprintSettings(): SurvivalSprintGlobalSettings {
  ensureSurvivalSprintSchema();
  try {
    const row = db
      .prepare(`SELECT value_json FROM admin_settings WHERE key = ?`)
      .get(SETTINGS_KEY) as { value_json: string } | undefined;
    if (!row) return { ...DEFAULT_SURVIVAL_SPRINT_SETTINGS };
    const parsed = JSON.parse(row.value_json) as Partial<SurvivalSprintGlobalSettings>;
    const timeLimit = Number(parsed.defaultTimeLimitSec);
    const dailyLimit = Number(parsed.dailyAttemptLimit);
    return {
      isEnabled:
        parsed.isEnabled !== undefined ? Boolean(parsed.isEnabled) : DEFAULT_SURVIVAL_SPRINT_SETTINGS.isEnabled,
      defaultTimeLimitSec:
        Number.isFinite(timeLimit) && timeLimit >= 60 && timeLimit <= 1800
          ? Math.round(timeLimit)
          : SURVIVAL_SPRINT_DEFAULT_TIME_LIMIT_SEC,
      dailyAttemptLimit:
        Number.isFinite(dailyLimit) && dailyLimit >= 1 && dailyLimit <= 100
          ? Math.round(dailyLimit)
          : DEFAULT_SURVIVAL_SPRINT_SETTINGS.dailyAttemptLimit,
      availabilityMode: parsed.availabilityMode === 'cart_only' ? 'cart_only' : 'always',
      previewImageUrl:
        typeof parsed.previewImageUrl === 'string' && isSafeMediaUrl(parsed.previewImageUrl)
          ? parsed.previewImageUrl.trim().slice(0, 500)
          : '',
      showLeaderboardHint:
        parsed.showLeaderboardHint !== undefined ? Boolean(parsed.showLeaderboardHint) : true,
    };
  } catch {
    return { ...DEFAULT_SURVIVAL_SPRINT_SETTINGS };
  }
}

export function saveSurvivalSprintSettings(
  input: Partial<SurvivalSprintGlobalSettings>
): SurvivalSprintGlobalSettings {
  ensureSurvivalSprintSchema();
  const current = getSurvivalSprintSettings();
  const nextTimeRaw =
    input.defaultTimeLimitSec !== undefined ? Number(input.defaultTimeLimitSec) : current.defaultTimeLimitSec;
  const nextDailyRaw =
    input.dailyAttemptLimit !== undefined ? Number(input.dailyAttemptLimit) : current.dailyAttemptLimit;

  const previewUrl =
    input.previewImageUrl !== undefined
      ? String(input.previewImageUrl || '').trim().slice(0, 500)
      : current.previewImageUrl;

  const next: SurvivalSprintGlobalSettings = {
    isEnabled: input.isEnabled !== undefined ? Boolean(input.isEnabled) : current.isEnabled,
    defaultTimeLimitSec:
      Number.isFinite(nextTimeRaw) && nextTimeRaw >= 60 && nextTimeRaw <= 1800
        ? Math.round(nextTimeRaw)
        : current.defaultTimeLimitSec,
    dailyAttemptLimit:
      Number.isFinite(nextDailyRaw) && nextDailyRaw >= 1 && nextDailyRaw <= 100
        ? Math.round(nextDailyRaw)
        : current.dailyAttemptLimit,
    availabilityMode:
      input.availabilityMode === 'cart_only'
        ? 'cart_only'
        : input.availabilityMode === 'always'
          ? 'always'
          : current.availabilityMode,
    previewImageUrl: previewUrl && isSafeMediaUrl(previewUrl) ? previewUrl : current.previewImageUrl,
    showLeaderboardHint:
      input.showLeaderboardHint !== undefined ? Boolean(input.showLeaderboardHint) : current.showLeaderboardHint,
  };

  db.prepare(
    `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`
  ).run(SETTINGS_KEY, JSON.stringify(next));

  // Keep game library status synchronized when Admin explicitly toggles isEnabled
  if (input.isEnabled !== undefined) {
    const libRow = getSurvivalSprintGameLibraryRow();
    if (libRow) {
      db.prepare(`UPDATE zenze_game_library SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
        next.isEnabled ? 'published' : 'draft',
        Number(libRow.id)
      );
    }
  }

  return next;
}

function hydrateLevelRow(row: Record<string, unknown>): SurvivalSprintLevelConfig {
  const num = Number(row.level_number);
  const diffRaw = String(row.difficulty || '');
  const difficulty: SurvivalSprintDifficulty = VALID_DIFFICULTIES.has(diffRaw as SurvivalSprintDifficulty)
    ? (diffRaw as SurvivalSprintDifficulty)
    : getDifficultyForLevel(num);
  const themeRaw = String(row.theme_key || 'obsidian_vault');
  const themeKey: SurvivalSprintThemeKey = VALID_THEMES.has(themeRaw)
    ? (themeRaw as SurvivalSprintThemeKey)
    : 'obsidian_vault';

  return {
    levelNumber: num,
    title: String(row.title || `Sector ${num}`),
    difficulty,
    isActive: Boolean(row.is_active),
    timeLimitSec: Math.max(60, Math.min(1800, Number(row.time_limit_sec || SURVIVAL_SPRINT_DEFAULT_TIME_LIMIT_SEC))),
    rewardPoints: Math.max(0, Math.min(50000, Math.round(Number(row.reward_points || 0)))),
    obstacleSpeedMult: Math.max(0.6, Math.min(3.0, Math.round(Number(row.obstacle_speed_mult || 1) * 100) / 100)),
    themeKey,
    doorCodeSeed: String(row.door_code_seed || '4821').replace(/\D/g, '').padStart(4, '0').slice(0, 4),
    subtitle: String(row.subtitle || ''),
    description: String(row.description || ''),
    routeSignature: String(row.route_signature || ''),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function listSurvivalSprintLevels(): SurvivalSprintLevelConfig[] {
  ensureSurvivalSprintSchema();
  const rows = db
    .prepare(`SELECT * FROM survival_sprint_levels ORDER BY level_number ASC`)
    .all() as Array<Record<string, unknown>>;
  return rows.map(hydrateLevelRow);
}

export function getSurvivalSprintLevel(levelNumber: number): SurvivalSprintLevelConfig | null {
  ensureSurvivalSprintSchema();
  if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > SURVIVAL_SPRINT_LEVEL_COUNT) {
    return null;
  }
  const row = db
    .prepare(`SELECT * FROM survival_sprint_levels WHERE level_number = ?`)
    .get(levelNumber) as Record<string, unknown> | undefined;
  return row ? hydrateLevelRow(row) : null;
}

export function updateSurvivalSprintLevel(
  levelNumber: number,
  input: Partial<SurvivalSprintLevelConfig>
): { ok: boolean; statusCode?: number; error?: string; level?: SurvivalSprintLevelConfig } {
  ensureSurvivalSprintSchema();
  const existing = getSurvivalSprintLevel(levelNumber);
  if (!existing) {
    return { ok: false, statusCode: 404, error: `Level ${levelNumber} not found.` };
  }

  const title = input.title !== undefined ? String(input.title).trim().slice(0, 80) : existing.title;
  if (title.length < 2) {
    return { ok: false, statusCode: 400, error: 'Level title must be at least 2 characters.' };
  }

  const difficulty: SurvivalSprintDifficulty =
    input.difficulty && VALID_DIFFICULTIES.has(input.difficulty) ? input.difficulty : existing.difficulty;

  const isActive = input.isActive !== undefined ? Boolean(input.isActive) : existing.isActive;

  const timeLimitRaw = input.timeLimitSec !== undefined ? Number(input.timeLimitSec) : existing.timeLimitSec;
  if (!Number.isFinite(timeLimitRaw) || timeLimitRaw < 60 || timeLimitRaw > 1800) {
    return { ok: false, statusCode: 400, error: 'Time limit must be between 60 and 1800 seconds.' };
  }
  const timeLimitSec = Math.round(timeLimitRaw);

  const rewardRaw = input.rewardPoints !== undefined ? Number(input.rewardPoints) : existing.rewardPoints;
  if (!Number.isFinite(rewardRaw) || rewardRaw < 0 || rewardRaw > 50000) {
    return { ok: false, statusCode: 400, error: 'Reward points must be between 0 and 50,000.' };
  }
  const rewardPoints = Math.round(rewardRaw);

  const speedRaw =
    input.obstacleSpeedMult !== undefined ? Number(input.obstacleSpeedMult) : existing.obstacleSpeedMult;
  if (!Number.isFinite(speedRaw) || speedRaw < 0.6 || speedRaw > 3.0) {
    return { ok: false, statusCode: 400, error: 'Obstacle speed multiplier must be between 0.60 and 3.00.' };
  }
  const obstacleSpeedMult = Math.round(speedRaw * 100) / 100;

  const themeKey: SurvivalSprintThemeKey =
    input.themeKey && VALID_THEMES.has(input.themeKey) ? input.themeKey : existing.themeKey;

  const description =
    input.description !== undefined ? String(input.description).trim().slice(0, 600) : existing.description;

  db.prepare(
    `UPDATE survival_sprint_levels
     SET title = ?,
         difficulty = ?,
         is_active = ?,
         time_limit_sec = ?,
         reward_points = ?,
         obstacle_speed_mult = ?,
         theme_key = ?,
         description = ?,
         updated_at = datetime('now')
     WHERE level_number = ?`
  ).run(
    title,
    difficulty,
    isActive ? 1 : 0,
    timeLimitSec,
    rewardPoints,
    obstacleSpeedMult,
    themeKey,
    description,
    levelNumber
  );

  return { ok: true, level: getSurvivalSprintLevel(levelNumber)! };
}

export function isSurvivalSprintEnabledForCustomers(): boolean {
  const settings = getSurvivalSprintSettings();
  if (!settings.isEnabled) return false;
  const libRow = getSurvivalSprintGameLibraryRow();
  if (libRow && String(libRow.status) !== 'published') return false;
  return true;
}

export function expireStaleSurvivalSprintAttempts(now: Date = new Date()): void {
  ensureSurvivalSprintSchema();
  const nowIso = now.toISOString();
  db.prepare(
    `UPDATE survival_sprint_attempts
     SET status = 'failed',
         fail_reason = 'timeout',
         ended_at = ?
     WHERE status = 'started' AND expires_at <= ?`
  ).run(nowIso, nowIso);
}

function generateSessionDoorCode(sessionId: string, levelNumber: number): string {
  const digest = crypto
    .createHmac('sha256', HMAC_SECRET)
    .update(`door:${sessionId}:${levelNumber}`)
    .digest();
  const num = (digest.readUInt32BE(0) % 9000) + 1000;
  return String(num).padStart(4, '0');
}

export function computeSurvivalSprintProof(params: {
  sessionId: string;
  nonce: string;
  levelNumber: number;
  doorCode: string;
  collectiblesFound: number;
  puzzleSolved: boolean;
}): string {
  const payload = [
    params.sessionId,
    params.nonce,
    params.levelNumber,
    params.doorCode,
    params.collectiblesFound,
    params.puzzleSolved ? '1' : '0',
  ].join('|');
  return crypto.createHmac('sha256', HMAC_SECRET).update(payload).digest('hex');
}

function countUsedTodayForCaller(userId: number | null, sessionKey: string, dayKey: string): number {
  if (userId) {
    const row = db
      .prepare(`SELECT COUNT(*) AS cnt FROM survival_sprint_attempts WHERE user_id = ? AND day_key = ?`)
      .get(userId, dayKey) as { cnt: number };
    return Number(row?.cnt || 0);
  }
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM survival_sprint_attempts WHERE session_key = ? AND user_id IS NULL AND day_key = ?`
    )
    .get(sessionKey, dayKey) as { cnt: number };
  return Number(row?.cnt || 0);
}

export function getSurvivalSprintPublicCatalog(params: {
  userId?: number | null;
  sessionKey: string;
}): SurvivalSprintPublicCatalog {
  ensureSurvivalSprintSchema();
  expireStaleSurvivalSprintAttempts();
  const settings = getSurvivalSprintSettings();
  const libRow = getSurvivalSprintGameLibraryRow();
  const enabled = settings.isEnabled && (!libRow || String(libRow.status) === 'published');
  const levels = listSurvivalSprintLevels();
  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();
  const dayKey = getKolkataDayKey();
  const usedToday = countUsedTodayForCaller(userId, cleanKey, dayKey);
  const remainingToday = Math.max(0, settings.dailyAttemptLimit - usedToday);

  const bestRows = userId
    ? (db
        .prepare(
          `SELECT level_number, MIN(completion_duration_sec) AS best_sec, COUNT(*) AS completions
           FROM survival_sprint_attempts
           WHERE user_id = ? AND status = 'completed'
           GROUP BY level_number`
        )
        .all(userId) as Array<{ level_number: number; best_sec: number; completions: number }>)
    : (db
        .prepare(
          `SELECT level_number, MIN(completion_duration_sec) AS best_sec, COUNT(*) AS completions
           FROM survival_sprint_attempts
           WHERE session_key = ? AND user_id IS NULL AND status = 'completed'
           GROUP BY level_number`
        )
        .all(cleanKey) as Array<{ level_number: number; best_sec: number; completions: number }>);

  const bestByLevel: Record<number, { bestSec: number; completions: number }> = {};
  for (const r of bestRows) {
    bestByLevel[Number(r.level_number)] = {
      bestSec: Number(r.best_sec || 0),
      completions: Number(r.completions || 0),
    };
  }

  const ptsRow = userId
    ? (db
        .prepare(
          `SELECT COALESCE(SUM(reward_points_earned), 0) AS pts FROM survival_sprint_attempts WHERE user_id = ? AND status = 'completed'`
        )
        .get(userId) as { pts: number })
    : (db
        .prepare(
          `SELECT COALESCE(SUM(reward_points_earned), 0) AS pts FROM survival_sprint_attempts WHERE session_key = ? AND user_id IS NULL AND status = 'completed'`
        )
        .get(cleanKey) as { pts: number });

  return {
    enabled,
    title: String(libRow?.title || 'SURVIVAL SPRINT'),
    description: String(
      libRow?.description ||
        'Hardcore 3D third-person survival gauntlet. One life, no pause, 5 minutes, 5 stages, 50 progressively harder levels.'
    ),
    coverImageUrl: String(libRow?.cover_image_url || ''),
    previewImageUrl: settings.previewImageUrl,
    availabilityMode: settings.availabilityMode,
    dailyAttemptLimit: settings.dailyAttemptLimit,
    usedToday,
    remainingToday,
    defaultTimeLimitSec: settings.defaultTimeLimitSec,
    levels,
    bestByLevel,
    totalPointsEarned: Number(ptsRow?.pts || 0),
  };
}

export function startSurvivalSprintAttempt(params: {
  userId?: number | null;
  sessionKey: string;
  cartId?: string | null;
  runToken?: string | null;
  levelNumber?: number;
  skipDailyLimitForCartRun?: boolean;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  session?: {
    sessionId: string;
    runToken: string | null;
    level: SurvivalSprintLevelConfig;
    doorCode: string;
    completionNonce: string;
    startedAt: string;
    expiresAt: string;
    timeLimitSec: number;
    serverNow: string;
    dailyAttemptLimit: number;
    usedToday: number;
    remainingToday: number;
  };
} {
  ensureSurvivalSprintSchema();
  const now = new Date();
  expireStaleSurvivalSprintAttempts(now);
  const settings = getSurvivalSprintSettings();

  if (!isSurvivalSprintEnabledForCustomers()) {
    return { ok: false, statusCode: 403, error: 'SURVIVAL SPRINT is currently disabled by Admin.' };
  }

  const levelNumber = Math.max(1, Math.min(SURVIVAL_SPRINT_LEVEL_COUNT, Math.floor(Number(params.levelNumber || 1))));
  const level = getSurvivalSprintLevel(levelNumber);
  if (!level) {
    return { ok: false, statusCode: 404, error: `Level ${levelNumber} not found.` };
  }
  if (!level.isActive) {
    return { ok: false, statusCode: 403, error: `Level ${levelNumber} is currently disabled by Admin.` };
  }

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim() || `zk_ts_${crypto.randomBytes(8).toString('hex')}`;
  const cleanCartId = params.cartId ? String(params.cartId).trim().slice(0, 120) : null;
  const cleanRunToken = params.runToken ? String(params.runToken).trim().slice(0, 120) : null;
  const dayKey = getKolkataDayKey(now);

  // If tied to a cart unlock run, ensure strict server time synchronization
  let timeLimitSec = level.timeLimitSec || settings.defaultTimeLimitSec || SURVIVAL_SPRINT_DEFAULT_TIME_LIMIT_SEC;
  let expiresAt = new Date(now.getTime() + timeLimitSec * 1000).toISOString();

  if (cleanRunToken) {
    const runRow = db
      .prepare(`SELECT id, status, launch_state, expires_at, duration_limit_sec, revive_count FROM zenze_cart_unlock_runs WHERE run_token = ?`)
      .get(cleanRunToken) as
      | { id: number; status: string; launch_state?: string; expires_at: string; duration_limit_sec: number; revive_count?: number }
      | undefined;
    const isLaunchPending = String(runRow?.launch_state || 'confirmed') === 'launching';
    if (runRow && (runRow.status === 'active' || isLaunchPending)) {
      if (!isLaunchPending && runRow.status === 'active') {
        expiresAt = String(runRow.expires_at);
        timeLimitSec = Math.max(
          1,
          Math.min(
            Number(runRow.duration_limit_sec || timeLimitSec),
            Math.ceil((Date.parse(expiresAt) - now.getTime()) / 1000)
          )
        );
      } else {
        timeLimitSec = Math.max(1, Number(runRow.duration_limit_sec || timeLimitSec));
        expiresAt = new Date(now.getTime() + timeLimitSec * 1000).toISOString();
      }

      // Resume existing linked attempt on refresh/reconnect so revive_count & timer never reset
      const existingAttempt = db
        .prepare(
          `SELECT * FROM survival_sprint_attempts
           WHERE run_token = ? AND status IN ('started', 'failed')
           ORDER BY id DESC LIMIT 1`
        )
        .get(cleanRunToken) as Record<string, unknown> | undefined;
      if (existingAttempt) {
        const exRevives = Math.max(
          Number(existingAttempt.revive_count || 0),
          Number(runRow.revive_count || 0)
        );
        const exStatus = String(existingAttempt.status || '');
        const exReason = String(existingAttempt.fail_reason || '');
        const revivable =
          exStatus === 'started' ||
          (exStatus === 'failed' &&
            (exReason === 'fell_into_void' || exReason === 'death_zone' || exReason === 'health_zero') &&
            exRevives < SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION);
        if (revivable && Date.parse(String(existingAttempt.expires_at || '')) > now.getTime()) {
          const usedToday = countUsedTodayForCaller(userId, cleanKey, dayKey);
          return {
            ok: true,
            session: {
              sessionId: String(existingAttempt.session_id),
              runToken: cleanRunToken,
              level,
              doorCode: String(existingAttempt.door_code),
              completionNonce: String(existingAttempt.completion_nonce),
              startedAt: String(existingAttempt.started_at),
              expiresAt: String(existingAttempt.expires_at),
              timeLimitSec: Math.max(1, Math.ceil((Date.parse(String(existingAttempt.expires_at)) - now.getTime()) / 1000)),
              serverNow: now.toISOString(),
              dailyAttemptLimit: settings.dailyAttemptLimit,
              usedToday,
              remainingToday: Math.max(0, settings.dailyAttemptLimit - usedToday),
              reviveCount: exRevives,
              maxRevives: SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION,
              revivesRemaining: Math.max(0, SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION - exRevives),
            } as any,
          };
        }
      }
    }
  }

  let limitExceeded = false;
  const sessionId = `ss_${crypto.randomBytes(12).toString('hex')}`;
  const doorCode = generateSessionDoorCode(sessionId, levelNumber);
  const completionNonce = crypto.randomBytes(16).toString('hex');
  const startedAt = now.toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    if (!params.skipDailyLimitForCartRun) {
      const usedNow = countUsedTodayForCaller(userId, cleanKey, dayKey);
      if (usedNow >= settings.dailyAttemptLimit) {
        limitExceeded = true;
      }
    }
    if (!limitExceeded) {
      db.prepare(
        `INSERT INTO survival_sprint_attempts (
          session_id, run_token, user_id, session_key, cart_id, level_number,
          status, stage_reached, collectibles_found, puzzle_solved,
          door_code, completion_nonce, started_at, expires_at, day_key
        ) VALUES (?, ?, ?, ?, ?, ?, 'started', 1, 0, 0, ?, ?, ?, ?, ?)`
      ).run(
        sessionId,
        cleanRunToken,
        userId,
        cleanKey,
        cleanCartId,
        levelNumber,
        doorCode,
        completionNonce,
        startedAt,
        expiresAt,
        dayKey
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw err;
  }

  if (limitExceeded) {
    return {
      ok: false,
      statusCode: 429,
      error: `Daily attempt limit reached (${settings.dailyAttemptLimit}/${settings.dailyAttemptLimit}). Come back tomorrow!`,
    };
  }

  const usedToday = countUsedTodayForCaller(userId, cleanKey, dayKey);
  return {
    ok: true,
    session: {
      sessionId,
      runToken: cleanRunToken,
      level,
      doorCode,
      completionNonce,
      startedAt,
      expiresAt,
      timeLimitSec,
      serverNow: now.toISOString(),
      dailyAttemptLimit: settings.dailyAttemptLimit,
      usedToday,
      remainingToday: Math.max(0, settings.dailyAttemptLimit - usedToday),
      reviveCount: 0,
      maxRevives: SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION,
      revivesRemaining: SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION,
    } as any,
  };
}

export function failSurvivalSprintAttempt(params: {
  sessionId: string;
  userId?: number | null;
  sessionKey?: string | null;
  failReason: string;
  stageReached?: number;
  collectiblesFound?: number;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  attempt?: SurvivalSprintAttemptRecord;
  timedOutVerified?: boolean;
  runToken?: string | null;
} {
  ensureSurvivalSprintSchema();
  const now = new Date();
  const nowMs = now.getTime();
  const sessionId = String(params.sessionId || '').trim();
  if (!sessionId) {
    return { ok: false, statusCode: 400, error: 'Missing sessionId.' };
  }

  const row = db
    .prepare(`SELECT * FROM survival_sprint_attempts WHERE session_id = ?`)
    .get(sessionId) as Record<string, unknown> | undefined;
  if (!row) {
    return { ok: false, statusCode: 404, error: 'SURVIVAL SPRINT session not found.' };
  }

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();
  const rowUserId = row.user_id ? Number(row.user_id) : null;
  const isOwner =
    (userId !== null && rowUserId === userId) ||
    (rowUserId === null && cleanKey !== '' && String(row.session_key) === cleanKey);
  if (!isOwner) {
    return { ok: false, statusCode: 403, error: 'Not authorized to update this session.' };
  }

  const rawReason = String(params.failReason || 'abandoned').trim() as SurvivalSprintFailReason;
  let failReason: SurvivalSprintFailReason = VALID_FAIL_REASONS.has(rawReason) ? rawReason : 'abandoned';
  const expiresMs = Date.parse(String(row.expires_at || ''));
  const serverTimerExpired = Number.isFinite(expiresMs) && nowMs >= expiresMs - 3000;

  // Anti-cheat: if caller claims 'timeout' before the server clock reached 5:00, downgrade to 'abandoned'
  if (failReason === 'timeout' && !serverTimerExpired) {
    failReason = 'abandoned';
  }
  const timedOutVerified = failReason === 'timeout' && serverTimerExpired;
  const linkedRunToken = row.run_token ? String(row.run_token) : null;

  const stageReached = Math.max(1, Math.min(5, Math.floor(Number(params.stageReached || row.stage_reached || 1))));
  const collectiblesFound = Math.max(
    0,
    Math.min(SURVIVAL_SPRINT_COLLECTIBLE_COUNT, Math.floor(Number(params.collectiblesFound ?? row.collectibles_found ?? 0)))
  );

  // Only transition active 'started' attempts to 'failed' (cannot overwrite a win or replay)
  if (String(row.status) === 'started') {
    db.prepare(
      `UPDATE survival_sprint_attempts
       SET status = 'failed',
           fail_reason = ?,
           stage_reached = ?,
           collectibles_found = ?,
           ended_at = ?,
           reward_points_earned = 0
       WHERE session_id = ? AND status = 'started'`
    ).run(failReason, stageReached, collectiblesFound, now.toISOString(), sessionId);

    // If linked to a Cart Unlock run:
    // - Genuine server-verified full-5:00 timeout leaves run ready for guaranteed reward finalization
    // - Revivable death (void, death_zone, health_zero) with revives remaining (<5) & time left keeps run active
    // - Abandoned, spoofed timeout, or exhausted revives (5/5) marks run abandoned with 0 reward
    const currentRevives = Math.max(0, Number(row.revive_count || 0));
    const revivableDeath =
      (failReason === 'fell_into_void' || failReason === 'death_zone' || failReason === 'health_zero') &&
      currentRevives < SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION &&
      nowMs < expiresMs;
    if (linkedRunToken) {
      if (timedOutVerified) {
        db.prepare(
          `UPDATE zenze_cart_unlock_runs
           SET is_paused = 0,
               discount_tier = CASE WHEN discount_tier = '' THEN 'Guaranteed Reward (5:00 Complete)' ELSE discount_tier END,
               updated_at = datetime('now')
           WHERE run_token = ? AND status = 'active'`
        ).run(linkedRunToken);
      } else if (revivableDeath) {
        db.prepare(
          `UPDATE zenze_cart_unlock_runs
           SET death_count = COALESCE(death_count, 0) + 1,
               updated_at = datetime('now')
           WHERE run_token = ? AND status = 'active'`
        ).run(linkedRunToken);
      } else {
        db.prepare(
          `UPDATE zenze_cart_unlock_runs
           SET status = 'abandoned',
               is_paused = 0,
               discount_tier = 'Failed Attempt (0 Reward)',
               updated_at = datetime('now')
           WHERE run_token = ? AND status = 'active'`
        ).run(linkedRunToken);
      }
    }
  }

  const updated = db
    .prepare(
      `SELECT a.*, COALESCE(u.name, 'Guest Runner') AS customer_name, COALESCE(u.email, a.session_key) AS customer_email,
              COALESCE(l.title, 'Sector ' || a.level_number) AS level_title,
              COALESCE(l.difficulty, 'Hard') AS level_difficulty
       FROM survival_sprint_attempts a
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN survival_sprint_levels l ON l.level_number = a.level_number
       WHERE a.session_id = ?`
    )
    .get(sessionId) as Record<string, unknown>;

  return {
    ok: true,
    attempt: hydrateAttemptRow(updated),
    timedOutVerified: timedOutVerified || String(updated.fail_reason) === 'timeout',
    runToken: linkedRunToken,
  };
}

export function reviveSurvivalSprintAttempt(params: {
  sessionId: string;
  userId?: number | null;
  sessionKey?: string | null;
}): {
  ok: boolean;
  statusCode?: number;
  expired?: boolean;
  reviveLimitReached?: boolean;
  error?: string;
  attempt?: SurvivalSprintAttemptRecord;
  reviveCount?: number;
  maxRevives?: number;
  revivesRemaining?: number;
  expiresAt?: string;
} {
  ensureSurvivalSprintSchema();
  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const sessionId = String(params.sessionId || '').trim();
  if (!sessionId) {
    return { ok: false, statusCode: 400, error: 'Missing sessionId.' };
  }

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();

  let errCode: number | undefined;
  let errMsg: string | undefined;
  let expiredFlag = false;
  let limitFlag = false;
  let nextReviveCount = 0;
  let expiresAtOut = '';

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db
      .prepare(`SELECT * FROM survival_sprint_attempts WHERE session_id = ?`)
      .get(sessionId) as Record<string, unknown> | undefined;

    if (!row) {
      errCode = 404;
      errMsg = 'SURVIVAL SPRINT session not found.';
    } else {
      const rowUserId = row.user_id != null ? Number(row.user_id) : null;
      const isOwner =
        (userId !== null && rowUserId === userId) ||
        (rowUserId === null && cleanKey !== '' && String(row.session_key) === cleanKey);
      if (!isOwner) {
        errCode = 403;
        errMsg = 'Not authorized to revive in this game session.';
      } else {
        const status = String(row.status || '');
        const failReason = String(row.fail_reason || '');
        const expiresMs = Date.parse(String(row.expires_at || ''));
        expiresAtOut = String(row.expires_at || '');
        const currentRevives = Math.max(0, Number(row.revive_count || 0));
        const linkedRunToken = row.run_token ? String(row.run_token) : null;

        if (status === 'completed') {
          errCode = 409;
          errMsg = 'This session is already completed.';
        } else if (failReason === 'timeout' || (Number.isFinite(expiresMs) && nowMs >= expiresMs)) {
          expiredFlag = true;
          errCode = 403;
          errMsg = 'Time limit expired (5:00). Session ended.';
        } else if (failReason === 'abandoned') {
          errCode = 409;
          errMsg = 'This session was abandoned and cannot be revived.';
        } else if (currentRevives >= SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION) {
          limitFlag = true;
          nextReviveCount = currentRevives;
          errCode = 409;
          errMsg = 'No revives remaining for this session (5/5 used).';
        } else {
          // If linked to a Cart Unlock run, ensure run is still active and under 5 revives
          let runBlocked = false;
          if (linkedRunToken) {
            const runRow = db
              .prepare(`SELECT id, status, revive_count FROM zenze_cart_unlock_runs WHERE run_token = ?`)
              .get(linkedRunToken) as { id: number; status: string; revive_count: number } | undefined;
            if (runRow) {
              if (runRow.status !== 'active') {
                runBlocked = true;
                errCode = 409;
                errMsg = 'Linked game session is no longer active.';
              } else if (Math.max(0, Number(runRow.revive_count || 0)) >= SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION) {
                runBlocked = true;
                limitFlag = true;
                nextReviveCount = SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION;
                errCode = 409;
                errMsg = 'No revives remaining for this session (5/5 used).';
              }
            }
          }

          if (!runBlocked) {
            const upd = db.prepare(
              `UPDATE survival_sprint_attempts
               SET status = 'started',
                   fail_reason = NULL,
                   ended_at = NULL,
                   revive_count = COALESCE(revive_count, 0) + 1,
                   last_revived_at = ?
               WHERE session_id = ? AND COALESCE(revive_count, 0) < ?`
            ).run(nowIso, sessionId, SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION);

            if (upd.changes === 0) {
              limitFlag = true;
              nextReviveCount = SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION;
              errCode = 409;
              errMsg = 'No revives remaining for this session (5/5 used).';
            } else {
              nextReviveCount = currentRevives + 1;
              if (linkedRunToken) {
                db.prepare(
                  `UPDATE zenze_cart_unlock_runs
                   SET revive_count = ?,
                       last_revived_at = ?,
                       updated_at = datetime('now')
                   WHERE run_token = ? AND status = 'active'`
                ).run(nextReviveCount, nowIso, linkedRunToken);
              }
            }
          }
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw err;
  }

  if (errCode) {
    return {
      ok: false,
      statusCode: errCode,
      expired: expiredFlag || undefined,
      reviveLimitReached: limitFlag || undefined,
      error: errMsg,
      reviveCount: nextReviveCount,
      maxRevives: SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION,
      revivesRemaining: Math.max(0, SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION - nextReviveCount),
      expiresAt: expiresAtOut || undefined,
    };
  }

  const updated = db
    .prepare(
      `SELECT a.*, COALESCE(u.name, 'Guest Runner') AS customer_name, COALESCE(u.email, a.session_key) AS customer_email,
              COALESCE(l.title, 'Sector ' || a.level_number) AS level_title,
              COALESCE(l.difficulty, 'Hard') AS level_difficulty
       FROM survival_sprint_attempts a
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN survival_sprint_levels l ON l.level_number = a.level_number
       WHERE a.session_id = ?`
    )
    .get(sessionId) as Record<string, unknown>;

  const hydrated = hydrateAttemptRow(updated);
  return {
    ok: true,
    attempt: hydrated,
    reviveCount: hydrated.reviveCount ?? nextReviveCount,
    maxRevives: SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION,
    revivesRemaining: Math.max(0, SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION - (hydrated.reviveCount ?? nextReviveCount)),
    expiresAt: hydrated.expiresAt,
  };
}

export function completeSurvivalSprintAttempt(params: {
  sessionId: string;
  userId?: number | null;
  sessionKey?: string | null;
  collectiblesFound: number;
  puzzleSolved: boolean;
  doorCodeEntered: string;
  stageReached: number;
  proofToken?: string;
}): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  attempt?: SurvivalSprintAttemptRecord;
  alreadyCompleted?: boolean;
  rewardPointsEarned?: number;
} {
  ensureSurvivalSprintSchema();
  const now = new Date();
  const nowMs = now.getTime();
  expireStaleSurvivalSprintAttempts(now);

  const sessionId = String(params.sessionId || '').trim();
  if (!sessionId) {
    return { ok: false, statusCode: 400, error: 'Missing sessionId.' };
  }

  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();

  let errCode: number | undefined;
  let errMsg: string | undefined;
  let alreadyCompleted = false;
  let rewardPointsEarned = 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db
      .prepare(`SELECT * FROM survival_sprint_attempts WHERE session_id = ?`)
      .get(sessionId) as Record<string, unknown> | undefined;

    if (!row) {
      errCode = 404;
      errMsg = 'SURVIVAL SPRINT session not found.';
    } else {
      const rowUserId = row.user_id ? Number(row.user_id) : null;
      const isOwner =
        (userId !== null && rowUserId === userId) ||
        (rowUserId === null && cleanKey !== '' && String(row.session_key) === cleanKey);
      if (!isOwner) {
        errCode = 403;
        errMsg = 'Not authorized to finalize this session.';
      } else if (String(row.status) === 'completed') {
        // Idempotent duplicate guard: never grant duplicate rewards
        alreadyCompleted = true;
        rewardPointsEarned = Number(row.reward_points_earned || 0);
      } else if (String(row.status) === 'failed') {
        errCode = 409;
        errMsg = 'This attempt already ended in failure and cannot be completed. Start a new retry attempt.';
      } else {
        const startedMs = Date.parse(String(row.started_at));
        const expiresMs = Date.parse(String(row.expires_at));
        if (nowMs > expiresMs) {
          db.prepare(
            `UPDATE survival_sprint_attempts SET status = 'failed', fail_reason = 'timeout', ended_at = ? WHERE session_id = ? AND status = 'started'`
          ).run(now.toISOString(), sessionId);
          errCode = 403;
          errMsg = 'Time limit expired (00:00). Mission failed.';
        } else {
          const levelNum = Number(row.level_number);
          const expectedCode = String(row.door_code);
          const enteredCode = String(params.doorCodeEntered || '').replace(/\D/g, '').slice(0, 4);
          const collectiblesFound = Math.floor(Number(params.collectiblesFound || 0));
          const stageReached = Math.floor(Number(params.stageReached || 1));

          // Server-side mission validation
          if (collectiblesFound < SURVIVAL_SPRINT_COLLECTIBLE_COUNT) {
            errCode = 400;
            errMsg = `Collect all ${SURVIVAL_SPRINT_COLLECTIBLE_COUNT} mission items before escaping.`;
          } else if (!params.puzzleSolved || enteredCode !== expectedCode) {
            errCode = 400;
            errMsg = 'Invalid exit door code. Complete Stage 5 puzzle first.';
          } else if (stageReached < 5) {
            errCode = 400;
            errMsg = 'Reach Stage 5 Final Escape before completing the mission.';
          } else {
            // Timing-safe nonce/proof validation (server never trusts arbitrary client completion claims)
            const expectedNonce = String(row.completion_nonce || '');
            const supplied = String(params.proofToken || '').trim();
            const expectedBuf = Buffer.from(expectedNonce, 'utf8');
            const suppliedBuf = Buffer.from(supplied, 'utf8');
            const nonceMatches =
              supplied.length > 0 &&
              expectedBuf.length === suppliedBuf.length &&
              crypto.timingSafeEqual(expectedBuf, suppliedBuf);

            if (!nonceMatches) {
              errCode = 400;
              errMsg = 'Invalid mission completion signature.';
            } else {
              // Reject impossible instant wins (< 6 seconds elapsed from server start)
              const elapsedSec = Math.max(1, Math.round((nowMs - startedMs) / 1000));
              if (elapsedSec < 6) {
                errCode = 400;
                errMsg = 'Mission completed too quickly to validate. Please play the course fairly.';
              } else {
                const lvl = getSurvivalSprintLevel(levelNum);
                rewardPointsEarned = lvl ? lvl.rewardPoints : 100;

                db.prepare(
                  `UPDATE survival_sprint_attempts
                   SET status = 'completed',
                       fail_reason = NULL,
                       stage_reached = 5,
                       collectibles_found = ?,
                       puzzle_solved = 1,
                       ended_at = ?,
                       completion_duration_sec = ?,
                       reward_points_earned = ?
                   WHERE session_id = ? AND status = 'started'`
                ).run(
                  SURVIVAL_SPRINT_COLLECTIBLE_COUNT,
                  now.toISOString(),
                  Math.min(Math.max(1, elapsedSec), lvl?.timeLimitSec || SURVIVAL_SPRINT_DEFAULT_TIME_LIMIT_SEC),
                  rewardPointsEarned,
                  sessionId
                );
              }
            }
          }
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw err;
  }

  if (errCode) {
    return { ok: false, statusCode: errCode, error: errMsg };
  }

  const updated = db
    .prepare(
      `SELECT a.*, COALESCE(u.name, 'Guest Runner') AS customer_name, COALESCE(u.email, a.session_key) AS customer_email,
              COALESCE(l.title, 'Sector ' || a.level_number) AS level_title,
              COALESCE(l.difficulty, 'Hard') AS level_difficulty
       FROM survival_sprint_attempts a
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN survival_sprint_levels l ON l.level_number = a.level_number
       WHERE a.session_id = ?`
    )
    .get(sessionId) as Record<string, unknown>;

  return {
    ok: true,
    alreadyCompleted,
    rewardPointsEarned,
    attempt: hydrateAttemptRow(updated),
  };
}

export function verifySurvivalSprintRunCompletedServerSide(runToken: string): {
  ok: boolean;
  error?: string;
  sessionId?: string;
} {
  ensureSurvivalSprintSchema();
  const row = db
    .prepare(
      `SELECT session_id, status FROM survival_sprint_attempts
       WHERE run_token = ?
       ORDER BY id DESC LIMIT 1`
    )
    .get(String(runToken || '').trim()) as { session_id: string; status: string } | undefined;

  if (!row) {
    return { ok: false, error: 'No SURVIVAL SPRINT attempt recorded for this cart session.' };
  }
  if (row.status !== 'completed') {
    return { ok: false, error: 'Complete all 5 stages and escape the exit portal before claiming rewards.' };
  }
  return { ok: true, sessionId: row.session_id };
}

function hydrateAttemptRow(row: Record<string, unknown>): SurvivalSprintAttemptRecord {
  const diffRaw = String(row.level_difficulty || '');
  const difficulty: SurvivalSprintDifficulty = VALID_DIFFICULTIES.has(diffRaw as SurvivalSprintDifficulty)
    ? (diffRaw as SurvivalSprintDifficulty)
    : getDifficultyForLevel(Number(row.level_number || 1));

  return {
    id: Number(row.id),
    sessionId: String(row.session_id),
    runToken: row.run_token ? String(row.run_token) : null,
    userId: row.user_id != null ? Number(row.user_id) : null,
    customerName: String(row.customer_name || 'Guest Runner'),
    customerEmail: String(row.customer_email || ''),
    sessionKey: String(row.session_key || ''),
    cartId: row.cart_id ? String(row.cart_id) : null,
    levelNumber: Number(row.level_number || 1),
    levelTitle: String(row.level_title || `Level ${row.level_number}`),
    difficulty,
    status: (String(row.status || 'started') as SurvivalSprintAttemptStatus),
    failReason: row.fail_reason ? (String(row.fail_reason) as SurvivalSprintFailReason) : null,
    stageReached: Number(row.stage_reached || 1),
    collectiblesFound: Number(row.collectibles_found || 0),
    puzzleSolved: Boolean(row.puzzle_solved),
    startedAt: String(row.started_at || ''),
    expiresAt: String(row.expires_at || ''),
    endedAt: row.ended_at ? String(row.ended_at) : null,
    completionDurationSec:
      row.completion_duration_sec !== null && row.completion_duration_sec !== undefined
        ? Number(row.completion_duration_sec)
        : null,
    rewardPointsEarned: Number(row.reward_points_earned || 0),
    reviveCount: Math.max(0, Number(row.revive_count || 0)),
    maxRevives: SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION,
    revivesRemaining: Math.max(0, SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION - Math.max(0, Number(row.revive_count || 0))),
    lastRevivedAt: row.last_revived_at ? String(row.last_revived_at) : null,
  };
}

export function getAdminSurvivalSprintOverview(): SurvivalSprintAdminOverview {
  ensureSurvivalSprintSchema();
  expireStaleSurvivalSprintAttempts();
  const settings = getSurvivalSprintSettings();
  const levels = listSurvivalSprintLevels();

  const statsRow = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
         SUM(CASE WHEN status = 'started' THEN 1 ELSE 0 END) AS active,
         AVG(CASE WHEN status = 'completed' THEN completion_duration_sec ELSE NULL END) AS avg_sec,
         MIN(CASE WHEN status = 'completed' THEN completion_duration_sec ELSE NULL END) AS best_sec,
         COALESCE(SUM(CASE WHEN status = 'completed' THEN reward_points_earned ELSE 0 END), 0) AS total_pts
       FROM survival_sprint_attempts`
    )
    .get() as Record<string, number | null>;

  const totalAttempts = Number(statsRow?.total || 0);
  const completedAttempts = Number(statsRow?.completed || 0);
  const failedAttempts = Number(statsRow?.failed || 0);
  const activeAttempts = Number(statsRow?.active || 0);
  const winRatePct =
    completedAttempts + failedAttempts > 0
      ? Math.round((completedAttempts / (completedAttempts + failedAttempts)) * 1000) / 10
      : 0;

  const reasonRows = db
    .prepare(
      `SELECT COALESCE(fail_reason, 'unknown') AS reason, COUNT(*) AS cnt
       FROM survival_sprint_attempts
       WHERE status = 'failed'
       GROUP BY COALESCE(fail_reason, 'unknown')`
    )
    .all() as Array<{ reason: string; cnt: number }>;
  const failReasons: Record<string, number> = {};
  for (const r of reasonRows) {
    failReasons[r.reason] = Number(r.cnt || 0);
  }

  const levelStatsRows = db
    .prepare(
      `SELECT
         level_number,
         COUNT(*) AS attempts,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completions,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failures,
         MIN(CASE WHEN status = 'completed' THEN completion_duration_sec ELSE NULL END) AS best_sec
       FROM survival_sprint_attempts
       GROUP BY level_number`
    )
    .all() as Array<{ level_number: number; attempts: number; completions: number; failures: number; best_sec: number | null }>;
  const lvlStatsMap = new Map(levelStatsRows.map((r) => [Number(r.level_number), r]));

  const analytics: SurvivalSprintAnalytics = {
    totalAttempts,
    completedAttempts,
    failedAttempts,
    activeAttempts,
    winRatePct,
    avgCompletionSec: statsRow?.avg_sec != null ? Math.round(Number(statsRow.avg_sec)) : null,
    bestCompletionSec: statsRow?.best_sec != null ? Math.round(Number(statsRow.best_sec)) : null,
    totalRewardPoints: Number(statsRow?.total_pts || 0),
    failReasons,
    levelBreakdown: levels.map((l) => {
      const s = lvlStatsMap.get(l.levelNumber);
      return {
        levelNumber: l.levelNumber,
        title: l.title,
        difficulty: l.difficulty,
        attempts: Number(s?.attempts || 0),
        completions: Number(s?.completions || 0),
        failures: Number(s?.failures || 0),
        bestSec: s?.best_sec != null ? Number(s.best_sec) : null,
      };
    }),
  };

  const recentRows = db
    .prepare(
      `SELECT a.*,
              COALESCE(u.name, 'Guest Runner') AS customer_name,
              COALESCE(u.email, a.session_key) AS customer_email,
              COALESCE(l.title, 'Sector ' || a.level_number) AS level_title,
              COALESCE(l.difficulty, 'Hard') AS level_difficulty
       FROM survival_sprint_attempts a
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN survival_sprint_levels l ON l.level_number = a.level_number
       ORDER BY a.id DESC
       LIMIT 60`
    )
    .all() as Array<Record<string, unknown>>;

  return {
    settings,
    levels,
    analytics,
    recentAttempts: recentRows.map(hydrateAttemptRow),
  };
}
