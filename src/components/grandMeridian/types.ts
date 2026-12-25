export const GM_HERO_MAX_HP = 500;
export const GM_ENEMY_BULLET_DAMAGE = 20;
export const GM_HERO_STARTING_AMMO = 10;
export const GM_AMMO_DROP_AMOUNT = 10;
export const GM_ENEMY_COUNT = 10;
export const GM_ENEMY_HITS_TO_DEFEAT = 3;
export const GM_MISSION_TIME_LIMIT_SEC = 420; // 7:00 continuous timer matching ZENZE game system
export const GM_PICKUP_RANGE = 3.0;
export const GM_RELOAD_DURATION_SEC = 1.15;
export const GM_HERO_FIRE_COOLDOWN_SEC = 0.24;
export const GM_HERO_DASH_COOLDOWN_SEC = 1.35;
export const GM_HERO_DASH_DURATION_SEC = 0.24;

export const GM_STORAGE_KEY = 'zenze_grand_meridian_state_v1';

export type GMGamePhase = 'intro' | 'playing' | 'paused' | 'victory' | 'gameover';
export type GMIntroScene = 'news' | 'army' | 'hero';
export type GMGameOverReason = 'health' | 'timeout' | null;

export interface GMVec3 {
  x: number;
  y: number;
  z: number;
}

export type GMEnemyArchetype = 'enforcer' | 'breacher' | 'recon' | 'vanguard';
export type GMEnemyAIState =
  | 'patrol'
  | 'seeking_cover'
  | 'in_cover'
  | 'peeking'
  | 'flanking'
  | 'staggered'
  | 'defeated';

export interface GMSavedEnemy {
  id: number;
  archetype: GMEnemyArchetype;
  name: string;
  position: GMVec3;
  yaw: number;
  hp: number; // 3 -> 2 -> 1 -> 0
  aiState: GMEnemyAIState;
  coverIndex: number;
  fireCooldown: number;
  stateTimer: number;
  defeatProgress: number;
}

export interface GMSavedPickup {
  id: number;
  enemyId: number;
  position: GMVec3;
  bullets: number; // always 10
  collected: boolean;
}

export interface GrandMeridianSnapshot {
  version: 1;
  phase: Exclude<GMGamePhase, 'paused'>;
  introScene: GMIntroScene;
  introTime: number;
  heroHp: number;
  heroAmmo: number;
  heroPosition: GMVec3;
  heroYaw: number;
  cameraPitch: number;
  ammoCollected: number;
  shotsFired: number;
  hitsLanded: number;
  elapsedSec: number;
  remainingSec: number;
  gameOverReason: GMGameOverReason;
  enemies: GMSavedEnemy[];
  pickups: GMSavedPickup[];
  savedAt: string;
}

export interface GMHudState {
  phase: GMGamePhase;
  introScene: GMIntroScene;
  introSubtitle: string;
  introNewsHeadline: string;
  introProgress: number; // 0..1
  heroHp: number;
  heroMaxHp: number;
  heroAmmo: number;
  isReloading: boolean;
  reloadProgress: number; // 0..1
  isAiming: boolean;
  dashCooldownRatio: number; // 0 ready, 1 cooling
  enemiesRemaining: number;
  enemiesTotal: number;
  enemyPips: boolean[]; // true = alive, false = defeated
  ammoCollected: number;
  shotsFired: number;
  hitsLanded: number;
  elapsedSec: number;
  remainingSec: number;
  nearbyPickupBullets: number | null;
  nearbyPickupDist: number | null;
  hitMarkerActive: boolean;
  hitMarkerKill: boolean;
  damageFlash: number; // 0..1
  statusBanner: string | null;
  pointerLocked: boolean;
  gameOverReason: GMGameOverReason;
  muted: boolean;
  enemyHitFeedback: {
    name: string;
    hp: number;
    maxHp: number;
  } | null;
  pickupCountActive: number;
}

export interface GMCoverObstacle {
  id: string;
  kind: 'sofa' | 'table' | 'column' | 'desk' | 'planter' | 'barricade';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  blocksBullets: boolean;
  coverSlots: Array<{ x: number; z: number; normalX: number; normalZ: number }>;
}

export const INITIAL_ENEMY_CONFIGS: ReadonlyArray<{
  id: number;
  name: string;
  archetype: GMEnemyArchetype;
  spawn: GMVec3;
  coverIndex: number;
}> = [
  { id: 1, name: 'VANGUARD-01', archetype: 'vanguard', spawn: { x: -11.5, y: 0, z: 4.5 }, coverIndex: 0 },
  { id: 2, name: 'ENFORCER-02', archetype: 'enforcer', spawn: { x: 11.5, y: 0, z: 4.5 }, coverIndex: 1 },
  { id: 3, name: 'RECON-03', archetype: 'recon', spawn: { x: -15.5, y: 0, z: -1.5 }, coverIndex: 2 },
  { id: 4, name: 'BREACHER-04', archetype: 'breacher', spawn: { x: -5.5, y: 0, z: -0.5 }, coverIndex: 3 },
  { id: 5, name: 'BREACHER-05', archetype: 'breacher', spawn: { x: 5.5, y: 0, z: -0.5 }, coverIndex: 4 },
  { id: 6, name: 'RECON-06', archetype: 'recon', spawn: { x: 15.5, y: 0, z: -1.5 }, coverIndex: 5 },
  { id: 7, name: 'ENFORCER-07', archetype: 'enforcer', spawn: { x: -10.5, y: 0, z: -6.5 }, coverIndex: 6 },
  { id: 8, name: 'VANGUARD-08', archetype: 'vanguard', spawn: { x: 0.0, y: 0, z: -7.5 }, coverIndex: 7 },
  { id: 9, name: 'ENFORCER-09', archetype: 'enforcer', spawn: { x: 10.5, y: 0, z: -6.5 }, coverIndex: 8 },
  { id: 10, name: 'COMMANDER-10', archetype: 'vanguard', spawn: { x: 0.0, y: 0, z: -11.8 }, coverIndex: 9 },
];

export function formatMissionClock(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(Number.isFinite(totalSec) ? totalSec : 0));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function loadSavedGrandMeridian(): GrandMeridianSnapshot | null {
  try {
    const raw = window.localStorage.getItem(GM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GrandMeridianSnapshot>;
    if (
      parsed.version !== 1 ||
      !parsed.phase ||
      parsed.phase === 'victory' ||
      parsed.phase === 'gameover' ||
      !Array.isArray(parsed.enemies) ||
      parsed.enemies.length !== GM_ENEMY_COUNT
    ) {
      return null;
    }
    return parsed as GrandMeridianSnapshot;
  } catch {
    return null;
  }
}

export function saveGrandMeridianSnapshot(snapshot: GrandMeridianSnapshot | null): void {
  try {
    if (!snapshot) {
      window.localStorage.removeItem(GM_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(GM_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}
