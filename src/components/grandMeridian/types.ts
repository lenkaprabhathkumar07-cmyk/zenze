export const GM_HERO_MAX_HP = 500;
export const GM_ENEMY_BULLET_DAMAGE = 20;
export const GM_MAX_PLAYERS_PER_MATCH = 10;
export const GM_BULLETS_PER_PLAYER = 100;
export const GM_TOTAL_MATCH_AMMO = GM_MAX_PLAYERS_PER_MATCH * GM_BULLETS_PER_PLAYER; // 1000
export const GM_HERO_STARTING_AMMO = GM_BULLETS_PER_PLAYER; // 100 bullets auto-loaded
export const GM_AMMO_DROP_AMOUNT = 0; // No dead-body ammo drops
export const GM_ENEMY_COUNT = 10;
export const GM_ENEMY_HITS_TO_DEFEAT = 3; // 3 bullet hits to eliminate each enemy
export const GM_MISSION_TIME_LIMIT_SEC = 300; // 5:00 continuous timer matching ZENZE game system
export const GM_PICKUP_RANGE = 0; // Dead-body pickups disabled
export const GM_RELOAD_DURATION_SEC = 0.85;
export const GM_HERO_FIRE_COOLDOWN_SEC = 0.2;
export const GM_HERO_DASH_COOLDOWN_SEC = 1.35;
export const GM_HERO_DASH_DURATION_SEC = 0.24;
export const GM_HERO_JUMP_VELOCITY = 7.4;
export const GM_GRAVITY = 21.0;
export const GM_CROUCH_SPEED_MULT = 0.56;

export const GM_STORAGE_KEY = 'zenze_grand_meridian_state_v1';
export const GM_GRAPHICS_STORAGE_KEY = 'zenze_gm_graphics_quality_v1';
export const GM_LOOK_SENS_STORAGE_KEY = 'zenze_gm_look_sensitivity_v1';

export type GMGamePhase = 'intro' | 'playing' | 'paused' | 'victory' | 'gameover';
export type GMIntroScene = 'news' | 'army' | 'hero';
export type GMGameOverReason = 'health' | 'timeout' | null;
export type GMGraphicsQuality = 'low' | 'medium' | 'high';
export type GMMatchStatus = 'active' | 'low_ammo' | 'out_of_ammo' | 'paused' | 'victory' | 'gameover';

export interface GMVec3 {
  x: number;
  y: number;
  z: number;
}

export interface GMPlayerAmmoSlot {
  slotId: number; // 1..10
  label: string;
  isLocalPlayer: boolean;
  allocated: number; // always 10
  remaining: number; // 10 -> 0, never auto-replenished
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
  hp: number; // 3 -> 0
  ammoRemaining?: number; // independent 100 -> 0 per combatant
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
  bullets: number;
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
  matchAmmoSlots?: GMPlayerAmmoSlot[];
  graphicsQuality?: GMGraphicsQuality;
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
  heroStartingAmmo: number;
  matchAmmoAllocated: number;
  matchAmmoRemaining: number;
  isReloading: boolean;
  reloadProgress: number; // 0..1
  isAiming: boolean;
  isCrouching: boolean;
  isJumping: boolean;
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
  graphicsQuality: GMGraphicsQuality;
  lookSensitivity: number;
  matchStatus: GMMatchStatus;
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

/**
 * Allocates exactly 100 bullets across 10 independent combatant slots (10 each).
 * Slot 1 is the local player; Slots 2–10 represent AI combatants (never labeled as live human players).
 */
export function createInitialMatchAmmoSlots(): GMPlayerAmmoSlot[] {
  const slots: GMPlayerAmmoSlot[] = [
    {
      slotId: 1,
      label: 'YOU',
      isLocalPlayer: true,
      allocated: GM_BULLETS_PER_PLAYER,
      remaining: GM_BULLETS_PER_PLAYER,
    },
  ];
  for (let i = 2; i <= GM_MAX_PLAYERS_PER_MATCH; i++) {
    slots.push({
      slotId: i,
      label: `AI-${String(i).padStart(2, '0')}`,
      isLocalPlayer: false,
      allocated: GM_BULLETS_PER_PLAYER,
      remaining: GM_BULLETS_PER_PLAYER,
    });
  }
  return slots;
}

export function consumeAmmoFromSlot(slots: GMPlayerAmmoSlot[], slotId: number): boolean {
  const slot = slots.find((s) => s.slotId === slotId);
  if (!slot || slot.remaining <= 0) return false;
  slot.remaining = Math.max(0, slot.remaining - 1);
  return true;
}

export function getTotalAmmoRemaining(slots: ReadonlyArray<GMPlayerAmmoSlot>): number {
  let sum = 0;
  for (let i = 0; i < slots.length; i++) {
    sum += Math.max(0, slots[i].remaining);
  }
  return sum;
}

export function getTotalAmmoAllocated(slots: ReadonlyArray<GMPlayerAmmoSlot>): number {
  let sum = 0;
  for (let i = 0; i < slots.length; i++) {
    sum += Math.max(0, slots[i].allocated);
  }
  return sum;
}

export function formatMissionClock(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(Number.isFinite(totalSec) ? totalSec : 0));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function loadSavedGMGraphicsQuality(): GMGraphicsQuality {
  try {
    const raw = window.localStorage.getItem(GM_GRAPHICS_STORAGE_KEY);
    if (raw === 'low' || raw === 'medium' || raw === 'high') return raw;
    // Sensible mobile-first default based on viewport width
    if (typeof window !== 'undefined' && window.innerWidth < 900) return 'medium';
    return 'high';
  } catch {
    return 'medium';
  }
}

export function saveGMGraphicsQuality(quality: GMGraphicsQuality): void {
  try {
    window.localStorage.setItem(GM_GRAPHICS_STORAGE_KEY, quality);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedGMLookSensitivity(): number {
  try {
    const raw = window.localStorage.getItem(GM_LOOK_SENS_STORAGE_KEY);
    if (!raw) return 1.0;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 1.0;
    return Math.max(0.5, Math.min(2.0, Number(parsed.toFixed(2))));
  } catch {
    return 1.0;
  }
}

export function saveGMLookSensitivity(value: number): void {
  try {
    const clamped = Math.max(0.5, Math.min(2.0, Number.isFinite(value) ? value : 1.0));
    window.localStorage.setItem(GM_LOOK_SENS_STORAGE_KEY, String(Number(clamped.toFixed(2))));
  } catch {
    // Ignore storage quota errors
  }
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
