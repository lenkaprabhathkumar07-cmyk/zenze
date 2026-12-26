export type SurvivalSprintDifficulty = 'Hard' | 'Very Hard' | 'Expert' | 'Extreme' | 'Nightmare';

export type SurvivalSprintAttemptStatus = 'started' | 'completed' | 'failed';

export type SurvivalSprintFailReason =
  | 'timeout'
  | 'fell_into_void'
  | 'death_zone'
  | 'health_zero'
  | 'abandoned';

export const SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION = 5;

export type SurvivalSprintThemeKey =
  | 'obsidian_vault'
  | 'crimson_foundry'
  | 'cryo_conduit'
  | 'gilded_reactor'
  | 'slate_skybridge'
  | 'basalt_core';

export interface SurvivalSprintThemePalette {
  key: SurvivalSprintThemeKey;
  label: string;
  skyHex: string;
  fogHex: string;
  floorHex: string;
  wallHex: string;
  trimHex: string;
  accentHex: string;
  hazardHex: string;
  safeHex: string;
  keyLightHex: string;
  hemiSkyHex: string;
  hemiGroundHex: string;
  fogDensity: number;
}

export const SURVIVAL_SPRINT_THEMES: Record<SurvivalSprintThemeKey, SurvivalSprintThemePalette> = {
  obsidian_vault: {
    key: 'obsidian_vault',
    label: 'Obsidian Vault',
    skyHex: '#0c1018',
    fogHex: '#111824',
    floorHex: '#252a34',
    wallHex: '#1b2029',
    trimHex: '#c6a769',
    accentHex: '#e0a94f',
    hazardHex: '#ef4444',
    safeHex: '#10b981',
    keyLightHex: '#ffead0',
    hemiSkyHex: '#7da2c8',
    hemiGroundHex: '#1b1d24',
    fogDensity: 0.0082,
  },
  crimson_foundry: {
    key: 'crimson_foundry',
    label: 'Crimson Foundry',
    skyHex: '#160d0e',
    fogHex: '#211112',
    floorHex: '#2d2424',
    wallHex: '#211819',
    trimHex: '#d97706',
    accentHex: '#f59e0b',
    hazardHex: '#f43f5e',
    safeHex: '#14b8a6',
    keyLightHex: '#ffd8b8',
    hemiSkyHex: '#b87a6e',
    hemiGroundHex: '#221414',
    fogDensity: 0.0088,
  },
  cryo_conduit: {
    key: 'cryo_conduit',
    label: 'Cryo Conduit',
    skyHex: '#0a141c',
    fogHex: '#0f1e29',
    floorHex: '#23313d',
    wallHex: '#182430',
    trimHex: '#7dd3fc',
    accentHex: '#38bdf8',
    hazardHex: '#fb7185',
    safeHex: '#34d399',
    keyLightHex: '#e8f4ff',
    hemiSkyHex: '#6cb8dc',
    hemiGroundHex: '#14202b',
    fogDensity: 0.008,
  },
  gilded_reactor: {
    key: 'gilded_reactor',
    label: 'Gilded Reactor',
    skyHex: '#14110b',
    fogHex: '#1e1911',
    floorHex: '#2d2a23',
    wallHex: '#211d17',
    trimHex: '#d4af37',
    accentHex: '#fbbf24',
    hazardHex: '#ef4444',
    safeHex: '#22c55e',
    keyLightHex: '#ffecc4',
    hemiSkyHex: '#b0a282',
    hemiGroundHex: '#1c1812',
    fogDensity: 0.0082,
  },
  slate_skybridge: {
    key: 'slate_skybridge',
    label: 'Slate Skybridge',
    skyHex: '#10151d',
    fogHex: '#1a2330',
    floorHex: '#2b3441',
    wallHex: '#1d2530',
    trimHex: '#94a3b8',
    accentHex: '#f59e0b',
    hazardHex: '#ef4444',
    safeHex: '#10b981',
    keyLightHex: '#f4ece1',
    hemiSkyHex: '#8ba8cc',
    hemiGroundHex: '#1c2026',
    fogDensity: 0.0068,
  },
  basalt_core: {
    key: 'basalt_core',
    label: 'Basalt Core',
    skyHex: '#110d12',
    fogHex: '#1a121c',
    floorHex: '#2a242c',
    wallHex: '#1d1720',
    trimHex: '#c08497',
    accentHex: '#f97316',
    hazardHex: '#ef4444',
    safeHex: '#10b981',
    keyLightHex: '#ffdfc8',
    hemiSkyHex: '#9f87a8',
    hemiGroundHex: '#1b141c',
    fogDensity: 0.0085,
  },
};

export const SURVIVAL_SPRINT_STAGES = [
  {
    number: 1,
    name: 'Extreme Run',
    shortName: 'Run',
    objective: 'Sprint past rotating beams, moving walls, and the timed gate to reach the parkour bridge.',
  },
  {
    number: 2,
    name: 'Precision Parkour',
    shortName: 'Parkour',
    objective: 'Cross narrow moving ledges, collapsing spans, and vanishing tiles without falling.',
  },
  {
    number: 3,
    name: 'Object Hunt',
    shortName: 'Relics',
    objective: 'Find and collect all 5 hidden mission relics across the courtyard and secret side passage.',
  },
  {
    number: 4,
    name: 'Trap Zone',
    shortName: 'Traps',
    objective: 'Survive laser corridors and swinging hammers, then trigger the timed mechanism console.',
  },
  {
    number: 5,
    name: 'Final Escape',
    shortName: 'Escape',
    objective: 'Read the 4-digit code plaques, unlock the exit blast door, and cross the portal before 00:00.',
  },
] as const;

export const SURVIVAL_SPRINT_DEFAULT_TIME_LIMIT_SEC = 420;
export const SURVIVAL_SPRINT_LEVEL_COUNT = 50;
export const SURVIVAL_SPRINT_COLLECTIBLE_COUNT = 5;
export const SURVIVAL_SPRINT_PLAYER_MAX_HP = 100;

export interface SurvivalSprintLevelConfig {
  levelNumber: number;
  title: string;
  difficulty: SurvivalSprintDifficulty;
  isActive: boolean;
  timeLimitSec: number;
  rewardPoints: number;
  obstacleSpeedMult: number;
  themeKey: SurvivalSprintThemeKey;
  doorCodeSeed: string;
  subtitle: string;
  description: string;
  routeSignature: string;
  updatedAt?: string;
}

export interface SurvivalSprintGlobalSettings {
  isEnabled: boolean;
  defaultTimeLimitSec: number;
  dailyAttemptLimit: number;
  availabilityMode: 'always' | 'cart_only';
  previewImageUrl: string;
  showLeaderboardHint: boolean;
}

export interface SurvivalSprintAttemptRecord {
  id: number;
  sessionId: string;
  runToken: string | null;
  userId: number | null;
  customerName: string;
  customerEmail: string;
  sessionKey: string;
  cartId: string | null;
  levelNumber: number;
  levelTitle: string;
  difficulty: SurvivalSprintDifficulty;
  status: SurvivalSprintAttemptStatus;
  failReason: SurvivalSprintFailReason | null;
  stageReached: number;
  collectiblesFound: number;
  puzzleSolved: boolean;
  startedAt: string;
  expiresAt: string;
  endedAt: string | null;
  completionDurationSec: number | null;
  rewardPointsEarned: number;
  reviveCount?: number;
  maxRevives?: number;
  revivesRemaining?: number;
  lastRevivedAt?: string | null;
}

export interface SurvivalSprintAnalytics {
  totalAttempts: number;
  completedAttempts: number;
  failedAttempts: number;
  activeAttempts: number;
  winRatePct: number;
  avgCompletionSec: number | null;
  bestCompletionSec: number | null;
  totalRewardPoints: number;
  failReasons: Record<string, number>;
  levelBreakdown: Array<{
    levelNumber: number;
    title: string;
    difficulty: SurvivalSprintDifficulty;
    attempts: number;
    completions: number;
    failures: number;
    bestSec: number | null;
  }>;
}

export interface SurvivalSprintAdminOverview {
  settings: SurvivalSprintGlobalSettings;
  levels: SurvivalSprintLevelConfig[];
  analytics: SurvivalSprintAnalytics;
  recentAttempts: SurvivalSprintAttemptRecord[];
}

export interface SurvivalSprintPublicCatalog {
  enabled: boolean;
  title: string;
  description: string;
  coverImageUrl: string;
  previewImageUrl: string;
  availabilityMode: 'always' | 'cart_only';
  dailyAttemptLimit: number;
  usedToday: number;
  remainingToday: number;
  defaultTimeLimitSec: number;
  levels: SurvivalSprintLevelConfig[];
  bestByLevel: Record<number, { bestSec: number; completions: number }>;
  totalPointsEarned: number;
}

export const DEFAULT_SURVIVAL_SPRINT_SETTINGS: SurvivalSprintGlobalSettings = {
  isEnabled: true,
  defaultTimeLimitSec: SURVIVAL_SPRINT_DEFAULT_TIME_LIMIT_SEC,
  dailyAttemptLimit: 7,
  availabilityMode: 'always',
  previewImageUrl: '',
  showLeaderboardHint: true,
};

const LEVEL_PREFIXES = [
  'Iron', 'Obsidian', 'Crimson', 'Ash', 'Hollow',
  'Fractured', 'Rusted', 'Silent', 'Gilded', 'Severed',
  'Cobalt', 'Cinder', 'Basalt', 'Vortex', 'Shattered',
  'Glacial', 'Solar', 'Blight', 'Echo', 'Abyssal',
  'Zero', 'Titan', 'Apex', 'Phantom', 'Omega',
];

const LEVEL_LOCATIONS = [
  'Runway', 'Viaduct', 'Foundry', 'Causeway', 'Conduit',
  'Spire', 'Kiln', 'Overpass', 'Reactor', 'Vault',
  'Shaft', 'Bridge', 'Sanctum', 'Atrium', 'Corridor',
  'Pylon', 'Trestle', 'Chamber', 'Turbine', 'Citadel',
];

const THEME_ORDER: SurvivalSprintThemeKey[] = [
  'obsidian_vault',
  'crimson_foundry',
  'cryo_conduit',
  'gilded_reactor',
  'slate_skybridge',
  'basalt_core',
];

export function getDifficultyForLevel(levelNumber: number): SurvivalSprintDifficulty {
  if (levelNumber <= 10) return 'Hard';
  if (levelNumber <= 20) return 'Very Hard';
  if (levelNumber <= 30) return 'Expert';
  if (levelNumber <= 40) return 'Extreme';
  return 'Nightmare';
}

export function getDefaultSpeedMult(levelNumber: number): number {
  // Smooth progressive ramp that keeps Level 50 genuinely brutal yet mathematically completable
  const base = 1.0 + (Math.max(1, Math.min(50, levelNumber)) - 1) * 0.022;
  return Math.round(base * 100) / 100;
}

export function getDefaultRewardPoints(levelNumber: number): number {
  if (levelNumber <= 10) return 100 + levelNumber * 10;
  if (levelNumber <= 20) return 220 + (levelNumber - 10) * 15;
  if (levelNumber <= 30) return 380 + (levelNumber - 20) * 20;
  if (levelNumber <= 40) return 600 + (levelNumber - 30) * 30;
  return 950 + (levelNumber - 40) * 55;
}

export function buildLevelRouteSignature(levelNumber: number): string {
  const parts: string[] = [];
  if (levelNumber % 2 === 1) parts.push('Moving beams');
  else parts.push('Dual pendulums');
  if (levelNumber % 3 === 0) parts.push('Vanishing deck');
  else if (levelNumber % 3 === 1) parts.push('Collapsing span');
  else parts.push('Sliding sky-ledges');
  if (levelNumber % 4 === 0) parts.push('Dual laser gate');
  else parts.push('Sweeping lasers');
  parts.push('Secret relic alcove');
  parts.push('4-digit code escape');
  return parts.join(' · ');
}

export function buildDefaultDoorCodeSeed(levelNumber: number): string {
  // Deterministic 4-digit fallback seed (real sessions always derive a fresh salted code server-side)
  const h = ((levelNumber * 7919 + 104729) % 9000) + 1000;
  return String(h).padStart(4, '0');
}

export function generateDefaultSurvivalSprintLevels(): SurvivalSprintLevelConfig[] {
  const list: SurvivalSprintLevelConfig[] = [];
  for (let i = 1; i <= SURVIVAL_SPRINT_LEVEL_COUNT; i++) {
    const difficulty = getDifficultyForLevel(i);
    const prefix = LEVEL_PREFIXES[(i * 7 + 3) % LEVEL_PREFIXES.length];
    const loc = LEVEL_LOCATIONS[(i * 5 + 1) % LEVEL_LOCATIONS.length];
    const themeKey = THEME_ORDER[(i - 1) % THEME_ORDER.length];
    const theme = SURVIVAL_SPRINT_THEMES[themeKey];
    const speed = getDefaultSpeedMult(i);
    list.push({
      levelNumber: i,
      title: `${prefix} ${loc} ${String(i).padStart(2, '0')}`,
      difficulty,
      isActive: true,
      timeLimitSec: SURVIVAL_SPRINT_DEFAULT_TIME_LIMIT_SEC,
      rewardPoints: getDefaultRewardPoints(i),
      obstacleSpeedMult: speed,
      themeKey,
      doorCodeSeed: buildDefaultDoorCodeSeed(i),
      subtitle: `${theme.label} · ${difficulty}`,
      description: `Five-stage hardcore sprint through ${theme.label.toLowerCase()}. Survive rotating beams, precision parkour, collect 5 hidden relics, disarm the timed trap console, and crack the exit code in 7:00.`,
      routeSignature: buildLevelRouteSignature(i),
    });
  }
  return list;
}

export const DEFAULT_SURVIVAL_SPRINT_LEVELS: readonly SurvivalSprintLevelConfig[] =
  generateDefaultSurvivalSprintLevels();

export function formatFailReasonLabel(reason: SurvivalSprintFailReason | string | null | undefined): string {
  switch (reason) {
    case 'timeout':
      return 'Timer Expired (00:00)';
    case 'fell_into_void':
      return 'Fell Into the Abyss';
    case 'death_zone':
      return 'Entered Hazard Death Zone';
    case 'health_zero':
      return 'Health Depleted (0 HP)';
    case 'abandoned':
      return 'Attempt Exited Early';
    default:
      return 'Mission Failed';
  }
}

export function formatSprintClock(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(Number.isFinite(totalSec) ? totalSec : 0));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
