import type { CartAssignedGameOption, GameEngineKey } from './gameLibrary';

export const CART_UNLOCK_DAILY_LIMIT = 7;
export const CART_UNLOCK_MAX_REVIVES_PER_SESSION = 5;
export const CART_UNLOCK_DURATION_SECONDS = 300; // 5 minutes continuous timer
export const CART_UNLOCK_LEVEL_COUNT = 5;
export const CART_UNLOCK_OFFER_TTL_HOURS = 24;
export const CART_UNLOCK_DEFAULT_MIN_GUARANTEED_REWARD = 50;
export const DEFAULT_UNLOCK_DISCOUNT_UNDER_2M = 150;
export const DEFAULT_UNLOCK_DISCOUNT_2_TO_5M = 100;
export const DEFAULT_UNLOCK_DISCOUNT_5_TO_7M = 70;
export const DEFAULT_UNLOCK_DISCOUNT_2_TO_4M = DEFAULT_UNLOCK_DISCOUNT_2_TO_5M;
export const DEFAULT_UNLOCK_DISCOUNT_4_TO_5M = DEFAULT_UNLOCK_DISCOUNT_5_TO_7M;
export const CART_UNLOCK_MYSTERY_KEY_PREFIX = 'zk_cu_';

export const CART_UNLOCK_EXHAUSTED_MESSAGE =
  'Daily Attempts: 0/7 · Used: 7. Come back tomorrow!';

export function formatDailyBonusMessage(amount: number = CART_UNLOCK_DEFAULT_MIN_GUARANTEED_REWARD): string {
  return `YOU PLAYED THE GAME! Your guaranteed ₹${Math.round(amount)} offer is unlocked.`;
}

export function formatRevivesRemaining(
  reviveCount: number,
  maxRevives: number = CART_UNLOCK_MAX_REVIVES_PER_SESSION
): string {
  const used = Math.max(0, Math.min(maxRevives, Math.floor(Number.isFinite(reviveCount) ? reviveCount : 0)));
  const rem = Math.max(0, maxRevives - used);
  if (rem <= 0) return 'No revives remaining.';
  return `${rem} remaining.`;
}

export function formatSavedTimesText(reviveCount: number): string {
  const count = Math.max(1, Math.floor(Number.isFinite(reviveCount) ? reviveCount : 1));
  return count === 1 ? 'You Saved 1 Time!' : `You Saved ${count} Times!`;
}

export const CART_UNLOCK_RULES: readonly string[] = [
  'Complete all 5 levels.',
  'Total time limit: 5 minutes (300 seconds).',
  'One continuous timer for all levels — it starts only after clicking START GAME and never resets between levels.',
  'Faster completion earns a higher product-specific discount based on each dress’s Admin-configured time ranges (0–2 min, 2–4 min, 4–5 min).',
  'If the full 5-minute timer completes, a guaranteed minimum ₹50 OFF offer (or the Admin-configured higher amount) unlocks for eligible items.',
  'Only eligible unrewarded product units in the cart snapshot can receive rewards.',
  'One attempt is counted when you press START GAME and the backend creates the game session.',
  'Maximum 7 attempts per account per calendar day in Asia/Kolkata (resets daily at 12:00 AM IST). Using all 7 daily attempts automatically unlocks a guaranteed ₹50 offer.',
  'Refreshing or temporarily disconnecting preserves the active session and never resets the timer or creates another attempt.',
  'Previously earned valid product offers remain saved (24h default validity). New eligible products can be unlocked in another available attempt.',
  'Customers cannot restart a session for a better reward. Expired or already-rewarded product units cannot receive duplicate offers.',
] as const;

export const GRAND_MERIDIAN_UNLOCK_RULES: readonly string[] = [
  'Eliminate all 10 enemies inside Grand Meridian Hotel within the strict 5-minute (300-second) timer.',
  'Hero starts with 500 HP and 100/100 bullets auto-loaded. Each enemy takes 3 bullet hits to defeat — no dead-body ammo collection needed.',
  'No pause button or pause menu. Press EXIT GAME at any time to return immediately to your cart (the started daily attempt remains consumed).',
  'Each session allows up to 5 revives (REVIVES: 0/5). Reviving restores 500 HP and 100/100 bullets, resets enemy eliminations to 0/10, and never resets the 5:00 timer.',
  'Reviving inside an existing session does NOT consume another daily attempt.',
  'Maximum 7 game starts per customer account per calendar day in Asia/Kolkata (resets daily at 12:00 AM IST). Using all 7 attempts automatically unlocks a guaranteed ₹50 offer.',
  'Opening instructions or pressing CANCEL does NOT consume an attempt. One attempt is counted only when START GAME launches gameplay.',
  'Refreshing or reconnecting to the same active session preserves your session without consuming an extra attempt.',
  'Faster completion unlocks higher Admin-configured product-specific discounts (0–2 min, 2–4 min, 4–5 min) for eligible cart items.',
] as const;

export const SURVIVAL_SPRINT_UNLOCK_RULES: readonly string[] = [
  'Complete all 5 stages within one exact 5-minute (300-second) countdown: Extreme Run → Precision Parkour → Object Hunt → Trap Zone → Final Escape.',
  'Each session includes up to 5 revives (REVIVES: 0/5) while time remains. Reviving never consumes another daily attempt and never resets the 5:00 timer.',
  'NO PAUSE and NO timer restarts. The countdown runs continuously from server start until victory, 0:00, or all 5 revives are used.',
  'Collect all 5 hidden mission items in Stage 3, survive Stage 4 traps and activate the timed console, then crack the 4-digit exit code in Stage 5.',
  'Faster completion unlocks higher Admin-configured product-specific discounts for eligible items in your Cart.',
  'If you play until the full 5:00 timer completes or consume all 7 daily attempts, a guaranteed ₹50 OFF offer unlocks automatically for eligible items.',
  'Rewards do not stack, cannot be transferred across products, and are strictly verified on the backend to block duplicate claims.',
] as const;

export const CART_UNLOCK_UPDATED_EVENT = 'zenze:cart-unlock-updated';

export type CartUnlockRunStatus =
  | 'launching'
  | 'launch_failed'
  | 'active'
  | 'paused'
  | 'completed'
  | 'expired'
  | 'abandoned'
  | 'failed';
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
  survivalSprintSessionId?: string | null;
  survivalSprintLevel?: number | null;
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
  minGuaranteedRewardAfter7m: number;
  maxRewardCap: number | null;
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
  rewardSource: 'completion' | 'after_7m' | 'daily_limit_bonus';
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
  maxRevives?: number;
  revivesRemaining?: number;
  lastRevivedAt?: string | null;
  enemiesDefeated?: number;
  savedState: CartUnlockSavedGameState | null;
  completedAt: string | null;
  completionDurationSec: number | null;
  discountTier: string;
  rewardMultiplier: number;
  rewards: CartUnlockRewardItem[];
}

export interface CartUnlockEligibleDressPreview {
  productId: number;
  productName: string;
  productImageUrl: string;
  normalPrice: number;
  quantity: number;
  unrewardedQty: number;
  under2m: number;
  between2And5m: number;
  between5And7m: number;
  after7m: number;
}

export interface CartUnlockCombinedTierTotals {
  under2m: number;
  between2And5m: number;
  between5And7m: number;
  originalTotal: number;
}

export interface CartUnlockStatusResponse {
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
  dayKey: string;
  serverNow: string;
  offerValidityHours: number;
  applyDiscountToDelivery: boolean;
  minGuaranteedRewardAfter7m: number;
  maxRewardCap: number | null;
  eligibleProductIds: number[];
  unrewardedEligibleProductIds: number[];
  alreadyRewardedProductIds: number[];
  unrewardedEligibleUnits: number;
  eligibleDressPreviews?: CartUnlockEligibleDressPreview[];
  combinedTierTotals?: CartUnlockCombinedTierTotals;
  publishedGameCount?: number;
  availableGames?: CartAssignedGameOption[];
  activeRun: CartUnlockRunSummary | null;
  pausedRun: CartUnlockRunSummary | null;
  activeRewards: CartUnlockRewardItem[];
  lastCompletedRun: CartUnlockRunSummary | null;
  canStartNewRun: boolean;
  startDisabledReason: string | null;
  exhaustedMessage: string | null;
  dailyBonusUnlocked?: boolean;
  dailyBonusAmount?: number;
  dailyBonusMessage?: string | null;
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
  if (timedOutOrIncomplete || completionDurationSec == null || completionDurationSec > 300) {
    return { key: 'after7m', tier: 'After 5:00 / Incomplete', fallbackMultiplier: 0 };
  }
  const sec = Math.max(0, Math.floor(completionDurationSec));
  if (sec <= 120) {
    return { key: 'under2m', tier: '0–2 Minutes', fallbackMultiplier: 1.0 };
  }
  if (sec <= 240) {
    return { key: 'between2And5m', tier: '2–4 Minutes', fallbackMultiplier: 0.67 };
  }
  return { key: 'between5And6m', tier: '4–5 Minutes', fallbackMultiplier: 0.47 };
}

export function resolveSpeedTier(completionDurationSec: number): {
  tier: string;
  multiplier: number;
} {
  const b = resolveTimeBand(completionDurationSec, false);
  return { tier: b.tier, multiplier: b.fallbackMultiplier };
}
