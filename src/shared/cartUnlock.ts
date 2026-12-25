import type { CartAssignedGameOption, GameEngineKey } from './gameLibrary';

export const CART_UNLOCK_DAILY_LIMIT = 7;
export const CART_UNLOCK_DURATION_SECONDS = 420; // 7 minutes continuous timer
export const CART_UNLOCK_LEVEL_COUNT = 5;
export const CART_UNLOCK_OFFER_TTL_HOURS = 24;
export const CART_UNLOCK_MYSTERY_KEY_PREFIX = 'zk_cu_';

export const CART_UNLOCK_EXHAUSTED_MESSAGE =
  'You have used all 7 ZENZE UNLOCK attempts for today. Come back tomorrow!';

export const CART_UNLOCK_RULES: readonly string[] = [
  'Complete all 5 levels.',
  'Total time limit: 7 minutes (420 seconds).',
  'One continuous timer for all levels — it starts only after clicking START GAME and never resets between levels.',
  'Faster completion earns a higher product-specific discount based on each dress’s Admin-configured time ranges.',
  'If the timer expires or the game is not completed, the product’s after-7-minute reward (default ₹0) applies.',
  'Only eligible unrewarded product units in the cart snapshot can receive rewards.',
  'One attempt is counted when you press START GAME and the backend creates the game session.',
  'Maximum 7 attempts per account per calendar day in Asia/Kolkata (resets daily at 12:00 AM IST). Opening instructions or pressing CANCEL does not consume an attempt.',
  'Pausing, resuming, refreshing, or temporarily disconnecting preserves progress and never resets the timer or creates another attempt.',
  'Previously earned valid product offers remain saved (24h default validity). New eligible products can be unlocked in another available attempt.',
  'Customers cannot restart a session for a better reward. Expired or already-rewarded product units cannot receive duplicate offers.',
] as const;

export const GRAND_MERIDIAN_UNLOCK_RULES: readonly string[] = [
  'Eliminate all 10 enemies inside Grand Meridian Hotel within the strict 7-minute (420-second) timer.',
  'Hero starts with 500 HP and 10 bullets. Each enemy hit deals 20 HP damage; each enemy takes 3 hits to defeat and drops +10 bullets.',
  'If you die and revive during the session, your enemy elimination counter resets to 0/10 — you must eliminate 10 enemies again.',
  'The 7-minute timer NEVER resets after death or revival. If the timer hits 0:00, the session ends.',
  'Reviving inside an existing session does NOT consume another daily attempt.',
  'Maximum 7 game starts per customer account per calendar day in Asia/Kolkata (resets daily at 12:00 AM IST).',
  'Opening instructions or pressing CANCEL does NOT consume an attempt. One attempt is counted only when START GAME creates a new session.',
  'Pausing, resuming, refreshing, or reopening preserves the active session and never creates duplicate attempts.',
  'Faster completion unlocks higher Admin-configured product-specific discounts for eligible cart items.',
] as const;

export const CART_UNLOCK_UPDATED_EVENT = 'zenze:cart-unlock-updated';

export type CartUnlockRunStatus = 'active' | 'paused' | 'completed' | 'expired' | 'abandoned' | 'failed';
export type CartUnlockRewardStatus = 'active' | 'expired' | 'redeemed';

export interface CartUnlockSavedGameState {
  playerPosition?: { x: number; y: number; z: number } | null;
  cameraYaw?: number | null;
  cameraPitch?: number | null;
  collectedObjects?: string[];
  heldObjects?: string[];
  openedContainers?: string[];
  openedDoors?: string[];
  inspectedDocs?: string[];
  talkedNpcs?: string[];
  toggledSwitches?: string[];
  disarmedTraps?: string[];
  missionProgress?: {
    completedStepsCount?: number;
    totalStepsCount?: number;
    activeStepId?: string | null;
    doneStepIds?: string[];
  };
  puzzleState?: {
    mechanismSolved?: boolean;
    mechanismInput?: string;
    selectedOptionId?: string;
  };
  currentSlotIndex?: number;
  currentLevel?: number;
  grandMeridianState?: Record<string, unknown> | null;
}

export interface ProductUnlockDiscountConfig {
  tasksEnabled: boolean;
  under2m: number;
  between2And5m: number;
  between5And6m: number;
  between6And7m: number;
  after7m: number;
}

export interface CartUnlockSettings {
  offerValidityHours: number;
  applyDiscountToDelivery: boolean;
  dailyLimit: number;
}

export interface CartUnlockSnapshotItem {
  productId: number;
  variantId?: number | null;
  sizeCode?: string;
  colorName?: string;
  quantity: number;
}

export interface CartUnlockRewardItem {
  id: number;
  runId: number;
  productId: number;
  productName: string;
  productSlug: string;
  productImageUrl: string;
  normalPrice: number;
  adminSpecialPrice: number;
  unlockedPrice: number;
  discountPerUnit: number;
  discountAmount: number;
  quantityAllocated: number;
  quantityRedeemed: number;
  quantityAvailable: number;
  rewardMultiplier: number;
  discountTier: string;
  rewardSource: 'completion' | 'after_7m';
  variantId?: number | null;
  sizeCode?: string;
  colorName?: string;
  status: CartUnlockRewardStatus;
  expiresAt: string | null;
  unlockedAt: string;
  redeemedOrderId?: number | null;
}

export interface CartUnlockRunSummary {
  runToken: string;
  dayKey: string;
  status: CartUnlockRunStatus;
  cartId?: string;
  selectedGameId?: number | null;
  selectedGameTitle?: string;
  selectedGameEngineKey?: GameEngineKey;
  selectedGameEngineRef?: string;
  primaryProductId: number;
  primaryProductSlug: string;
  eligibleProductIds: number[];
  cartSnapshot: CartUnlockSnapshotItem[];
  mysterySessionKey: string;
  durationLimitSec: number;
  startedAt: string;
  expiresAt: string;
  remainingSec: number;
  currentLevel: number;
  currentSlotIndex: number;
  completedLevels: number[];
  pausedRemainingSec: number | null;
  pausedAt: string | null;
  deathCount?: number;
  reviveCount?: number;
  lastRevivedAt?: string | null;
  enemiesDefeated?: number;
  savedState: CartUnlockSavedGameState | null;
  completedAt: string | null;
  completionDurationSec: number | null;
  discountTier: string;
  rewardMultiplier: number;
  rewards: CartUnlockRewardItem[];
}

export interface CartUnlockStatusResponse {
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
  dayKey: string;
  serverNow: string;
  offerValidityHours: number;
  applyDiscountToDelivery: boolean;
  eligibleProductIds: number[];
  unrewardedEligibleProductIds: number[];
  alreadyRewardedProductIds: number[];
  unrewardedEligibleUnits: number;
  availableGames?: CartAssignedGameOption[];
  activeRun: CartUnlockRunSummary | null;
  pausedRun: CartUnlockRunSummary | null;
  activeRewards: CartUnlockRewardItem[];
  lastCompletedRun: CartUnlockRunSummary | null;
  canStartNewRun: boolean;
  startDisabledReason: string | null;
  exhaustedMessage: string | null;
}

export interface AdminCartUnlockOverview {
  settings: CartUnlockSettings;
  dayKey: string;
  totals: {
    totalAttempts: number;
    completedGames: number;
    expiredOrFailedGames: number;
    activeGames: number;
    totalDiscountsEarned: number;
    activeWaitingOffers: number;
    expiredOffers: number;
    redeemedOffers: number;
    ordersUsingUnlock: number;
  };
  customerDailyUsage: Array<{
    userId: number | null;
    customerName: string;
    customerEmail: string;
    dayKey: string;
    usedToday: number;
    remainingToday: number;
    completedToday: number;
    expiredToday: number;
    totalLifetimeAttempts: number;
  }>;
  productDiscountsSummary: Array<{
    productId: number;
    productName: string;
    offerCount: number;
    totalDiscountAmount: number;
    redeemedCount: number;
    activeCount: number;
    expiredCount: number;
  }>;
  recentRuns: Array<{
    id: number;
    runToken: string;
    customerLabel: string;
    dayKey: string;
    status: CartUnlockRunStatus;
    completionDurationSec: number | null;
    discountTier: string;
    rewardCount: number;
    totalDiscount: number;
    startedAt: string;
    completedAt: string | null;
  }>;
  ordersWithUnlock: Array<{
    orderId: number;
    orderNumber: string;
    customerName: string;
    customerEmail: string;
    totalAmount: number;
    discountTotal: number;
    createdAt: string;
  }>;
}

export function formatCountdownMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatValidityRemaining(expiresAt: string | null | undefined, serverNowOffsetMs = 0): string {
  if (!expiresAt) return '';
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs)) return '';
  const remMs = expMs - (Date.now() + serverNowOffsetMs);
  if (remMs <= 0) return 'Expired';
  const totalMins = Math.floor(remMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours >= 1) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export type TimeBandKey = 'under2m' | 'between2And5m' | 'between5And6m' | 'between6And7m' | 'after7m';

export function resolveTimeBand(
  completionDurationSec: number | null | undefined,
  timedOutOrIncomplete: boolean
): { key: TimeBandKey; tier: string; fallbackMultiplier: number } {
  if (timedOutOrIncomplete || completionDurationSec == null || completionDurationSec > 420) {
    return { key: 'after7m', tier: 'After 7:00 / Incomplete', fallbackMultiplier: 0 };
  }
  const sec = Math.max(0, Math.floor(completionDurationSec));
  if (sec < 120) {
    return { key: 'under2m', tier: 'Under 2 Minutes', fallbackMultiplier: 1.0 };
  }
  if (sec < 300) {
    return { key: 'between2And5m', tier: '2 to Under 5 Minutes', fallbackMultiplier: 0.8 };
  }
  if (sec < 360) {
    return { key: 'between5And6m', tier: '5 to Under 6 Minutes', fallbackMultiplier: 0.6 };
  }
  return { key: 'between6And7m', tier: '6 to 7 Minutes', fallbackMultiplier: 0.45 };
}

export function resolveSpeedTier(completionDurationSec: number): {
  tier: string;
  multiplier: number;
} {
  const b = resolveTimeBand(completionDurationSec, false);
  return { tier: b.tier, multiplier: b.fallbackMultiplier };
}
