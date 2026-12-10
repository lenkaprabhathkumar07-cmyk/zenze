import { db } from './db.ts';
import type {
  AdminProductPricing,
  CustomerPriceBreakdown,
  DeliverySettings,
  PricingRule,
  ProductCustomCharge,
  ProductType,
  ReturnPolicyConfig,
  TaxRegistrationConfig,
} from '../shared/types.ts';

export const DEFAULT_PRICING_STRUCTURE = {
  wholesalePrice: 150,
  packagingCost: 50,
  deliveryCost: 50,
  companyAllocation: 50,
  totalInternalCostWithAllocation: 300,
  normalPrice: 499,
  taskCompletionPrice: 350,
  gstRate: 0,
} as const;

export const DEFAULT_TAX_CONFIG: TaxRegistrationConfig = {
  isGstRegistered: false,
  enableTaxCalculation: false,
  gstin: '',
  defaultGstRate: 0,
  taxMode: 'inclusive',
};

export function getTaxRegistrationConfig(): TaxRegistrationConfig {
  try {
    const row = db
      .prepare(`SELECT value_json, updated_at FROM admin_settings WHERE key = 'zenze_tax_config'`)
      .get() as { value_json: string; updated_at?: string } | undefined;
    if (!row) return { ...DEFAULT_TAX_CONFIG };
    const parsed = JSON.parse(row.value_json) as Partial<TaxRegistrationConfig>;
    const isGstRegistered = Boolean(parsed.isGstRegistered);
    const enableTaxCalculation = isGstRegistered && Boolean(parsed.enableTaxCalculation);
    return {
      isGstRegistered,
      enableTaxCalculation,
      gstin: String(parsed.gstin || '').trim(),
      defaultGstRate: enableTaxCalculation
        ? Math.min(40, Math.max(0, Number(parsed.defaultGstRate ?? 0) || 0))
        : 0,
      taxMode: parsed.taxMode === 'exclusive' ? 'exclusive' : 'inclusive',
      updatedAt: row.updated_at,
    };
  } catch {
    return { ...DEFAULT_TAX_CONFIG };
  }
}

export function saveTaxRegistrationConfig(input: Partial<TaxRegistrationConfig>): TaxRegistrationConfig {
  const current = getTaxRegistrationConfig();
  const isGstRegistered =
    input.isGstRegistered !== undefined ? Boolean(input.isGstRegistered) : current.isGstRegistered;
  const enableTaxCalculation =
    isGstRegistered &&
    (input.enableTaxCalculation !== undefined ? Boolean(input.enableTaxCalculation) : current.enableTaxCalculation);
  const next: TaxRegistrationConfig = {
    isGstRegistered,
    enableTaxCalculation,
    gstin: String(input.gstin ?? current.gstin ?? '').trim().toUpperCase(),
    defaultGstRate: enableTaxCalculation
      ? Math.min(40, Math.max(0, Number(input.defaultGstRate ?? current.defaultGstRate) || 0))
      : 0,
    taxMode: (input.taxMode ?? current.taxMode) === 'exclusive' ? 'exclusive' : 'inclusive',
    updatedAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES ('zenze_tax_config', ?, datetime('now'))`
  ).run(JSON.stringify(next));
  return next;
}

interface ProductPricingRow {
  product_id: number;
  dress_cost: number;
  fabric_cost: number;
  stitching_cost: number;
  design_cost: number;
  embroidery_cost: number;
  customization_cost: number;
  additional_material_cost: number;
  packaging_expense?: number;
  delivery_expense?: number;
  other_expenses?: number;
  company_commission?: number;
  gst_rate?: number;
  gst_mode?: 'exclusive' | 'inclusive';
  gst_amount?: number;
  selling_price: number;
  discount_type: 'none' | 'flat' | 'percent';
  discount_value: number;
  tax_type: 'global' | 'flat' | 'percent';
  tax_value: number;
  override_packaging_charge: number | null;
  override_delivery_charge: number | null;
  override_convenience_charge: number | null;
  override_urgent_stitching_charge: number | null;
  return_pickup_charge?: number;
  refund_amount_override?: number | null;
  return_deduction_disclosed?: number;
  return_deduction_policy?: string;
}

export function computeProductCostSummary(input: {
  dressCost?: number;
  fabricCost?: number;
  stitchingCost?: number;
  designCost?: number;
  embroideryCost?: number;
  customizationCost?: number;
  additionalMaterialCost?: number;
  packagingExpense?: number;
  deliveryExpense?: number;
  otherExpenses?: number;
  internalExtraCost?: number;
  companyCommission?: number;
  gstRate?: number;
  gstMode?: 'exclusive' | 'inclusive';
  sellingPrice?: number;
  taskCompletionPrice?: number | null;
}) {
  const dressCost = Math.max(0, Number(input.dressCost) || 0);
  const fabricCost = Math.max(0, Number(input.fabricCost) || 0);
  const stitchingCost = Math.max(0, Number(input.stitchingCost) || 0);
  const designCost = Math.max(0, Number(input.designCost) || 0);
  const embroideryCost = Math.max(0, Number(input.embroideryCost) || 0);
  const customizationCost = Math.max(0, Number(input.customizationCost) || 0);
  const additionalMaterialCost = Math.max(0, Number(input.additionalMaterialCost) || 0);
  const packagingExpense = Math.max(0, Number(input.packagingExpense) || 0);
  const deliveryExpense = Math.max(0, Number(input.deliveryExpense) || 0);
  const otherExpenses = Math.max(0, Number(input.otherExpenses) || 0);
  const internalExtraCost = Math.max(0, Number(input.internalExtraCost) || 0);
  const gstRate = Math.min(40, Math.max(0, Number(input.gstRate ?? 0) || 0));
  const gstMode: 'exclusive' | 'inclusive' = input.gstMode === 'inclusive' ? 'inclusive' : 'exclusive';

  const totalProductCost =
    dressCost + fabricCost + stitchingCost + designCost + embroideryCost + customizationCost;
  const totalAdditionalExpenses =
    packagingExpense + deliveryExpense + otherExpenses + additionalMaterialCost + internalExtraCost;
  const directOperatingCost = totalProductCost + totalAdditionalExpenses;
  const internalTotalCost = directOperatingCost;

  const rawSellingPrice = Math.max(0, Number(input.sellingPrice) || 0);
  const hasExplicitCommission =
    input.companyCommission !== undefined &&
    input.companyCommission !== null &&
    Number.isFinite(Number(input.companyCommission));
  const explicitAllocation = hasExplicitCommission ? Math.max(0, Number(input.companyCommission)) : 0;

  let sellingPrice = rawSellingPrice;
  if (sellingPrice <= 0 && hasExplicitCommission && explicitAllocation > 0) {
    const netExGst = directOperatingCost + explicitAllocation;
    sellingPrice =
      gstMode === 'inclusive' && gstRate > 0
        ? Math.round(netExGst * (1 + gstRate / 100))
        : Math.round(netExGst);
  }

  let netSellingExGst = sellingPrice;
  let gstAmount = 0;
  let finalSellingPrice = sellingPrice;

  if (gstMode === 'inclusive') {
    finalSellingPrice = Math.round(sellingPrice);
    netSellingExGst =
      gstRate > 0 ? Math.round((finalSellingPrice / (1 + gstRate / 100)) * 100) / 100 : finalSellingPrice;
    gstAmount = Math.round((finalSellingPrice - netSellingExGst) * 100) / 100;
  } else {
    netSellingExGst = Math.round(sellingPrice);
    gstAmount = gstRate > 0 ? Math.round(((netSellingExGst * gstRate) / 100) * 100) / 100 : 0;
    finalSellingPrice = Math.round((netSellingExGst + gstAmount) * 100) / 100;
  }

  // Remaining balance = Normal Selling Price (ex-GST) - direct internal expenses (without subtracting allocation twice)
  const normalEstimatedBalance = Math.round((netSellingExGst - directOperatingCost) * 100) / 100;
  const companyProfit = normalEstimatedBalance;
  const companyAllocation = hasExplicitCommission ? explicitAllocation : companyProfit;
  const companyCommission = companyAllocation;
  const totalInternalCostWithAllocation = Math.round((directOperatingCost + companyAllocation) * 100) / 100;

  const rawTaskPrice =
    input.taskCompletionPrice !== undefined &&
    input.taskCompletionPrice !== null &&
    Number(input.taskCompletionPrice) > 0
      ? Math.round(Number(input.taskCompletionPrice))
      : null;
  let taskEstimatedBalance: number | null = null;
  if (rawTaskPrice !== null) {
    const netTaskExGst =
      gstMode === 'inclusive' && gstRate > 0
        ? Math.round((rawTaskPrice / (1 + gstRate / 100)) * 100) / 100
        : rawTaskPrice;
    taskEstimatedBalance = Math.round((netTaskExGst - directOperatingCost) * 100) / 100;
  }

  return {
    dressCost,
    fabricCost,
    stitchingCost,
    designCost,
    embroideryCost,
    customizationCost,
    additionalMaterialCost,
    packagingExpense,
    deliveryExpense,
    otherExpenses,
    companyCommission,
    companyAllocation,
    gstRate,
    gstMode,
    gstAmount,
    sellingPrice,
    taskCompletionPrice: rawTaskPrice,
    totalProductCost,
    totalAdditionalExpenses,
    directOperatingCost,
    totalInternalCostWithAllocation,
    companyProfit,
    normalEstimatedBalance,
    taskEstimatedBalance,
    finalSellingPrice,
    internalTotalCost,
    estimatedMargin: normalEstimatedBalance,
  };
}

export interface OfferPriceOverride {
  id?: number | null;
  title?: string | null;
  discountType: 'none' | 'percent' | 'flat';
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number;
  promoPrice?: number | null;
  discountPercent?: number | null;
}

export interface PriceCalculationOptions {
  productId: number;
  productType: ProductType;
  categoryId: number;
  advancePercentage: number;
  variantPriceAdjustment?: number;
  quantity?: number;
  deliveryMode?: 'standard' | 'express';
  distanceKm?: number;
  urgentStitching?: boolean;
  premiumPackaging?: boolean;
  includeDelivery?: boolean;
  offerOverride?: OfferPriceOverride;
  userId?: number | null;
  taskUnlockedSpecialPrice?: boolean;
}

interface ActiveOfferCandidateRow {
  id: number;
  title: string;
  offer_type: string;
  discount_type: 'none' | 'percent' | 'flat';
  discount_value: number;
  min_order_value: number;
  max_discount: number;
  start_date: string;
  end_date: string;
  promo_price: number | null;
  discount_percent: number | null;
}

function parseDateMs(raw: string): number {
  const s = String(raw || '').trim();
  if (!s) return NaN;
  // Normalize SQLite 'YYYY-MM-DD HH:MM:SS' (UTC) into ISO UTC if no timezone suffix present
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)
    ? s.replace(' ', 'T') + 'Z'
    : s;
  return Date.parse(normalized);
}

function computeOfferDiscount(
  rawSelling: number,
  qty: number,
  offer: {
    discountType: 'none' | 'percent' | 'flat';
    discountValue: number;
    minOrderValue: number;
    maxDiscount: number;
    promoPrice?: number | null;
    discountPercent?: number | null;
  }
): number {
  if (rawSelling <= 0) return 0;
  if (offer.minOrderValue > 0 && rawSelling * qty < offer.minOrderValue) {
    return 0;
  }
  let disc = 0;
  if (offer.promoPrice !== null && offer.promoPrice !== undefined && offer.promoPrice > 0 && offer.promoPrice < rawSelling) {
    disc = Math.round(rawSelling - offer.promoPrice);
  } else if (offer.discountPercent !== null && offer.discountPercent !== undefined && offer.discountPercent > 0) {
    disc = Math.round((rawSelling * Math.min(99, offer.discountPercent)) / 100);
  } else if (offer.discountType === 'percent' && offer.discountValue > 0) {
    disc = Math.round((rawSelling * Math.min(99, offer.discountValue)) / 100);
  } else if (offer.discountType === 'flat' && offer.discountValue > 0) {
    disc = Math.min(rawSelling, Math.round(offer.discountValue));
  }
  if (offer.maxDiscount > 0 && disc > offer.maxDiscount) {
    disc = Math.round(offer.maxDiscount);
  }
  return Math.max(0, Math.min(rawSelling, disc));
}

export function getAllPricingRules(): PricingRule[] {
  const rows = db.prepare(`SELECT * FROM pricing_rules ORDER BY id ASC`).all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: Number(r.id),
    ruleName: String(r.rule_name),
    ruleType: r.rule_type as PricingRule['ruleType'],
    chargeName: String(r.charge_name),
    calcMode: r.calc_mode as 'flat' | 'percent',
    amount: Number(r.amount),
    isEnabled: Boolean(r.is_enabled),
    appliesTo: r.applies_to as PricingRule['appliesTo'],
    productId: r.product_id === null ? null : Number(r.product_id),
    categoryId: r.category_id === null ? null : Number(r.category_id),
  }));
}

export function getDeliverySettingForCategory(categoryId: number): DeliverySettings {
  const catRow = db
    .prepare(`SELECT * FROM delivery_settings WHERE category_id = ? AND is_active = 1`)
    .get(categoryId) as Record<string, unknown> | undefined;
  const globalRow = db
    .prepare(`SELECT * FROM delivery_settings WHERE category_id IS NULL LIMIT 1`)
    .get() as Record<string, unknown> | undefined;
  const r = catRow || globalRow;
  if (!r) {
    return {
      id: 0,
      categoryId: null,
      baseCharge: 0,
      distanceRatePerKm: 0,
      distanceEnabled: false,
      expressCharge: 0,
      specialHandlingCharge: 0,
      freeDeliveryThreshold: 0,
      isActive: false,
    };
  }
  return {
    id: Number(r.id),
    categoryId: r.category_id === null ? null : Number(r.category_id),
    baseCharge: Number(r.base_charge),
    distanceRatePerKm: Number(r.distance_rate_per_km),
    distanceEnabled: Boolean(r.distance_enabled),
    expressCharge: Number(r.express_charge),
    specialHandlingCharge: Number(r.special_handling_charge),
    freeDeliveryThreshold: Number(r.free_delivery_threshold),
    isActive: Boolean(r.is_active),
  };
}

function resolveRuleAmount(
  rules: PricingRule[],
  type: PricingRule['ruleType'],
  productType: ProductType,
  productId: number,
  categoryId: number,
  baseForPercent: number
): number {
  const matching = rules.filter(
    (r) =>
      r.isEnabled &&
      r.ruleType === type &&
      (r.appliesTo === 'all' || r.appliesTo === productType) &&
      (r.productId === null || r.productId === productId) &&
      (r.categoryId === null || r.categoryId === categoryId)
  );
  if (matching.length === 0) return 0;
  // Product override > category override > global rule
  const specific =
    matching.find((r) => r.productId === productId) ||
    matching.find((r) => r.categoryId === categoryId) ||
    matching[0];
  if (specific.calcMode === 'percent') {
    return Math.round((baseForPercent * specific.amount) / 100);
  }
  return Math.round(specific.amount);
}

export function calculateCustomerPriceBreakdown(opts: PriceCalculationOptions): CustomerPriceBreakdown {
  const pricing = db
    .prepare(`SELECT * FROM product_pricing WHERE product_id = ?`)
    .get(opts.productId) as ProductPricingRow | undefined;

  const rules = getAllPricingRules();
  const customChargeRows = db
    .prepare(`SELECT * FROM product_charges WHERE product_id = ? AND is_enabled = 1 AND charge_scope = 'customer_visible'`)
    .all(opts.productId) as Array<{ charge_name: string; amount: number }>;

  const qty = Math.max(1, Math.floor(opts.quantity ?? 1));
  const variantAdj = opts.variantPriceAdjustment ?? 0;

  // Customer-facing pricing components (never reveals internal procurement margin)
  const rawSelling = (pricing?.selling_price ?? 0) + variantAdj;
  let baseDressPrice = rawSelling;
  let fabricPrice = 0;
  let stitchingFee = 0;
  let embroideryFee = 0;
  let customizationFee = 0;

  if (opts.productType === 'custom_stitching' && pricing) {
    // Present transparent customer-facing craft breakdown summing to sellingPrice + variantAdj
    const refFabric = Math.round(pricing.fabric_cost);
    const refStitch = Math.round(pricing.stitching_cost);
    const refEmb = Math.round(pricing.embroidery_cost);
    const refCustom = Math.round(pricing.customization_cost);
    const componentSum = refFabric + refStitch + refEmb + refCustom;
    if (componentSum > 0 && componentSum < rawSelling) {
      baseDressPrice = rawSelling - componentSum;
      fabricPrice = refFabric;
      stitchingFee = refStitch;
      embroideryFee = refEmb;
      customizationFee = refCustom;
    } else {
      baseDressPrice = Math.round(rawSelling * 0.55);
      fabricPrice = Math.round(rawSelling * 0.2);
      stitchingFee = Math.round(rawSelling * 0.2);
      customizationFee = rawSelling - baseDressPrice - fabricPrice - stitchingFee;
    }
  }

  // Base product/global discount
  let productDiscount = 0;
  if (pricing) {
    if (pricing.discount_type === 'flat') {
      productDiscount = Math.min(rawSelling, Math.round(pricing.discount_value));
    } else if (pricing.discount_type === 'percent') {
      productDiscount = Math.round((rawSelling * pricing.discount_value) / 100);
    }
  }
  if (productDiscount === 0) {
    productDiscount = resolveRuleAmount(rules, 'discount', opts.productType, opts.productId, opts.categoryId, rawSelling);
  }

  // Active promotional offers discount (strictly server-side validated)
  let bestOfferDiscount = 0;
  let appliedOfferId: number | null = null;
  let appliedOfferTitle: string | null = null;

  if (opts.offerOverride) {
    bestOfferDiscount = computeOfferDiscount(rawSelling, qty, opts.offerOverride);
    if (bestOfferDiscount > 0) {
      appliedOfferId = opts.offerOverride.id ?? null;
      appliedOfferTitle = opts.offerOverride.title ?? null;
    }
  } else {
    const nowMs = Date.now();
    const offerRows = db
      .prepare(
        `SELECT o.id, o.title, o.offer_type, o.discount_type, o.discount_value, o.min_order_value, o.max_discount,
                o.start_date, o.end_date, op.promo_price, op.discount_percent
         FROM offer_products op
         JOIN offers o ON o.id = op.offer_id
         WHERE op.product_id = ? AND o.is_active = 1
         ORDER BY o.display_priority ASC, o.id ASC`
      )
      .all(opts.productId) as unknown as ActiveOfferCandidateRow[];

    let isFirstOrderEligible: boolean | null = null;

    for (const row of offerRows) {
      const startMs = parseDateMs(row.start_date);
      const endMs = parseDateMs(row.end_date);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || nowMs < startMs || nowMs > endMs) {
        continue;
      }
      if (row.offer_type === 'first_order') {
        if (!opts.userId) continue;
        if (isFirstOrderEligible === null) {
          const prior = db
            .prepare(`SELECT COUNT(*) AS cnt FROM orders WHERE user_id = ? AND order_status != 'Cancelled'`)
            .get(opts.userId) as { cnt: number };
          isFirstOrderEligible = Number(prior.cnt) === 0;
        }
        if (!isFirstOrderEligible) continue;
      }
      const cand = computeOfferDiscount(rawSelling, qty, {
        discountType: row.discount_type,
        discountValue: Number(row.discount_value),
        minOrderValue: Number(row.min_order_value),
        maxDiscount: Number(row.max_discount),
        promoPrice: row.promo_price === null ? null : Number(row.promo_price),
        discountPercent: row.discount_percent === null ? null : Number(row.discount_percent),
      });
      if (cand > bestOfferDiscount) {
        bestOfferDiscount = cand;
        appliedOfferId = Number(row.id);
        appliedOfferTitle = String(row.title);
      }
    }
  }

  let discountAmount = productDiscount;
  if (bestOfferDiscount > productDiscount) {
    discountAmount = bestOfferDiscount;
  } else {
    appliedOfferId = null;
    appliedOfferTitle = null;
  }

  // Server-verified Tasks & Games Special Completion Price unlock (only when Admin enabled Tasks & Games for this product)
  let taskSpecialPriceApplied = false;
  if (opts.taskUnlockedSpecialPrice) {
    const prodSpecialRow = db
      .prepare(`SELECT tasks_enabled, task_completion_price FROM products WHERE id = ?`)
      .get(opts.productId) as { tasks_enabled: number; task_completion_price: number | null } | undefined;
    const isTasksEnabled = Boolean(prodSpecialRow?.tasks_enabled);
    const rawSpecialBase = prodSpecialRow?.task_completion_price;
    if (isTasksEnabled && rawSpecialBase !== null && rawSpecialBase !== undefined && Number(rawSpecialBase) > 0) {
      const specialTotal = Math.round(Number(rawSpecialBase)) + variantAdj;
      const taskDiscount = specialTotal < rawSelling ? Math.max(0, rawSelling - specialTotal) : 0;
      if (taskDiscount > 0 && taskDiscount > discountAmount) {
        discountAmount = taskDiscount;
        appliedOfferId = null;
        appliedOfferTitle = 'Tasks & Games Special Price';
        taskSpecialPriceApplied = true;
      }
    }
  }

  const netGarmentPrice = Math.max(0, rawSelling - discountAmount);

  // Packaging
  let packagingCharge =
    pricing?.override_packaging_charge !== null && pricing?.override_packaging_charge !== undefined
      ? Math.round(pricing.override_packaging_charge)
      : resolveRuleAmount(rules, 'packaging', opts.productType, opts.productId, opts.categoryId, netGarmentPrice);

  if (opts.premiumPackaging) {
    packagingCharge += resolveRuleAmount(
      rules,
      'premium_packaging',
      opts.productType,
      opts.productId,
      opts.categoryId,
      netGarmentPrice
    );
  }

  // Convenience
  const convenienceCharge =
    pricing?.override_convenience_charge !== null && pricing?.override_convenience_charge !== undefined
      ? Math.round(pricing.override_convenience_charge)
      : resolveRuleAmount(rules, 'convenience', opts.productType, opts.productId, opts.categoryId, netGarmentPrice);

  // Urgent Stitching
  let urgentStitchingCharge = 0;
  if (opts.productType === 'custom_stitching' && opts.urgentStitching) {
    urgentStitchingCharge =
      pricing?.override_urgent_stitching_charge !== null &&
      pricing?.override_urgent_stitching_charge !== undefined
        ? Math.round(pricing.override_urgent_stitching_charge)
        : resolveRuleAmount(
            rules,
            'urgent_stitching',
            opts.productType,
            opts.productId,
            opts.categoryId,
            netGarmentPrice
          );
  }

  // Additional customer-visible custom charges on product
  const customCharges = customChargeRows.map((c) => ({
    name: String(c.charge_name),
    amount: Math.round(Number(c.amount)),
  }));
  // Include enabled global custom rules
  for (const r of rules) {
    if (
      r.isEnabled &&
      r.ruleType === 'custom' &&
      (r.appliesTo === 'all' || r.appliesTo === opts.productType) &&
      (r.productId === null || r.productId === opts.productId)
    ) {
      const amt = r.calcMode === 'percent' ? Math.round((netGarmentPrice * r.amount) / 100) : Math.round(r.amount);
      customCharges.push({ name: r.chargeName, amount: amt });
    }
  }
  const customChargesTotal = customCharges.reduce((s, c) => s + c.amount, 0);

  // Delivery charge
  let deliveryCharge = 0;
  if (opts.includeDelivery !== false) {
    const delSetting = getDeliverySettingForCategory(opts.categoryId);
    if (pricing?.override_delivery_charge !== null && pricing?.override_delivery_charge !== undefined) {
      deliveryCharge = Math.round(pricing.override_delivery_charge);
      if (opts.deliveryMode === 'express') {
        deliveryCharge += Math.round(delSetting.expressCharge);
      }
    } else if (delSetting.isActive) {
      const subtotalForThreshold = netGarmentPrice * qty;
      const qualifiesFreeStandard =
        delSetting.freeDeliveryThreshold > 0 &&
        subtotalForThreshold >= delSetting.freeDeliveryThreshold &&
        opts.deliveryMode !== 'express';
      if (!qualifiesFreeStandard) {
        deliveryCharge = Math.round(delSetting.baseCharge + delSetting.specialHandlingCharge);
        if (delSetting.distanceEnabled && (opts.distanceKm ?? 0) > 0) {
          deliveryCharge += Math.round(delSetting.distanceRatePerKm * (opts.distanceKm ?? 0));
        }
        if (opts.deliveryMode === 'express') {
          deliveryCharge += Math.round(delSetting.expressCharge);
        }
      }
    }
  }

  const perUnitCharges =
    packagingCharge + convenienceCharge + urgentStitchingCharge + customChargesTotal;
  const grossBeforeDelivery = netGarmentPrice * qty + perUnitCharges * qty;

  // Tax (ONLY applied when Admin enables optional GST calculation for a registered business; 0% / hidden by default)
  const taxConfig = getTaxRegistrationConfig();
  const taxEnabled = Boolean(taxConfig.isGstRegistered && taxConfig.enableTaxCalculation);
  let subtotalBeforeTax = grossBeforeDelivery;
  let taxRate = 0;
  let taxAmount = 0;
  if (taxEnabled) {
    if (pricing && pricing.gst_mode === 'inclusive' && Number(pricing.gst_rate ?? 0) > 0) {
      taxRate = Number(pricing.gst_rate);
      const netExGst = Math.round(grossBeforeDelivery / (1 + taxRate / 100));
      taxAmount = Math.max(0, grossBeforeDelivery - netExGst);
      subtotalBeforeTax = netExGst;
    } else if (pricing && pricing.tax_type === 'flat' && Number(pricing.tax_value) > 0) {
      taxAmount = Math.round(pricing.tax_value) * qty;
    } else if (pricing && pricing.tax_type === 'percent' && Number(pricing.tax_value) > 0) {
      taxRate = pricing.tax_value;
      taxAmount = Math.round((subtotalBeforeTax * taxRate) / 100);
    } else if (taxConfig.defaultGstRate > 0) {
      taxRate = taxConfig.defaultGstRate;
      if (taxConfig.taxMode === 'inclusive') {
        const netExGst = Math.round(grossBeforeDelivery / (1 + taxRate / 100));
        taxAmount = Math.max(0, grossBeforeDelivery - netExGst);
        subtotalBeforeTax = netExGst;
      } else {
        taxAmount = Math.round((subtotalBeforeTax * taxRate) / 100);
      }
    } else {
      const globalTaxRule = rules.find(
        (r) => r.isEnabled && r.ruleType === 'tax' && (r.appliesTo === 'all' || r.appliesTo === opts.productType)
      );
      if (globalTaxRule && globalTaxRule.amount > 0) {
        if (globalTaxRule.calcMode === 'percent') {
          taxRate = globalTaxRule.amount;
          taxAmount = Math.round((subtotalBeforeTax * taxRate) / 100);
        } else {
          taxAmount = Math.round(globalTaxRule.amount) * qty;
        }
      }
    }
  }

  const lineTotal = subtotalBeforeTax + taxAmount + deliveryCharge;
  const unitTotal = Math.round(lineTotal / qty);

  // Compute undiscounted original unit price for accurate discount percentage
  let originalUnitPrice = unitTotal;
  if (discountAmount > 0) {
    const origPackaging =
      pricing?.override_packaging_charge !== null && pricing?.override_packaging_charge !== undefined
        ? Math.round(pricing.override_packaging_charge)
        : resolveRuleAmount(rules, 'packaging', opts.productType, opts.productId, opts.categoryId, rawSelling) +
          (opts.premiumPackaging
            ? resolveRuleAmount(rules, 'premium_packaging', opts.productType, opts.productId, opts.categoryId, rawSelling)
            : 0);
    const origConvenience =
      pricing?.override_convenience_charge !== null && pricing?.override_convenience_charge !== undefined
        ? Math.round(pricing.override_convenience_charge)
        : resolveRuleAmount(rules, 'convenience', opts.productType, opts.productId, opts.categoryId, rawSelling);
    const origUrgent =
      opts.productType === 'custom_stitching' && opts.urgentStitching
        ? pricing?.override_urgent_stitching_charge !== null &&
          pricing?.override_urgent_stitching_charge !== undefined
          ? Math.round(pricing.override_urgent_stitching_charge)
          : resolveRuleAmount(rules, 'urgent_stitching', opts.productType, opts.productId, opts.categoryId, rawSelling)
        : 0;
    let origCustomTotal = customChargeRows.reduce((s, c) => s + Math.round(Number(c.amount)), 0);
    for (const r of rules) {
      if (
        r.isEnabled &&
        r.ruleType === 'custom' &&
        (r.appliesTo === 'all' || r.appliesTo === opts.productType) &&
        (r.productId === null || r.productId === opts.productId)
      ) {
        origCustomTotal += r.calcMode === 'percent' ? Math.round((rawSelling * r.amount) / 100) : Math.round(r.amount);
      }
    }
    const origSubtotalBeforeTax = rawSelling * qty + (origPackaging + origConvenience + origUrgent + origCustomTotal) * qty;
    let origTax = 0;
    if (taxEnabled) {
      if (pricing && pricing.gst_mode === 'inclusive' && Number(pricing.gst_rate ?? 0) > 0) {
        origTax = 0; // already included in rawSelling
      } else if (pricing && pricing.tax_type === 'flat' && Number(pricing.tax_value) > 0) {
        origTax = Math.round(pricing.tax_value) * qty;
      } else if (pricing && pricing.tax_type === 'percent' && Number(pricing.tax_value) > 0) {
        origTax = Math.round((origSubtotalBeforeTax * pricing.tax_value) / 100);
      } else if (taxRate > 0) {
        origTax = Math.round((origSubtotalBeforeTax * taxRate) / 100);
      } else {
        origTax = taxAmount;
      }
    }
    const origLineTotal = origSubtotalBeforeTax + origTax + deliveryCharge;
    originalUnitPrice = Math.max(unitTotal, Math.round(origLineTotal / qty));
  }

  const discountPercentage =
    originalUnitPrice > unitTotal
      ? Math.max(1, Math.round(((originalUnitPrice - unitTotal) / originalUnitPrice) * 100))
      : 0;

  const clampedAdvPct =
    opts.productType === 'custom_stitching'
      ? Math.min(40, Math.max(20, Math.round(opts.advancePercentage || 30)))
      : 100;
  const advanceAmount =
    opts.productType === 'custom_stitching'
      ? Math.round((lineTotal * clampedAdvPct) / 100)
      : lineTotal;
  const remainingBalance = Math.max(0, lineTotal - advanceAmount);

  return {
    baseDressPrice,
    fabricPrice,
    stitchingFee,
    embroideryFee,
    customizationFee,
    packagingCharge,
    deliveryCharge,
    convenienceCharge,
    urgentStitchingCharge,
    customCharges,
    discountAmount,
    taxRate,
    taxAmount,
    subtotalBeforeTax,
    originalUnitPrice,
    unitTotal,
    lineTotal,
    discountPercentage,
    appliedOfferId,
    appliedOfferTitle,
    taskSpecialPriceApplied,
    advancePercentage: clampedAdvPct,
    advanceAmount,
    remainingBalance,
  };
}

export function getAdminProductPricing(productId: number): AdminProductPricing | undefined {
  const row = db
    .prepare(`SELECT * FROM product_pricing WHERE product_id = ?`)
    .get(productId) as ProductPricingRow | undefined;
  if (!row) return undefined;
  const prodMeta = db
    .prepare(`SELECT tasks_enabled, task_completion_price FROM products WHERE id = ?`)
    .get(productId) as { tasks_enabled: number; task_completion_price: number | null } | undefined;
  const internalExtra = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total FROM product_charges WHERE product_id = ? AND is_enabled = 1 AND charge_scope = 'internal_cost'`
    )
    .get(productId) as { total: number };

  const gstRate =
    row.gst_rate !== undefined && row.gst_rate !== null
      ? Number(row.gst_rate)
      : row.tax_type === 'percent'
        ? Number(row.tax_value)
        : 0;
  const gstMode: 'exclusive' | 'inclusive' = row.gst_mode === 'inclusive' ? 'inclusive' : 'exclusive';

  const summary = computeProductCostSummary({
    dressCost: Number(row.dress_cost),
    fabricCost: Number(row.fabric_cost),
    stitchingCost: Number(row.stitching_cost),
    designCost: Number(row.design_cost),
    embroideryCost: Number(row.embroidery_cost),
    customizationCost: Number(row.customization_cost),
    additionalMaterialCost: Number(row.additional_material_cost),
    packagingExpense: Number(row.packaging_expense ?? 0),
    deliveryExpense: Number(row.delivery_expense ?? 0),
    otherExpenses: Number(row.other_expenses ?? 0),
    internalExtraCost: Number(internalExtra.total),
    companyCommission:
      row.company_commission !== undefined && row.company_commission !== null
        ? Number(row.company_commission)
        : DEFAULT_PRICING_STRUCTURE.companyAllocation,
    gstRate,
    gstMode,
    sellingPrice: Number(row.selling_price),
    taskCompletionPrice:
      prodMeta?.task_completion_price !== null && prodMeta?.task_completion_price !== undefined
        ? Number(prodMeta.task_completion_price)
        : null,
  });

  const returnPickupCharge = Math.max(0, Number(row.return_pickup_charge ?? 0));
  const refundAmountOverride =
    row.refund_amount_override !== null && row.refund_amount_override !== undefined
      ? Math.max(0, Number(row.refund_amount_override))
      : null;
  const returnDeductionDisclosed = Boolean(row.return_deduction_disclosed);
  const returnDeductionPolicy = String(row.return_deduction_policy || '');
  const applicableDeduction = returnDeductionDisclosed ? returnPickupCharge : 0;
  const computedRefund = Math.max(0, Math.round((summary.finalSellingPrice - applicableDeduction) * 100) / 100);
  const estimatedFinalRefund =
    refundAmountOverride !== null ? Math.min(summary.finalSellingPrice, refundAmountOverride) : computedRefund;

  return {
    ...summary,
    tasksEnabled: Boolean(prodMeta?.tasks_enabled),
    companyCommission: summary.companyAllocation,
    gstAmount:
      row.gst_amount && Number(row.gst_amount) > 0 && summary.gstRate > 0
        ? Number(row.gst_amount)
        : summary.gstAmount,
    discountType: row.discount_type,
    discountValue: Number(row.discount_value),
    taxType: row.tax_type,
    taxValue: Number(row.tax_value),
    overridePackagingCharge:
      row.override_packaging_charge === null ? null : Number(row.override_packaging_charge),
    overrideDeliveryCharge:
      row.override_delivery_charge === null ? null : Number(row.override_delivery_charge),
    overrideConvenienceCharge:
      row.override_convenience_charge === null ? null : Number(row.override_convenience_charge),
    overrideUrgentStitchingCharge:
      row.override_urgent_stitching_charge === null
        ? null
        : Number(row.override_urgent_stitching_charge),
    returnPickupCharge,
    refundAmountOverride,
    returnDeductionDisclosed,
    returnDeductionPolicy,
    estimatedFinalRefund,
  };
}

export const DEFAULT_RETURN_POLICY_CONFIG: ReturnPolicyConfig = {
  normalOrderDeductionEnabled: true,
  normalOrderDeductionAmount: 60,
  normalOrderPolicyText:
    'A ₹60 return handling deduction applies to non-defective normal-price returns. Damaged, wrong, or defective items always receive a 100% full refund.',
  taskOrderDeductionEnabled: false,
  taskOrderDeductionAmount: 0,
  taskOrderPolicyText:
    'Special task-completion orders follow Admin return terms. Statutory defects always receive 100% full refund.',
  exemptStatutoryDefects: true,
};

export function getReturnPolicyConfig(): ReturnPolicyConfig {
  try {
    const row = db
      .prepare(`SELECT value_json, updated_at FROM admin_settings WHERE key = 'zenze_return_policy_config'`)
      .get() as { value_json: string; updated_at?: string } | undefined;
    if (!row) return { ...DEFAULT_RETURN_POLICY_CONFIG };
    const parsed = JSON.parse(row.value_json) as Partial<ReturnPolicyConfig>;
    return {
      normalOrderDeductionEnabled:
        parsed.normalOrderDeductionEnabled !== undefined
          ? Boolean(parsed.normalOrderDeductionEnabled)
          : DEFAULT_RETURN_POLICY_CONFIG.normalOrderDeductionEnabled,
      normalOrderDeductionAmount: Math.max(
        0,
        Number(parsed.normalOrderDeductionAmount ?? DEFAULT_RETURN_POLICY_CONFIG.normalOrderDeductionAmount) || 0
      ),
      normalOrderPolicyText: String(
        parsed.normalOrderPolicyText || DEFAULT_RETURN_POLICY_CONFIG.normalOrderPolicyText
      ),
      taskOrderDeductionEnabled: Boolean(parsed.taskOrderDeductionEnabled),
      taskOrderDeductionAmount: Math.max(0, Number(parsed.taskOrderDeductionAmount ?? 0) || 0),
      taskOrderPolicyText: String(
        parsed.taskOrderPolicyText || DEFAULT_RETURN_POLICY_CONFIG.taskOrderPolicyText
      ),
      exemptStatutoryDefects:
        parsed.exemptStatutoryDefects !== undefined ? Boolean(parsed.exemptStatutoryDefects) : true,
      updatedAt: row.updated_at,
    };
  } catch {
    return { ...DEFAULT_RETURN_POLICY_CONFIG };
  }
}

export function saveReturnPolicyConfig(input: Partial<ReturnPolicyConfig>): ReturnPolicyConfig {
  const current = getReturnPolicyConfig();
  const next: ReturnPolicyConfig = {
    normalOrderDeductionEnabled:
      input.normalOrderDeductionEnabled !== undefined
        ? Boolean(input.normalOrderDeductionEnabled)
        : current.normalOrderDeductionEnabled,
    normalOrderDeductionAmount: Math.max(
      0,
      Math.round(Number(input.normalOrderDeductionAmount ?? current.normalOrderDeductionAmount) || 0)
    ),
    normalOrderPolicyText: String(input.normalOrderPolicyText ?? current.normalOrderPolicyText).trim(),
    taskOrderDeductionEnabled:
      input.taskOrderDeductionEnabled !== undefined
        ? Boolean(input.taskOrderDeductionEnabled)
        : current.taskOrderDeductionEnabled,
    taskOrderDeductionAmount: Math.max(
      0,
      Math.round(Number(input.taskOrderDeductionAmount ?? current.taskOrderDeductionAmount) || 0)
    ),
    taskOrderPolicyText: String(input.taskOrderPolicyText ?? current.taskOrderPolicyText).trim(),
    exemptStatutoryDefects:
      input.exemptStatutoryDefects !== undefined
        ? Boolean(input.exemptStatutoryDefects)
        : current.exemptStatutoryDefects,
    updatedAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES ('zenze_return_policy_config', ?, datetime('now'))`
  ).run(JSON.stringify(next));
  return next;
}

export function calculateReturnRefundBreakdown(params: {
  orderId: number;
  orderItemId: number;
  reasonCode?: string;
}): {
  orderId: number;
  orderItemId: number;
  productId: number;
  customerPaidAmount: number;
  productSellingPrice: number;
  returnPickupCharge: number;
  otherDisclosedDeductions: number;
  applicableDeductions: number;
  deductionDisclosed: boolean;
  deductionReason: string;
  finalRefundAmount: number;
  policyNotice: string;
} | null {
  const order = db
    .prepare(`SELECT id, total_amount, amount_paid, order_pricing_type FROM orders WHERE id = ?`)
    .get(params.orderId) as
    | { id: number; total_amount: number; amount_paid: number; order_pricing_type?: string }
    | undefined;
  if (!order) return null;

  const item = db
    .prepare(`SELECT id, product_id, quantity, unit_price, pricing_mode FROM order_items WHERE id = ? AND order_id = ?`)
    .get(params.orderItemId, params.orderId) as
    | { id: number; product_id: number; quantity: number; unit_price: number; pricing_mode?: string }
    | undefined;
  if (!item) return null;

  const allItems = db
    .prepare(`SELECT id, quantity, unit_price FROM order_items WHERE order_id = ?`)
    .all(params.orderId) as Array<{ id: number; quantity: number; unit_price: number }>;

  const allItemsSum = allItems.reduce((sum, i) => sum + Number(i.unit_price) * Number(i.quantity), 0);
  const itemLineTotal = Math.round(Number(item.unit_price) * Number(item.quantity) * 100) / 100;
  const orderAmountPaid = Math.max(0, Number(order.amount_paid || 0));

  let customerPaidAmount = itemLineTotal;
  if (allItems.length === 1) {
    customerPaidAmount = orderAmountPaid > 0 ? Math.min(orderAmountPaid, Math.max(itemLineTotal, orderAmountPaid)) : 0;
  } else if (allItemsSum > 0 && orderAmountPaid > 0) {
    customerPaidAmount = Math.min(
      orderAmountPaid,
      Math.round(orderAmountPaid * (itemLineTotal / allItemsSum) * 100) / 100
    );
  } else {
    customerPaidAmount = Math.min(itemLineTotal, orderAmountPaid);
  }

  const pricing = db
    .prepare(
      `SELECT selling_price, return_pickup_charge, refund_amount_override, return_deduction_disclosed, return_deduction_policy
       FROM product_pricing WHERE product_id = ?`
    )
    .get(Number(item.product_id)) as
    | {
        selling_price: number;
        return_pickup_charge: number;
        refund_amount_override: number | null;
        return_deduction_disclosed: number;
        return_deduction_policy: string;
      }
    | undefined;

  const productSellingPrice = Number(pricing?.selling_price ?? item.unit_price);
  const configuredPickupCharge = Math.max(0, Number(pricing?.return_pickup_charge ?? 0));
  const productDeductionDisclosed = Boolean(pricing?.return_deduction_disclosed);
  const productDeductionPolicy = String(pricing?.return_deduction_policy || '').trim();
  const globalPolicy = getReturnPolicyConfig();

  // Consumer protection rule: Never charge return pickup deduction for seller-fault / statutory defects
  const statutoryDefectReasons = new Set([
    'damaged_product',
    'wrong_product',
    'not_as_described',
    'defective_stitching',
    'incorrect_measurements',
    'quality_issue',
  ]);
  const isMerchantFault =
    globalPolicy.exemptStatutoryDefects && Boolean(params.reasonCode && statutoryDefectReasons.has(params.reasonCode));

  const effectivePricingMode =
    item.pricing_mode === 'task_completion' || order.order_pricing_type === 'task_completion'
      ? 'task_completion'
      : 'normal';

  let applicableReturnPickupCharge = 0;
  let otherDisclosedDeductions = 0;
  let deductionReason = '';
  let deductionApplied = false;

  if (!isMerchantFault) {
    if (productDeductionDisclosed && configuredPickupCharge > 0) {
      applicableReturnPickupCharge = Math.min(
        customerPaidAmount,
        configuredPickupCharge * Math.max(1, Number(item.quantity))
      );
      deductionReason =
        productDeductionPolicy || `Disclosed return handling deduction (₹${applicableReturnPickupCharge})`;
      deductionApplied = applicableReturnPickupCharge > 0;
    } else if (
      productDeductionDisclosed &&
      pricing?.refund_amount_override !== null &&
      pricing?.refund_amount_override !== undefined &&
      Number(pricing.refund_amount_override) >= 0 &&
      Number(pricing.refund_amount_override) * Number(item.quantity) < customerPaidAmount
    ) {
      const capRefund = Math.round(Number(pricing.refund_amount_override) * Number(item.quantity) * 100) / 100;
      otherDisclosedDeductions = Math.max(0, Math.round((customerPaidAmount - capRefund) * 100) / 100);
      deductionReason = productDeductionPolicy || 'Disclosed product return policy deduction';
      deductionApplied = otherDisclosedDeductions > 0;
    } else if (effectivePricingMode === 'task_completion') {
      if (globalPolicy.taskOrderDeductionEnabled && globalPolicy.taskOrderDeductionAmount > 0) {
        applicableReturnPickupCharge = Math.min(customerPaidAmount, globalPolicy.taskOrderDeductionAmount);
        deductionReason =
          globalPolicy.taskOrderPolicyText ||
          `Task-completion order return deduction (-₹${applicableReturnPickupCharge})`;
        deductionApplied = applicableReturnPickupCharge > 0;
      }
    } else if (globalPolicy.normalOrderDeductionEnabled && globalPolicy.normalOrderDeductionAmount > 0) {
      applicableReturnPickupCharge = Math.min(customerPaidAmount, globalPolicy.normalOrderDeductionAmount);
      deductionReason = `Standard non-defective return handling charge (-₹${applicableReturnPickupCharge})`;
      deductionApplied = applicableReturnPickupCharge > 0;
    }
  }

  const applicableDeductions = Math.round((applicableReturnPickupCharge + otherDisclosedDeductions) * 100) / 100;
  const finalRefundAmount = Math.max(0, Math.round((customerPaidAmount - applicableDeductions) * 100) / 100);

  const policyNotice = isMerchantFault
    ? 'Full refund guarantee: ₹0 return deduction for damaged, wrong, defective, or misdescribed items.'
    : deductionApplied && applicableDeductions > 0
      ? `Itemized Return Policy: Order amount ₹${customerPaidAmount} − Return adjustment ₹${applicableDeductions} = Final refund ₹${finalRefundAmount}. (${deductionReason})`
      : effectivePricingMode === 'task_completion'
        ? `Special task-completion order policy: ${globalPolicy.taskOrderPolicyText}`
        : 'Full refund guarantee: ₹0 deductions applied.';

  return {
    orderId: params.orderId,
    orderItemId: params.orderItemId,
    productId: Number(item.product_id),
    customerPaidAmount,
    productSellingPrice,
    returnPickupCharge: applicableReturnPickupCharge,
    otherDisclosedDeductions,
    applicableDeductions,
    deductionDisclosed: deductionApplied,
    deductionReason: deductionReason || 'No deductions',
    finalRefundAmount,
    policyNotice,
  };
}

export function getProductCustomCharges(productId: number): ProductCustomCharge[] {
  const rows = db
    .prepare(`SELECT * FROM product_charges WHERE product_id = ? ORDER BY id ASC`)
    .all(productId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: Number(r.id),
    chargeName: String(r.charge_name),
    amount: Number(r.amount),
    isEnabled: Boolean(r.is_enabled),
    chargeScope: r.charge_scope as 'customer_visible' | 'internal_cost',
  }));
}

export interface CouponEvaluationResult {
  valid: boolean;
  couponId?: number;
  code: string;
  title?: string;
  discountAmount: number;
  error?: string;
}

export function evaluateCouponDiscount(params: {
  code: string;
  userId?: number | null;
  items: Array<{ productId: number; lineTotal: number }>;
}): CouponEvaluationResult {
  const cleanCode = String(params.code || '').trim().toUpperCase();
  if (!cleanCode) {
    return { valid: false, code: '', discountAmount: 0, error: 'Please enter a coupon code.' };
  }

  const row = db
    .prepare(`SELECT * FROM coupons WHERE UPPER(code) = ?`)
    .get(cleanCode) as Record<string, unknown> | undefined;

  if (!row) {
    return { valid: false, code: cleanCode, discountAmount: 0, error: 'Coupon code not found.' };
  }

  const nowMs = Date.now();
  const startMs = parseDateMs(String(row.start_date));
  const endMs = parseDateMs(String(row.end_date));

  if (Number.isFinite(endMs) && endMs < nowMs) {
    if (row.is_active) {
      db.prepare(`UPDATE coupons SET is_active = 0, updated_at = datetime('now') WHERE id = ?`).run(Number(row.id));
    }
    return { valid: false, code: cleanCode, discountAmount: 0, error: 'This coupon has expired.' };
  }

  if (!row.is_active) {
    return { valid: false, code: cleanCode, discountAmount: 0, error: 'This coupon is currently inactive.' };
  }

  if (Number.isFinite(startMs) && startMs > nowMs) {
    return { valid: false, code: cleanCode, discountAmount: 0, error: 'This coupon is not active yet.' };
  }

  const usageLimit = Number(row.usage_limit || 0);
  const usedCount = Number(row.used_count || 0);
  if (usageLimit > 0 && usedCount >= usageLimit) {
    return { valid: false, code: cleanCode, discountAmount: 0, error: 'This coupon usage limit has been reached.' };
  }

  if (row.first_order_only) {
    if (!params.userId) {
      return {
        valid: false,
        code: cleanCode,
        discountAmount: 0,
        error: 'Sign in to apply this First Order coupon.',
      };
    }
    const prior = db
      .prepare(`SELECT COUNT(*) AS cnt FROM orders WHERE user_id = ? AND order_status != 'Cancelled'`)
      .get(params.userId) as { cnt: number };
    if (Number(prior.cnt) > 0) {
      return {
        valid: false,
        code: cleanCode,
        discountAmount: 0,
        error: 'This coupon is valid strictly on your first ZENZE order.',
      };
    }
  }

  let applicableIds: number[] = [];
  try {
    applicableIds = JSON.parse(String(row.applicable_product_ids_json || '[]')) as number[];
  } catch {
    applicableIds = [];
  }

  const eligibleItems =
    applicableIds.length > 0
      ? params.items.filter((i) => applicableIds.includes(i.productId))
      : params.items;

  const eligibleTotal = eligibleItems.reduce((sum, i) => sum + Math.max(0, Number(i.lineTotal) || 0), 0);
  if (eligibleTotal <= 0) {
    return {
      valid: false,
      code: cleanCode,
      discountAmount: 0,
      error: 'No items in your basket qualify for this coupon.',
    };
  }

  const minOrderValue = Number(row.min_order_value || 0);
  if (minOrderValue > 0 && eligibleTotal < minOrderValue) {
    return {
      valid: false,
      code: cleanCode,
      discountAmount: 0,
      error: `Minimum qualifying order value of ₹${minOrderValue} required for ${cleanCode}.`,
    };
  }

  const discountType = String(row.discount_type) as 'percent' | 'flat';
  const discountValue = Number(row.discount_value || 0);
  const maxDiscount = Number(row.max_discount || 0);

  let disc =
    discountType === 'percent'
      ? Math.round((eligibleTotal * Math.min(95, Math.max(0, discountValue))) / 100)
      : Math.round(Math.max(0, discountValue));

  if (maxDiscount > 0 && disc > maxDiscount) {
    disc = Math.round(maxDiscount);
  }
  disc = Math.max(0, Math.min(eligibleTotal, disc));

  return {
    valid: disc > 0,
    couponId: Number(row.id),
    code: String(row.code),
    title: String(row.title),
    discountAmount: disc,
    error: disc > 0 ? undefined : 'Coupon discount evaluates to ₹0 for current basket.',
  };
}

