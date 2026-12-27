import { db } from './db.ts';
import {
  calculateCustomerPriceBreakdown,
  getAdminProductPricing,
  getProductCustomCharges,
} from './pricing.ts';
import { resolveDepartmentGender } from '../shared/gender.ts';
import { sortInventoryBySize } from '../shared/types.ts';
import type {
  Product,
  ProductType,
  ProductVariant,
  VariantInventory,
} from '../shared/types.ts';

export function getProductSalesCountsMap(): Map<number, number> {
  const rows = db
    .prepare(
      `SELECT oi.product_id, COALESCE(SUM(oi.quantity), 0) AS qty
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE oi.product_id IS NOT NULL
         AND o.order_status != 'Cancelled'
         AND o.payment_status != 'failed'
       GROUP BY oi.product_id`
    )
    .all() as Array<{ product_id: number; qty: number }>;
  const map = new Map<number, number>();
  for (const r of rows) {
    map.set(Number(r.product_id), Number(r.qty) || 0);
  }
  return map;
}

export function getProductCompletedSalesCountsMap(): Map<number, number> {
  const rows = db
    .prepare(
      `SELECT oi.product_id, COALESCE(SUM(oi.quantity), 0) AS qty
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE oi.product_id IS NOT NULL
         AND LOWER(TRIM(o.order_status)) IN ('delivered', 'completed')
       GROUP BY oi.product_id`
    )
    .all() as Array<{ product_id: number; qty: number }>;
  const map = new Map<number, number>();
  for (const r of rows) {
    map.set(Number(r.product_id), Number(r.qty) || 0);
  }
  return map;
}

export function getUnlockedProductIdsForCustomerOrSession(params: {
  userId?: number | null;
  sessionKey?: string | null;
}): Set<number> {
  const userId = params.userId && params.userId > 0 ? Number(params.userId) : null;
  const cleanKey = String(params.sessionKey || '').trim();
  const ids = new Set<number>();
  if (!userId && !cleanKey) return ids;

  if (userId) {
    const mysteryUserRows = db
      .prepare(
        `SELECT DISTINCT cma.target_id AS product_id
         FROM customer_mystery_assignments cma
         JOIN products p ON p.id = cma.target_id
         WHERE cma.target_type = 'product'
           AND cma.user_id = ?
           AND cma.unlocked_special_price = 1
           AND p.tasks_enabled = 1
           AND p.task_completion_price IS NOT NULL
           AND p.task_completion_price > 0`
      )
      .all(userId) as Array<{ product_id: number }>;
    for (const r of mysteryUserRows) ids.add(Number(r.product_id));

    const legacyUserRows = db
      .prepare(
        `SELECT DISTINCT cts.product_id
         FROM customer_task_sessions cts
         JOIN products p ON p.id = cts.product_id
         WHERE cts.user_id = ?
           AND cts.unlocked_special_price = 1
           AND p.tasks_enabled = 1
           AND p.task_completion_price IS NOT NULL
           AND p.task_completion_price > 0`
      )
      .all(userId) as Array<{ product_id: number }>;
    for (const r of legacyUserRows) ids.add(Number(r.product_id));
  }

  if (cleanKey) {
    const mysterySessRows = db
      .prepare(
        `SELECT DISTINCT cma.target_id AS product_id
         FROM customer_mystery_assignments cma
         JOIN products p ON p.id = cma.target_id
         WHERE cma.target_type = 'product'
           AND cma.session_key = ?
           AND cma.unlocked_special_price = 1
           AND (cma.user_id IS NULL OR (? IS NOT NULL AND cma.user_id = ?))
           AND p.tasks_enabled = 1
           AND p.task_completion_price IS NOT NULL
           AND p.task_completion_price > 0`
      )
      .all(cleanKey, userId, userId) as Array<{ product_id: number }>;
    for (const r of mysterySessRows) ids.add(Number(r.product_id));

    const legacySessRows = db
      .prepare(
        `SELECT DISTINCT cts.product_id
         FROM customer_task_sessions cts
         JOIN products p ON p.id = cts.product_id
         WHERE cts.session_key = ?
           AND cts.unlocked_special_price = 1
           AND (cts.user_id IS NULL OR (? IS NOT NULL AND cts.user_id = ?))
           AND p.tasks_enabled = 1
           AND p.task_completion_price IS NOT NULL
           AND p.task_completion_price > 0`
      )
      .all(cleanKey, userId, userId) as Array<{ product_id: number }>;
    for (const r of legacySessRows) ids.add(Number(r.product_id));
  }

  const nowIso = new Date().toISOString();
  if (userId) {
    const cartRewardUserRows = db
      .prepare(
        `SELECT DISTINCT r.product_id
         FROM zenze_cart_unlock_rewards r
         JOIN products p ON p.id = r.product_id
         WHERE r.user_id = ?
           AND r.status = 'active'
           AND (r.expires_at IS NULL OR r.expires_at > ?)
           AND p.tasks_enabled = 1
           AND p.task_completion_price IS NOT NULL
           AND p.task_completion_price > 0`
      )
      .all(userId, nowIso) as Array<{ product_id: number }>;
    for (const r of cartRewardUserRows) ids.add(Number(r.product_id));
  } else if (cleanKey) {
    const cartRewardSessRows = db
      .prepare(
        `SELECT DISTINCT r.product_id
         FROM zenze_cart_unlock_rewards r
         JOIN products p ON p.id = r.product_id
         WHERE r.session_key = ?
           AND r.user_id IS NULL
           AND r.status = 'active'
           AND (r.expires_at IS NULL OR r.expires_at > ?)
           AND p.tasks_enabled = 1
           AND p.task_completion_price IS NOT NULL
           AND p.task_completion_price > 0`
      )
      .all(cleanKey, nowIso) as Array<{ product_id: number }>;
    for (const r of cartRewardSessRows) ids.add(Number(r.product_id));
  }

  return ids;
}

export function isProductUnlockedForCustomerOrSession(params: {
  productId: number;
  tasksEnabled: boolean | number;
  taskCompletionPrice: unknown;
  userId?: number | null;
  sessionKey?: string | null;
}): boolean {
  if (!Boolean(params.tasksEnabled)) return false;
  const parsedSpecial =
    params.taskCompletionPrice !== null && params.taskCompletionPrice !== undefined
      ? Number(params.taskCompletionPrice)
      : 0;
  if (!Number.isFinite(parsedSpecial) || parsedSpecial <= 0) return false;
  const unlockedIds = getUnlockedProductIdsForCustomerOrSession({
    userId: params.userId,
    sessionKey: params.sessionKey,
  });
  return unlockedIds.has(Number(params.productId));
}

export function hydrateProduct(
  productRow: Record<string, unknown>,
  includeAdminData: boolean,
  salesCountsMap?: Map<number, number>,
  unlockedProductIds?: Set<number>,
  completedSalesCountsMap?: Map<number, number>
): Product {
  const id = Number(productRow.id);
  const categoryId = Number(productRow.category_id);
  const cat = db
    .prepare(`SELECT name, parent_section FROM categories WHERE id = ?`)
    .get(categoryId) as { name: string; parent_section: string } | undefined;

  const prodImages = db
    .prepare(`SELECT image_url FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order ASC`)
    .all(id) as Array<{ image_url: string }>;

  const variantRows = db
    .prepare(
      includeAdminData
        ? `SELECT * FROM product_variants WHERE product_id = ? ORDER BY sort_order ASC, id ASC`
        : `SELECT * FROM product_variants WHERE product_id = ? AND is_enabled = 1 ORDER BY sort_order ASC, id ASC`
    )
    .all(id) as Array<Record<string, unknown>>;

  const productType = productRow.product_type as ProductType;
  const isCustomProduct = productType === 'custom_stitching';

  const variants: ProductVariant[] = variantRows.map((v) => {
    const vid = Number(v.id);
    const vImgs = db
      .prepare(`SELECT image_url FROM variant_images WHERE variant_id = ? ORDER BY is_primary DESC, sort_order ASC`)
      .all(vid) as Array<{ image_url: string }>;
    const invRows = db
      .prepare(`SELECT size_code, stock_qty, sku, COALESCE(is_enabled, 1) AS is_enabled FROM inventory WHERE variant_id = ? ORDER BY id ASC`)
      .all(vid) as Array<{ size_code: string; stock_qty: number; sku: string; is_enabled: number }>;
    const rawInventory: VariantInventory[] = sortInventoryBySize(
      invRows.map((inv) => ({
        sizeCode: String(inv.size_code),
        stockQty: Math.max(0, Number(inv.stock_qty) || 0),
        sku: String(inv.sku),
        isEnabled: Number(inv.is_enabled) !== 0,
      }))
    );
    const inventory: VariantInventory[] = includeAdminData
      ? rawInventory
      : rawInventory.filter((inv) => inv.isEnabled !== false);
    const isEnabled = Boolean(v.is_enabled);
    const isOutOfStock = Boolean(v.is_out_of_stock);
    const totalColorStock = rawInventory
      .filter((inv) => inv.isEnabled !== false)
      .reduce((sum, inv) => sum + Math.max(0, Number(inv.stockQty) || 0), 0);
    const isAvailable = isEnabled && !isOutOfStock && (isCustomProduct || totalColorStock > 0);
    return {
      id: vid,
      productId: id,
      colorName: String(v.color_name),
      colorHex: String(v.color_hex),
      priceAdjustment: Number(v.price_adjustment),
      isEnabled,
      isOutOfStock,
      totalStockQty: totalColorStock,
      isAvailable,
      sortOrder: Number(v.sort_order),
      images: vImgs.map((i) => String(i.image_url)),
      inventory,
    };
  });

  const advancePercentage = Number(productRow.advance_percentage);
  const firstAvailableVariant = variants.find((v) => v.isAvailable) || variants[0];
  const firstVariantAdj = firstAvailableVariant?.priceAdjustment ?? 0;

  const rawTasksEnabled = Boolean(productRow.tasks_enabled);
  const rawTaskPriceForCalc = productRow.task_completion_price;
  const hasValidSpecial =
    rawTasksEnabled &&
    rawTaskPriceForCalc !== null &&
    rawTaskPriceForCalc !== undefined &&
    Number(rawTaskPriceForCalc) > 0;
  const isSpecialUnlocked = !includeAdminData && hasValidSpecial && Boolean(unlockedProductIds?.has(id));

  const priceBreakdown = calculateCustomerPriceBreakdown({
    productId: id,
    productType,
    categoryId,
    advancePercentage,
    variantPriceAdjustment: firstVariantAdj,
    quantity: 1,
    includeDelivery: false,
    taskUnlockedSpecialPrice: isSpecialUnlocked,
  });

  const allCharges = getProductCustomCharges(id);
  const visibleCharges = includeAdminData
    ? allCharges
    : allCharges.filter((c) => c.chargeScope === 'customer_visible' && c.isEnabled);

  let customizationOptions: string[] = [];
  try {
    customizationOptions = JSON.parse(String(productRow.customization_options_json || '[]')) as string[];
  } catch {
    customizationOptions = [];
  }

  const totalStockQty = variants.reduce(
    (sum, v) =>
      sum +
      v.inventory
        .filter((inv) => inv.isEnabled !== false)
        .reduce((s, inv) => s + Math.max(0, Number(inv.stockQty) || 0), 0),
    0
  );

  let styleTags: string[] = [];
  try {
    const parsedTags = JSON.parse(String(productRow.style_tags_json || '[]')) as unknown[];
    if (Array.isArray(parsedTags)) {
      styleTags = parsedTags.map((t) => String(t).trim()).filter(Boolean);
    }
  } catch {
    styleTags = [];
  }

  let productTags: string[] = [];
  try {
    const parsedProdTags = JSON.parse(String(productRow.product_tags_json || '[]')) as unknown[];
    if (Array.isArray(parsedProdTags)) {
      productTags = parsedProdTags.map((t) => String(t).trim()).filter(Boolean);
    }
  } catch {
    productTags = [];
  }

  let productHighlights: string[] = [];
  try {
    const parsedHighlights = JSON.parse(String(productRow.product_highlights_json || '[]')) as unknown[];
    if (Array.isArray(parsedHighlights)) {
      productHighlights = parsedHighlights.map((h) => String(h).trim()).filter(Boolean);
    }
  } catch {
    productHighlights = [];
  }

  let generatedViews: Product['generatedViews'] = [];
  try {
    const parsedViews = JSON.parse(String(productRow.generated_views_json || '[]')) as unknown[];
    if (Array.isArray(parsedViews)) {
      generatedViews = parsedViews as Product['generatedViews'];
    }
  } catch {
    generatedViews = [];
  }

  const tasksEnabled = Boolean(productRow.tasks_enabled);
  const rawTaskPrice = productRow.task_completion_price;
  const parsedTaskPrice =
    rawTaskPrice !== null && rawTaskPrice !== undefined && Number(rawTaskPrice) > 0
      ? Number(rawTaskPrice)
      : null;
  const taskCompletionPrice = tasksEnabled ? parsedTaskPrice : null;

  const reviewRows = db
    .prepare(
      `SELECT rating, COUNT(*) AS cnt
       FROM product_reviews
       WHERE product_id = ? AND moderation_status = 'approved'
       GROUP BY rating`
    )
    .all(id) as Array<{ rating: number; cnt: number }>;

  const ratingCounts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let totalReviews = 0;
  let weightedSum = 0;
  for (const r of reviewRows) {
    const star = Math.min(5, Math.max(1, Math.round(Number(r.rating)))) as 1 | 2 | 3 | 4 | 5;
    const cnt = Number(r.cnt) || 0;
    ratingCounts[star] += cnt;
    totalReviews += cnt;
    weightedSum += star * cnt;
  }
  const averageRating = totalReviews > 0 ? Number((weightedSum / totalReviews).toFixed(1)) : 0;

  const parentSection = cat?.parent_section || 'Womens';
  const unitsSold = salesCountsMap
    ? (salesCountsMap.get(id) ?? 0)
    : Number(
        (
          db
            .prepare(
              `SELECT COALESCE(SUM(oi.quantity), 0) AS qty
               FROM order_items oi
               JOIN orders o ON o.id = oi.order_id
               WHERE oi.product_id = ?
                 AND o.order_status != 'Cancelled'
                 AND o.payment_status != 'failed'`
            )
            .get(id) as { qty: number } | undefined
        )?.qty ?? 0
      );

  const completedSalesCount = completedSalesCountsMap
    ? (completedSalesCountsMap.get(id) ?? 0)
    : Number(
        (
          db
            .prepare(
              `SELECT COALESCE(SUM(oi.quantity), 0) AS qty
               FROM order_items oi
               JOIN orders o ON o.id = oi.order_id
               WHERE oi.product_id = ?
                 AND LOWER(TRIM(o.order_status)) IN ('delivered', 'completed')`
            )
            .get(id) as { qty: number } | undefined
        )?.qty ?? 0
      );

  const product: Product = {
    id,
    slug: String(productRow.slug),
    productCode: String(productRow.product_code || `ZKP-${id}`),
    name: String(productRow.name),
    productType,
    categoryId,
    categoryName: cat?.name || 'Collection',
    parentSection,
    departmentGender: resolveDepartmentGender(parentSection),
    unitsSold,
    completedSalesCount,
    brand: String(productRow.brand || '').trim(),
    collectionName: String(productRow.collection_name),
    description: String(productRow.description),
    dressType: String(productRow.dress_type || ''),
    seoTitle: String(productRow.seo_title || ''),
    searchKeywords: String(productRow.search_keywords || ''),
    productTags,
    productHighlights,
    productCaption: String(productRow.product_caption || ''),
    generatedViews,
    tasksEnabled,
    taskCompletionPrice,
    ...(() => {
      const assignedId =
        productRow.assigned_game_id !== null && productRow.assigned_game_id !== undefined
          ? Number(productRow.assigned_game_id)
          : null;
      if (!assignedId || !Number.isInteger(assignedId) || assignedId <= 0) {
        return {
          assignedGameId: null,
          assignedGameTitle: null,
          assignedGameEngineKey: null,
          assignedGameStatus: null,
        };
      }
      const gRow = db
        .prepare(`SELECT id, title, engine_key, status FROM zenze_game_library WHERE id = ?`)
        .get(assignedId) as
        | { id: number; title: string; engine_key: string; status: string }
        | undefined;
      return gRow
        ? {
            assignedGameId: Number(gRow.id),
            assignedGameTitle: String(gRow.title || ''),
            assignedGameEngineKey: String(gRow.engine_key || ''),
            assignedGameStatus: String(gRow.status || 'draft'),
          }
        : {
            assignedGameId: null,
            assignedGameTitle: null,
            assignedGameEngineKey: null,
            assignedGameStatus: null,
          };
    })(),
    unlockDiscounts: {
      under2m: Math.max(0, Number(productRow.unlock_discount_under_2m || 0)),
      between2And5m: Math.max(0, Number(productRow.unlock_discount_2_to_5m || 0)),
      between5And6m: Math.max(0, Number(productRow.unlock_discount_5_to_6m || 0)),
      between6And7m: Math.max(0, Number(productRow.unlock_discount_6_to_7m || 0)),
      after7m: Math.max(0, Number(productRow.unlock_discount_after_7m || 0)),
    },
    dinoRewards: {
      enabled:
        productRow.dino_reward_enabled === undefined || productRow.dino_reward_enabled === null
          ? tasksEnabled
          : Boolean(productRow.dino_reward_enabled) && tasksEnabled,
      discountAt700:
        productRow.dino_discount_700 === undefined || productRow.dino_discount_700 === null
          ? 70
          : Math.max(0, Number(productRow.dino_discount_700)),
      discountAt1500:
        productRow.dino_discount_1500 === undefined || productRow.dino_discount_1500 === null
          ? 150
          : Math.max(0, Number(productRow.dino_discount_1500)),
      discountAt2500:
        productRow.dino_discount_2500 === undefined || productRow.dino_discount_2500 === null
          ? 250
          : Math.max(0, Number(productRow.dino_discount_2500)),
      maxDiscount:
        productRow.dino_max_discount === undefined ||
        productRow.dino_max_discount === null ||
        Number(productRow.dino_max_discount) <= 0
          ? null
          : Math.max(0, Number(productRow.dino_max_discount)),
    },
    specialPriceUnlocked: isSpecialUnlocked,
    isPublished: Boolean(productRow.is_published),
    isTrending: Boolean(productRow.is_trending),
    isNewArrival: Boolean(productRow.is_new_arrival),
    isBestSeller: Boolean(productRow.is_best_seller),
    fourDayGuaranteeEnabled:
      productRow.four_day_guarantee_enabled === undefined ||
      productRow.four_day_guarantee_enabled === null
        ? true
        : Boolean(productRow.four_day_guarantee_enabled),
    styleTags,
    estimatedStitchingDays: Number(productRow.estimated_stitching_days || 7),
    fabricName: String(productRow.fabric_name),
    dressModel: String(productRow.dress_model || ''),
    priceDisplayMode:
      productRow.price_display_mode === 'selling_price' ? 'selling_price' : 'bill_breakdown',
    fabricComposition: String(productRow.fabric_composition),
    fabricQuality: String(productRow.fabric_quality),
    dressMaterial: String(productRow.dress_material),
    dressLength: String(productRow.dress_length),
    neckDesign: String(productRow.neck_design),
    sleeveType: String(productRow.sleeve_type),
    sleeveLength: String(productRow.sleeve_length),
    fitType: String(productRow.fit_type),
    pattern: String(productRow.pattern),
    shoulderDetails: String(productRow.shoulder_details),
    waistDetails: String(productRow.waist_details),
    liningDetails: String(productRow.lining_details),
    embroideryDetails: String(productRow.embroidery_details),
    customizationOptions,
    washingInstructions: String(productRow.washing_instructions),
    countryOfOrigin: String(productRow.country_of_origin),
    preparationOrStitchingTime: String(productRow.preparation_or_stitching_time),
    returnPolicy: String(productRow.return_policy),
    advancePercentage,
    primaryImages: prodImages.map((i) => String(i.image_url)),
    variants,
    customCharges: visibleCharges,
    priceBreakdown,
    totalStockQty,
    reviewSummary: {
      averageRating,
      reviewCount: totalReviews,
      ratingCounts,
    },
    isDemo: Boolean(productRow.is_demo),
    createdAt: String(productRow.created_at),
  };

  if (includeAdminData) {
    product.adminPricing = getAdminProductPricing(id);
    product.supplierId = productRow.supplier_id ? Number(productRow.supplier_id) : null;
    product.supplierName = String(productRow.supplier_name || '');
    product.supplierContact = String(productRow.supplier_contact || '');
    product.approvalStatus = (String(productRow.approval_status || 'approved') as Product['approvalStatus']);
    product.submittedByStaffId = productRow.submitted_by_staff_id ? Number(productRow.submitted_by_staff_id) : null;
    product.submittedAt = productRow.submitted_at ? String(productRow.submitted_at) : null;
    product.approvalNotes = String(productRow.approval_notes || '');
    product.approvedBy = String(productRow.approved_by || '');
    product.approvedAt = productRow.approved_at ? String(productRow.approved_at) : null;
  }

  return product;
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || `dress-${Date.now()}`;
}
