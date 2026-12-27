export type DinoDifficultyKey =
  | 'easy'
  | 'medium'
  | 'hard'
  | 'very_hard'
  | 'very_extreme_hard';

export interface DinoDifficultyConfig {
  key: DinoDifficultyKey;
  label: string;
  minScore: number;
  maxScore: number;
  speed: number;
  spawnIntervalMin: number;
  spawnIntervalMax: number;
  doubleObstacleChance: number;
  flyingChance: number;
  overheadChance: number;
  gemChance: number;
  skyTopHex: number;
  skyBottomHex: number;
  fogColorHex: number;
  sunColorHex: number;
  sunIntensity: number;
  accentHex: string;
}

export const DINO_MILESTONES = [700, 1500, 2500] as const;
export type DinoMilestone = 0 | 700 | 1500 | 2500;

export const DINO_DEFAULT_DISCOUNT_700 = 70;
export const DINO_DEFAULT_DISCOUNT_1500 = 150;
export const DINO_DEFAULT_DISCOUNT_2500 = 250;
export const DINO_DEFAULT_MAX_DISCOUNT = 250;

export const DINO_GUARANTEED_BELOW_700_DISCOUNT = 50;
export const DINO_DEFAULT_CART_3PLUS_700 = 150;
export const DINO_DEFAULT_CART_3PLUS_1500 = 200;
export const DINO_DEFAULT_CART_3PLUS_2500 = 270;

export const DINO_GUARANTEED_POPUP_TITLE = 'YOU GOT ₹50 OFF – GUARANTEED!';

export const DINO_GEM_BONUS_SCORE = 25;

/**
 * Server-side plausibility guard:
 * Base distance score climbs ~14-26 pts/sec across Easy -> Very Extreme Hard,
 * plus occasional +25 bonus gems (~1 every 4-6s max). We allow generous headroom
 * so legitimate skilled players never get rejected while blocking forged instant scores.
 */
export const DINO_MAX_PLAUSIBLE_SCORE_PER_SEC = 58;
export const DINO_MIN_SECONDS_PER_MILESTONE: Record<700 | 1500 | 2500, number> = {
  700: 14,
  1500: 28,
  2500: 44,
};

export const DINO_DIFFICULTY_BANDS: readonly DinoDifficultyConfig[] = [
  {
    key: 'easy',
    label: 'Easy',
    minScore: 0,
    maxScore: 200,
    speed: 19,
    spawnIntervalMin: 1.55,
    spawnIntervalMax: 2.25,
    doubleObstacleChance: 0.08,
    flyingChance: 0.14,
    overheadChance: 0.06,
    gemChance: 0.55,
    skyTopHex: 0x3b6ea5,
    skyBottomHex: 0xf4cfa0,
    fogColorHex: 0xeccca2,
    sunColorHex: 0xffe4b5,
    sunIntensity: 2.5,
    accentHex: '#34d399',
  },
  {
    key: 'medium',
    label: 'Medium',
    minScore: 201,
    maxScore: 500,
    speed: 24,
    spawnIntervalMin: 1.25,
    spawnIntervalMax: 1.85,
    doubleObstacleChance: 0.22,
    flyingChance: 0.26,
    overheadChance: 0.14,
    gemChance: 0.5,
    skyTopHex: 0x2c568c,
    skyBottomHex: 0xf0aa71,
    fogColorHex: 0xe6a876,
    sunColorHex: 0xffc684,
    sunIntensity: 2.7,
    accentHex: '#fbbf24',
  },
  {
    key: 'hard',
    label: 'Hard',
    minScore: 501,
    maxScore: 700,
    speed: 29,
    spawnIntervalMin: 1.0,
    spawnIntervalMax: 1.52,
    doubleObstacleChance: 0.34,
    flyingChance: 0.34,
    overheadChance: 0.2,
    gemChance: 0.48,
    skyTopHex: 0x3f2d68,
    skyBottomHex: 0xe87b56,
    fogColorHex: 0xcf7257,
    sunColorHex: 0xff9257,
    sunIntensity: 2.9,
    accentHex: '#f97316',
  },
  {
    key: 'very_hard',
    label: 'Very Hard',
    minScore: 701,
    maxScore: 1500,
    speed: 34,
    spawnIntervalMin: 0.82,
    spawnIntervalMax: 1.28,
    doubleObstacleChance: 0.45,
    flyingChance: 0.4,
    overheadChance: 0.24,
    gemChance: 0.45,
    skyTopHex: 0x1d1c45,
    skyBottomHex: 0xbc4f5e,
    fogColorHex: 0x874354,
    sunColorHex: 0xff6e63,
    sunIntensity: 2.6,
    accentHex: '#fb7185',
  },
  {
    key: 'very_extreme_hard',
    label: 'Very Extreme Hard',
    minScore: 1501,
    maxScore: 2500,
    speed: 40,
    spawnIntervalMin: 0.68,
    spawnIntervalMax: 1.08,
    doubleObstacleChance: 0.56,
    flyingChance: 0.44,
    overheadChance: 0.28,
    gemChance: 0.42,
    skyTopHex: 0x100b1d,
    skyBottomHex: 0x8d2b2b,
    fogColorHex: 0x5c2329,
    sunColorHex: 0xff4c36,
    sunIntensity: 3.1,
    accentHex: '#ef4444',
  },
] as const;

export function getDinoDifficulty(rawScore: number): DinoDifficultyConfig {
  const score = Math.max(0, Math.floor(Number.isFinite(rawScore) ? rawScore : 0));
  if (score <= 200) return DINO_DIFFICULTY_BANDS[0];
  if (score <= 500) return DINO_DIFFICULTY_BANDS[1];
  if (score <= 700) return DINO_DIFFICULTY_BANDS[2];
  if (score <= 1500) return DINO_DIFFICULTY_BANDS[3];
  const peak = DINO_DIFFICULTY_BANDS[4];
  // Scale speed very gently past 2500 while staying playable and capped.
  const bonus = Math.min(8, ((score - 2500) / 1500) * 6);
  if (bonus <= 0) return peak;
  return {
    ...peak,
    speed: peak.speed + bonus,
    spawnIntervalMin: Math.max(0.58, peak.spawnIntervalMin - bonus * 0.01),
    spawnIntervalMax: Math.max(0.92, peak.spawnIntervalMax - bonus * 0.015),
  };
}

export function getHighestDinoMilestone(rawScore: number): DinoMilestone {
  const score = Math.max(0, Math.floor(Number.isFinite(rawScore) ? rawScore : 0));
  if (score >= 2500) return 2500;
  if (score >= 1500) return 1500;
  if (score >= 700) return 700;
  return 0;
}

export interface DinoRewardConfig {
  enabled: boolean;
  discountAt700: number;
  discountAt1500: number;
  discountAt2500: number;
  maxDiscount: number | null;
}

/**
 * Non-cumulative milestone discount calculation for a single dress:
 * - Only the highest achieved milestone applies (e.g. 1500 gives discountAt1500, NOT 700 + 1500).
 * - Clamped to maxDiscount (when configured > 0) and to the dress's payable unit price.
 * - Returns 0 when Dino rewards are disabled for that dress.
 */
export function calculateDinoDiscountForProduct(
  rawScore: number,
  config: DinoRewardConfig,
  normalPrice: number
): { milestone: DinoMilestone; discount: number; tierLabel: string } {
  const milestone = getHighestDinoMilestone(rawScore);
  if (!config.enabled || milestone === 0) {
    return { milestone, discount: 0, tierLabel: milestone === 0 ? 'Below 700' : `Score ${milestone}+` };
  }

  let rawDiscount = 0;
  if (milestone === 2500) {
    rawDiscount = Math.max(0, Number(config.discountAt2500 ?? DINO_DEFAULT_DISCOUNT_2500));
  } else if (milestone === 1500) {
    rawDiscount = Math.max(0, Number(config.discountAt1500 ?? DINO_DEFAULT_DISCOUNT_1500));
  } else {
    rawDiscount = Math.max(0, Number(config.discountAt700 ?? DINO_DEFAULT_DISCOUNT_700));
  }

  const priceCap = Math.max(0, Math.round(Number(normalPrice) || 0));
  const configuredCap =
    config.maxDiscount !== null &&
    config.maxDiscount !== undefined &&
    Number.isFinite(Number(config.maxDiscount)) &&
    Number(config.maxDiscount) > 0
      ? Math.round(Number(config.maxDiscount))
      : null;

  let capped = Math.round(rawDiscount);
  if (configuredCap !== null) capped = Math.min(capped, configuredCap);
  if (priceCap > 0) capped = Math.min(capped, priceCap);
  else capped = 0;

  return {
    milestone,
    discount: Math.max(0, capped),
    tierLabel: `Score ${milestone}+`,
  };
}

export function isPlausibleDinoRun(params: {
  score: number;
  elapsedMs: number;
}): { ok: boolean; reason?: string } {
  const score = Math.floor(Number(params.score));
  const elapsedMs = Number(params.elapsedMs);
  if (!Number.isFinite(score) || score < 0) {
    return { ok: false, reason: 'Invalid score value.' };
  }
  if (score > 100_000) {
    return { ok: false, reason: 'Score exceeds plausible maximum.' };
  }
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    return { ok: false, reason: 'Invalid run elapsed time.' };
  }
  const elapsedSec = Math.max(1, elapsedMs / 1000);
  if (score >= 700 && elapsedSec < DINO_MIN_SECONDS_PER_MILESTONE[700]) {
    return { ok: false, reason: 'Run completed too quickly to validate milestone 700.' };
  }
  if (score >= 1500 && elapsedSec < DINO_MIN_SECONDS_PER_MILESTONE[1500]) {
    return { ok: false, reason: 'Run completed too quickly to validate milestone 1500.' };
  }
  if (score >= 2500 && elapsedSec < DINO_MIN_SECONDS_PER_MILESTONE[2500]) {
    return { ok: false, reason: 'Run completed too quickly to validate milestone 2500.' };
  }
  const maxAllowed = Math.ceil(elapsedSec * DINO_MAX_PLAUSIBLE_SCORE_PER_SEC) + 120;
  if (score > maxAllowed) {
    return { ok: false, reason: 'Submitted score is inconsistent with server run duration.' };
  }
  return { ok: true };
}

export interface DinoCart3PlusConfig {
  discountAt700: number;
  discountAt1500: number;
  discountAt2500: number;
}

export type DinoCalculationType =
  | 'guaranteed_50'
  | 'individual_dress'
  | 'best_of_two'
  | 'cart_3plus'
  | 'none';

export type DinoCalculationLabel =
  | 'Guaranteed ₹50 Reward'
  | 'Individual Dress Reward'
  | 'Best of Two Rewards'
  | '3+ Dress Cart Reward'
  | 'No Eligible Dresses';

export interface DinoEligibleDressUnit {
  productId: number;
  productName: string;
  unitNormalPrice: number;
  dinoRewards: DinoRewardConfig;
}

export interface DinoRewardCandidate {
  productId: number;
  productName: string;
  unitNormalPrice: number;
  discount: number;
  milestone: DinoMilestone;
}

export interface DinoRewardSummary {
  verifiedScore: number;
  milestone: DinoMilestone;
  milestoneLabel: string;
  eligibleDressCount: number;
  calculationType: DinoCalculationType;
  calculationLabel: DinoCalculationLabel;
  rawDiscount: number;
  discountAmount: number;
  eligiblePayableTotal: number;
  finalPayableAmount: number;
  selectedProductId: number | null;
  selectedProductName: string | null;
  guaranteedPopupTitle: string | null;
  candidates: DinoRewardCandidate[];
}

/**
 * Unified cart-level ZENZE Dino Runner reward engine.
 * Strict priority rules:
 * 1. If eligibleDressCount === 0: ₹0 discount.
 * 2. If verifiedScore < 700: Guaranteed ₹50 OFF (regardless of 1, 2, or 3+ eligible dresses).
 * 3. Else if eligibleDressCount === 1: Individual product reward at achieved milestone (700/1500/2500).
 * 4. Else if eligibleDressCount === 2: Compare both eligible dress units and apply ONLY the higher discount once.
 *    (Same dress qty 2 expands to 2 units → compared and applied ONCE, never summed.)
 * 5. Else (eligibleDressCount >= 3): Separate cart-level 3+ reward (default ₹150 / ₹200 / ₹270).
 * Always clamped so discountAmount never exceeds eligiblePayableTotal and never goes negative.
 */
export function calculateDinoCartReward(params: {
  verifiedScore: number;
  eligibleUnits: DinoEligibleDressUnit[];
  cart3PlusConfig?: Partial<DinoCart3PlusConfig> | null;
}): DinoRewardSummary {
  const verifiedScore = Math.max(0, Math.floor(Number.isFinite(params.verifiedScore) ? params.verifiedScore : 0));
  const milestone = getHighestDinoMilestone(verifiedScore);
  const milestoneLabel = milestone > 0 ? `${milestone}+` : 'Below 700';

  const activeUnits = params.eligibleUnits.filter(
    (u) => u && u.dinoRewards?.enabled && Number(u.unitNormalPrice) > 0
  );
  const eligibleDressCount = activeUnits.length;
  const eligiblePayableTotal = Math.max(
    0,
    Math.round(activeUnits.reduce((sum, u) => sum + Math.max(0, Number(u.unitNormalPrice) || 0), 0))
  );

  if (eligibleDressCount === 0 || eligiblePayableTotal <= 0) {
    return {
      verifiedScore,
      milestone,
      milestoneLabel,
      eligibleDressCount: 0,
      calculationType: 'none',
      calculationLabel: 'No Eligible Dresses',
      rawDiscount: 0,
      discountAmount: 0,
      eligiblePayableTotal: 0,
      finalPayableAmount: 0,
      selectedProductId: null,
      selectedProductName: null,
      guaranteedPopupTitle: null,
      candidates: [],
    };
  }

  const cfg3Plus: DinoCart3PlusConfig = {
    discountAt700: Math.max(0, Math.round(Number(params.cart3PlusConfig?.discountAt700 ?? DINO_DEFAULT_CART_3PLUS_700))),
    discountAt1500: Math.max(0, Math.round(Number(params.cart3PlusConfig?.discountAt1500 ?? DINO_DEFAULT_CART_3PLUS_1500))),
    discountAt2500: Math.max(0, Math.round(Number(params.cart3PlusConfig?.discountAt2500 ?? DINO_DEFAULT_CART_3PLUS_2500))),
  };

  // Priority 1: Verified score strictly below 700 → Guaranteed ₹50 OFF (never combines with milestones).
  if (verifiedScore < 700) {
    const rawDiscount = DINO_GUARANTEED_BELOW_700_DISCOUNT;
    const discountAmount = Math.min(eligiblePayableTotal, Math.max(0, Math.round(rawDiscount)));
    return {
      verifiedScore,
      milestone: 0,
      milestoneLabel: 'Below 700',
      eligibleDressCount,
      calculationType: 'guaranteed_50',
      calculationLabel: 'Guaranteed ₹50 Reward',
      rawDiscount,
      discountAmount,
      eligiblePayableTotal,
      finalPayableAmount: Math.max(0, eligiblePayableTotal - discountAmount),
      selectedProductId: activeUnits[0].productId,
      selectedProductName: activeUnits[0].productName,
      guaranteedPopupTitle: DINO_GUARANTEED_POPUP_TITLE,
      candidates: [],
    };
  }

  // Priority 2: Exactly 1 eligible dress unit → Individual product reward config.
  if (eligibleDressCount === 1) {
    const unit = activeUnits[0];
    const calc = calculateDinoDiscountForProduct(verifiedScore, unit.dinoRewards, unit.unitNormalPrice);
    const rawDiscount = Math.max(0, Math.round(calc.discount));
    const discountAmount = Math.min(eligiblePayableTotal, rawDiscount);
    return {
      verifiedScore,
      milestone,
      milestoneLabel,
      eligibleDressCount: 1,
      calculationType: 'individual_dress',
      calculationLabel: 'Individual Dress Reward',
      rawDiscount,
      discountAmount,
      eligiblePayableTotal,
      finalPayableAmount: Math.max(0, eligiblePayableTotal - discountAmount),
      selectedProductId: unit.productId,
      selectedProductName: unit.productName,
      guaranteedPopupTitle: null,
      candidates: [
        {
          productId: unit.productId,
          productName: unit.productName,
          unitNormalPrice: Math.round(unit.unitNormalPrice),
          discount: rawDiscount,
          milestone: calc.milestone,
        },
      ],
    };
  }

  // Priority 3: Exactly 2 eligible dress units → Compare both, apply ONLY the higher discount once.
  if (eligibleDressCount === 2) {
    const candidates: DinoRewardCandidate[] = activeUnits.map((unit) => {
      const calc = calculateDinoDiscountForProduct(verifiedScore, unit.dinoRewards, unit.unitNormalPrice);
      return {
        productId: unit.productId,
        productName: unit.productName,
        unitNormalPrice: Math.round(unit.unitNormalPrice),
        discount: Math.max(0, Math.round(calc.discount)),
        milestone: calc.milestone,
      };
    });
    const best = candidates[1].discount > candidates[0].discount ? candidates[1] : candidates[0];
    const rawDiscount = best.discount;
    const discountAmount = Math.min(eligiblePayableTotal, rawDiscount);
    return {
      verifiedScore,
      milestone,
      milestoneLabel,
      eligibleDressCount: 2,
      calculationType: 'best_of_two',
      calculationLabel: 'Best of Two Rewards',
      rawDiscount,
      discountAmount,
      eligiblePayableTotal,
      finalPayableAmount: Math.max(0, eligiblePayableTotal - discountAmount),
      selectedProductId: best.productId,
      selectedProductName: best.productName,
      guaranteedPopupTitle: null,
      candidates,
    };
  }

  // Priority 4: 3 or more eligible dress units → Separate cart-level 3+ reward config.
  let rawDiscount = 0;
  if (milestone === 2500) rawDiscount = cfg3Plus.discountAt2500;
  else if (milestone === 1500) rawDiscount = cfg3Plus.discountAt1500;
  else rawDiscount = cfg3Plus.discountAt700;

  rawDiscount = Math.max(0, Math.round(rawDiscount));
  const discountAmount = Math.min(eligiblePayableTotal, rawDiscount);
  return {
    verifiedScore,
    milestone,
    milestoneLabel,
    eligibleDressCount,
    calculationType: 'cart_3plus',
    calculationLabel: '3+ Dress Cart Reward',
    rawDiscount,
    discountAmount,
    eligiblePayableTotal,
    finalPayableAmount: Math.max(0, eligiblePayableTotal - discountAmount),
    selectedProductId: activeUnits[0].productId,
    selectedProductName: null,
    guaranteedPopupTitle: null,
    candidates: [],
  };
}

