import type { CartAssignedGameOption, GameEngineKey } from './gameLibrary';
import type { DinoRewardSummary } from './dinoRunner';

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

export const CART_UNLOCK_NO_CHANCES_MESSAGE =
  'Add an eligible dress or increase quantity by +1 to earn a new Dino Runner game chance.';

export function formatGameChancesStatus(availableChances: number): string {
  const count = Math.max(0, Math.floor(Number.isFinite(availableChances) ? availableChances : 0));
  if (count <= 0) {
    return 'NO GAME CHANCES AVAILABLE';
  }
  return count === 1 ? 'GAME CHANCES: 1 AVAILABLE' : `GAME CHANCES: ${count} AVAILABLE`;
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
  'One continuous timer for all levels — it starts only after gameplay loads and never resets between levels.',
  'No pause button, no pause menu, and no resume option. Click EXIT GAME at any time to return directly to your cart.',
  'Faster completion earns a higher product-specific discount based on each dress’s Admin-configured time ranges (0–2 min, 2–4 min, 4–5 min).',
  'If the full 5-minute timer completes, a guaranteed minimum ₹50 OFF offer (or the Admin-configured higher amount) unlocks for eligible items.',
  'Only eligible unrewarded product units in the cart snapshot can receive rewards.',
  'One attempt is permanently counted once gameplay begins — exiting, refreshing, closing the browser, navigating away, or disconnecting does NOT refund the attempt.',
  'One game is assigned per customer for the entire Asia/Kolkata calendar day (resets daily at 12:00 AM IST). All remaining attempts that day start a fresh session of the same assigned game.',
  'No daily limit — earn 1 new game chance every time you add an eligible dress to your cart or increase an eligible dress quantity by +1.',
  'Maximum 5 revives per game session where supported. Reviving never consumes an extra game chance.',
  'Previously earned valid product offers remain saved (24h default validity). New eligible products can be unlocked in another available attempt.',
] as const;

export const GRAND_MERIDIAN_UNLOCK_RULES: readonly string[] = [
  'Eliminate all 10 enemies inside Grand Meridian Hotel within the strict 5-minute (300-second) timer.',
  'Hero starts with 500 HP and 100/100 bullets auto-loaded. Each enemy takes 3 bullet hits to defeat — no dead-body ammo collection needed.',
  'No pause button, no pause menu, and no resume option. Press EXIT GAME at any time to terminate the session and return directly to your cart.',
  'Each session allows up to 5 revives (REVIVES: 0/5). Reviving restores 500 HP and 100/100 bullets, resets enemy eliminations to 0/10, and never resets the 5:00 timer.',
  'Reviving inside an existing session does NOT consume another daily attempt.',
  'One game is assigned for the entire Asia/Kolkata calendar day. Exiting starts the same game again on a fresh session with reset HP, bullets, enemies, and timer.',
  'No daily limit — earn 1 new game chance every time you add an eligible dress to your cart or increase an eligible dress quantity by +1.',
  'Opening instructions or pressing CANCEL does NOT consume a game chance. Once gameplay begins, exiting, refreshing, closing the tab, navigating away, or losing connection consumes that chance.',
  'Faster completion unlocks higher Admin-configured product-specific discounts (0–2 min, 2–4 min, 4–5 min) for eligible cart items.',
] as const;

export const SURVIVAL_SPRINT_UNLOCK_RULES: readonly string[] = [
  'Complete all 5 stages within one exact 5-minute (300-second) countdown: Extreme Run → Precision Parkour → Object Hunt → Trap Zone → Final Escape.',
  'Each session includes up to 5 revives (REVIVES: 0/5) while time remains. Reviving never consumes another daily attempt and never resets the 5:00 timer.',
  'No pause button, no pause menu, and no resume option. Clicking EXIT GAME, refreshing, closing the browser, or disconnecting terminates the session and consumes the attempt permanently.',
  'Collect all 5 hidden mission items in Stage 3, survive Stage 4 traps and activate the timed console, then crack the 4-digit exit code in Stage 5.',
  'Faster completion unlocks higher Admin-configured product-specific discounts for eligible items in your Cart.',
  'If you play until the full 5:00 timer completes or consume all 7 daily attempts, a guaranteed ₹50 OFF offer unlocks automatically for eligible items.',
  'One game is assigned for the entire Asia/Kolkata calendar day. Every retry starts a brand-new session of the same game until the next calendar day.',
  'Rewards do not stack, cannot be transferred across products, and are strictly verified on the backend to block duplicate claims.',
] as const;

export const DINO_RUNNER_UNLOCK_RULES: readonly string[] = [
  'Play ZENZE DINO RUNNER (3D Endless Runner) to unlock milestone discounts on eligible dresses in your cart.',
  'Jump (Space / Up Arrow / W or Tap Jump) over cacti and rocks. Slide (Down Arrow / S or Tap Slide) under flying raptors and stone arches.',
  'Score 0–699: ALWAYS earn a guaranteed ₹50 OFF (subject to eligible payable cart amount), regardless of whether your cart has 1, 2, or 3+ eligible dresses.',
  'Exactly 1 eligible dress unit: uses that dress’s Admin-configured reward at scores 700, 1500, and 2500.',
  'Exactly 2 eligible dress units: compares both dresses’ rewards at your verified score and applies ONLY the higher discount once (never added together).',
  '3 or more eligible dress units: uses the cart-level 3+ dress reward (default: 700 → ₹150, 1500 → ₹200, 2500 → ₹270), applied once per cart.',
  'No pause button, no pause menu, and no resume option. Click EXIT GAME at any time to terminate the session and return directly to your cart.',
  'Rewards are verified on the backend from your live score, live cart quantities, and live Admin settings at checkout.',
  'No daily limit — earn 1 new game chance every time you add an eligible dress to your cart or increase an eligible dress quantity by +1. Each chance starts 1 fresh session.',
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
  minGuaranteedRewardAfter7m: number;
  maxRewardCap: number | null;
  dinoCart3Plus700: number;
  dinoCart3Plus1500: number;
  dinoCart3Plus2500: number;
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
  rewardSource: 'completion' | 'after_7m' | 'daily_limit_bonus' | 'dino_runner';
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
  dinoScore?: number;
  dinoMilestone?: number;
  dinoRewardSummary?: DinoRewardSummary | null;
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
  dinoEnabled?: boolean;
  at700?: number;
  at1500?: number;
  at2500?: number;
  maxDiscount?: number | null;
}

export interface CartUnlockCombinedTierTotals {
  under2m: number;
  between2And5m: number;
  between5And7m: number;
  originalTotal: number;
  at700?: number;
  at1500?: number;
  at2500?: number;
}

export interface CartUnlockStatusResponse {
  availableChances: number;
  grantedChances: number;
  consumedChances: number;
  reservedChances: number;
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
  dailyAssignedGame?: CartUnlockDailyGameAssignment | null;
  dinoCart3Plus700?: number;
  dinoCart3Plus1500?: number;
  dinoCart3Plus2500?: number;
  dinoRewardSummary?: DinoRewardSummary | null;
}

export interface CartUnlockDailyGameAssignment {
  gameId: number;
  title: string;
  engineKey: GameEngineKey;
  assignmentDate: string;
  attemptsUsed: number;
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
