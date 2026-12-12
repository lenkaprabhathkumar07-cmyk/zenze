import { db } from './db.ts';
import { calculateCustomerPriceBreakdown } from './pricing.ts';
import type {
  BannerDestinationType,
  BannerPlacement,
  Coupon,
  HomepageBanner,
  HomepageOfferSection,
  HomepageOfferSectionKey,
  Offer,
  OfferProductAssignment,
  OfferType,
  Product,
  ProductType,
} from '../shared/types.ts';

export const VALID_OFFER_TYPES: OfferType[] = [
  'under_299',
  'under_599',
  'under_999',
  'percentage_discount',
  'flat_discount',
  'best_deals',
  'trending_now',
  'new_arrivals',
  'traditional_wear',
  'deal_of_the_day',
  'grand_sale',
  'festival',
  'first_order',
  'custom_banner',
];

export const VALID_TARGET_SECTIONS: HomepageOfferSectionKey[] = [
  'deal_of_the_day',
  'under_299',
  'under_599',
  'under_999',
  'trending_now',
  'grand_sale',
  'festival',
  'first_order',
  'mens_fashion',
  'womens_fashion',
  'kids_fashion',
  'traditional_wear',
  'custom_stitching',
  'new_arrivals',
  'best_deals',
  'banner_only',
];

export const VALID_BANNER_PLACEMENTS: BannerPlacement[] = [
  'hero_slider',
  'top_promo',
  'grand_sale',
  'mid_strip',
  'deal_banner',
  'account_carousel',
  'mens_hero',
  'womens_hero',
  'mens_promo',
  'womens_promo',
];

export const VALID_BANNER_DESTINATIONS: BannerDestinationType[] = [
  'category',
  'product',
  'offer',
  'section',
  'url',
];

export function parseOfferDateMs(raw: string): number {
  const s = String(raw || '').trim();
  if (!s) return NaN;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)
    ? s.replace(' ', 'T') + 'Z'
    : s;
  return Date.parse(normalized);
}

export function normalizeIsoDate(raw: string, fallbackMs: number): string {
  const ms = parseOfferDateMs(raw);
  if (Number.isFinite(ms)) return new Date(ms).toISOString();
  return new Date(fallbackMs).toISOString();
}

export function isSafeBannerUrl(url: string): boolean {
  const clean = url.trim();
  if (!clean) return true;
  if (
    !clean.includes('..') &&
    (clean.startsWith('/uploads/') || clean.startsWith('/src/assets/') || clean.startsWith('/demo-products/'))
  ) {
    return true;
  }
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getPriceCapForOffer(
  offerType: OfferType,
  targetSection: HomepageOfferSectionKey
): number | null {
  if (targetSection === 'under_299' || offerType === 'under_299') return 299;
  if (targetSection === 'under_599' || offerType === 'under_599') return 599;
  if (targetSection === 'under_999' || offerType === 'under_999') return 999;
  return null;
}

export function getOfferScheduleStatus(
  isActive: boolean,
  startDate: string,
  endDate: string,
  nowMs = Date.now()
): Offer['scheduleStatus'] {
  const startMs = parseOfferDateMs(startDate);
  const endMs = parseOfferDateMs(endDate);
  if (Number.isFinite(endMs) && endMs < nowMs) return 'expired';
  if (!isActive) return 'inactive';
  if (Number.isFinite(startMs) && startMs > nowMs) return 'scheduled';
  return 'live';
}

export function deactivateExpiredOffers(): number {
  const nowMs = Date.now();
  const activeRows = db
    .prepare(`SELECT id, end_date FROM offers WHERE is_active = 1`)
    .all() as Array<{ id: number; end_date: string }>;

  let deactivatedCount = 0;
  const updateStmt = db.prepare(
    `UPDATE offers SET is_active = 0, updated_at = datetime('now') WHERE id = ?`
  );
  for (const row of activeRows) {
    const endMs = parseOfferDateMs(row.end_date);
    if (Number.isFinite(endMs) && endMs < nowMs) {
      updateStmt.run(Number(row.id));
      deactivatedCount++;
    }
  }
  return deactivatedCount;
}

function hydrateOfferRow(row: Record<string, unknown>, nowMs = Date.now()): Offer {
  const id = Number(row.id);
  const startDate = String(row.start_date);
  const endDate = String(row.end_date);
  const isActive = Boolean(row.is_active);
  const scheduleStatus = getOfferScheduleStatus(isActive, startDate, endDate, nowMs);

  const prodRows = db
    .prepare(
      `SELECT op.id, op.offer_id, op.product_id, op.promo_price, op.discount_percent, op.sort_order,
              p.name AS product_name, p.slug AS product_slug, p.product_type, p.category_id,
              p.advance_percentage, p.is_published, c.name AS category_name,
              pp.selling_price AS base_selling_price
       FROM offer_products op
       JOIN products p ON p.id = op.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN product_pricing pp ON pp.product_id = p.id
       WHERE op.offer_id = ?
       ORDER BY op.sort_order ASC, op.id ASC`
    )
    .all(id) as Array<Record<string, unknown>>;

  const discountType = row.discount_type as 'none' | 'percent' | 'flat';
  const discountValue = Number(row.discount_value || 0);
  const minOrderValue = Number(row.min_order_value || 0);
  const maxDiscount = Number(row.max_discount || 0);

  const products: OfferProductAssignment[] = prodRows.map((pr) => {
    const productId = Number(pr.product_id);
    const promoPrice = pr.promo_price === null || pr.promo_price === undefined ? null : Number(pr.promo_price);
    const discountPercent =
      pr.discount_percent === null || pr.discount_percent === undefined
        ? null
        : Number(pr.discount_percent);

    const firstVar = db
      .prepare(`SELECT price_adjustment FROM product_variants WHERE product_id = ? AND is_enabled = 1 ORDER BY sort_order ASC, id ASC LIMIT 1`)
      .get(productId) as { price_adjustment: number } | undefined;

    const breakdown = calculateCustomerPriceBreakdown({
      productId,
      productType: pr.product_type as ProductType,
      categoryId: Number(pr.category_id),
      advancePercentage: Number(pr.advance_percentage),
      variantPriceAdjustment: firstVar ? Number(firstVar.price_adjustment) : 0,
      quantity: 1,
      includeDelivery: false,
      offerOverride: {
        id,
        title: String(row.title),
        discountType,
        discountValue,
        minOrderValue,
        maxDiscount,
        promoPrice,
        discountPercent,
      },
    });

    return {
      id: Number(pr.id),
      offerId: id,
      productId,
      promoPrice,
      discountPercent,
      sortOrder: Number(pr.sort_order),
      productName: String(pr.product_name),
      productSlug: String(pr.product_slug),
      productType: pr.product_type as ProductType,
      categoryName: pr.category_name ? String(pr.category_name) : 'Collection',
      isPublished: Boolean(pr.is_published),
      baseSellingPrice: Number(pr.base_selling_price || 0),
      computedUnitPrice: breakdown.unitTotal,
      computedOriginalPrice: breakdown.originalUnitPrice,
      computedDiscountPercent: breakdown.discountPercentage,
    };
  });

  return {
    id,
    title: String(row.title),
    subtitle: String(row.subtitle || ''),
    offerCategory: String(row.offer_category || 'General'),
    offerType: row.offer_type as OfferType,
    discountType,
    discountValue,
    minOrderValue,
    maxDiscount,
    startDate,
    endDate,
    bannerImage: String(row.banner_image || ''),
    displayPriority: Number(row.display_priority ?? 10),
    targetSection: row.target_section as HomepageOfferSectionKey,
    isActive,
    scheduleStatus,
    products,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getAllOffersForAdmin(): Offer[] {
  deactivateExpiredOffers();
  const rows = db
    .prepare(`SELECT * FROM offers ORDER BY display_priority ASC, id DESC`)
    .all() as Array<Record<string, unknown>>;
  const nowMs = Date.now();
  return rows.map((r) => hydrateOfferRow(r, nowMs));
}

export function getOfferById(id: number): Offer | null {
  deactivateExpiredOffers();
  const row = db.prepare(`SELECT * FROM offers WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  return hydrateOfferRow(row, Date.now());
}

export function getLiveOffersForStorefront(): Offer[] {
  deactivateExpiredOffers();
  const all = getAllOffersForAdmin();
  return all.filter((o) => o.scheduleStatus === 'live');
}

export interface ValidatedOfferInput {
  title: string;
  subtitle: string;
  offerCategory: string;
  offerType: OfferType;
  discountType: 'none' | 'percent' | 'flat';
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number;
  startDate: string;
  endDate: string;
  bannerImage: string;
  displayPriority: number;
  targetSection: HomepageOfferSectionKey;
  isActive: boolean;
  products: Array<{
    productId: number;
    promoPrice: number | null;
    discountPercent: number | null;
    sortOrder: number;
  }>;
}

export function validateOfferInput(
  body: Record<string, unknown>,
  existingProducts?: OfferProductAssignment[]
): { ok: true; data: ValidatedOfferInput } | { ok: false; error: string } {
  const title = String(body.title || '').trim();
  if (!title) {
    return { ok: false, error: 'Offer title is required.' };
  }

  const offerType = String(body.offerType || '') as OfferType;
  if (!VALID_OFFER_TYPES.includes(offerType)) {
    return { ok: false, error: 'Invalid offer type selected.' };
  }

  const targetSection = String(body.targetSection || '') as HomepageOfferSectionKey;
  if (!VALID_TARGET_SECTIONS.includes(targetSection)) {
    return { ok: false, error: 'Invalid target homepage section selected.' };
  }

  const discountType = ['none', 'percent', 'flat'].includes(String(body.discountType))
    ? (String(body.discountType) as 'none' | 'percent' | 'flat')
    : 'none';
  const discountValue = Number(body.discountValue) || 0;
  if (discountValue < 0) {
    return { ok: false, error: 'Discount value cannot be negative.' };
  }
  if (discountType === 'percent' && discountValue > 95) {
    return { ok: false, error: 'Percentage discount cannot exceed 95%.' };
  }

  const minOrderValue = Math.max(0, Number(body.minOrderValue) || 0);
  const maxDiscount = Math.max(0, Number(body.maxDiscount) || 0);
  const displayPriority = Number.isFinite(Number(body.displayPriority))
    ? Math.max(1, Math.round(Number(body.displayPriority)))
    : 10;

  const nowMs = Date.now();
  const startDate = normalizeIsoDate(String(body.startDate || ''), nowMs);
  const endDate = normalizeIsoDate(String(body.endDate || ''), nowMs + 30 * 86400 * 1000);
  const startMs = parseOfferDateMs(startDate);
  const endMs = parseOfferDateMs(endDate);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { ok: false, error: 'Offer end date must be after start date.' };
  }

  const bannerImage = String(body.bannerImage || '').trim();
  if (!isSafeBannerUrl(bannerImage)) {
    return { ok: false, error: 'Banner image must be an uploaded asset path or http(s) URL.' };
  }

  const isActive = body.isActive === undefined ? true : Boolean(body.isActive);

  const rawProducts = Array.isArray(body.products)
    ? (body.products as Array<Record<string, unknown>>)
    : existingProducts
      ? existingProducts.map((p) => ({
          productId: p.productId,
          promoPrice: p.promoPrice,
          discountPercent: p.discountPercent,
          sortOrder: p.sortOrder,
        }))
      : [];

  const priceCap = getPriceCapForOffer(offerType, targetSection);
  const validatedProducts: ValidatedOfferInput['products'] = [];
  const seenIds = new Set<number>();

  for (let idx = 0; idx < rawProducts.length; idx++) {
    const item = rawProducts[idx];
    const productId = Number(item.productId);
    if (!Number.isInteger(productId) || productId <= 0 || seenIds.has(productId)) continue;
    seenIds.add(productId);

    const prodRow = db
      .prepare(
        `SELECT id, name, product_type, category_id, advance_percentage, is_published
         FROM products WHERE id = ?`
      )
      .get(productId) as
      | {
          id: number;
          name: string;
          product_type: ProductType;
          category_id: number;
          advance_percentage: number;
          is_published: number;
        }
      | undefined;

    if (!prodRow) {
      return { ok: false, error: `Selected product ID ${productId} does not exist.` };
    }
    if (!prodRow.is_published) {
      return {
        ok: false,
        error: `Product "${prodRow.name}" is hidden/unapproved. Only active and published products can be promoted.`,
      };
    }

    const promoPrice =
      item.promoPrice !== null && item.promoPrice !== undefined && item.promoPrice !== ''
        ? Number(item.promoPrice)
        : null;
    const discountPercent =
      item.discountPercent !== null &&
      item.discountPercent !== undefined &&
      item.discountPercent !== ''
        ? Number(item.discountPercent)
        : null;

    if (promoPrice !== null && (!Number.isFinite(promoPrice) || promoPrice <= 0)) {
      return {
        ok: false,
        error: `Promotional price for "${prodRow.name}" must be greater than ₹0.`,
      };
    }
    if (
      discountPercent !== null &&
      (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 95)
    ) {
      return {
        ok: false,
        error: `Discount percentage for "${prodRow.name}" must be between 0% and 95%.`,
      };
    }

    const firstVar = db
      .prepare(
        `SELECT price_adjustment FROM product_variants WHERE product_id = ? AND is_enabled = 1 ORDER BY sort_order ASC, id ASC LIMIT 1`
      )
      .get(productId) as { price_adjustment: number } | undefined;

    const breakdown = calculateCustomerPriceBreakdown({
      productId,
      productType: prodRow.product_type,
      categoryId: prodRow.category_id,
      advancePercentage: prodRow.advance_percentage,
      variantPriceAdjustment: firstVar ? Number(firstVar.price_adjustment) : 0,
      quantity: 1,
      includeDelivery: false,
      offerOverride: {
        title,
        discountType,
        discountValue,
        minOrderValue,
        maxDiscount,
        promoPrice,
        discountPercent,
      },
    });

    if (priceCap !== null && breakdown.unitTotal >= priceCap) {
      return {
        ok: false,
        error: `Price validation failed: "${prodRow.name}" has a final selling price of ₹${breakdown.unitTotal} (including taxes & packaging), which must be strictly below ₹${priceCap} for the Under ₹${priceCap} section. Lower its promotional price or increase discount %.`,
      };
    }

    validatedProducts.push({
      productId,
      promoPrice,
      discountPercent,
      sortOrder: Number.isFinite(Number(item.sortOrder)) ? Number(item.sortOrder) : idx,
    });
  }

  return {
    ok: true,
    data: {
      title,
      subtitle: String(body.subtitle || '').trim(),
      offerCategory: String(body.offerCategory || 'General').trim() || 'General',
      offerType,
      discountType,
      discountValue,
      minOrderValue,
      maxDiscount,
      startDate,
      endDate,
      bannerImage,
      displayPriority,
      targetSection,
      isActive,
      products: validatedProducts,
    },
  };
}

export function previewOfferProductPrice(params: {
  productId: number;
  discountType: 'none' | 'percent' | 'flat';
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number;
  promoPrice: number | null;
  discountPercent: number | null;
}): { unitTotal: number; originalUnitPrice: number; discountPercentage: number } | null {
  const prodRow = db
    .prepare(`SELECT id, product_type, category_id, advance_percentage FROM products WHERE id = ?`)
    .get(params.productId) as
    | { id: number; product_type: ProductType; category_id: number; advance_percentage: number }
    | undefined;
  if (!prodRow) return null;

  const firstVar = db
    .prepare(
      `SELECT price_adjustment FROM product_variants WHERE product_id = ? AND is_enabled = 1 ORDER BY sort_order ASC, id ASC LIMIT 1`
    )
    .get(params.productId) as { price_adjustment: number } | undefined;

  const breakdown = calculateCustomerPriceBreakdown({
    productId: prodRow.id,
    productType: prodRow.product_type,
    categoryId: prodRow.category_id,
    advancePercentage: prodRow.advance_percentage,
    variantPriceAdjustment: firstVar ? Number(firstVar.price_adjustment) : 0,
    quantity: 1,
    includeDelivery: false,
    offerOverride: {
      discountType: params.discountType,
      discountValue: params.discountValue,
      minOrderValue: params.minOrderValue,
      maxDiscount: params.maxDiscount,
      promoPrice: params.promoPrice,
      discountPercent: params.discountPercent,
    },
  });

  return {
    unitTotal: breakdown.unitTotal,
    originalUnitPrice: breakdown.originalUnitPrice,
    discountPercentage: breakdown.discountPercentage,
  };
}

const SECTION_DEFINITIONS: Array<{
  sectionKey: Exclude<HomepageOfferSectionKey, 'banner_only'>;
  defaultTitle: string;
  defaultSubtitle: string;
  defaultPriority: number;
  maxPriceCap: number | null;
}> = [
  {
    sectionKey: 'deal_of_the_day',
    defaultTitle: 'Deal of the Day',
    defaultSubtitle: 'Limited-time steals curated fresh for today',
    defaultPriority: 90,
    maxPriceCap: null,
  },
  {
    sectionKey: 'under_299',
    defaultTitle: 'Under ₹299',
    defaultSubtitle: 'Everyday wardrobe staples & curated fashion finds under ₹299',
    defaultPriority: 100,
    maxPriceCap: 299,
  },
  {
    sectionKey: 'under_599',
    defaultTitle: 'Under ₹599',
    defaultSubtitle: 'Signature styles at accessible prices below ₹599',
    defaultPriority: 110,
    maxPriceCap: 599,
  },
  {
    sectionKey: 'under_999',
    defaultTitle: 'Under ₹999',
    defaultSubtitle: 'Curated ready-to-wear and festive picks below ₹999',
    defaultPriority: 120,
    maxPriceCap: 999,
  },
  {
    sectionKey: 'grand_sale',
    defaultTitle: 'Grand Sale Highlights',
    defaultSubtitle: 'Seasonal celebration reductions across featured silhouettes',
    defaultPriority: 125,
    maxPriceCap: null,
  },
  {
    sectionKey: 'trending_now',
    defaultTitle: 'Trending Now',
    defaultSubtitle: 'Most coveted silhouettes right now',
    defaultPriority: 130,
    maxPriceCap: null,
  },
  {
    sectionKey: 'festival',
    defaultTitle: 'Festival Specials',
    defaultSubtitle: 'Handcrafted silk ensembles curated for wedding & festive seasons',
    defaultPriority: 135,
    maxPriceCap: null,
  },
  {
    sectionKey: 'first_order',
    defaultTitle: 'First Order Exclusives',
    defaultSubtitle: 'Welcome savings applied automatically on your first ZENZE order',
    defaultPriority: 138,
    maxPriceCap: null,
  },
  {
    sectionKey: 'womens_fashion',
    defaultTitle: "Women's Fashion",
    defaultSubtitle: 'Sculpted gowns, wrap midis, and bespoke womenswear',
    defaultPriority: 140,
    maxPriceCap: null,
  },
  {
    sectionKey: 'mens_fashion',
    defaultTitle: "Men's Fashion",
    defaultSubtitle: 'Tailored raw silk bandhgalas, sherwanis, and ceremonial sets',
    defaultPriority: 142,
    maxPriceCap: null,
  },
  {
    sectionKey: 'kids_fashion',
    defaultTitle: "Kids Fashion",
    defaultSubtitle: 'Festive kurtas and celebration outfits crafted for young wardrobes',
    defaultPriority: 144,
    maxPriceCap: null,
  },
  {
    sectionKey: 'traditional_wear',
    defaultTitle: 'Traditional Wear',
    defaultSubtitle: 'Heirloom lehengas, silk anarkalis & ceremonial silhouettes',
    defaultPriority: 148,
    maxPriceCap: null,
  },
  {
    sectionKey: 'custom_stitching',
    defaultTitle: 'Custom Stitching',
    defaultSubtitle: 'Made-to-order couture tailored to your exact measurements',
    defaultPriority: 150,
    maxPriceCap: null,
  },
  {
    sectionKey: 'new_arrivals',
    defaultTitle: 'New Arrivals',
    defaultSubtitle: 'Fresh seasonal releases crafted in limited batches',
    defaultPriority: 160,
    maxPriceCap: null,
  },
  {
    sectionKey: 'best_deals',
    defaultTitle: 'Best Deals',
    defaultSubtitle: 'Exclusive markdowns and seasonal promotions',
    defaultPriority: 170,
    maxPriceCap: null,
  },
];

export function buildDynamicHomepageSections(publishedProducts: Product[]): {
  sections: HomepageOfferSection[];
  activeOffers: Offer[];
  promoBanners: Offer[];
} {
  const liveOffers = getLiveOffersForStorefront();
  const productById = new Map(publishedProducts.map((p) => [p.id, p]));

  const sections: HomepageOfferSection[] = [];

  for (const def of SECTION_DEFINITIONS) {
    const matchingOffers = liveOffers.filter((o) => o.targetSection === def.sectionKey);
    const primaryOffer = matchingOffers[0] || null;

    const sectionProducts: Product[] = [];
    const seenIds = new Set<number>();

    const tryAdd = (p: Product | undefined) => {
      if (!p || !p.isPublished || seenIds.has(p.id)) return;
      if (def.maxPriceCap !== null && p.priceBreakdown.unitTotal >= def.maxPriceCap) {
        return;
      }
      seenIds.add(p.id);
      sectionProducts.push(p);
    };

    // 1. Add products explicitly assigned by admin to live offers targeting this section
    for (const offer of matchingOffers) {
      for (const assignment of offer.products) {
        tryAdd(productById.get(assignment.productId));
      }
    }

    // 2. Dynamically include qualifying active/published catalog products for this section
    if (def.sectionKey === 'under_299' || def.sectionKey === 'under_599' || def.sectionKey === 'under_999') {
      const sortedByPrice = [...publishedProducts].sort(
        (a, b) => a.priceBreakdown.unitTotal - b.priceBreakdown.unitTotal
      );
      for (const p of sortedByPrice) {
        tryAdd(p);
      }
    } else if (def.sectionKey === 'trending_now') {
      for (const p of publishedProducts) {
        if (p.isTrending) tryAdd(p);
      }
    } else if (def.sectionKey === 'womens_fashion') {
      for (const p of publishedProducts) {
        if (p.parentSection.toLowerCase() === 'womens' || p.parentSection.toLowerCase() === 'special') {
          tryAdd(p);
        }
      }
    } else if (def.sectionKey === 'mens_fashion') {
      for (const p of publishedProducts) {
        if (p.parentSection.toLowerCase() === 'mens') tryAdd(p);
      }
    } else if (def.sectionKey === 'kids_fashion') {
      for (const p of publishedProducts) {
        if (p.parentSection.toLowerCase() === 'kids') tryAdd(p);
      }
    } else if (def.sectionKey === 'traditional_wear') {
      for (const p of publishedProducts) {
        if (
          p.parentSection.toLowerCase() === 'traditional' ||
          p.categoryName.toLowerCase().includes('anarkali') ||
          p.categoryName.toLowerCase().includes('lehenga') ||
          p.categoryName.toLowerCase().includes('saree')
        ) {
          tryAdd(p);
        }
      }
    } else if (def.sectionKey === 'custom_stitching') {
      for (const p of publishedProducts) {
        if (p.productType === 'custom_stitching') tryAdd(p);
      }
    } else if (def.sectionKey === 'new_arrivals') {
      for (const p of publishedProducts) {
        if (p.isNewArrival) tryAdd(p);
      }
    } else if (def.sectionKey === 'best_deals' || def.sectionKey === 'deal_of_the_day') {
      const discounted = publishedProducts
        .filter((p) => p.priceBreakdown.discountPercentage > 0 || p.priceBreakdown.discountAmount > 0)
        .sort((a, b) => b.priceBreakdown.discountPercentage - a.priceBreakdown.discountPercentage);
      for (const p of discounted) {
        tryAdd(p);
      }
    }

    // Auto-hide sections with zero qualifying products
    if (sectionProducts.length === 0) continue;

    sections.push({
      sectionKey: def.sectionKey,
      title: primaryOffer?.title || def.defaultTitle,
      subtitle: primaryOffer?.subtitle || def.defaultSubtitle,
      bannerImage: primaryOffer?.bannerImage || '',
      activeOfferId: primaryOffer?.id ?? null,
      displayPriority: primaryOffer ? primaryOffer.displayPriority : def.defaultPriority,
      maxPriceCap: def.maxPriceCap,
      products: sectionProducts,
    });
  }

  sections.sort((a, b) => a.displayPriority - b.displayPriority);

  const promoBanners = liveOffers.filter(
    (o) => Boolean(o.bannerImage) || o.offerType === 'custom_banner' || o.targetSection === 'banner_only'
  );

  return {
    sections,
    activeOffers: liveOffers,
    promoBanners,
  };
}

// ==================== HOMEPAGE BANNER MANAGEMENT ====================

export function isSafeDestinationUrl(url: string): boolean {
  const clean = url.trim();
  if (!clean) return false;
  if (clean.startsWith('/')) return true;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function deactivateExpiredBanners(): number {
  const nowMs = Date.now();
  const activeRows = db
    .prepare(`SELECT id, end_date FROM homepage_banners WHERE is_active = 1`)
    .all() as Array<{ id: number; end_date: string }>;

  let count = 0;
  const stmt = db.prepare(`UPDATE homepage_banners SET is_active = 0, updated_at = datetime('now') WHERE id = ?`);
  for (const row of activeRows) {
    const endMs = parseOfferDateMs(row.end_date);
    if (Number.isFinite(endMs) && endMs < nowMs) {
      stmt.run(Number(row.id));
      count++;
    }
  }
  return count;
}

function hydrateBannerRow(row: Record<string, unknown>, nowMs = Date.now()): HomepageBanner {
  const startDate = String(row.start_date);
  const endDate = String(row.end_date);
  const isActive = Boolean(row.is_active);
  return {
    id: Number(row.id),
    title: String(row.title),
    subtitle: String(row.subtitle || ''),
    description: String(row.description || ''),
    buttonText: String(row.button_text || ''),
    offerText: String(row.offer_text || ''),
    discountType: (['none', 'percent', 'flat'].includes(String(row.discount_type))
      ? String(row.discount_type)
      : 'none') as 'none' | 'percent' | 'flat',
    discountValue: Number(row.discount_value || 0),
    bannerImage: String(row.banner_image || ''),
    destinationType: (VALID_BANNER_DESTINATIONS.includes(String(row.destination_type) as BannerDestinationType)
      ? String(row.destination_type)
      : 'section') as BannerDestinationType,
    destinationValue: String(row.destination_value || ''),
    placement: (VALID_BANNER_PLACEMENTS.includes(String(row.placement) as BannerPlacement)
      ? String(row.placement)
      : 'grand_sale') as BannerPlacement,
    displayOrder: Number(row.display_order ?? 1),
    startDate,
    endDate,
    isActive,
    scheduleStatus: getOfferScheduleStatus(isActive, startDate, endDate, nowMs),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getAllBannersForAdmin(): HomepageBanner[] {
  deactivateExpiredBanners();
  const rows = db
    .prepare(`SELECT * FROM homepage_banners ORDER BY display_order ASC, id ASC`)
    .all() as Array<Record<string, unknown>>;
  const nowMs = Date.now();
  return rows.map((r) => hydrateBannerRow(r, nowMs));
}

export function getBannerById(id: number): HomepageBanner | null {
  deactivateExpiredBanners();
  const row = db.prepare(`SELECT * FROM homepage_banners WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? hydrateBannerRow(row, Date.now()) : null;
}

export function getLiveBannersForStorefront(): HomepageBanner[] {
  return getAllBannersForAdmin().filter((b) => b.scheduleStatus === 'live');
}

export interface ValidatedBannerInput {
  title: string;
  subtitle: string;
  description: string;
  buttonText: string;
  offerText: string;
  discountType: 'none' | 'percent' | 'flat';
  discountValue: number;
  bannerImage: string;
  destinationType: BannerDestinationType;
  destinationValue: string;
  placement: BannerPlacement;
  displayOrder: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export function validateBannerInput(
  body: Record<string, unknown>
): { ok: true; data: ValidatedBannerInput } | { ok: false; error: string } {
  const title = String(body.title || '').trim();
  if (!title) {
    return { ok: false, error: 'Banner title is required.' };
  }

  const placement = String(body.placement || 'grand_sale') as BannerPlacement;
  if (!VALID_BANNER_PLACEMENTS.includes(placement)) {
    return { ok: false, error: 'Invalid banner placement location.' };
  }

  const bannerImage = String(body.bannerImage || '').trim();
  if (placement === 'hero_slider' && !bannerImage) {
    return { ok: false, error: 'Hero banner image is required.' };
  }
  if (bannerImage && !isSafeBannerUrl(bannerImage)) {
    return { ok: false, error: 'Banner image must be an uploaded asset path or http(s) URL.' };
  }

  const destinationType = String(body.destinationType || 'section') as BannerDestinationType;
  if (!VALID_BANNER_DESTINATIONS.includes(destinationType)) {
    return { ok: false, error: 'Invalid click destination type.' };
  }

  const destinationValue = String(body.destinationValue || '').trim();
  if (destinationType === 'url' && destinationValue && !isSafeDestinationUrl(destinationValue)) {
    return { ok: false, error: 'Destination URL must be an internal path (/) or valid http(s) URL.' };
  }

  const discountType = ['none', 'percent', 'flat'].includes(String(body.discountType))
    ? (String(body.discountType) as 'none' | 'percent' | 'flat')
    : 'none';
  const discountValue = Number(body.discountValue) || 0;
  if (discountValue < 0) {
    return { ok: false, error: 'Discount value cannot be negative.' };
  }
  if (discountType === 'percent' && discountValue > 95) {
    return { ok: false, error: 'Discount percentage cannot exceed 95%.' };
  }

  const nowMs = Date.now();
  const startDate = normalizeIsoDate(String(body.startDate || ''), nowMs);
  const defaultDurationDays = placement === 'hero_slider' ? 3650 : 30;
  const endDate = normalizeIsoDate(
    String(body.endDate || ''),
    nowMs + defaultDurationDays * 86400 * 1000
  );
  const startMs = parseOfferDateMs(startDate);
  const endMs = parseOfferDateMs(endDate);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { ok: false, error: 'Banner expiry date must be after start date.' };
  }

  const displayOrder = Number.isFinite(Number(body.displayOrder))
    ? Math.max(1, Math.round(Number(body.displayOrder)))
    : 1;

  return {
    ok: true,
    data: {
      title,
      subtitle: String(body.subtitle || '').trim(),
      description: String(body.description || '').trim(),
      buttonText: String(body.buttonText || '').trim(),
      offerText: String(body.offerText || '').trim(),
      discountType,
      discountValue,
      bannerImage,
      destinationType,
      destinationValue,
      placement,
      displayOrder,
      startDate,
      endDate,
      isActive: body.isActive === undefined ? true : Boolean(body.isActive),
    },
  };
}

// ==================== COUPON CODE MANAGEMENT ====================

export function deactivateExpiredCoupons(): number {
  const nowMs = Date.now();
  const activeRows = db
    .prepare(`SELECT id, end_date FROM coupons WHERE is_active = 1`)
    .all() as Array<{ id: number; end_date: string }>;

  let count = 0;
  const stmt = db.prepare(`UPDATE coupons SET is_active = 0, updated_at = datetime('now') WHERE id = ?`);
  for (const row of activeRows) {
    const endMs = parseOfferDateMs(row.end_date);
    if (Number.isFinite(endMs) && endMs < nowMs) {
      stmt.run(Number(row.id));
      count++;
    }
  }
  return count;
}

function hydrateCouponRow(row: Record<string, unknown>, nowMs = Date.now()): Coupon {
  const startDate = String(row.start_date);
  const endDate = String(row.end_date);
  const isActive = Boolean(row.is_active);
  let applicableProductIds: number[] = [];
  try {
    applicableProductIds = JSON.parse(String(row.applicable_product_ids_json || '[]')) as number[];
  } catch {
    applicableProductIds = [];
  }
  return {
    id: Number(row.id),
    code: String(row.code),
    title: String(row.title),
    description: String(row.description || ''),
    offerCategory: (['coupon', 'first_order', 'festival', 'grand_sale', 'general'].includes(
      String(row.offer_category)
    )
      ? String(row.offer_category)
      : 'coupon') as Coupon['offerCategory'],
    discountType: String(row.discount_type) === 'flat' ? 'flat' : 'percent',
    discountValue: Number(row.discount_value || 0),
    minOrderValue: Number(row.min_order_value || 0),
    maxDiscount: Number(row.max_discount || 0),
    firstOrderOnly: Boolean(row.first_order_only),
    usageLimit: Number(row.usage_limit || 0),
    usedCount: Number(row.used_count || 0),
    applicableProductIds: Array.isArray(applicableProductIds) ? applicableProductIds : [],
    startDate,
    endDate,
    isActive,
    scheduleStatus: getOfferScheduleStatus(isActive, startDate, endDate, nowMs),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getAllCouponsForAdmin(): Coupon[] {
  deactivateExpiredCoupons();
  const rows = db.prepare(`SELECT * FROM coupons ORDER BY id DESC`).all() as Array<Record<string, unknown>>;
  const nowMs = Date.now();
  return rows.map((r) => hydrateCouponRow(r, nowMs));
}

export function getCouponById(id: number): Coupon | null {
  deactivateExpiredCoupons();
  const row = db.prepare(`SELECT * FROM coupons WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  return row ? hydrateCouponRow(row, Date.now()) : null;
}

export function getLiveCouponsForStorefront(): Coupon[] {
  return getAllCouponsForAdmin().filter(
    (c) => c.scheduleStatus === 'live' && (c.usageLimit === 0 || c.usedCount < c.usageLimit)
  );
}

export interface ValidatedCouponInput {
  code: string;
  title: string;
  description: string;
  offerCategory: Coupon['offerCategory'];
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number;
  firstOrderOnly: boolean;
  usageLimit: number;
  applicableProductIds: number[];
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export function validateCouponInput(
  body: Record<string, unknown>
): { ok: true; data: ValidatedCouponInput } | { ok: false; error: string } {
  const code = String(body.code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  if (!code || code.length < 3) {
    return { ok: false, error: 'Coupon code must be at least 3 alphanumeric characters.' };
  }
  const title = String(body.title || '').trim() || code;
  const offerCategory = (['coupon', 'first_order', 'festival', 'grand_sale', 'general'].includes(
    String(body.offerCategory)
  )
    ? String(body.offerCategory)
    : 'coupon') as Coupon['offerCategory'];
  const discountType = String(body.discountType) === 'flat' ? 'flat' : 'percent';
  const discountValue = Number(body.discountValue) || 0;
  if (discountValue <= 0) {
    return { ok: false, error: 'Coupon discount value must be greater than 0.' };
  }
  if (discountType === 'percent' && discountValue > 95) {
    return { ok: false, error: 'Percentage coupon discount cannot exceed 95%.' };
  }
  const minOrderValue = Math.max(0, Number(body.minOrderValue) || 0);
  const maxDiscount = Math.max(0, Number(body.maxDiscount) || 0);
  const usageLimit = Math.max(0, Math.round(Number(body.usageLimit) || 0));

  const rawProdIds = Array.isArray(body.applicableProductIds) ? body.applicableProductIds : [];
  const applicableProductIds = Array.from(
    new Set(rawProdIds.map((x) => Number(x)).filter((id) => Number.isInteger(id) && id > 0))
  );

  const nowMs = Date.now();
  const startDate = normalizeIsoDate(String(body.startDate || ''), nowMs);
  const endDate = normalizeIsoDate(String(body.endDate || ''), nowMs + 30 * 86400 * 1000);
  const startMs = parseOfferDateMs(startDate);
  const endMs = parseOfferDateMs(endDate);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { ok: false, error: 'Coupon expiry date must be after start date.' };
  }

  return {
    ok: true,
    data: {
      code,
      title,
      description: String(body.description || '').trim(),
      offerCategory,
      discountType,
      discountValue,
      minOrderValue,
      maxDiscount,
      firstOrderOnly: Boolean(body.firstOrderOnly),
      usageLimit,
      applicableProductIds,
      startDate,
      endDate,
      isActive: body.isActive === undefined ? true : Boolean(body.isActive),
    },
  };
}

