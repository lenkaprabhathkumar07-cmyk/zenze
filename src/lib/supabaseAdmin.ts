import {
  getSupabaseConfigurationErrorMessage,
  getSupabasePublicConfig,
} from '../config/supabaseConfig';
import { getSupabaseClient } from './supabase';
import {
  SUPPORT_SETTINGS_KEY,
  normalizeSupportCenterSettings,
} from './supabaseCatalog';
import type {
  AdminReturnsSummary,
  LandingAdvertisementRecord,
  ProductReviewRecord,
  ReturnLifecycleStatus,
  ReturnPolicyConfig,
  ReturnReasonCode,
  ReturnRequestDetail,
  ReturnRequestType,
  SupportCenterSettings,
  SupportTicketCategory,
  SupportTicketRecord,
  SupportTicketStatus,
} from '../shared/types';

function requireClient() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(getSupabaseConfigurationErrorMessage());
  }
  return client;
}

/**
 * Verifies the active Supabase Auth session belongs to an active admin user
 * before allowing admin mutations (RLS enforces the same rule server-side).
 */
export async function assertAdminSession(): Promise<{ userId: string; email: string }> {
  const client = requireClient();
  const { data: sessionData, error: sessionErr } = await client.auth.getSession();
  if (sessionErr || !sessionData.session?.user) {
    throw new Error('Your administrator session has expired. Please sign in again.');
  }
  const userId = sessionData.session.user.id;
  const email = String(sessionData.session.user.email || '').trim().toLowerCase();
  const { data: profile, error: profErr } = await client
    .from('profiles')
    .select('role, is_active')
    .eq('id', userId)
    .maybeSingle();

  if (profErr) {
    throw new Error(`Unable to verify administrator permissions: ${profErr.message}`);
  }
  if (!profile || profile.role !== 'admin' || profile.is_active === false) {
    throw new Error('Access denied. Administrator permissions are required for this action.');
  }
  return { userId, email };
}

function stableNumericId(uuid: string): number {
  let hash = 0;
  for (let i = 0; i < uuid.length; i += 1) {
    hash = (hash * 31 + uuid.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(hash);
  return positive > 0 ? positive : 1;
}

// Keep a runtime map from numeric UI IDs to Supabase profile UUIDs
const profileUuidByNumericId = new Map<number, string>();

function rememberProfileUuid(uuid: string): number {
  const id = stableNumericId(uuid);
  profileUuidByNumericId.set(id, uuid);
  return id;
}

function formatSupabaseErr(error: { code?: string; message?: string } | null | undefined, fallback: string): string {
  if (!error) return fallback;
  const msg = String(error.message || '').trim();
  if (error.code === '42501' || /row-level security/i.test(msg)) {
    return 'Permission denied by Supabase Row Level Security. Verify your account has role="admin" in public.profiles.';
  }
  return msg || fallback;
}

// =============================================================================
// 1. PRODUCT QUICK TOGGLE
// =============================================================================
export async function toggleProductPublishedInSupabase(
  productId: number,
  isPublished: boolean
): Promise<void> {
  await assertAdminSession();
  const client = requireClient();
  const { error } = await client
    .from('products')
    .update({ is_published: isPublished })
    .eq('id', productId);
  if (error) {
    throw new Error(formatSupabaseErr(error, 'Unable to update product status.'));
  }
}

// =============================================================================
// 2. INVENTORY MANAGEMENT
// =============================================================================
export interface SupabaseInventoryItem {
  inventoryId: number;
  productId: number;
  productCode: string;
  productName: string;
  slug: string;
  isPublished: boolean;
  variantId: number;
  colorName: string;
  colorHex: string;
  imageUrl: string;
  sizeCode: string;
  stockQty: number;
  isEnabled: boolean;
  sku: string;
  status: 'out_of_stock' | 'low_stock' | 'in_stock';
  updatedAt: string;
}

export interface SupabaseInventoryOverview {
  lowStockThreshold: number;
  summary: {
    totalSkus: number;
    totalUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalReserved: number;
    totalRestored: number;
    totalRestocked: number;
  };
  items: SupabaseInventoryItem[];
  recentLogs: Array<{
    id: number;
    productId: number;
    productName: string;
    colorName: string;
    variantId: number;
    sizeCode: string;
    orderId: number | null;
    orderNumber: string;
    eventType: string;
    deltaQty: number;
    previousQty: number;
    newQty: number;
    note: string;
    actorEmail: string;
    createdAt: string;
  }>;
}

const LOW_STOCK_THRESHOLD = 5;

export async function fetchAdminInventoryFromSupabase(options?: {
  status?: 'all' | 'alerts' | 'low_stock' | 'out_of_stock';
  search?: string;
}): Promise<SupabaseInventoryOverview> {
  const client = requireClient();
  const [invRes, prodRes, varRes] = await Promise.all([
    client
      .from('inventory')
      .select('id, product_id, variant_id, size_code, stock_qty, is_enabled, sku, updated_at')
      .order('updated_at', { ascending: false }),
    client.from('products').select('id, product_code, name, slug, is_published'),
    client.from('product_variants').select('id, color_name, color_hex, images_json'),
  ]);

  if (invRes.error) {
    throw new Error(formatSupabaseErr(invRes.error, 'Unable to load inventory from Supabase.'));
  }
  if (prodRes.error) {
    throw new Error(formatSupabaseErr(prodRes.error, 'Unable to load products for inventory.'));
  }
  if (varRes.error) {
    throw new Error(formatSupabaseErr(varRes.error, 'Unable to load variants for inventory.'));
  }

  const productMap = new Map<number, { product_code: string; name: string; slug: string; is_published: boolean }>();
  for (const p of prodRes.data || []) {
    productMap.set(Number(p.id), {
      product_code: String(p.product_code || ''),
      name: String(p.name || 'Unnamed Product'),
      slug: String(p.slug || ''),
      is_published: Boolean(p.is_published),
    });
  }

  const variantMap = new Map<number, { color_name: string; color_hex: string; imageUrl: string }>();
  for (const v of varRes.data || []) {
    const imgs = Array.isArray(v.images_json) ? v.images_json : [];
    const firstImg = imgs.find((u): u is string => typeof u === 'string' && u.length > 0) || '';
    variantMap.set(Number(v.id), {
      color_name: String(v.color_name || 'Default'),
      color_hex: String(v.color_hex || '#141413'),
      imageUrl: firstImg,
    });
  }

  let allItems: SupabaseInventoryItem[] = (invRes.data || []).map((row) => {
    const product = productMap.get(Number(row.product_id));
    const variant = variantMap.get(Number(row.variant_id));
    const qty = Math.max(0, Number(row.stock_qty) || 0);
    const status: SupabaseInventoryItem['status'] =
      qty === 0 ? 'out_of_stock' : qty <= LOW_STOCK_THRESHOLD ? 'low_stock' : 'in_stock';
    return {
      inventoryId: Number(row.id),
      productId: Number(row.product_id),
      productCode: product?.product_code || '',
      productName: product?.name || `Product #${row.product_id}`,
      slug: product?.slug || '',
      isPublished: Boolean(product?.is_published),
      variantId: Number(row.variant_id),
      colorName: variant?.color_name || 'Default',
      colorHex: variant?.color_hex || '#141413',
      imageUrl: variant?.imageUrl || '',
      sizeCode: String(row.size_code || 'M'),
      stockQty: qty,
      isEnabled: row.is_enabled !== false,
      sku: String(row.sku || ''),
      status,
      updatedAt: String(row.updated_at || new Date().toISOString()),
    };
  });

  const totalSkus = allItems.length;
  const totalUnits = allItems.reduce((sum, i) => sum + i.stockQty, 0);
  const outOfStockCount = allItems.filter((i) => i.status === 'out_of_stock').length;
  const lowStockCount = allItems.filter((i) => i.status === 'low_stock').length;

  const filterStatus = options?.status || 'all';
  if (filterStatus === 'alerts') {
    allItems = allItems.filter((i) => i.status === 'low_stock' || i.status === 'out_of_stock');
  } else if (filterStatus === 'low_stock' || filterStatus === 'out_of_stock') {
    allItems = allItems.filter((i) => i.status === filterStatus);
  }

  const q = String(options?.search || '').trim().toLowerCase();
  if (q) {
    allItems = allItems.filter(
      (i) =>
        i.productName.toLowerCase().includes(q) ||
        i.productCode.toLowerCase().includes(q) ||
        i.colorName.toLowerCase().includes(q) ||
        i.sizeCode.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q)
    );
  }

  return {
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    summary: {
      totalSkus,
      totalUnits,
      lowStockCount,
      outOfStockCount,
      totalReserved: 0,
      totalRestored: 0,
      totalRestocked: 0,
    },
    items: allItems,
    recentLogs: [],
  };
}

export async function restockInventoryItemInSupabase(params: {
  variantId: number;
  sizeCode: string;
  addQty: number;
}): Promise<{
  productName: string;
  colorName: string;
  sizeCode: string;
  previousQty: number;
  addedQty: number;
  newQty: number;
}> {
  await assertAdminSession();
  const client = requireClient();
  const { data: existing, error: fetchErr } = await client
    .from('inventory')
    .select('id, product_id, stock_qty')
    .eq('variant_id', params.variantId)
    .eq('size_code', params.sizeCode)
    .maybeSingle();

  if (fetchErr) {
    throw new Error(formatSupabaseErr(fetchErr, 'Unable to read current inventory level.'));
  }
  if (!existing) {
    throw new Error('Inventory record not found for that variant and size.');
  }

  const previousQty = Math.max(0, Number(existing.stock_qty) || 0);
  const newQty = previousQty + Math.max(0, Math.floor(params.addQty));

  const { error: updateErr } = await client
    .from('inventory')
    .update({ stock_qty: newQty })
    .eq('id', existing.id);
  if (updateErr) {
    throw new Error(formatSupabaseErr(updateErr, 'Unable to restock inventory.'));
  }

  const [prodRes, varRes] = await Promise.all([
    client.from('products').select('name').eq('id', existing.product_id).maybeSingle(),
    client.from('product_variants').select('color_name').eq('id', params.variantId).maybeSingle(),
  ]);

  return {
    productName: String(prodRes.data?.name || `Product #${existing.product_id}`),
    colorName: String(varRes.data?.color_name || 'Default'),
    sizeCode: params.sizeCode,
    previousQty,
    addedQty: newQty - previousQty,
    newQty,
  };
}

export async function updateInventoryItemInSupabase(params: {
  variantId: number;
  sizeCode: string;
  stockQty: number;
  isEnabled: boolean;
}): Promise<{
  productName: string;
  colorName: string;
  sizeCode: string;
  previousQty: number;
  newQty: number;
  isEnabled: boolean;
}> {
  await assertAdminSession();
  const client = requireClient();
  const { data: existing, error: fetchErr } = await client
    .from('inventory')
    .select('id, product_id, stock_qty')
    .eq('variant_id', params.variantId)
    .eq('size_code', params.sizeCode)
    .maybeSingle();

  if (fetchErr) {
    throw new Error(formatSupabaseErr(fetchErr, 'Unable to read inventory record.'));
  }
  if (!existing) {
    throw new Error('Inventory record not found.');
  }

  const previousQty = Math.max(0, Number(existing.stock_qty) || 0);
  const newQty = Math.max(0, Math.floor(params.stockQty));

  const { error: updateErr } = await client
    .from('inventory')
    .update({ stock_qty: newQty, is_enabled: params.isEnabled })
    .eq('id', existing.id);
  if (updateErr) {
    throw new Error(formatSupabaseErr(updateErr, 'Unable to update inventory item.'));
  }

  const [prodRes, varRes] = await Promise.all([
    client.from('products').select('name').eq('id', existing.product_id).maybeSingle(),
    client.from('product_variants').select('color_name').eq('id', params.variantId).maybeSingle(),
  ]);

  return {
    productName: String(prodRes.data?.name || `Product #${existing.product_id}`),
    colorName: String(varRes.data?.color_name || 'Default'),
    sizeCode: params.sizeCode,
    previousQty,
    newQty,
    isEnabled: params.isEnabled,
  };
}

// =============================================================================
// 3. APP SETTINGS (Return Policy, etc.)
// =============================================================================
const DEFAULT_RETURN_POLICY: ReturnPolicyConfig = {
  normalOrderDeductionEnabled: false,
  normalOrderDeductionAmount: 0,
  normalOrderPolicyText: '',
  taskOrderDeductionEnabled: false,
  taskOrderDeductionAmount: 0,
  taskOrderPolicyText: '',
  exemptStatutoryDefects: true,
};

export async function fetchReturnPolicyFromSupabase(): Promise<ReturnPolicyConfig> {
  const client = requireClient();
  const { data, error } = await client
    .from('app_settings')
    .select('value_json, updated_at')
    .eq('key', 'return_policy')
    .maybeSingle();

  if (error || !data?.value_json || typeof data.value_json !== 'object') {
    return DEFAULT_RETURN_POLICY;
  }
  const v = data.value_json as Partial<ReturnPolicyConfig>;
  return {
    normalOrderDeductionEnabled: Boolean(v.normalOrderDeductionEnabled),
    normalOrderDeductionAmount: Number(v.normalOrderDeductionAmount) || 0,
    normalOrderPolicyText: String(v.normalOrderPolicyText || ''),
    taskOrderDeductionEnabled: Boolean(v.taskOrderDeductionEnabled),
    taskOrderDeductionAmount: Number(v.taskOrderDeductionAmount) || 0,
    taskOrderPolicyText: String(v.taskOrderPolicyText || ''),
    exemptStatutoryDefects: v.exemptStatutoryDefects !== false,
    updatedAt: data.updated_at ? String(data.updated_at) : undefined,
  };
}

export async function saveReturnPolicyToSupabase(policy: ReturnPolicyConfig): Promise<ReturnPolicyConfig> {
  const admin = await assertAdminSession();
  const client = requireClient();
  const nowIso = new Date().toISOString();
  const { error } = await client.from('app_settings').upsert(
    {
      key: 'return_policy',
      value_json: {
        normalOrderDeductionEnabled: policy.normalOrderDeductionEnabled,
        normalOrderDeductionAmount: Number(policy.normalOrderDeductionAmount) || 0,
        normalOrderPolicyText: policy.normalOrderPolicyText || '',
        taskOrderDeductionEnabled: policy.taskOrderDeductionEnabled,
        taskOrderDeductionAmount: Number(policy.taskOrderDeductionAmount) || 0,
        taskOrderPolicyText: policy.taskOrderPolicyText || '',
        exemptStatutoryDefects: policy.exemptStatutoryDefects !== false,
      },
      updated_at: nowIso,
      updated_by: admin.userId,
    },
    { onConflict: 'key' }
  );
  if (error) {
    throw new Error(formatSupabaseErr(error, 'Unable to save return policy.'));
  }
  return { ...policy, updatedAt: nowIso };
}

// =============================================================================
// 4. ORDERS MANAGEMENT
// =============================================================================
export async function fetchAdminOrdersFromSupabase() {
  const client = requireClient();
  const [ordersRes, itemsRes, returnsRes, returnPolicy] = await Promise.all([
    client.from('orders').select('*').order('created_at', { ascending: false }),
    client.from('order_items').select('*'),
    client.from('return_requests').select('id, order_id, return_number, request_type, reason_code, reason_label, status'),
    fetchReturnPolicyFromSupabase(),
  ]);

  if (ordersRes.error) {
    throw new Error(formatSupabaseErr(ordersRes.error, 'Unable to load orders from Supabase.'));
  }
  if (itemsRes.error) {
    throw new Error(formatSupabaseErr(itemsRes.error, 'Unable to load order items from Supabase.'));
  }

  const itemsByOrder = new Map<number, Array<Record<string, unknown>>>();
  for (const item of itemsRes.data || []) {
    const oid = Number(item.order_id);
    const list = itemsByOrder.get(oid) || [];
    list.push(item as Record<string, unknown>);
    itemsByOrder.set(oid, list);
  }

  const returnByOrder = new Map<number, Record<string, unknown>>();
  for (const ret of returnsRes.data || []) {
    returnByOrder.set(Number(ret.order_id), ret as Record<string, unknown>);
  }

  const orders = (ordersRes.data || []).map((o) => {
    const oid = Number(o.id);
    const ordItems = itemsByOrder.get(oid) || [];
    const ret = returnByOrder.get(oid);
    const addr = (o.delivery_address_json && typeof o.delivery_address_json === 'object'
      ? o.delivery_address_json
      : {}) as Record<string, unknown>;
    return {
      id: oid,
      order_number: String(o.order_number || oid),
      customer_name: String(o.customer_name || ''),
      customer_email: String(o.customer_email || ''),
      customer_phone: String(o.customer_phone || ''),
      subtotal: Number(o.subtotal) || 0,
      dressPrice: Number(o.subtotal) || 0,
      discount_total: Number(o.discount_amount) || 0,
      packaging_charge: Number(o.packaging_charge) || 0,
      delivery_charge: Number(o.delivery_charge) || 0,
      total_amount: Number(o.total_amount) || 0,
      amount_paid: Number(o.amount_paid) || 0,
      remaining_balance: Number(o.remaining_balance) || 0,
      payment_status: String(o.payment_status || 'pending') as
        | 'pending'
        | 'advance_paid'
        | 'paid'
        | 'partially_refunded'
        | 'refunded'
        | 'failed',
      paymentMethod: String(o.payment_method || 'COD'),
      order_status: String(o.order_status || 'Order Received'),
      delivered_at: o.delivered_at ? String(o.delivered_at) : null,
      orderPricingType: 'standard',
      created_at: String(o.created_at || new Date().toISOString()),
      customerIpAddress: String(o.customer_ip_address || ''),
      deliveryIpAddress: String(o.delivery_ip_address || ''),
      deliveryLatitude: typeof o.delivery_latitude === 'number' ? o.delivery_latitude : null,
      deliveryLongitude: typeof o.delivery_longitude === 'number' ? o.delivery_longitude : null,
      deliveryLocationAccuracyM:
        typeof o.delivery_location_accuracy_m === 'number' ? o.delivery_location_accuracy_m : null,
      deliveryLocationCapturedAt: o.delivery_location_captured_at
        ? String(o.delivery_location_captured_at)
        : null,
      deliveryAddress: {
        fullName: String(addr.fullName || addr.full_name || o.customer_name || ''),
        phone: String(addr.phone || o.customer_phone || ''),
        email: String(addr.email || o.customer_email || ''),
        fullDeliveryAddress: String(addr.fullDeliveryAddress || ''),
        houseFlatNumber: String(addr.houseFlatNumber || ''),
        streetArea: String(addr.streetArea || ''),
        line1: String(addr.line1 || ''),
        line2: String(addr.line2 || ''),
        city: String(addr.city || ''),
        state: String(addr.state || ''),
        postalCode: String(addr.postalCode || addr.postal_code || ''),
        country: String(addr.country || 'India'),
        notes: String(addr.notes || ''),
      },
      items: ordItems.map((it) => ({
        id: Number(it.id),
        product_name: String(it.product_name || ''),
        product_type: String(it.product_type || 'ready_to_ship'),
        size_code: String(it.size_code || ''),
        color_name: String(it.color_name || ''),
        color_hex: String(it.color_hex || ''),
        color_image_url: String(it.color_image_url || ''),
        fabric_selected: String(it.fabric_selected || ''),
        quantity: Number(it.quantity) || 1,
        unit_price: Number(it.unit_price) || 0,
      })),
      measurements: [],
      customizations: [],
      statusHistory: [],
      returnSummary: ret
        ? {
            returnId: Number(ret.id),
            returnNumber: String(ret.return_number || ''),
            requestType: String(ret.request_type || 'return'),
            reasonCode: String(ret.reason_code || ''),
            reasonLabel: String(ret.reason_label || ''),
            status: String(ret.status || 'Return Requested'),
            refundStatus: '',
            refundCalculation: null,
          }
        : null,
    };
  });

  return { orders, returnPolicy };
}

export async function updateAdminOrderInSupabase(
  orderId: number,
  updates: { orderStatus: string; paymentStatus: string }
): Promise<void> {
  await assertAdminSession();
  const client = requireClient();
  const patch: Record<string, unknown> = {
    order_status: updates.orderStatus,
    payment_status: updates.paymentStatus,
    updated_at: new Date().toISOString(),
  };
  if (updates.orderStatus === 'Delivered') {
    patch.delivered_at = new Date().toISOString();
  }
  const { error } = await client.from('orders').update(patch).eq('id', orderId);
  if (error) {
    throw new Error(formatSupabaseErr(error, 'Unable to update order.'));
  }
}

// =============================================================================
// 5. CUSTOMER MANAGEMENT
// =============================================================================
export async function fetchAdminCustomerStatsFromSupabase() {
  const client = requireClient();
  const { data: profiles, error } = await client
    .from('profiles')
    .select('id, role, created_at, last_login_at, total_login_count');
  if (error) {
    throw new Error(formatSupabaseErr(error, 'Unable to load customer statistics.'));
  }
  const customerRows = (profiles || []).filter((p) => p.role !== 'admin');
  const now = Date.now();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfMonth = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 1).getTime();

  const last7 = now - 7 * 86400000;
  const last30 = now - 30 * 86400000;

  return {
    dataSource: 'supabase' as const,
    supabaseNotice: null,
    totalRegisteredCustomers: customerRows.length,
    customersLoggedInAtLeastOnce: customerRows.filter((p) => Boolean(p.last_login_at)).length,
    customersLoggedInToday: customerRows.filter(
      (p) => p.last_login_at && Date.parse(String(p.last_login_at)) >= startOfToday.getTime()
    ).length,
    customersLoggedInLast7Days: customerRows.filter(
      (p) => p.last_login_at && Date.parse(String(p.last_login_at)) >= last7
    ).length,
    customersLoggedInLast30Days: customerRows.filter(
      (p) => p.last_login_at && Date.parse(String(p.last_login_at)) >= last30
    ).length,
    currentlyActiveSessions: null,
    activeSessionsNote: 'Live session count is managed directly by Supabase Auth.',
    newAccountsToday: customerRows.filter(
      (p) => p.created_at && Date.parse(String(p.created_at)) >= startOfToday.getTime()
    ).length,
    newAccountsThisMonth: customerRows.filter(
      (p) => p.created_at && Date.parse(String(p.created_at)) >= startOfMonth
    ).length,
    trackingStartedAt: null,
    totalTrackedLoginEvents: 0,
    totalTrackedFailedAttempts: 0,
    computedAt: new Date().toISOString(),
  };
}

export async function fetchAdminCustomersFromSupabase(options?: { search?: string; filter?: string }) {
  const client = requireClient();
  const [profRes, custRes, ordersRes, addrRes, revRes, retRes, tkRes, wishRes, cartRes] = await Promise.all([
    client.from('profiles').select('*').order('created_at', { ascending: false }),
    client.from('customers').select('*'),
    client.from('orders').select('user_id, total_amount, amount_paid, customer_ip_address'),
    client.from('addresses').select('user_id, city, postal_code, line1'),
    client.from('product_reviews').select('user_id'),
    client.from('return_requests').select('user_id'),
    client.from('customer_support_tickets').select('user_id'),
    client.from('wishlist').select('user_id'),
    client.from('cart_items').select('user_id'),
  ]);

  if (profRes.error) {
    throw new Error(formatSupabaseErr(profRes.error, 'Unable to load customers from Supabase.'));
  }

  const custByUid = new Map<string, Record<string, unknown>>();
  for (const c of custRes.data || []) {
    custByUid.set(String(c.user_id), c as Record<string, unknown>);
  }

  const countBy = (rows: Array<{ user_id?: unknown }> | null | undefined) => {
    const map = new Map<string, number>();
    for (const r of rows || []) {
      const uid = r.user_id ? String(r.user_id) : '';
      if (!uid) continue;
      map.set(uid, (map.get(uid) || 0) + 1);
    }
    return map;
  };

  const ordersCountMap = new Map<string, number>();
  const spentMap = new Map<string, number>();
  const orderValMap = new Map<string, number>();
  const ipMap = new Map<string, string>();
  for (const o of ordersRes.data || []) {
    const uid = String(o.user_id || '');
    if (!uid) continue;
    ordersCountMap.set(uid, (ordersCountMap.get(uid) || 0) + 1);
    spentMap.set(uid, (spentMap.get(uid) || 0) + (Number(o.amount_paid) || 0));
    orderValMap.set(uid, (orderValMap.get(uid) || 0) + (Number(o.total_amount) || 0));
    if (o.customer_ip_address && !ipMap.has(uid)) ipMap.set(uid, String(o.customer_ip_address));
  }

  const addrCountMap = new Map<string, number>();
  const postalMap = new Map<string, Set<string>>();
  const primaryAddrMap = new Map<string, string>();
  for (const a of addrRes.data || []) {
    const uid = String(a.user_id || '');
    if (!uid) continue;
    addrCountMap.set(uid, (addrCountMap.get(uid) || 0) + 1);
    if (a.postal_code) {
      const set = postalMap.get(uid) || new Set<string>();
      set.add(String(a.postal_code));
      postalMap.set(uid, set);
    }
    if (a.line1 && !primaryAddrMap.has(uid)) {
      primaryAddrMap.set(uid, [a.line1, a.city, a.postal_code].filter(Boolean).join(', '));
    }
  }

  const reviewsMap = countBy(revRes.data);
  const returnsMap = countBy(retRes.data);
  const ticketsMap = countBy(tkRes.data);
  const wishMap = countBy(wishRes.data);
  const cartMap = countBy(cartRes.data);

  const guestSupportTicketsCount = (tkRes.data || []).filter((t) => !t.user_id).length;

  let customers = (profRes.data || [])
    .filter((p) => p.role !== 'admin')
    .map((p) => {
      const uid = String(p.id);
      const ext = custByUid.get(uid);
      const numericId = rememberProfileUuid(uid);
      return {
        id: numericId,
        email: String(p.email || ''),
        name: String(p.name || ext?.full_name || ''),
        phone: String(p.phone || ext?.phone || ''),
        whatsappNumber: String(ext?.whatsapp_number || p.phone || ''),
        defaultCity: String(ext?.default_city || ''),
        notes: String(ext?.notes || ''),
        isActive: p.is_active !== false,
        emailVerified: Boolean(p.email_verified),
        lastLoginAt: p.last_login_at ? String(p.last_login_at) : null,
        trackedLoginCount: typeof p.total_login_count === 'number' ? p.total_login_count : null,
        activeSessionsCount: 0,
        createdAt: String(p.created_at || new Date().toISOString()),
        updatedAt: String(p.updated_at || p.created_at || new Date().toISOString()),
        latestIpAddress: ipMap.get(uid) || '',
        postalCodes: Array.from(postalMap.get(uid) || []).join(', '),
        primaryAddress: primaryAddrMap.get(uid) || '',
        ordersCount: ordersCountMap.get(uid) || 0,
        totalSpent: spentMap.get(uid) || 0,
        totalOrderValue: orderValMap.get(uid) || 0,
        addressesCount: addrCountMap.get(uid) || 0,
        wishlistCount: wishMap.get(uid) || 0,
        cartCount: cartMap.get(uid) || 0,
        measurementsCount: 0,
        customizationsCount: 0,
        customDesignsCount: 0,
        tailorBookingsCount: 0,
        preRequestsCount: 0,
        reviewsCount: reviewsMap.get(uid) || 0,
        returnsCount: returnsMap.get(uid) || 0,
        supportTicketsCount: ticketsMap.get(uid) || 0,
        attachmentsCount: 0,
      };
    });

  const q = String(options?.search || '').trim().toLowerCase();
  if (q) {
    customers = customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.postalCodes.toLowerCase().includes(q)
    );
  }
  if (options?.filter === 'with_orders') {
    customers = customers.filter((c) => c.ordersCount > 0);
  } else if (options?.filter === 'no_orders') {
    customers = customers.filter((c) => c.ordersCount === 0);
  } else if (options?.filter === 'with_returns') {
    customers = customers.filter((c) => c.returnsCount > 0);
  }

  return { customers, guestSupportTicketsCount };
}

export async function fetchAdminCustomerDossierFromSupabase(numericId: number) {
  const client = requireClient();
  let uid = profileUuidByNumericId.get(numericId);
  if (!uid) {
    const { data: allProfiles } = await client.from('profiles').select('id');
    for (const p of allProfiles || []) {
      const id = rememberProfileUuid(String(p.id));
      if (id === numericId) {
        uid = String(p.id);
        break;
      }
    }
  }
  if (!uid) {
    throw new Error('Customer profile not found.');
  }

  const [profRes, custRes, addrRes, ordRes, revRes, retRes, tkRes] = await Promise.all([
    client.from('profiles').select('*').eq('id', uid).maybeSingle(),
    client.from('customers').select('*').eq('user_id', uid).maybeSingle(),
    client.from('addresses').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
    client.from('orders').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
    client.from('product_reviews').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
    client.from('return_requests').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
    client
      .from('customer_support_tickets')
      .select('*')
      .eq('user_id', uid)
      .order('created_at', { ascending: false }),
  ]);

  if (profRes.error || !profRes.data) {
    throw new Error(formatSupabaseErr(profRes.error, 'Customer profile could not be loaded.'));
  }

  const p = profRes.data;
  const ext = custRes.data;
  const orderIds = (ordRes.data || []).map((o) => Number(o.id));
  const { data: itemsData } = orderIds.length
    ? await client.from('order_items').select('*').in('order_id', orderIds)
    : { data: [] };

  const itemsByOrder = new Map<number, Array<Record<string, unknown>>>();
  for (const it of itemsData || []) {
    const oid = Number(it.order_id);
    const list = itemsByOrder.get(oid) || [];
    list.push(it as Record<string, unknown>);
    itemsByOrder.set(oid, list);
  }

  return {
    customer: {
      id: numericId,
      email: String(p.email || ''),
      name: String(p.name || ext?.full_name || ''),
      phone: String(p.phone || ext?.phone || ''),
      whatsappNumber: String(ext?.whatsapp_number || p.phone || ''),
      defaultCity: String(ext?.default_city || ''),
      notes: String(ext?.notes || ''),
      isActive: p.is_active !== false,
      emailVerified: Boolean(p.email_verified),
      lastLoginAt: p.last_login_at ? String(p.last_login_at) : null,
      trackedLoginCount: typeof p.total_login_count === 'number' ? p.total_login_count : null,
      activeSessionsCount: 0,
      createdAt: String(p.created_at || new Date().toISOString()),
      updatedAt: String(p.updated_at || p.created_at || new Date().toISOString()),
    },
    loginHistory: [],
    addresses: (addrRes.data || []).map((a) => ({
      id: Number(a.id),
      label: String(a.label || 'Home'),
      fullName: String(a.full_name || ''),
      phone: String(a.phone || ''),
      line1: String(a.line1 || ''),
      line2: String(a.line2 || ''),
      city: String(a.city || ''),
      state: String(a.state || ''),
      postalCode: String(a.postal_code || ''),
      country: String(a.country || 'India'),
      isDefault: Boolean(a.is_default),
    })),
    ipAddresses: (ordRes.data || [])
      .filter((o) => Boolean(o.customer_ip_address))
      .map((o) => ({
        ipAddress: String(o.customer_ip_address),
        source: 'Order',
        orderNumber: String(o.order_number || ''),
        recordedAt: String(o.created_at || ''),
      })),
    orders: (ordRes.data || []).map((o) => ({
      id: Number(o.id),
      orderNumber: String(o.order_number || ''),
      orderStatus: String(o.order_status || ''),
      paymentMethod: String(o.payment_method || ''),
      paymentStatus: String(o.payment_status || ''),
      totalAmount: Number(o.total_amount) || 0,
      amountPaid: Number(o.amount_paid) || 0,
      remainingBalance: Number(o.remaining_balance) || 0,
      deliveryMode: String(o.delivery_mode || 'standard'),
      deliveryAddress: (o.delivery_address_json || {}) as Record<string, unknown>,
      deliveryIpAddress: String(o.delivery_ip_address || ''),
      customerIpAddress: String(o.customer_ip_address || ''),
      deliveredAt: o.delivered_at ? String(o.delivered_at) : null,
      createdAt: String(o.created_at || ''),
      items: itemsByOrder.get(Number(o.id)) || [],
    })),
    cart: [],
    wishlist: [],
    measurements: [],
    customizations: [],
    customDesignRequests: [],
    tailorDesignBookings: [],
    preRequests: [],
    reviews: (revRes.data || []).map((r) => ({
      id: Number(r.id),
      productName: `Product #${r.product_id}`,
      orderNumber: String(r.order_id || ''),
      rating: Number(r.rating) || 0,
      title: String(r.title || ''),
      comment: String(r.comment || ''),
      photos: Array.isArray(r.photo_urls_json) ? r.photo_urls_json.map(String) : [],
      moderationStatus: String(r.moderation_status || 'pending'),
      createdAt: String(r.created_at || ''),
    })),
    returns: (retRes.data || []).map((r) => ({
      id: Number(r.id),
      returnNumber: String(r.return_number || ''),
      orderNumber: String(r.order_id || ''),
      requestType: String(r.request_type || 'return'),
      reasonLabel: String(r.reason_label || ''),
      customerExplanation: String(r.customer_explanation || ''),
      customerComment: String(r.customer_comment || ''),
      status: String(r.status || ''),
      rejectionReason: String(r.rejection_reason || ''),
      createdAt: String(r.created_at || ''),
      images: [],
    })),
    supportTickets: (tkRes.data || []).map((t) => ({
      id: Number(t.id),
      ticketNumber: String(t.ticket_number || ''),
      orderNumber: String(t.order_number || ''),
      category: String(t.category || 'query'),
      subject: String(t.subject || ''),
      message: String(t.message || ''),
      status: String(t.status || 'Open'),
      staffReply: String(t.staff_reply || ''),
      createdAt: String(t.created_at || ''),
    })),
    attachments: [],
  };
}

export async function updateAdminCustomerNotesInSupabase(numericId: number, notes: string): Promise<void> {
  await assertAdminSession();
  const uid = profileUuidByNumericId.get(numericId);
  if (!uid) {
    throw new Error('Customer profile reference not found. Reload customers and try again.');
  }
  const client = requireClient();
  const { error } = await client
    .from('customers')
    .upsert({ user_id: uid, notes, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) {
    throw new Error(formatSupabaseErr(error, 'Unable to save customer notes.'));
  }
}

// =============================================================================
// 6. REVIEWS MODERATION
// =============================================================================
export async function fetchAdminReviewsFromSupabase(): Promise<ProductReviewRecord[]> {
  const client = requireClient();
  const [revRes, prodRes, profRes, ordRes] = await Promise.all([
    client.from('product_reviews').select('*').order('created_at', { ascending: false }),
    client.from('products').select('id, name, slug'),
    client.from('profiles').select('id, name, email'),
    client.from('orders').select('id, order_number'),
  ]);
  if (revRes.error) {
    throw new Error(formatSupabaseErr(revRes.error, 'Unable to load product reviews from Supabase.'));
  }
  const prodMap = new Map<number, { name: string; slug: string }>();
  for (const p of prodRes.data || []) {
    prodMap.set(Number(p.id), { name: String(p.name || ''), slug: String(p.slug || '') });
  }
  const profMap = new Map<string, { name: string; email: string }>();
  for (const p of profRes.data || []) {
    profMap.set(String(p.id), { name: String(p.name || ''), email: String(p.email || '') });
  }
  const ordMap = new Map<number, string>();
  for (const o of ordRes.data || []) {
    ordMap.set(Number(o.id), String(o.order_number || ''));
  }

  return (revRes.data || []).map((r) => {
    const prod = prodMap.get(Number(r.product_id));
    const prof = profMap.get(String(r.user_id));
    return {
      id: Number(r.id),
      productId: Number(r.product_id),
      productName: prod?.name || `Product #${r.product_id}`,
      productSlug: prod?.slug || '',
      userId: rememberProfileUuid(String(r.user_id || '')),
      customerName: prof?.name || 'Customer',
      customerEmail: prof?.email || '',
      orderId: Number(r.order_id),
      orderNumber: ordMap.get(Number(r.order_id)) || String(r.order_id || ''),
      orderItemId: Number(r.order_item_id),
      rating: Number(r.rating) || 0,
      title: String(r.title || ''),
      comment: String(r.comment || ''),
      photoUrls: Array.isArray(r.photo_urls_json) ? r.photo_urls_json.map(String) : [],
      verifiedPurchase: Boolean(r.verified_purchase),
      moderationStatus: (String(r.moderation_status || 'pending') as ProductReviewRecord['moderationStatus']),
      adminNote: String(r.admin_note || ''),
      moderatedBy: '',
      moderatedAt: r.updated_at ? String(r.updated_at) : null,
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || r.created_at || ''),
    };
  });
}

export async function moderateAdminReviewInSupabase(
  reviewId: number,
  payload: { moderationStatus: 'approved' | 'pending' | 'hidden' | 'rejected'; adminNote?: string }
): Promise<void> {
  await assertAdminSession();
  const client = requireClient();
  const { error } = await client
    .from('product_reviews')
    .update({
      moderation_status: payload.moderationStatus,
      admin_note: payload.adminNote ?? '',
      updated_at: new Date().toISOString(),
    })
    .eq('id', reviewId);
  if (error) {
    throw new Error(formatSupabaseErr(error, 'Unable to update review moderation status.'));
  }
}

export async function deleteAdminReviewFromSupabase(reviewId: number): Promise<void> {
  await assertAdminSession();
  const client = requireClient();
  const { error } = await client.from('product_reviews').delete().eq('id', reviewId);
  if (error) {
    throw new Error(formatSupabaseErr(error, 'Unable to delete review.'));
  }
}

// =============================================================================
// 7. RETURN REQUESTS MANAGEMENT
// =============================================================================
export async function fetchAdminReturnsFromSupabase(options?: {
  filter?: string;
  q?: string;
}): Promise<{ summary: AdminReturnsSummary; requests: ReturnRequestDetail[] }> {
  const client = requireClient();
  const [retRes, ordRes] = await Promise.all([
    client.from('return_requests').select('*').order('created_at', { ascending: false }),
    client
      .from('orders')
      .select('id, order_number, customer_name, customer_email, customer_phone, total_amount, amount_paid, payment_status, order_status, created_at, delivered_at, delivery_address_json'),
  ]);
  if (retRes.error) {
    throw new Error(formatSupabaseErr(retRes.error, 'Unable to load return requests from Supabase.'));
  }
  const ordMap = new Map<number, Record<string, unknown>>();
  for (const o of ordRes.data || []) {
    ordMap.set(Number(o.id), o as Record<string, unknown>);
  }

  let requests: ReturnRequestDetail[] = (retRes.data || []).map((r) => {
    const ord = ordMap.get(Number(r.order_id));
    return {
      id: Number(r.id),
      returnNumber: String(r.return_number || ''),
      orderId: Number(r.order_id),
      orderNumber: String(ord?.order_number || r.order_id || ''),
      userId: rememberProfileUuid(String(r.user_id || '')),
      requestType: (String(r.request_type || 'return') as ReturnRequestType),
      reasonCode: (String(r.reason_code || 'other') as ReturnReasonCode),
      reasonLabel: String(r.reason_label || ''),
      customerExplanation: String(r.customer_explanation || ''),
      isStatutoryException: false,
      isCustomStitching: false,
      deliveredAtSnapshot: String(r.delivered_at_snapshot || ''),
      returnDeadlineAt: String(r.return_deadline_at || ''),
      pickupDeadlineAt: null,
      pickupConfirmedAt: null,
      refundDeadlineAt: null,
      assignedStaffId: null,
      assignedStaffCode: '',
      assignedStaffName: '',
      refundRejectionReason: '',
      status: String(r.status || 'Return Requested') as ReturnLifecycleStatus,
      customerComment: String(r.customer_comment || ''),
      adminNotes: String(r.admin_notes || ''),
      rejectionReason: String(r.rejection_reason || ''),
      inspectionStatus: 'pending',
      inspectionNotes: '',
      refundApproved: r.status === 'Refunded' || r.status === 'Refund Completed',
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || r.created_at || ''),
      customer: ord
        ? {
            name: String(ord.customer_name || ''),
            email: String(ord.customer_email || ''),
            phone: String(ord.customer_phone || ''),
            deliveryAddress: (ord.delivery_address_json || {}) as Record<string, unknown>,
          }
        : undefined,
      orderSummary: ord
        ? {
            orderDate: String(ord.created_at || ''),
            deliveredAt: ord.delivered_at ? String(ord.delivered_at) : null,
            totalAmount: Number(ord.total_amount) || 0,
            amountPaid: Number(ord.amount_paid) || 0,
            paymentStatus: String(ord.payment_status || ''),
            orderStatus: String(ord.order_status || ''),
          }
        : undefined,
      items: [],
      images: [],
      history: [],
      pickup: null,
      refund: null,
      refundCalculation: null,
      exchange: null,
    };
  });

  const summary: AdminReturnsSummary = {
    totalRequests: requests.length,
    pendingRequests: requests.filter((r) => /requested|pending/i.test(r.status)).length,
    approvedReturns: requests.filter((r) => /approved/i.test(r.status)).length,
    pickupPending: requests.filter((r) => /pickup/i.test(r.status)).length,
    dressesCollected: requests.filter((r) => /collected|received/i.test(r.status)).length,
    inspectionPending: requests.filter((r) => /inspection/i.test(r.status)).length,
    refundsPending: requests.filter((r) => /refund processing/i.test(r.status)).length,
    completedReturns: requests.filter((r) => /refunded|completed|exchange delivered/i.test(r.status)).length,
    rejectedRequests: requests.filter((r) => /rejected/i.test(r.status)).length,
    refundsRejected: 0,
    exchangeRequests: requests.filter((r) => r.requestType === 'exchange').length,
  };

  const filterKey = options?.filter || 'all';
  if (filterKey !== 'all') {
    requests = requests.filter((r) => {
      switch (filterKey) {
        case 'pending':
          return /requested|pending|under review/i.test(r.status);
        case 'approved':
          return /approved/i.test(r.status);
        case 'pickup_pending':
          return /pickup/i.test(r.status);
        case 'collected':
          return /collected|received/i.test(r.status);
        case 'inspection_pending':
          return /inspection/i.test(r.status);
        case 'refund_processing':
          return /refund processing/i.test(r.status);
        case 'completed':
          return /refunded|completed|exchange delivered/i.test(r.status);
        case 'rejected':
          return /rejected/i.test(r.status);
        default:
          return true;
      }
    });
  }

  const q = String(options?.q || '').trim().toLowerCase();
  if (q) {
    requests = requests.filter(
      (r) =>
        r.returnNumber.toLowerCase().includes(q) ||
        r.orderNumber.toLowerCase().includes(q) ||
        String(r.customer?.name || '').toLowerCase().includes(q) ||
        r.reasonLabel.toLowerCase().includes(q)
    );
  }

  return { summary, requests };
}

export async function updateAdminReturnInSupabase(
  returnId: number,
  updates: { status?: string; adminNotes?: string; rejectionReason?: string }
): Promise<void> {
  await assertAdminSession();
  const client = requireClient();
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (updates.status !== undefined) patch.status = updates.status;
  if (updates.adminNotes !== undefined) patch.admin_notes = updates.adminNotes;
  if (updates.rejectionReason !== undefined) patch.rejection_reason = updates.rejectionReason;
  const { error } = await client.from('return_requests').update(patch).eq('id', returnId);
  if (error) {
    throw new Error(formatSupabaseErr(error, 'Unable to update return request.'));
  }
}

// =============================================================================
// 8. SUPPORT TICKETS MANAGEMENT
// =============================================================================
export async function fetchAdminSupportTicketsFromSupabase(options?: {
  status?: string;
  category?: string;
  q?: string;
}): Promise<SupportTicketRecord[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('customer_support_tickets')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) {
    throw new Error(formatSupabaseErr(error, 'Unable to load support tickets from Supabase.'));
  }

  let tickets: SupportTicketRecord[] = (data || []).map((t) => ({
    id: Number(t.id),
    ticketNumber: String(t.ticket_number || ''),
    userId: t.user_id ? rememberProfileUuid(String(t.user_id)) : null,
    customerName: String(t.customer_name || ''),
    customerEmail: String(t.customer_email || ''),
    customerPhone: String(t.customer_phone || ''),
    orderId: t.order_id ? Number(t.order_id) : null,
    orderNumber: String(t.order_number || ''),
    returnRequestId: null,
    category: String(t.category || 'query') as SupportTicketCategory,
    subject: String(t.subject || ''),
    message: String(t.message || ''),
    status: String(t.status || 'Open') as SupportTicketStatus,
    staffReply: String(t.staff_reply || ''),
    escalatedToAdmin: Boolean(t.escalated_to_admin),
    escalationReason: '',
    handledByStaffId: null,
    handledByName: '',
    resolvedAt: t.resolved_at ? String(t.resolved_at) : null,
    createdAt: String(t.created_at || ''),
    updatedAt: String(t.updated_at || t.created_at || ''),
  }));

  if (options?.status) {
    tickets = tickets.filter((t) => t.status === options.status);
  }
  if (options?.category) {
    tickets = tickets.filter((t) => t.category === options.category);
  }
  const q = String(options?.q || '').trim().toLowerCase();
  if (q) {
    tickets = tickets.filter(
      (t) =>
        t.ticketNumber.toLowerCase().includes(q) ||
        t.orderNumber.toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q)
    );
  }
  return tickets;
}

export async function updateAdminSupportTicketInSupabase(
  ticketId: number,
  updates: { status?: SupportTicketStatus; staffReply?: string; escalateToAdmin?: boolean }
): Promise<SupportTicketRecord> {
  await assertAdminSession();
  const client = requireClient();
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    updated_at: nowIso,
  };
  if (updates.status) {
    patch.status = updates.status;
    if (updates.status === 'Resolved' || updates.status === 'Closed') {
      patch.resolved_at = nowIso;
    }
  }
  if (updates.staffReply !== undefined) {
    patch.staff_reply = updates.staffReply;
  }
  if (updates.escalateToAdmin !== undefined) {
    patch.escalated_to_admin = updates.escalateToAdmin;
    if (updates.escalateToAdmin) patch.status = 'Escalated to Admin';
  }
  const { data, error } = await client
    .from('customer_support_tickets')
    .update(patch)
    .eq('id', ticketId)
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(formatSupabaseErr(error, 'Unable to update support ticket.'));
  }
  return {
    id: Number(data.id),
    ticketNumber: String(data.ticket_number || ''),
    userId: data.user_id ? rememberProfileUuid(String(data.user_id)) : null,
    customerName: String(data.customer_name || ''),
    customerEmail: String(data.customer_email || ''),
    customerPhone: String(data.customer_phone || ''),
    orderId: data.order_id ? Number(data.order_id) : null,
    orderNumber: String(data.order_number || ''),
    returnRequestId: null,
    category: String(data.category || 'query') as SupportTicketCategory,
    subject: String(data.subject || ''),
    message: String(data.message || ''),
    status: String(data.status || 'Open') as SupportTicketStatus,
    staffReply: String(data.staff_reply || ''),
    escalatedToAdmin: Boolean(data.escalated_to_admin),
    escalationReason: '',
    handledByStaffId: null,
    handledByName: '',
    resolvedAt: data.resolved_at ? String(data.resolved_at) : null,
    createdAt: String(data.created_at || ''),
    updatedAt: String(data.updated_at || data.created_at || ''),
  };
}

// =============================================================================
// 9. ADMIN HOME CUSTOMER ANALYTICS OVERVIEW
// =============================================================================
export async function fetchAdminCustomerAnalyticsFromSupabase() {
  const client = requireClient();
  const [profRes, ordersRes] = await Promise.all([
    client
      .from('profiles')
      .select('id, name, email, phone, role, is_active, created_at, last_login_at')
      .order('created_at', { ascending: false }),
    client
      .from('orders')
      .select('id, order_number, user_id, customer_name, customer_email, total_amount, order_status, created_at')
      .order('created_at', { ascending: false }),
  ]);

  if (profRes.error) {
    throw new Error(formatSupabaseErr(profRes.error, 'Unable to load customer analytics from Supabase.'));
  }
  if (ordersRes.error) {
    throw new Error(formatSupabaseErr(ordersRes.error, 'Unable to load orders for analytics from Supabase.'));
  }

  const customerRows = (profRes.data || []).filter((p) => p.role !== 'admin');
  const orders = ordersRes.data || [];

  const now = Date.now();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfTodayMs = startOfToday.getTime();
  const startOfMonthMs = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 1).getTime();
  const last7Ms = now - 7 * 86400000;
  const last30Ms = now - 30 * 86400000;

  const uniqueOrderCustomers = new Set<string>();
  for (const o of orders) {
    if (o.user_id) uniqueOrderCustomers.add(String(o.user_id));
  }

  const recentlyRegisteredMembers = customerRows.slice(0, 6).map((p) => ({
    id: rememberProfileUuid(String(p.id)),
    name: String(p.name || 'Customer'),
    email: String(p.email || ''),
    phone: String(p.phone || ''),
    isActive: p.is_active !== false,
    createdAt: String(p.created_at || ''),
    lastLoginAt: p.last_login_at ? String(p.last_login_at) : null,
  }));

  const recentlyLoggedInMembers = customerRows
    .filter((p) => Boolean(p.last_login_at))
    .sort((a, b) => Date.parse(String(b.last_login_at)) - Date.parse(String(a.last_login_at)))
    .slice(0, 6)
    .map((p) => ({
      id: rememberProfileUuid(String(p.id)),
      name: String(p.name || 'Customer'),
      email: String(p.email || ''),
      phone: String(p.phone || ''),
      isActive: p.is_active !== false,
      createdAt: String(p.created_at || ''),
      lastLoginAt: p.last_login_at ? String(p.last_login_at) : null,
    }));

  const latestCustomerActivity = [
    ...customerRows.slice(0, 5).map((p) => ({
      id: `reg-${String(p.id)}`,
      type: 'registration' as const,
      customerName: String(p.name || 'Customer'),
      customerEmail: String(p.email || ''),
      summary: 'New customer account registered',
      detail: String(p.phone || 'Email signup'),
      createdAt: String(p.created_at || ''),
    })),
    ...orders.slice(0, 5).map((o) => ({
      id: `ord-${String(o.id)}`,
      type: 'order' as const,
      customerName: String(o.customer_name || 'Customer'),
      customerEmail: String(o.customer_email || ''),
      summary: `Order #${String(o.order_number || o.id)} placed`,
      detail: `${String(o.order_status || 'Order Received')} · ₹${Number(o.total_amount || 0).toLocaleString('en-IN')}`,
      createdAt: String(o.created_at || ''),
    })),
  ]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 8);

  return {
    dataSource: 'supabase' as const,
    supabaseNotice: null,
    totalRegisteredCustomers: customerRows.length,
    customersLoggedInAtLeastOnce: customerRows.filter((p) => Boolean(p.last_login_at)).length,
    customersLoggedInToday: customerRows.filter(
      (p) => p.last_login_at && Date.parse(String(p.last_login_at)) >= startOfTodayMs
    ).length,
    customersLoggedInLast7Days: customerRows.filter(
      (p) => p.last_login_at && Date.parse(String(p.last_login_at)) >= last7Ms
    ).length,
    customersLoggedInLast30Days: customerRows.filter(
      (p) => p.last_login_at && Date.parse(String(p.last_login_at)) >= last30Ms
    ).length,
    currentlyActiveUsers: null,
    currentlyActiveSessions: null,
    activeSessionsNote: 'Live session count is managed inside Supabase Auth.',
    newAccountsToday: customerRows.filter(
      (p) => p.created_at && Date.parse(String(p.created_at)) >= startOfTodayMs
    ).length,
    newAccountsThisMonth: customerRows.filter(
      (p) => p.created_at && Date.parse(String(p.created_at)) >= startOfMonthMs
    ).length,
    trackingStartedAt: null,
    totalTrackedLoginEvents: 0,
    totalTrackedFailedAttempts: 0,
    computedAt: new Date().toISOString(),
    totalOrdersPlaced: orders.length,
    uniqueCustomersWithOrders: uniqueOrderCustomers.size,
    recentlyRegisteredMembers,
    recentlyLoggedInMembers,
    latestCustomerActivity,
  };
}

// =============================================================================
// 10. CUSTOMER CARE / SUPPORT CENTER SETTINGS (app_settings)
// =============================================================================
export async function fetchSupportSettingsFromSupabase(): Promise<
  SupportCenterSettings & { exists: boolean }
> {
  const client = requireClient();
  const { data, error } = await client
    .from('app_settings')
    .select('key, value_json, updated_at')
    .eq('key', SUPPORT_SETTINGS_KEY)
    .maybeSingle();

  if (error) {
    throw new Error(formatSupabaseErr(error, 'Unable to load customer care settings.'));
  }

  if (!data) {
    return {
      ...normalizeSupportCenterSettings({ value: null, updatedAt: null }),
      exists: false,
    };
  }

  return {
    ...normalizeSupportCenterSettings({
      value: (data.value_json && typeof data.value_json === 'object'
        ? data.value_json
        : {}) as Record<string, unknown>,
      updatedAt: data.updated_at ? String(data.updated_at) : null,
    }),
    exists: true,
  };
}

export async function saveSupportSettingsToSupabase(settings: {
  supportPhone: string;
  supportEmail: string;
}): Promise<SupportCenterSettings> {
  const admin = await assertAdminSession();
  const client = requireClient();
  const trimmedPhone = settings.supportPhone.trim();
  const trimmedEmail = settings.supportEmail.trim();

  // Preserve any existing optional fields (e.g. supportHours, supportNote) on support_settings
  const { data: existingRow, error: readErr } = await client
    .from('app_settings')
    .select('value_json')
    .eq('key', SUPPORT_SETTINGS_KEY)
    .maybeSingle();

  if (readErr) {
    throw new Error(formatSupabaseErr(readErr, 'Unable to verify existing customer care settings.'));
  }

  const existingValue =
    existingRow?.value_json && typeof existingRow.value_json === 'object'
      ? (existingRow.value_json as Record<string, unknown>)
      : {};

  const nextValue: Record<string, unknown> = {
    ...existingValue,
    supportPhone: trimmedPhone,
    supportEmail: trimmedEmail,
    supportEnabled: Boolean(trimmedPhone || trimmedEmail),
  };

  const nowIso = new Date().toISOString();
  const { data: savedRow, error } = await client
    .from('app_settings')
    .upsert(
      {
        key: SUPPORT_SETTINGS_KEY,
        value_json: nextValue,
        updated_at: nowIso,
        updated_by: admin.userId,
      },
      { onConflict: 'key' }
    )
    .select('key, value_json, updated_at')
    .single();

  if (error || !savedRow || savedRow.key !== SUPPORT_SETTINGS_KEY) {
    throw new Error(
      formatSupabaseErr(
        error,
        'Supabase did not confirm saving Customer Care Settings. Check admin permissions and RLS policies.'
      )
    );
  }

  return normalizeSupportCenterSettings({
    value: (savedRow.value_json && typeof savedRow.value_json === 'object'
      ? savedRow.value_json
      : {}) as Record<string, unknown>,
    updatedAt: savedRow.updated_at ? String(savedRow.updated_at) : nowIso,
  });
}

// =============================================================================
// 11. CUSTOM STITCHING REQUESTS (tailor_design_bookings)
// =============================================================================
function mapStitchBookingRow(r: Record<string, unknown>) {
  return {
    id: Number(r.id),
    bookingNumber: String(r.booking_number || `SB-${r.id}`),
    tailorDesignId: r.tailor_design_id != null ? Number(r.tailor_design_id) : null,
    designTitle: String(r.design_title_snapshot || ''),
    tailorName: String(r.tailor_name_snapshot || 'ZENZE Atelier'),
    userId: r.user_id ? rememberProfileUuid(String(r.user_id)) : 0,
    customerName: String(r.customer_name || ''),
    customerEmail: String(r.customer_email || ''),
    customerPhone: String(r.customer_phone || ''),
    selectedSize: String(r.selected_size || ''),
    colorPreference: String(r.color_preference || ''),
    fabricPreference: String(r.fabric_preference || ''),
    measurements:
      r.measurements_json && typeof r.measurements_json === 'object'
        ? (r.measurements_json as Record<string, string>)
        : {},
    deliveryAddress:
      r.delivery_address_json && typeof r.delivery_address_json === 'object'
        ? (r.delivery_address_json as Record<string, string>)
        : {},
    specialInstructions: String(r.special_instructions || ''),
    requiredDate: String(r.required_date || ''),
    totalPrice: Number(r.total_price || 0),
    agreedPrice: r.agreed_price != null ? Number(r.agreed_price) : null,
    estimatedDeliveryDays: 10,
    status: String(r.status || 'New Request'),
    internalNotes: String(r.admin_notes || ''),
    convertedOrderId: null,
    convertedOrderNumber: '',
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || r.created_at || ''),
  };
}

export async function fetchAdminStitchRequestsFromSupabase() {
  const client = requireClient();
  const { data, error } = await client
    .from('tailor_design_bookings')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) {
    throw new Error(formatSupabaseErr(error, 'Unable to load stitching requests from Supabase.'));
  }
  return (data || []).map((row) => mapStitchBookingRow(row as Record<string, unknown>));
}

export async function updateAdminStitchRequestInSupabase(
  id: number,
  updates: {
    status?: string;
    agreedPrice?: number | null;
    tailorDesignId?: number | null;
    colorPreference?: string;
    fabricPreference?: string;
    requiredDate?: string;
    specialInstructions?: string;
    internalNotes?: string;
    measurements?: Record<string, unknown>;
    deliveryAddress?: Record<string, unknown>;
  }
) {
  await assertAdminSession();
  const client = requireClient();
  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (updates.status !== undefined) patch.status = updates.status;
  if (updates.agreedPrice !== undefined) patch.agreed_price = updates.agreedPrice;
  if (updates.tailorDesignId !== undefined) patch.tailor_design_id = updates.tailorDesignId;
  if (updates.colorPreference !== undefined) patch.color_preference = updates.colorPreference;
  if (updates.fabricPreference !== undefined) patch.fabric_preference = updates.fabricPreference;
  if (updates.requiredDate !== undefined) patch.required_date = updates.requiredDate;
  if (updates.specialInstructions !== undefined) patch.special_instructions = updates.specialInstructions;
  if (updates.internalNotes !== undefined) patch.admin_notes = updates.internalNotes;
  if (updates.measurements !== undefined) patch.measurements_json = updates.measurements;
  if (updates.deliveryAddress !== undefined) patch.delivery_address_json = updates.deliveryAddress;

  const { data, error } = await client
    .from('tailor_design_bookings')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(formatSupabaseErr(error, 'Unable to update stitching request.'));
  }
  return mapStitchBookingRow(data as Record<string, unknown>);
}

// =============================================================================
// 12. LANDING PAGE ADVERTISEMENTS (landing_advertisements + product-media bucket)
// =============================================================================
function formatAdsSupabaseError(
  error: { code?: string; message?: string } | null | undefined,
  fallback: string
): string {
  if (!error) return fallback;
  const code = String(error.code || '').trim();
  const msg = String(error.message || '').trim();
  if (
    code === 'PGRST205' ||
    code === '42P01' ||
    /landing_advertisements/i.test(msg) && /not find|does not exist|schema cache/i.test(msg)
  ) {
    return 'The "landing_advertisements" table does not exist in Supabase yet. Run docs/supabase_advertisements_migration.sql in your Supabase SQL Editor, then click Refresh.';
  }
  return formatSupabaseErr(error, fallback);
}

function mapLandingAdRow(r: Record<string, unknown>): LandingAdvertisementRecord {
  return {
    id: Number(r.id),
    imageUrl: String(r.image_url || '').trim(),
    title: String(r.title || ''),
    isActive: Boolean(r.is_active),
    displayOrder: Number(r.display_order || 0),
    createdAt: String(r.created_at || new Date().toISOString()),
    updatedAt: String(r.updated_at || r.created_at || new Date().toISOString()),
  };
}

function extractAdvertisementStoragePath(imageUrl: string): string | null {
  const bucket = getSupabasePublicConfig().buckets.products || 'product-media';
  const marker = `/storage/v1/object/public/${bucket}/`;
  const idx = imageUrl.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = imageUrl.slice(idx + marker.length).split('?')[0];
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    decoded = rawPath;
  }
  // Safety guard: only ever clean up files under the advertisement/ folder
  if (!decoded.startsWith('advertisement/') || decoded.includes('..')) {
    return null;
  }
  return decoded;
}

async function removeAdvertisementMediaIfUnused(imageUrl: string): Promise<void> {
  const storagePath = extractAdvertisementStoragePath(imageUrl);
  if (!storagePath) return;
  try {
    const client = requireClient();
    const { count, error: countErr } = await client
      .from('landing_advertisements')
      .select('id', { count: 'exact', head: true })
      .eq('image_url', imageUrl);
    if (countErr || (count ?? 0) > 0) return;
    const bucket = getSupabasePublicConfig().buckets.products || 'product-media';
    await client.storage.from(bucket).remove([storagePath]);
  } catch {
    // Non-fatal cleanup error; database row operation already succeeded.
  }
}

export async function fetchAdminAdvertisementsFromSupabase(): Promise<LandingAdvertisementRecord[]> {
  await assertAdminSession();
  const client = requireClient();
  const { data, error } = await client
    .from('landing_advertisements')
    .select('id, image_url, title, is_active, display_order, created_at, updated_at')
    .order('display_order', { ascending: true })
    .order('id', { ascending: true });

  if (error) {
    throw new Error(formatAdsSupabaseError(error, 'Unable to load advertisements from Supabase.'));
  }
  return (data || []).map((row) => mapLandingAdRow(row as Record<string, unknown>));
}

export async function createAdvertisementInSupabase(payload: {
  imageUrl: string;
  title?: string;
  isActive?: boolean;
}): Promise<{
  advertisement: LandingAdvertisementRecord;
  advertisements: LandingAdvertisementRecord[];
}> {
  const admin = await assertAdminSession();
  const client = requireClient();
  const cleanUrl = String(payload.imageUrl || '').trim();
  if (!cleanUrl) {
    throw new Error('Advertisement media URL is required.');
  }

  const { data: maxRow, error: maxErr } = await client
    .from('landing_advertisements')
    .select('display_order')
    .order('display_order', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (maxErr) {
    throw new Error(formatAdsSupabaseError(maxErr, 'Unable to prepare advertisement display order.'));
  }

  const nextOrder =
    maxRow && typeof maxRow.display_order === 'number' ? maxRow.display_order + 1 : 0;

  const { data: created, error } = await client
    .from('landing_advertisements')
    .insert({
      image_url: cleanUrl,
      title: String(payload.title || '').trim(),
      is_active: Boolean(payload.isActive),
      display_order: nextOrder,
      created_by: admin.userId,
    })
    .select('id, image_url, title, is_active, display_order, created_at, updated_at')
    .single();

  if (error || !created) {
    throw new Error(formatAdsSupabaseError(error, 'Unable to save advertisement in Supabase.'));
  }

  const advertisements = await fetchAdminAdvertisementsFromSupabase();
  return {
    advertisement: mapLandingAdRow(created as Record<string, unknown>),
    advertisements,
  };
}

export async function updateAdvertisementInSupabase(
  id: number,
  updates: {
    imageUrl?: string;
    title?: string;
    isActive?: boolean;
    displayOrder?: number;
  }
): Promise<LandingAdvertisementRecord[]> {
  await assertAdminSession();
  const client = requireClient();

  let previousImageUrl = '';
  if (updates.imageUrl !== undefined) {
    const { data: existing, error: readErr } = await client
      .from('landing_advertisements')
      .select('image_url')
      .eq('id', id)
      .maybeSingle();
    if (readErr) {
      throw new Error(formatAdsSupabaseError(readErr, 'Unable to read existing advertisement.'));
    }
    previousImageUrl = String(existing?.image_url || '');
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (updates.imageUrl !== undefined) {
    const cleanUrl = updates.imageUrl.trim();
    if (!cleanUrl) throw new Error('Advertisement media URL cannot be empty.');
    patch.image_url = cleanUrl;
  }
  if (updates.title !== undefined) {
    patch.title = updates.title.trim();
  }
  if (updates.isActive !== undefined) {
    patch.is_active = Boolean(updates.isActive);
  }
  if (updates.displayOrder !== undefined && Number.isInteger(updates.displayOrder)) {
    patch.display_order = updates.displayOrder;
  }

  const { data: updatedRow, error } = await client
    .from('landing_advertisements')
    .update(patch)
    .eq('id', id)
    .select('id')
    .single();

  if (error || !updatedRow) {
    throw new Error(formatAdsSupabaseError(error, 'Unable to update advertisement in Supabase.'));
  }

  if (
    previousImageUrl &&
    updates.imageUrl !== undefined &&
    previousImageUrl !== updates.imageUrl.trim()
  ) {
    await removeAdvertisementMediaIfUnused(previousImageUrl);
  }

  return fetchAdminAdvertisementsFromSupabase();
}

export async function reorderAdvertisementsInSupabase(
  orderedIds: number[]
): Promise<LandingAdvertisementRecord[]> {
  await assertAdminSession();
  const client = requireClient();
  const nowIso = new Date().toISOString();

  for (let i = 0; i < orderedIds.length; i += 1) {
    const adId = orderedIds[i];
    const { error } = await client
      .from('landing_advertisements')
      .update({ display_order: i, updated_at: nowIso })
      .eq('id', adId);
    if (error) {
      throw new Error(formatAdsSupabaseError(error, 'Unable to update advertisement order.'));
    }
  }

  return fetchAdminAdvertisementsFromSupabase();
}

export async function deleteAdvertisementFromSupabase(
  id: number
): Promise<LandingAdvertisementRecord[]> {
  await assertAdminSession();
  const client = requireClient();

  const { data: existing, error: readErr } = await client
    .from('landing_advertisements')
    .select('id, image_url')
    .eq('id', id)
    .maybeSingle();

  if (readErr) {
    throw new Error(formatAdsSupabaseError(readErr, 'Unable to find advertisement to delete.'));
  }
  if (!existing) {
    throw new Error('Advertisement not found.');
  }

  const { error: deleteErr } = await client
    .from('landing_advertisements')
    .delete()
    .eq('id', id);

  if (deleteErr) {
    throw new Error(formatAdsSupabaseError(deleteErr, 'Unable to delete advertisement from Supabase.'));
  }

  if (existing.image_url) {
    await removeAdvertisementMediaIfUnused(String(existing.image_url));
  }

  // Re-index remaining display orders cleanly
  const remaining = await fetchAdminAdvertisementsFromSupabase();
  const needsReindex = remaining.some((ad, idx) => ad.displayOrder !== idx);
  if (needsReindex) {
    const nowIso = new Date().toISOString();
    await Promise.all(
      remaining.map((ad, idx) =>
        client
          .from('landing_advertisements')
          .update({ display_order: idx, updated_at: nowIso })
          .eq('id', ad.id)
      )
    );
    return fetchAdminAdvertisementsFromSupabase();
  }
  return remaining;
}

