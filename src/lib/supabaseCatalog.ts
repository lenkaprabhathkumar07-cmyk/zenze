import type {
  Category,
  CustomerPriceBreakdown,
  Product,
  ProductVariant,
  PublicLandingAdvertisement,
  SupportCenterSettings,
  TailorDesignApprovalStatus,
  TailorDesignColorOption,
  TailorDesignRecord,
  VariantInventory,
} from '../shared/types';
import type {
  AdminPreRequest,
  PreRequestCatalogItem,
  PreRequestCategory,
  PreRequestGender,
  PreRequestStatus,
} from '../shared/preRequest';
import {
  getSupabaseConfigurationErrorMessage,
  getSupabasePublicConfig,
} from '../config/supabaseConfig';
import { getSupabaseClient } from './supabase';
import { isVideoMediaUrl, validateUploadFileClient } from '../shared/mediaUpload';

function requireClient() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(getSupabaseConfigurationErrorMessage());
  }
  return client;
}

function formatCatalogError(
  error: { code?: string; message?: string; details?: string } | null | undefined,
  fallback: string
): string {
  if (!error) return fallback;
  const code = String(error.code || '').trim();
  const msg = String(error.message || '').trim();
  if (code === '42501' || /row-level security/i.test(msg)) {
    return `Permission denied by Supabase RLS (${code || '42501'}): ${msg || fallback}. Verify your account has role="admin" and is_active=true in public.profiles.`;
  }
  if (code && msg) return `${msg} (${code})`;
  return msg || fallback;
}

async function requireAdminSession() {
  const client = requireClient();
  const { data: sessionData, error: sessionErr } = await client.auth.getSession();
  if (sessionErr || !sessionData.session?.user) {
    throw new Error('Your administrator session has expired. Please sign in again.');
  }
  const { data: profile, error: profErr } = await client
    .from('profiles')
    .select('role, is_active')
    .eq('id', sessionData.session.user.id)
    .maybeSingle();
  if (profErr) {
    throw new Error(
      `Unable to verify administrator role: ${formatCatalogError(profErr, 'Profile lookup failed.')}`
    );
  }
  if (!profile || profile.role !== 'admin' || profile.is_active === false) {
    throw new Error('Access denied. Administrator permissions (role="admin") are required.');
  }
  return client;
}

function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `item-${Date.now()}`;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

function parseJsonArray<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function buildPriceBreakdown(
  basePrice: number,
  deliveryCharge: number,
  advancePercentage: number,
  mode: 'selling_price' | 'bill_breakdown'
): CustomerPriceBreakdown {
  const cleanBase = Math.max(0, Number(basePrice) || 0);
  const cleanDelivery = Math.max(0, Number(deliveryCharge) || 0);
  const unitTotal = mode === 'bill_breakdown' ? cleanBase + cleanDelivery : cleanBase;
  const advPct = Math.min(100, Math.max(0, Number(advancePercentage) || 100));
  const advanceAmount = Math.round((unitTotal * advPct) / 100);
  return {
    priceDisplayMode: mode,
    baseDressPrice: cleanBase,
    unitDeliveryCharge: cleanDelivery,
    fabricPrice: 0,
    stitchingFee: 0,
    embroideryFee: 0,
    customizationFee: 0,
    packagingCharge: 0,
    deliveryCharge: cleanDelivery,
    convenienceCharge: 0,
    urgentStitchingCharge: 0,
    customCharges: [],
    discountAmount: 0,
    taxRate: 0,
    taxAmount: 0,
    subtotalBeforeTax: unitTotal,
    originalUnitPrice: unitTotal,
    unitTotal,
    lineTotal: unitTotal,
    discountPercentage: 0,
    advancePercentage: advPct,
    advanceAmount,
    remainingBalance: Math.max(0, unitTotal - advanceAmount),
  };
}

// =============================================================================
// Categories
// =============================================================================
export async function fetchCategoriesFromSupabase(options?: {
  includeInactive?: boolean;
}): Promise<Category[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  let query = client
    .from('categories')
    .select('id, name, slug, description, parent_section, image_url, display_order, is_active')
    .order('display_order', { ascending: true })
    .order('id', { ascending: true });
  if (!options?.includeInactive) {
    query = query.eq('is_active', true);
  }
  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(error.message || 'Unable to load categories.');
  }
  return (data || []).map((c) => ({
    id: Number(c.id),
    name: String(c.name || ''),
    slug: String(c.slug || ''),
    description: String(c.description || ''),
    parentSection: (c.parent_section as Category['parentSection']) || 'Womens',
    imageUrl: String(c.image_url || ''),
    displayOrder: Number(c.display_order || 0),
    isActive: Boolean(c.is_active),
  }));
}

export async function ensureCategoryInSupabase(params: {
  name: string;
  parentSection: Category['parentSection'];
  description?: string;
}): Promise<Category> {
  const client = await requireAdminSession();
  const slug = slugify(`${params.parentSection}-${params.name}`);
  const { data: existing, error: fetchErr } = await client
    .from('categories')
    .select('id, name, slug, description, parent_section, image_url, display_order, is_active')
    .eq('slug', slug)
    .maybeSingle();
  if (fetchErr) {
    throw new Error(formatCatalogError(fetchErr, 'Unable to check existing category.'));
  }
  if (existing) {
    return {
      id: Number(existing.id),
      name: String(existing.name),
      slug: String(existing.slug),
      description: String(existing.description || ''),
      parentSection: (existing.parent_section as Category['parentSection']) || params.parentSection,
      imageUrl: String(existing.image_url || ''),
      displayOrder: Number(existing.display_order || 0),
      isActive: Boolean(existing.is_active),
    };
  }
  const { data, error } = await client
    .from('categories')
    .insert({
      name: params.name.trim(),
      slug,
      description: params.description || '',
      parent_section: params.parentSection,
      is_active: true,
    })
    .select('id, name, slug, description, parent_section, image_url, display_order, is_active')
    .single();
  if (error || !data) {
    throw new Error(formatCatalogError(error, 'Unable to create category.'));
  }
  return {
    id: Number(data.id),
    name: String(data.name),
    slug: String(data.slug),
    description: String(data.description || ''),
    parentSection: (data.parent_section as Category['parentSection']) || params.parentSection,
    imageUrl: String(data.image_url || ''),
    displayOrder: Number(data.display_order || 0),
    isActive: Boolean(data.is_active),
  };
}

export async function createCategoryInSupabase(params: {
  name: string;
  parentSection: Category['parentSection'];
  description?: string;
}): Promise<Category> {
  const cleanName = params.name.trim();
  if (!cleanName) throw new Error('Category name is required.');
  const client = await requireAdminSession();
  const baseSlug = slugify(`${params.parentSection}-${cleanName}`);
  const { data, error } = await client
    .from('categories')
    .insert({
      name: cleanName,
      slug: baseSlug,
      description: params.description?.trim() || '',
      parent_section: params.parentSection,
      is_active: true,
    })
    .select('id, name, slug, description, parent_section, image_url, display_order, is_active')
    .single();
  if (error || !data) {
    throw new Error(formatCatalogError(error, 'Unable to create category.'));
  }
  return {
    id: Number(data.id),
    name: String(data.name),
    slug: String(data.slug),
    description: String(data.description || ''),
    parentSection: (data.parent_section as Category['parentSection']) || params.parentSection,
    imageUrl: String(data.image_url || ''),
    displayOrder: Number(data.display_order || 0),
    isActive: Boolean(data.is_active),
  };
}

export async function updateCategoryInSupabase(
  categoryId: number,
  updates: { name?: string; isActive?: boolean; description?: string; parentSection?: Category['parentSection'] }
): Promise<Category> {
  const client = await requireAdminSession();
  const patch: Record<string, unknown> = {};
  if (updates.name !== undefined) {
    const clean = updates.name.trim();
    if (!clean) throw new Error('Category name cannot be empty.');
    patch.name = clean;
  }
  if (updates.isActive !== undefined) patch.is_active = Boolean(updates.isActive);
  if (updates.description !== undefined) patch.description = updates.description;
  if (updates.parentSection !== undefined) patch.parent_section = updates.parentSection;
  const { data, error } = await client
    .from('categories')
    .update(patch)
    .eq('id', categoryId)
    .select('id, name, slug, description, parent_section, image_url, display_order, is_active')
    .single();
  if (error || !data) {
    throw new Error(formatCatalogError(error, 'Unable to update category.'));
  }
  return {
    id: Number(data.id),
    name: String(data.name),
    slug: String(data.slug),
    description: String(data.description || ''),
    parentSection: (data.parent_section as Category['parentSection']) || 'Womens',
    imageUrl: String(data.image_url || ''),
    displayOrder: Number(data.display_order || 0),
    isActive: Boolean(data.is_active),
  };
}

export async function deleteCategoryFromSupabase(categoryId: number): Promise<void> {
  const client = await requireAdminSession();
  const { error } = await client.from('categories').delete().eq('id', categoryId);
  if (error) {
    throw new Error(formatCatalogError(error, 'Unable to delete category. Make sure no products reference it.'));
  }
}

// =============================================================================
// Products, Variants, Images & Inventory
// =============================================================================
export async function fetchProductsFromSupabase(options?: {
  includeUnpublished?: boolean;
}): Promise<Product[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  let prodQuery = client
    .from('products')
    .select(
      'id, slug, product_code, name, product_type, category_id, parent_section, department_gender, collection_name, brand, dress_model, description, fabric_name, fabric_composition, fabric_quality, dress_material, dress_length, neck_design, sleeve_type, sleeve_length, fit_type, pattern, shoulder_details, waist_details, lining_details, embroidery_details, washing_instructions, country_of_origin, preparation_or_stitching_time, return_policy, advance_percentage, base_price, delivery_charge, price_display_mode, tasks_enabled, task_completion_price, is_published, is_trending, is_new_arrival, is_best_seller, four_day_guarantee_enabled, approval_status, approval_notes, metadata_json, created_at'
    )
    .order('created_at', { ascending: false });

  if (!options?.includeUnpublished) {
    prodQuery = prodQuery.eq('is_published', true).eq('approval_status', 'approved');
  }

  const [prodRes, catRes, varRes, imgRes, invRes] = await Promise.all([
    prodQuery,
    client.from('categories').select('id, name, parent_section'),
    client
      .from('product_variants')
      .select('id, product_id, color_name, color_hex, price_adjustment, is_enabled, is_out_of_stock, sort_order, images_json')
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true }),
    client
      .from('product_images')
      .select('id, product_id, variant_id, image_url, media_type, sort_order, is_primary')
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true }),
    client
      .from('inventory')
      .select('id, product_id, variant_id, size_code, stock_qty, is_enabled, sku')
      .order('id', { ascending: true }),
  ]);

  if (prodRes.error) {
    if (isMissingTableError(prodRes.error)) return [];
    throw new Error(prodRes.error.message || 'Unable to load products.');
  }
  if (imgRes.error && !isMissingTableError(imgRes.error)) {
    throw new Error(formatCatalogError(imgRes.error, 'Unable to load product images.'));
  }
  if (varRes.error && !isMissingTableError(varRes.error)) {
    throw new Error(formatCatalogError(varRes.error, 'Unable to load product variants.'));
  }

  const categoriesById = new Map<number, { name: string; parentSection: string }>();
  for (const c of catRes.data || []) {
    categoriesById.set(Number(c.id), {
      name: String(c.name || ''),
      parentSection: String(c.parent_section || 'Womens'),
    });
  }

  const imagesByProduct = new Map<number, string[]>();
  const imagesByVariant = new Map<number, string[]>();
  for (const img of imgRes.data || []) {
    const url = String(img.image_url || '').trim();
    if (!url) continue;
    if (img.variant_id) {
      const vId = Number(img.variant_id);
      const list = imagesByVariant.get(vId) || [];
      list.push(url);
      imagesByVariant.set(vId, list);
    } else {
      const pId = Number(img.product_id);
      const list = imagesByProduct.get(pId) || [];
      list.push(url);
      imagesByProduct.set(pId, list);
    }
  }

  const invByVariant = new Map<number, VariantInventory[]>();
  for (const row of invRes.data || []) {
    const vId = Number(row.variant_id);
    const list = invByVariant.get(vId) || [];
    list.push({
      sizeCode: String(row.size_code || ''),
      stockQty: Math.max(0, Number(row.stock_qty || 0)),
      sku: String(row.sku || ''),
      isEnabled: row.is_enabled !== false,
    });
    invByVariant.set(vId, list);
  }

  const productMetaById = new Map<number, Record<string, unknown>>();
  for (const row of prodRes.data || []) {
    productMetaById.set(Number(row.id), parseJsonObject(row.metadata_json));
  }

  const variantsByProduct = new Map<number, ProductVariant[]>();
  for (const v of varRes.data || []) {
    const vId = Number(v.id);
    const pId = Number(v.product_id);
    const pMeta = productMetaById.get(pId) || {};
    const rawVariantDetails = parseJsonObject(pMeta.variantDetails);
    const vDetail = parseJsonObject(rawVariantDetails[String(vId)]);
    const inv = invByVariant.get(vId) || [];
    const totalStock = inv
      .filter((item) => item.isEnabled !== false)
      .reduce((acc, item) => acc + item.stockQty, 0);
    const jsonImgs = parseJsonArray<string>(v.images_json).filter((u) => typeof u === 'string' && u.trim());
    const vImgs = imagesByVariant.get(vId) || jsonImgs;
    const isOut = inv.length > 0 ? totalStock <= 0 : Boolean(v.is_out_of_stock);
    const list = variantsByProduct.get(pId) || [];
    list.push({
      id: vId,
      productId: pId,
      colorName: String(v.color_name || ''),
      colorHex: String(v.color_hex || '#141413'),
      brand: typeof vDetail.brand === 'string' ? vDetail.brand : undefined,
      fabricName: typeof vDetail.fabricName === 'string' ? vDetail.fabricName : undefined,
      dressModel: typeof vDetail.dressModel === 'string' ? vDetail.dressModel : undefined,
      priceAdjustment: Number(v.price_adjustment || 0),
      isEnabled: v.is_enabled !== false,
      isOutOfStock: isOut,
      totalStockQty: totalStock,
      isAvailable: v.is_enabled !== false && !isOut,
      sortOrder: Number(v.sort_order || 0),
      images: vImgs,
      inventory: inv,
    });
    variantsByProduct.set(pId, list);
  }

  return (prodRes.data || []).map((row) => {
    const pId = Number(row.id);
    const meta = parseJsonObject(row.metadata_json);
    const cat = categoriesById.get(Number(row.category_id));
    const variants = variantsByProduct.get(pId) || [];
    const primaryImages = imagesByProduct.get(pId) || [];
    const basePrice = Number(row.base_price || 0);
    const deliveryCharge = Number(row.delivery_charge || 0);
    const advPct = Number(row.advance_percentage ?? 100);
    const mode =
      row.price_display_mode === 'bill_breakdown' ? 'bill_breakdown' : 'selling_price';
    const breakdown = buildPriceBreakdown(basePrice, deliveryCharge, advPct, mode);
    const totalStockQty = variants.reduce((acc, v) => acc + (v.totalStockQty || 0), 0);

    return {
      id: pId,
      slug: String(row.slug || ''),
      productCode: String(row.product_code || ''),
      name: String(row.name || ''),
      productType:
        row.product_type === 'custom_stitching' ? 'custom_stitching' : 'ready_to_ship',
      categoryId: Number(row.category_id || 0),
      categoryName: cat?.name || String(meta.categoryName || ''),
      parentSection: String(row.parent_section || cat?.parentSection || 'Womens'),
      departmentGender:
        row.department_gender === 'Mens' || row.department_gender === 'Kids'
          ? row.department_gender
          : 'Girls',
      collectionName: String(row.collection_name || 'ZENZE'),
      brand: String(row.brand || ''),
      dressModel: String(row.dress_model || ''),
      description: String(row.description || ''),
      fabricName: String(row.fabric_name || ''),
      fabricComposition: String(row.fabric_composition || ''),
      fabricQuality: String(row.fabric_quality || ''),
      dressMaterial: String(row.dress_material || ''),
      dressLength: String(row.dress_length || ''),
      neckDesign: String(row.neck_design || ''),
      sleeveType: String(row.sleeve_type || ''),
      sleeveLength: String(row.sleeve_length || ''),
      fitType: String(row.fit_type || ''),
      pattern: String(row.pattern || ''),
      shoulderDetails: String(row.shoulder_details || ''),
      waistDetails: String(row.waist_details || ''),
      liningDetails: String(row.lining_details || ''),
      embroideryDetails: String(row.embroidery_details || ''),
      customizationOptions: parseJsonArray<string>(meta.customizationOptions),
      washingInstructions: String(row.washing_instructions || 'Dry clean only'),
      countryOfOrigin: String(row.country_of_origin || 'India'),
      preparationOrStitchingTime: String(row.preparation_or_stitching_time || '3-5 business days'),
      returnPolicy: String(row.return_policy || ''),
      advancePercentage: advPct,
      priceDisplayMode: mode,
      tasksEnabled: Boolean(row.tasks_enabled),
      taskCompletionPrice:
        row.task_completion_price != null ? Number(row.task_completion_price) : null,
      ...(meta.dinoRewards && typeof meta.dinoRewards === 'object'
        ? { dinoRewards: meta.dinoRewards as Product['dinoRewards'] }
        : {}),
      ...(meta.unlockDiscounts && typeof meta.unlockDiscounts === 'object'
        ? { unlockDiscounts: meta.unlockDiscounts as Product['unlockDiscounts'] }
        : {}),
      isPublished: Boolean(row.is_published),
      isTrending: Boolean(row.is_trending),
      isNewArrival: Boolean(row.is_new_arrival),
      isBestSeller: Boolean(row.is_best_seller),
      fourDayGuaranteeEnabled: row.four_day_guarantee_enabled !== false,
      styleTags: parseJsonArray<string>(meta.styleTags),
      estimatedStitchingDays: Number(meta.estimatedStitchingDays || 5),
      approvalStatus: (row.approval_status as Product['approvalStatus']) || 'approved',
      approvalNotes: String(row.approval_notes || ''),
      primaryImages,
      variants,
      customCharges: [],
      priceBreakdown: breakdown,
      adminPricing: {
        customerDressPrice: basePrice,
        deliveryCharges: deliveryCharge,
        companyProfitInput: Number(meta.companyProfitInput || 0),
        dressCost: 0,
        fabricCost: 0,
        stitchingCost: 0,
        designCost: 0,
        embroideryCost: 0,
        customizationCost: 0,
        additionalMaterialCost: 0,
        packagingExpense: 0,
        deliveryExpense: 0,
        otherExpenses: 0,
        companyCommission: 0,
        companyAllocation: 0,
        directOperatingCost: 0,
        totalInternalCostWithAllocation: 0,
        normalEstimatedBalance: breakdown.unitTotal,
        taskEstimatedBalance:
          row.task_completion_price != null ? Number(row.task_completion_price) : null,
        tasksEnabled: Boolean(row.tasks_enabled),
        taskCompletionPrice:
          row.task_completion_price != null ? Number(row.task_completion_price) : null,
        gstRate: 0,
        gstMode: 'inclusive',
        gstAmount: 0,
        sellingPrice: breakdown.unitTotal,
        discountType: 'none',
        discountValue: 0,
        taxType: 'global',
        taxValue: 0,
        overridePackagingCharge: null,
        overrideDeliveryCharge: null,
        overrideConvenienceCharge: null,
        overrideUrgentStitchingCharge: null,
        totalProductCost: 0,
        totalAdditionalExpenses: 0,
        companyProfit: 0,
        finalSellingPrice: breakdown.unitTotal,
        internalTotalCost: 0,
        estimatedMargin: 0,
        returnPickupCharge: 0,
        refundAmountOverride: null,
        returnDeductionDisclosed: false,
        returnDeductionPolicy: '',
        estimatedFinalRefund: breakdown.unitTotal,
      },
      totalStockQty,
      createdAt: String(row.created_at || new Date().toISOString()),
    };
  });
}

export interface SaveSupabaseProductInput {
  existingProductId?: number;
  name: string;
  department: 'boys' | 'girls';
  categoryId?: number;
  priceDisplayMode: 'selling_price' | 'bill_breakdown';
  dressModel?: string;
  brand?: string;
  fabricName?: string;
  collectionName?: string;
  description?: string;
  isPublished?: boolean;
  isTrending?: boolean;
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  fourDayGuaranteeEnabled?: boolean;
  styleTags?: string[];
  estimatedStitchingDays?: number;
  primaryImages: string[];
  basePrice: number;
  deliveryCharge: number;
  tasksEnabled?: boolean;
  taskCompletionPrice?: number | null;
  dinoRewards?: Product['dinoRewards'];
  unlockDiscounts?: Record<string, number>;
  variants: Array<{
    id?: number;
    colorName: string;
    colorHex: string;
    brand?: string;
    fabricName?: string;
    dressModel?: string;
    priceAdjustment?: number;
    isEnabled?: boolean;
    isOutOfStock?: boolean;
    images: string[];
    inventory: VariantInventory[];
  }>;
}

export async function saveProductToSupabase(input: SaveSupabaseProductInput): Promise<number> {
  const client = await requireAdminSession();
  const parentSection: Category['parentSection'] =
    input.department === 'boys' ? 'Mens' : 'Womens';
  const departmentGender = input.department === 'boys' ? 'Mens' : 'Girls';

  let categoryId = input.categoryId && input.categoryId > 0 ? input.categoryId : 0;
  if (!categoryId) {
    const fallbackCategory = await ensureCategoryInSupabase({
      name: input.department === 'boys' ? 'Boys Ready-Made' : 'Girls Ready-Made',
      parentSection,
    });
    categoryId = fallbackCategory.id;
  }

  let productId = input.existingProductId || 0;
  let existingMeta: Record<string, unknown> = {};
  if (productId > 0) {
    const { data: existingRow, error: readMetaErr } = await client
      .from('products')
      .select('metadata_json')
      .eq('id', productId)
      .maybeSingle();
    if (readMetaErr) {
      throw new Error(formatCatalogError(readMetaErr, 'Unable to load existing product settings.'));
    }
    existingMeta = parseJsonObject(existingRow?.metadata_json);
  }

  const mergedMetaBase: Record<string, unknown> = {
    ...existingMeta,
    styleTags: input.styleTags || [],
    estimatedStitchingDays: input.estimatedStitchingDays ?? 5,
    ...(input.dinoRewards ? { dinoRewards: input.dinoRewards } : {}),
    ...(input.unlockDiscounts ? { unlockDiscounts: input.unlockDiscounts } : {}),
  };

  const baseRecord = {
    name: input.name.trim(),
    product_type: 'ready_to_ship',
    category_id: categoryId,
    parent_section: parentSection,
    department_gender: departmentGender,
    collection_name: input.collectionName || 'ZENZE',
    brand: input.brand || '',
    dress_model: input.dressModel || '',
    description: input.description || '',
    fabric_name: input.fabricName || '',
    base_price: Math.max(0, Number(input.basePrice) || 0),
    delivery_charge: Math.max(0, Number(input.deliveryCharge) || 0),
    price_display_mode: input.priceDisplayMode,
    tasks_enabled: Boolean(input.tasksEnabled),
    task_completion_price:
      input.tasksEnabled && input.taskCompletionPrice != null
        ? Number(input.taskCompletionPrice)
        : null,
    is_published: input.isPublished !== false,
    is_trending: Boolean(input.isTrending),
    is_new_arrival: input.isNewArrival !== false,
    is_best_seller: Boolean(input.isBestSeller),
    four_day_guarantee_enabled: input.fourDayGuaranteeEnabled !== false,
    approval_status: 'approved',
    metadata_json: mergedMetaBase,
  };

  if (productId > 0) {
    const { error } = await client.from('products').update(baseRecord).eq('id', productId);
    if (error) throw new Error(formatCatalogError(error, 'Unable to update product.'));
  } else {
    const uniqueSlug = `${slugify(input.name)}-${Date.now().toString(36).slice(-4)}`;
    const productCode = `ZN-${Date.now().toString().slice(-6)}`;
    const { data, error } = await client
      .from('products')
      .insert({ ...baseRecord, slug: uniqueSlug, product_code: productCode })
      .select('id')
      .single();
    if (error || !data) throw new Error(formatCatalogError(error, 'Unable to create product.'));
    productId = Number(data.id);
  }

  // Sync primary product images/videos
  const { error: delPrimImgErr } = await client
    .from('product_images')
    .delete()
    .eq('product_id', productId)
    .is('variant_id', null);
  if (delPrimImgErr) {
    throw new Error(formatCatalogError(delPrimImgErr, 'Unable to clear previous product media.'));
  }
  const cleanPrimary = input.primaryImages.map((u) => u.trim()).filter(Boolean);
  if (cleanPrimary.length > 0) {
    const { error: imgErr } = await client.from('product_images').insert(
      cleanPrimary.map((url, idx) => ({
        product_id: productId,
        variant_id: null,
        image_url: url,
        media_type: isVideoMediaUrl(url) ? 'video' : 'image',
        alt_text: input.name.trim(),
        sort_order: idx,
        is_primary: idx === 0,
      }))
    );
    if (imgErr) throw new Error(formatCatalogError(imgErr, 'Unable to save product media.'));
  }

  // Replace variants and inventory cleanly for this product
  const { data: existingVars, error: varReadErr } = await client
    .from('product_variants')
    .select('id')
    .eq('product_id', productId);
  if (varReadErr) {
    throw new Error(formatCatalogError(varReadErr, 'Unable to load existing product variants.'));
  }
  const existingIds = new Set((existingVars || []).map((v) => Number(v.id)));
  const keptIds = new Set<number>();
  const variantDetailsMap: Record<string, { brand: string; fabricName: string; dressModel: string }> = {};

  for (let idx = 0; idx < input.variants.length; idx += 1) {
    const v = input.variants[idx];
    const cleanImgs = (v.images || []).map((u) => u.trim()).filter(Boolean);
    const invList = Array.isArray(v.inventory) ? v.inventory : [];
    const enabledTotalStock = invList
      .filter((inv) => inv.isEnabled !== false)
      .reduce((sum, inv) => sum + Math.max(0, Math.floor(Number(inv.stockQty) || 0)), 0);
    const computedOutOfStock =
      invList.length > 0 ? enabledTotalStock <= 0 : Boolean(v.isOutOfStock);

    const variantPayload = {
      product_id: productId,
      color_name: v.colorName.trim() || `Color ${idx + 1}`,
      color_hex: v.colorHex || '#141413',
      price_adjustment: Number(v.priceAdjustment || 0),
      is_enabled: v.isEnabled !== false,
      is_out_of_stock: computedOutOfStock,
      sort_order: idx,
      images_json: cleanImgs,
    };

    let variantId = v.id && existingIds.has(v.id) ? v.id : 0;
    if (variantId > 0) {
      const { error } = await client
        .from('product_variants')
        .update(variantPayload)
        .eq('id', variantId);
      if (error) throw new Error(formatCatalogError(error, 'Unable to update product variant.'));
    } else {
      const { data, error } = await client
        .from('product_variants')
        .insert(variantPayload)
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(formatCatalogError(error, 'Unable to create product variant.'));
      }
      variantId = Number(data.id);
    }
    keptIds.add(variantId);

    const cleanBrand = String(v.brand || '').trim();
    const cleanFabric = String(v.fabricName || '').trim();
    const cleanModel = String(v.dressModel || '').trim();
    if (cleanBrand || cleanFabric || cleanModel) {
      variantDetailsMap[String(variantId)] = {
        brand: cleanBrand,
        fabricName: cleanFabric,
        dressModel: cleanModel,
      };
    }

    // Variant images
    const { error: delVarImgErr } = await client
      .from('product_images')
      .delete()
      .eq('variant_id', variantId);
    if (delVarImgErr) {
      throw new Error(formatCatalogError(delVarImgErr, 'Unable to clear previous variant media.'));
    }
    if (cleanImgs.length > 0) {
      const { error: varImgErr } = await client.from('product_images').insert(
        cleanImgs.map((url, imgIdx) => ({
          product_id: productId,
          variant_id: variantId,
          image_url: url,
          media_type: isVideoMediaUrl(url) ? 'video' : 'image',
          alt_text: `${input.name.trim()} - ${variantPayload.color_name}`,
          sort_order: imgIdx,
          is_primary: imgIdx === 0,
        }))
      );
      if (varImgErr) {
        throw new Error(formatCatalogError(varImgErr, 'Unable to save variant media.'));
      }
    }

    // Inventory upsert (isolated strictly to this variant_id)
    if (invList.length > 0) {
      const invRows = invList.map((inv) => ({
        product_id: productId,
        variant_id: variantId,
        size_code: inv.sizeCode.trim().toUpperCase(),
        stock_qty: Math.max(0, Math.floor(Number(inv.stockQty) || 0)),
        is_enabled: inv.isEnabled !== false,
        sku: inv.sku || '',
      }));
      const { error: invErr } = await client
        .from('inventory')
        .upsert(invRows, { onConflict: 'variant_id,size_code' });
      if (invErr) throw new Error(formatCatalogError(invErr, 'Unable to save inventory.'));
    }
  }

  // Persist per-variant optional details keyed by real variant_id
  const { error: metaUpdateErr } = await client
    .from('products')
    .update({
      metadata_json: {
        ...mergedMetaBase,
        variantDetails: variantDetailsMap,
      },
    })
    .eq('id', productId);
  if (metaUpdateErr) {
    throw new Error(formatCatalogError(metaUpdateErr, 'Unable to save extra colour details.'));
  }

  for (const oldId of existingIds) {
    if (!keptIds.has(oldId)) {
      const { error: delVarErr } = await client.from('product_variants').delete().eq('id', oldId);
      if (delVarErr) {
        throw new Error(formatCatalogError(delVarErr, 'Unable to remove old product variant.'));
      }
    }
  }

  return productId;
}

export async function deleteProductFromSupabase(productId: number): Promise<void> {
  const client = await requireAdminSession();
  const { error } = await client.from('products').delete().eq('id', productId);
  if (error) throw new Error(formatCatalogError(error, 'Unable to delete product.'));
}

// =============================================================================
// Tailor Designs (Girls Custom Stitching)
// =============================================================================
function mapTailorDesignRow(row: Record<string, unknown>): TailorDesignRecord {
  const details = parseJsonObject(row.details_json);
  const fabricPrice = Number(row.fabric_price || 0);
  const stitchingCharges = Number(row.stitching_charges || 0);
  const totalPrice = Number(row.total_price || fabricPrice + stitchingCharges);
  return {
    id: Number(row.id),
    designCode: String(row.design_code || ''),
    title: String(row.title || ''),
    tailorStaffId: row.tailor_staff_id != null ? Number(row.tailor_staff_id) : null,
    tailorName: String(row.tailor_name || 'ZENZE Atelier'),
    description: String(row.description || ''),
    fabricType: String(row.fabric_type || ''),
    fabricInfo: String(row.fabric_info || ''),
    fabricAvailability: String(row.fabric_availability || 'In Stock'),
    stitchingDetails: String(row.stitching_details || ''),
    department: row.department === 'Mens' ? 'Mens' : 'Womens',
    dressType: String(row.dress_type || ''),
    categoryName: String(row.category_name || ''),
    fabricPrice,
    startingPrice: Number(row.starting_price || fabricPrice),
    stitchingCharges,
    totalPrice,
    estimatedDeliveryDays: Number(row.estimated_delivery_days || 10),
    customizationAvailable: row.customization_available !== false,
    otherDetails: String(row.other_details || ''),
    images: parseJsonArray<string>(row.images_json),
    availableColors: parseJsonArray<TailorDesignColorOption>(details.availableColors),
    customColorsAccepted: Boolean(details.customColorsAccepted),
    doubleStitchingLocations: String(details.doubleStitchingLocations || ''),
    stitchingType: String(details.stitchingType || ''),
    specialStitchingInstructions: String(details.specialStitchingInstructions || ''),
    extraCareAreas: String(details.extraCareAreas || ''),
    fabricQualityDescription: String(details.fabricQualityDescription || ''),
    dupattaAvailability: String(details.dupattaAvailability || ''),
    liningAvailability: String(details.liningAvailability || ''),
    sleevesDetails: String(details.sleevesDetails || ''),
    neckDesignDetails: String(details.neckDesignDetails || ''),
    dressSpecificInfo: String(details.dressSpecificInfo || ''),
    tailorNotes: String(details.tailorNotes || ''),
    designLimitations: String(details.designLimitations || ''),
    approvalStatus: (row.approval_status as TailorDesignApprovalStatus) || 'pending',
    approvalNotes: String(row.approval_notes || ''),
    isActive: row.is_active !== false,
    tasksEnabled: Boolean(row.tasks_enabled),
    taskCompletionPrice:
      row.task_completion_price != null ? Number(row.task_completion_price) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || row.created_at || new Date().toISOString()),
  };
}

export async function fetchTailorDesignsFromSupabase(options?: {
  includeInactive?: boolean;
}): Promise<TailorDesignRecord[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  let query = client
    .from('tailor_designs')
    .select('*')
    .order('created_at', { ascending: false });
  if (!options?.includeInactive) {
    query = query.eq('is_active', true).eq('approval_status', 'approved');
  }
  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(error.message || 'Unable to load stitching designs.');
  }
  return (data || []).map((r) => mapTailorDesignRow(r as Record<string, unknown>));
}

export async function createTailorDesignInSupabase(
  payload: Record<string, unknown>
): Promise<TailorDesignRecord> {
  const client = await requireAdminSession();
  const designCode = `TD-${Date.now().toString().slice(-6)}`;
  const {
    availableColors,
    customColorsAccepted,
    doubleStitchingLocations,
    stitchingType,
    specialStitchingInstructions,
    extraCareAreas,
    fabricQualityDescription,
    dupattaAvailability,
    liningAvailability,
    sleevesDetails,
    neckDesignDetails,
    dressSpecificInfo,
    tailorNotes,
    designLimitations,
    images,
    title,
    categoryName,
    dressType,
    department,
    description,
    fabricPrice,
    stitchingCharges,
    totalPrice,
    estimatedDeliveryDays,
    approvalStatus,
    isActive,
  } = payload;

  const rowPayload = {
    design_code: designCode,
    title: String(title || '').trim(),
    department: department === 'Mens' ? 'Mens' : 'Womens',
    category_name: String(categoryName || 'Bespoke Dress'),
    dress_type: String(dressType || categoryName || 'Bespoke Dress'),
    description: String(description || ''),
    fabric_price: Math.max(0, Number(fabricPrice) || 0),
    starting_price: Math.max(0, Number(fabricPrice) || 0),
    stitching_charges: Math.max(0, Number(stitchingCharges) || 0),
    total_price: Math.max(0, Number(totalPrice) || 0),
    estimated_delivery_days: Math.max(1, Number(estimatedDeliveryDays) || 10),
    images_json: Array.isArray(images) ? images : [],
    details_json: {
      availableColors: Array.isArray(availableColors) ? availableColors : [],
      customColorsAccepted: Boolean(customColorsAccepted),
      doubleStitchingLocations: String(doubleStitchingLocations || ''),
      stitchingType: String(stitchingType || ''),
      specialStitchingInstructions: String(specialStitchingInstructions || ''),
      extraCareAreas: String(extraCareAreas || ''),
      fabricQualityDescription: String(fabricQualityDescription || ''),
      dupattaAvailability: String(dupattaAvailability || ''),
      liningAvailability: String(liningAvailability || ''),
      sleevesDetails: String(sleevesDetails || ''),
      neckDesignDetails: String(neckDesignDetails || ''),
      dressSpecificInfo: String(dressSpecificInfo || ''),
      tailorNotes: String(tailorNotes || ''),
      designLimitations: String(designLimitations || ''),
    },
    approval_status: (approvalStatus as TailorDesignApprovalStatus) || 'approved',
    is_active: isActive !== false,
  };

  const { data, error } = await client
    .from('tailor_designs')
    .insert(rowPayload)
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(formatCatalogError(error, 'Unable to create stitching design.'));
  }
  return mapTailorDesignRow(data as Record<string, unknown>);
}

export async function updateTailorDesignInSupabase(
  id: number,
  payload: Record<string, unknown>
): Promise<TailorDesignRecord> {
  const client = await requireAdminSession();
  const updateObj: Record<string, unknown> = {};
  if ('title' in payload) updateObj.title = String(payload.title || '').trim();
  if ('categoryName' in payload) updateObj.category_name = String(payload.categoryName || '');
  if ('dressType' in payload) updateObj.dress_type = String(payload.dressType || '');
  if ('department' in payload)
    updateObj.department = payload.department === 'Mens' ? 'Mens' : 'Womens';
  if ('description' in payload) updateObj.description = String(payload.description || '');
  if ('fabricPrice' in payload) {
    updateObj.fabric_price = Math.max(0, Number(payload.fabricPrice) || 0);
    updateObj.starting_price = updateObj.fabric_price;
  }
  if ('stitchingCharges' in payload)
    updateObj.stitching_charges = Math.max(0, Number(payload.stitchingCharges) || 0);
  if ('totalPrice' in payload)
    updateObj.total_price = Math.max(0, Number(payload.totalPrice) || 0);
  if ('estimatedDeliveryDays' in payload)
    updateObj.estimated_delivery_days = Math.max(1, Number(payload.estimatedDeliveryDays) || 10);
  if ('images' in payload && Array.isArray(payload.images)) updateObj.images_json = payload.images;
  if ('approvalStatus' in payload) updateObj.approval_status = payload.approvalStatus;
  if ('approvalNotes' in payload) updateObj.approval_notes = String(payload.approvalNotes || '');
  if ('isActive' in payload) updateObj.is_active = Boolean(payload.isActive);
  if ('tasksEnabled' in payload) updateObj.tasks_enabled = Boolean(payload.tasksEnabled);
  if ('taskCompletionPrice' in payload)
    updateObj.task_completion_price =
      payload.taskCompletionPrice != null ? Number(payload.taskCompletionPrice) : null;

  const detailKeys = [
    'availableColors',
    'customColorsAccepted',
    'doubleStitchingLocations',
    'stitchingType',
    'specialStitchingInstructions',
    'extraCareAreas',
    'fabricQualityDescription',
    'dupattaAvailability',
    'liningAvailability',
    'sleevesDetails',
    'neckDesignDetails',
    'dressSpecificInfo',
    'tailorNotes',
    'designLimitations',
  ];
  if (detailKeys.some((k) => k in payload)) {
    const detailsObj: Record<string, unknown> = {};
    for (const k of detailKeys) {
      if (k in payload) detailsObj[k] = payload[k];
    }
    updateObj.details_json = detailsObj;
  }

  const { data, error } = await client
    .from('tailor_designs')
    .update(updateObj)
    .eq('id', id)
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(formatCatalogError(error, 'Unable to update stitching design.'));
  }
  return mapTailorDesignRow(data as Record<string, unknown>);
}

export async function deleteTailorDesignFromSupabase(id: number): Promise<void> {
  const client = await requireAdminSession();
  const { error } = await client.from('tailor_designs').delete().eq('id', id);
  if (error) throw new Error(formatCatalogError(error, 'Unable to delete stitching design.'));
}

// =============================================================================
// Pre-Request Dresses (Catalog + Customer Requests)
// =============================================================================
export async function fetchPreRequestCatalogFromSupabase(gender: PreRequestGender): Promise<{
  categories: PreRequestCategory[];
  items: PreRequestCatalogItem[];
}> {
  const client = getSupabaseClient();
  if (!client) return { categories: [], items: [] };
  const { data, error } = await client
    .from('pre_request_dresses')
    .select('*')
    .eq('record_type', 'catalog')
    .eq('gender', gender)
    .eq('is_active', true)
    .order('display_order', { ascending: true })
    .order('id', { ascending: false });
  if (error) {
    if (isMissingTableError(error)) return { categories: [], items: [] };
    throw new Error(error.message || 'Unable to load reference designs.');
  }

  const catMap = new Map<string, PreRequestCategory>();
  const items: PreRequestCatalogItem[] = (data || []).map((row) => {
    const catName = String(row.category_name || 'General');
    const catKey = slugify(catName);
    const createdAt = String(row.created_at || '');
    const updatedAt = String(row.updated_at || createdAt);
    if (!catMap.has(catKey)) {
      catMap.set(catKey, {
        id: Number(row.category_id || catMap.size + 1),
        gender,
        name: catName,
        slug: catKey,
        displayOrder: catMap.size,
        isActive: true,
        createdAt,
        updatedAt,
      });
    }
    return {
      id: Number(row.id),
      gender,
      categoryId: row.category_id ? Number(row.category_id) : catMap.get(catKey)!.id,
      categoryName: catName,
      name: String(row.dress_name || ''),
      imageUrl: String(row.image_url || ''),
      description: String(row.description || ''),
      isActive: Boolean(row.is_active),
      isSample: false,
      displayOrder: Number(row.display_order || 0),
      createdAt,
      updatedAt,
    };
  });

  return { categories: Array.from(catMap.values()), items };
}

export async function submitPreRequestToSupabase(params: {
  gender: PreRequestGender;
  userId?: string | null;
  dressName: string;
  description?: string;
  customerName: string;
  customerPhone: string;
  customerMessage?: string;
  imageUrl?: string;
  referenceImages?: string[];
  categoryId?: number | null;
  categoryName?: string;
}): Promise<{ id: number; requestCode: string }> {
  const client = requireClient();
  const requestCode = `PRQ-${Date.now().toString().slice(-6)}`;
  const { data, error } = await client
    .from('pre_request_dresses')
    .insert({
      request_code: requestCode,
      record_type: 'request',
      gender: params.gender,
      category_id: params.categoryId ?? null,
      category_name: params.categoryName || '',
      user_id: params.userId || null,
      dress_name: params.dressName.trim(),
      description: params.description || '',
      image_url: params.imageUrl || (params.referenceImages?.[0] ?? ''),
      reference_images_json: params.referenceImages || [],
      customer_name: params.customerName.trim(),
      customer_phone: params.customerPhone.trim(),
      customer_message: params.customerMessage || '',
      status: 'pending',
      is_active: true,
    })
    .select('id, request_code')
    .single();
  if (error || !data) {
    throw new Error(error?.message || 'Unable to submit dress request.');
  }
  return { id: Number(data.id), requestCode: String(data.request_code || requestCode) };
}

export async function fetchAdminPreRequestOverviewFromSupabase(
  gender: PreRequestGender
): Promise<{
  catalogItems: PreRequestCatalogItem[];
  requests: AdminPreRequest[];
}> {
  const client = requireClient();
  const { data, error } = await client
    .from('pre_request_dresses')
    .select('*')
    .eq('gender', gender)
    .order('created_at', { ascending: false });
  if (error) {
    if (isMissingTableError(error)) return { catalogItems: [], requests: [] };
    throw new Error(error.message || 'Unable to load pre-request data.');
  }

  const catalogItems: PreRequestCatalogItem[] = [];
  const requests: AdminPreRequest[] = [];
  for (const row of data || []) {
    if (row.record_type === 'catalog') {
      const catName = String(row.category_name || 'General');
      catalogItems.push({
        id: Number(row.id),
        gender,
        categoryId: row.category_id ? Number(row.category_id) : null,
        categoryName: catName,
        name: String(row.dress_name || ''),
        imageUrl: String(row.image_url || ''),
        description: String(row.description || ''),
        isActive: Boolean(row.is_active),
        isSample: false,
        displayOrder: Number(row.display_order || 0),
        createdAt: String(row.created_at || ''),
        updatedAt: String(row.updated_at || row.created_at || ''),
      });
    } else {
      const refImgs = parseJsonArray<string>(row.reference_images_json);
      const createdAt = String(row.created_at || '');
      const updatedAt = String(row.updated_at || createdAt);
      const deadline = new Date(
        new Date(createdAt || Date.now()).getTime() + 48 * 3600 * 1000
      ).toISOString();
      const rawStatus = String(row.status || 'pending');
      const status: PreRequestStatus =
        rawStatus === 'sourcing' || rawStatus === 'available' || rawStatus === 'not_available'
          ? rawStatus
          : 'pending';
      requests.push({
        id: Number(row.id),
        requestCode: String(row.request_code || `PRQ-${row.id}`),
        gender,
        requestType: refImgs.length > 0 ? 'custom_upload' : 'catalog',
        catalogItemId: null,
        dressName: String(row.dress_name || ''),
        message: String(row.customer_message || row.description || ''),
        referenceImages:
          refImgs.length > 0 ? refImgs : row.image_url ? [String(row.image_url)] : [],
        customerName: String(row.customer_name || ''),
        customerPhone: String(row.customer_phone || ''),
        status,
        adminNotes: String(row.admin_notes || ''),
        sourcedPrice: row.sourced_price != null ? Number(row.sourced_price) : null,
        sourcedDetails: String(row.sourced_details || ''),
        linkedProductId: null,
        linkedProductSlug: '',
        linkedProductName: '',
        responseDeadlineAt: deadline,
        lastNotifiedAt: null,
        notificationStatus: 'pending',
        notificationChannel: '',
        notificationDetail: '',
        manualWhatsAppUrl: '',
        manualCallUrl: '',
        userId: null,
        createdAt,
        updatedAt,
        notificationLogs: [],
      });
    }
  }
  return { catalogItems, requests };
}

export async function createPreRequestCatalogItemInSupabase(params: {
  gender: PreRequestGender;
  name: string;
  description?: string;
  imageUrl: string;
  categoryName?: string;
  categoryId?: number | null;
}): Promise<void> {
  const client = await requireAdminSession();
  const { error } = await client.from('pre_request_dresses').insert({
    record_type: 'catalog',
    gender: params.gender,
    category_id: params.categoryId ?? null,
    category_name: params.categoryName || 'Reference',
    dress_name: params.name.trim(),
    description: params.description || '',
    image_url: params.imageUrl.trim(),
    is_active: true,
  });
  if (error) throw new Error(formatCatalogError(error, 'Unable to add reference dress.'));
}

export async function updatePreRequestRowInSupabase(
  id: number,
  updates: Record<string, unknown>
): Promise<void> {
  const client = await requireAdminSession();
  const { error } = await client.from('pre_request_dresses').update(updates).eq('id', id);
  if (error) throw new Error(formatCatalogError(error, 'Unable to update pre-request item.'));
}

export async function deletePreRequestRowInSupabase(id: number): Promise<void> {
  const client = await requireAdminSession();
  const { error } = await client.from('pre_request_dresses').delete().eq('id', id);
  if (error) throw new Error(formatCatalogError(error, 'Unable to delete pre-request item.'));
}

// =============================================================================
// Serviceable Pin Codes
// =============================================================================
export interface ServiceablePinCodeRow {
  id: number;
  pincode: string;
  areaName: string;
  city: string;
  state: string;
  isEnabled: boolean;
  notes: string;
}

export async function fetchServiceablePinCodesFromSupabase(options?: {
  includeDisabled?: boolean;
}): Promise<ServiceablePinCodeRow[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  let query = client
    .from('serviceable_pin_codes')
    .select('id, pincode, area_name, city, state, is_enabled, notes')
    .order('pincode', { ascending: true });
  if (!options?.includeDisabled) {
    query = query.eq('is_enabled', true);
  }
  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(error.message || 'Unable to load serviceable PIN codes.');
  }
  return (data || []).map((r) => ({
    id: Number(r.id),
    pincode: String(r.pincode || ''),
    areaName: String(r.area_name || ''),
    city: String(r.city || 'Hyderabad'),
    state: String(r.state || 'Telangana'),
    isEnabled: Boolean(r.is_enabled),
    notes: String(r.notes || ''),
  }));
}

export async function checkServiceablePinCodeInSupabase(pincode: string): Promise<{
  serviceable: boolean;
  areaName: string;
  city: string;
  state: string;
}> {
  const clean = pincode.replace(/\D/g, '').slice(0, 6);
  if (clean.length !== 6) {
    return { serviceable: false, areaName: '', city: '', state: '' };
  }
  const client = getSupabaseClient();
  if (!client) return { serviceable: false, areaName: '', city: '', state: '' };
  const { data, error } = await client
    .from('serviceable_pin_codes')
    .select('area_name, city, state')
    .eq('pincode', clean)
    .eq('is_enabled', true)
    .maybeSingle();
  if (error || !data) {
    return { serviceable: false, areaName: '', city: '', state: '' };
  }
  return {
    serviceable: true,
    areaName: String(data.area_name || ''),
    city: String(data.city || 'Hyderabad'),
    state: String(data.state || 'Telangana'),
  };
}

// =============================================================================
// Supabase Storage Upload (product-media bucket)
// =============================================================================
export async function uploadCatalogMediaToSupabase(
  file: File,
  folder: 'products' | 'stitching' | 'pre-request' | string
): Promise<{ url: string; path: string }> {
  const client = await requireAdminSession();
  const bucket = getSupabasePublicConfig().buckets.products || 'product-media';
  const safeFolder =
    String(folder || 'uploads')
      .toLowerCase()
      .replace(/[^a-z0-9/_-]+/g, '-')
      .replace(/^\/+|\/+$/g, '') || 'uploads';
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
  const detected = validateUploadFileClient(
    { name: file.name, type: file.type, size: file.size },
    'image_or_video'
  );
  const contentType = detected.ok ? detected.mimeType : file.type || undefined;
  const safePath = `${safeFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext || 'bin'}`;

  const { error: uploadError } = await client.storage.from(bucket).upload(safePath, file, {
    cacheControl: '3600',
    upsert: false,
    contentType,
  });

  if (uploadError) {
    throw new Error(
      uploadError.message.toLowerCase().includes('bucket')
        ? `Storage bucket "${bucket}" was not found. Create it in Supabase Storage (public read, admin write) using docs/supabase_catalog_migration.sql.`
        : uploadError.message.toLowerCase().includes('row-level security')
          ? `Storage upload blocked by RLS on bucket "${bucket}". Ensure storage.objects has an admin write policy using public.is_admin() and your user has role="admin" in public.profiles.`
          : uploadError.message
    );
  }

  const { data } = client.storage.from(bucket).getPublicUrl(safePath);
  if (!data?.publicUrl) {
    throw new Error('Unable to generate public URL for uploaded media.');
  }
  return { url: data.publicUrl, path: safePath };
}

// =============================================================================
// Public Customer Care / Support Settings (app_settings key = 'support_settings')
// =============================================================================
export const SUPPORT_SETTINGS_KEY = 'support_settings';

export function normalizeSupportCenterSettings(raw: {
  value?: Record<string, unknown> | null;
  updatedAt?: string | null;
}): SupportCenterSettings {
  const v = raw.value && typeof raw.value === 'object' ? raw.value : {};
  const supportPhone = String(v.supportPhone ?? '').trim();
  const supportEmail = String(v.supportEmail ?? '').trim();
  const supportHours = String(v.supportHours ?? '').trim();
  const supportNote = String(v.supportNote ?? '').trim();
  const dialablePhone = supportPhone.replace(/[^\d+]/g, '');
  const isCallable = /^\+?[0-9]{7,15}$/.test(dialablePhone);
  const explicitEnabled =
    typeof v.supportEnabled === 'boolean' ? v.supportEnabled : Boolean(supportPhone || supportEmail);

  return {
    supportEnabled: explicitEnabled && Boolean(supportPhone || supportEmail),
    supportPhone,
    supportEmail,
    supportHours,
    supportNote,
    isCallable,
    dialablePhone: isCallable ? dialablePhone : '',
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : undefined,
  };
}

export async function fetchPublicSupportSettingsFromSupabase(): Promise<{
  settings: SupportCenterSettings;
  exists: boolean;
}> {
  const client = requireClient();
  const { data, error } = await client
    .from('app_settings')
    .select('key, value_json, updated_at')
    .eq('key', SUPPORT_SETTINGS_KEY)
    .maybeSingle();

  if (error) {
    throw new Error(formatCatalogError(error, 'Unable to load customer care settings.'));
  }

  if (!data) {
    return {
      exists: false,
      settings: normalizeSupportCenterSettings({ value: null, updatedAt: null }),
    };
  }

  return {
    exists: true,
    settings: normalizeSupportCenterSettings({
      value: (data.value_json && typeof data.value_json === 'object'
        ? data.value_json
        : {}) as Record<string, unknown>,
      updatedAt: data.updated_at ? String(data.updated_at) : null,
    }),
  };
}

// =============================================================================
// Public Landing Advertisements (landing_advertisements — active only)
// =============================================================================
export async function fetchPublicLandingAdvertisementsFromSupabase(): Promise<
  PublicLandingAdvertisement[]
> {
  const client = requireClient();
  const { data, error } = await client
    .from('landing_advertisements')
    .select('id, image_url, display_order')
    .eq('is_active', true)
    .order('display_order', { ascending: true })
    .order('id', { ascending: true });

  if (error) {
    if (isMissingTableError(error)) {
      return [];
    }
    throw new Error(formatCatalogError(error, 'Unable to load advertisements.'));
  }

  return (data || [])
    .filter((row) => typeof row.image_url === 'string' && row.image_url.trim().length > 0)
    .map((row) => ({
      id: Number(row.id),
      imageUrl: String(row.image_url).trim(),
      displayOrder: Number(row.display_order || 0),
    }));
}


