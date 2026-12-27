import { db } from './db.ts';
import { getSupabaseServerClient, getSupabaseServerConfigInfo } from './supabaseClient.ts';

export interface SupabaseOrderSyncResult {
  synced: boolean;
  supabaseOrderId?: number;
  orderNumber?: string;
  itemsSynced?: number;
  reason?: string;
}

export interface SupabaseOrdersHealth {
  configured: boolean;
  keyMode: 'service_role' | 'publishable' | 'unconfigured';
  serviceRoleReady: boolean;
  reachable: boolean;
  projectRef: string;
  ordersTableExists: boolean;
  orderItemsTableExists: boolean;
  paymentsTableExists: boolean;
  extendedColumnsReady: boolean;
  missingColumns: string[];
  error?: string;
}

const VALID_PAYMENT_STATUSES = new Set([
  'pending',
  'advance_paid',
  'paid',
  'partially_refunded',
  'refunded',
  'failed',
]);

const VALID_DELIVERY_MODES = new Set(['standard', 'express']);
const VALID_PRODUCT_TYPES = new Set(['ready_to_ship', 'custom_stitching']);
const VALID_PAYMENT_ROW_STATUSES = new Set(['created', 'verified', 'failed']);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeTimestamp(raw: unknown): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  // SQLite datetime('now') produces "YYYY-MM-DD HH:MM:SS" in UTC
  const isoCandidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)
    ? `${s.replace(' ', 'T')}Z`
    : s;
  const parsed = Date.parse(isoCandidate);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    /could not find the ['"].+['"] column|column .+ does not exist/i.test(error.message || '')
  );
}

function getServiceRoleClient() {
  const info = getSupabaseServerConfigInfo();
  if (!info.configured) {
    return { client: null, reason: 'Supabase environment variables are not configured on the server.', info };
  }
  if (info.keyMode !== 'service_role') {
    return {
      client: null,
      reason: 'SUPABASE_SERVICE_ROLE_KEY is required on the server to read/write RLS-protected orders.',
      info,
    };
  }
  const client = getSupabaseServerClient();
  if (!client) {
    return { client: null, reason: 'Unable to initialize Supabase server client.', info };
  }
  return { client, reason: null, info };
}

export function isSupabaseOrdersServiceReady(): boolean {
  const info = getSupabaseServerConfigInfo();
  return info.configured && info.keyMode === 'service_role';
}

export async function getSupabaseOrdersHealth(): Promise<SupabaseOrdersHealth> {
  const info = getSupabaseServerConfigInfo();
  const base: SupabaseOrdersHealth = {
    configured: info.configured,
    keyMode: info.keyMode,
    serviceRoleReady: info.configured && info.keyMode === 'service_role',
    reachable: false,
    projectRef: info.projectRef,
    ordersTableExists: false,
    orderItemsTableExists: false,
    paymentsTableExists: false,
    extendedColumnsReady: false,
    missingColumns: [],
  };
  const client = getSupabaseServerClient();
  if (!client) {
    return {
      ...base,
      error: 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not configured in server environment variables.',
    };
  }

  const checkTable = async (table: string) => {
    try {
      const { error, status } = await client.from(table).select('*').limit(0);
      if (!error && status < 400) return { exists: true, reachable: true, err: undefined };
      const msg = error?.message || `HTTP ${status}`;
      const missing =
        status === 404 ||
        error?.code === '42P01' ||
        error?.code === 'PGRST205' ||
        /could not find the table|does not exist/i.test(msg);
      return { exists: !missing && status < 400, reachable: missing || status < 500, err: msg };
    } catch (err) {
      return { exists: false, reachable: false, err: err instanceof Error ? err.message : String(err) };
    }
  };

  const [ordersT, itemsT, paymentsT] = await Promise.all([
    checkTable('orders'),
    checkTable('order_items'),
    checkTable('payments'),
  ]);

  const missingColumns: string[] = [];
  if (ordersT.exists) {
    const extOrderCols = [
      'external_user_id',
      'source_order_id',
      'idempotency_key',
      'tax_total',
      'product_type_summary',
      'delivery_latitude',
      'delivery_longitude',
    ];
    for (const col of extOrderCols) {
      const { error } = await client.from('orders').select(col).limit(0);
      if (isMissingColumnError(error)) missingColumns.push(`orders.${col}`);
    }
  }
  if (itemsT.exists) {
    const extItemCols = ['external_item_id', 'customization_notes'];
    for (const col of extItemCols) {
      const { error } = await client.from('order_items').select(col).limit(0);
      if (isMissingColumnError(error)) missingColumns.push(`order_items.${col}`);
    }
  }

  return {
    ...base,
    reachable: ordersT.reachable || itemsT.reachable || paymentsT.reachable,
    ordersTableExists: ordersT.exists,
    orderItemsTableExists: itemsT.exists,
    paymentsTableExists: paymentsT.exists,
    extendedColumnsReady: ordersT.exists && itemsT.exists && missingColumns.length === 0,
    missingColumns,
    ...(ordersT.err && !ordersT.exists ? { error: ordersT.err } : {}),
  };
}

/**
 * Syncs a single committed local SQLite order (plus its order_items and payments)
 * into Supabase PostgreSQL idempotently using SUPABASE_SERVICE_ROLE_KEY.
 * Never modifies or deletes local SQLite data.
 */
export async function syncOrderToSupabaseById(orderId: number): Promise<SupabaseOrderSyncResult> {
  const { client, reason } = getServiceRoleClient();
  if (!client) {
    return { synced: false, reason: reason || 'unconfigured' };
  }

  const orderRow = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as
    | Record<string, unknown>
    | undefined;
  if (!orderRow) {
    return { synced: false, reason: `Local order ${orderId} not found.` };
  }

  const orderNumber = String(orderRow.order_number || '').trim();
  if (!/^[0-9]{7}$/.test(orderNumber)) {
    return { synced: false, reason: `Order number "${orderNumber}" does not match 7-digit Supabase constraint.` };
  }

  const rawUserId = String(orderRow.user_id ?? '').trim();
  const uuidUserId = UUID_REGEX.test(rawUserId) ? rawUserId : null;

  const paymentStatusRaw = String(orderRow.payment_status || 'pending').trim();
  const paymentStatus = VALID_PAYMENT_STATUSES.has(paymentStatusRaw) ? paymentStatusRaw : 'pending';
  const deliveryModeRaw = String(orderRow.delivery_mode || 'standard').trim().toLowerCase();
  const deliveryMode = VALID_DELIVERY_MODES.has(deliveryModeRaw) ? deliveryModeRaw : 'standard';

  const baseOrderPayload: Record<string, unknown> = {
    order_number: orderNumber,
    user_id: uuidUserId,
    customer_name: String(orderRow.customer_name || ''),
    customer_email: String(orderRow.customer_email || ''),
    customer_phone: String(orderRow.customer_phone || ''),
    delivery_address_json: parseJsonObject(orderRow.delivery_address_json),
    delivery_ip_address: String(orderRow.delivery_ip_address || ''),
    customer_ip_address: String(orderRow.customer_ip_address || ''),
    subtotal: Number(orderRow.subtotal || 0),
    discount_amount: Number(orderRow.discount_total || 0),
    delivery_charge: Number(orderRow.delivery_charge || 0),
    packaging_charge: Number(orderRow.packaging_charge || 0),
    total_amount: Number(orderRow.total_amount || 0),
    amount_paid: Number(orderRow.amount_paid || 0),
    remaining_balance: Number(orderRow.remaining_balance || 0),
    payment_method: String(orderRow.payment_method || 'COD').toUpperCase(),
    payment_status: paymentStatus,
    order_status: String(orderRow.order_status || 'Order Received'),
    delivery_mode: deliveryMode,
    delivered_at: normalizeTimestamp(orderRow.delivered_at),
    created_at: normalizeTimestamp(orderRow.created_at) || new Date().toISOString(),
    updated_at: normalizeTimestamp(orderRow.updated_at) || new Date().toISOString(),
  };

  const extendedOrderPayload: Record<string, unknown> = {
    ...baseOrderPayload,
    external_user_id: rawUserId || null,
    source_order_id: Number(orderRow.id),
    idempotency_key: orderRow.idempotency_key ? String(orderRow.idempotency_key).trim() || null : null,
    product_type_summary: String(orderRow.product_type_summary || 'ready_to_ship'),
    tax_total: Number(orderRow.tax_total || 0),
    coupon_code: String(orderRow.coupon_code || ''),
    coupon_discount: Number(orderRow.coupon_discount || 0),
    order_confirmed_at: normalizeTimestamp(orderRow.order_confirmed_at),
    four_day_guarantee_eligible: Number(orderRow.four_day_guarantee_eligible || 0) === 1,
    promised_delivery_deadline: normalizeTimestamp(orderRow.promised_delivery_deadline),
    delivery_latitude:
      orderRow.delivery_latitude != null && Number.isFinite(Number(orderRow.delivery_latitude))
        ? Number(orderRow.delivery_latitude)
        : null,
    delivery_longitude:
      orderRow.delivery_longitude != null && Number.isFinite(Number(orderRow.delivery_longitude))
        ? Number(orderRow.delivery_longitude)
        : null,
    delivery_location_accuracy_m:
      orderRow.delivery_location_accuracy_m != null &&
      Number.isFinite(Number(orderRow.delivery_location_accuracy_m))
        ? Number(orderRow.delivery_location_accuracy_m)
        : null,
    delivery_location_captured_at: normalizeTimestamp(orderRow.delivery_location_captured_at),
  };

  try {
    let upsertRes = await client
      .from('orders')
      .upsert(extendedOrderPayload, { onConflict: 'order_number' })
      .select('id, order_number')
      .single();

    if (upsertRes.error && isMissingColumnError(upsertRes.error)) {
      upsertRes = await client
        .from('orders')
        .upsert(baseOrderPayload, { onConflict: 'order_number' })
        .select('id, order_number')
        .single();
    }

    if (upsertRes.error || !upsertRes.data) {
      return {
        synced: false,
        orderNumber,
        reason: upsertRes.error?.message || 'Failed to upsert order into Supabase.',
      };
    }

    const supabaseOrderId = Number(upsertRes.data.id);

    // Sync order_items idempotently
    const localItems = db
      .prepare(`SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC`)
      .all(orderId) as Array<Record<string, unknown>>;

    let itemsSynced = 0;
    if (localItems.length > 0) {
      const extItems = localItems.map((item) => {
        const qty = Math.max(1, Math.round(Number(item.quantity || 1)));
        const unitPrice = Number(item.unit_price || 0);
        const rawType = String(item.product_type || 'ready_to_ship');
        return {
          order_id: supabaseOrderId,
          product_id: item.product_id != null ? Number(item.product_id) : null,
          variant_id: item.variant_id != null ? Number(item.variant_id) : null,
          product_name: String(item.product_name || 'Item'),
          product_type: VALID_PRODUCT_TYPES.has(rawType) ? rawType : 'ready_to_ship',
          color_name: String(item.color_name || ''),
          color_hex: String(item.color_hex || ''),
          color_image_url: String(item.color_image_url || ''),
          size_code: String(item.size_code || ''),
          fabric_selected: String(item.fabric_selected || ''),
          quantity: qty,
          unit_price: unitPrice,
          line_total: Number((unitPrice * qty).toFixed(2)),
          external_item_id: `local_${Number(item.id)}`,
          customization_notes: String(item.customization_notes || ''),
          tailor_name: String(item.tailor_name || ''),
          normal_unit_price: item.normal_unit_price != null ? Number(item.normal_unit_price) : null,
          special_unit_price: item.special_unit_price != null ? Number(item.special_unit_price) : null,
        };
      });

      const extItemRes = await client
        .from('order_items')
        .upsert(extItems, { onConflict: 'order_id,external_item_id' });

      if (!extItemRes.error) {
        itemsSynced = extItems.length;
      } else {
        // Fallback when migration SQL hasn't added external_item_id/unique index yet
        const { data: existingItems } = await client
          .from('order_items')
          .select('product_id, variant_id, size_code, product_name, quantity, unit_price')
          .eq('order_id', supabaseOrderId);
        const existingKeys = new Set(
          (existingItems || []).map((r) =>
            `${r.product_id ?? ''}|${r.variant_id ?? ''}|${r.size_code ?? ''}|${r.product_name ?? ''}|${r.quantity ?? ''}|${Number(r.unit_price || 0)}`
          )
        );
        const baseItemsToInsert = extItems
          .map(({ external_item_id: _ext, customization_notes: _cn, tailor_name: _tn, normal_unit_price: _np, special_unit_price: _sp, ...baseItem }) => baseItem)
          .filter((item) => {
            const key = `${item.product_id ?? ''}|${item.variant_id ?? ''}|${item.size_code ?? ''}|${item.product_name ?? ''}|${item.quantity ?? ''}|${Number(item.unit_price || 0)}`;
            return !existingKeys.has(key);
          });
        if (baseItemsToInsert.length > 0) {
          const insRes = await client.from('order_items').insert(baseItemsToInsert);
          if (insRes.error) {
            return {
              synced: false,
              supabaseOrderId,
              orderNumber,
              itemsSynced: 0,
              reason: `Order saved, but order_items failed: ${insRes.error.message}`,
            };
          }
          itemsSynced = baseItemsToInsert.length;
        } else {
          itemsSynced = extItems.length;
        }
      }
    }

    // Sync payment rows idempotently (skip duplicates by gateway_order_id)
    const localPayments = db
      .prepare(`SELECT * FROM payments WHERE order_id = ? ORDER BY id ASC`)
      .all(orderId) as Array<Record<string, unknown>>;

    if (localPayments.length > 0) {
      const { data: existingPayments } = await client
        .from('payments')
        .select('gateway_order_id')
        .eq('order_id', supabaseOrderId);
      const existingRefs = new Set((existingPayments || []).map((p) => String(p.gateway_order_id || '')));

      const paymentsToInsert = localPayments
        .filter((p) => !existingRefs.has(String(p.gateway_order_id || '')))
        .map((p) => {
          const rawPayStatus = String(p.status || 'created');
          return {
            order_id: supabaseOrderId,
            user_id: uuidUserId,
            gateway: String(p.gateway || 'demo_verified'),
            gateway_order_id: String(p.gateway_order_id || ''),
            gateway_payment_id: String(p.gateway_payment_id || ''),
            method: String(p.method || 'cod'),
            payment_stage: String(p.payment_stage || 'full'),
            amount: Number(p.amount || 0),
            currency: String(p.currency || 'INR'),
            status: VALID_PAYMENT_ROW_STATUSES.has(rawPayStatus) ? rawPayStatus : 'created',
            verified_at: normalizeTimestamp(p.verified_at),
          };
        });

      if (paymentsToInsert.length > 0) {
        const payRes = await client.from('payments').insert(paymentsToInsert);
        if (payRes.error) {
          // Non-fatal: log reason so user knows if payments.user_id is still NOT NULL
          return {
            synced: true,
            supabaseOrderId,
            orderNumber,
            itemsSynced,
            reason: `Order and items saved; payment row skipped: ${payRes.error.message}`,
          };
        }
      }
    }

    return { synced: true, supabaseOrderId, orderNumber, itemsSynced };
  } catch (err) {
    return {
      synced: false,
      orderNumber,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Mirrors Admin order/payment status updates back into Supabase by order_number.
 */
export async function mirrorOrderStatusToSupabase(
  orderNumber: string,
  payload: {
    orderStatus: string;
    paymentStatus: string;
    amountPaid?: number;
    remainingBalance?: number;
    deliveredAt?: string | null;
  }
): Promise<{ synced: boolean; reason?: string }> {
  const { client, reason } = getServiceRoleClient();
  if (!client) return { synced: false, reason: reason || 'unconfigured' };

  const cleanNum = String(orderNumber || '').trim();
  if (!cleanNum) return { synced: false, reason: 'missing_order_number' };

  const paymentStatus = VALID_PAYMENT_STATUSES.has(payload.paymentStatus)
    ? payload.paymentStatus
    : 'pending';

  const patch: Record<string, unknown> = {
    order_status: payload.orderStatus,
    payment_status: paymentStatus,
    updated_at: new Date().toISOString(),
  };
  if (payload.amountPaid !== undefined) patch.amount_paid = Number(payload.amountPaid);
  if (payload.remainingBalance !== undefined) patch.remaining_balance = Number(payload.remainingBalance);
  if (payload.deliveredAt !== undefined) patch.delivered_at = normalizeTimestamp(payload.deliveredAt);

  try {
    const { data, error } = await client
      .from('orders')
      .update(patch)
      .eq('order_number', cleanNum)
      .select('id')
      .maybeSingle();
    if (error) return { synced: false, reason: error.message };

    if (data?.id && (paymentStatus === 'paid' || paymentStatus === 'pending')) {
      await client
        .from('payments')
        .update(
          paymentStatus === 'paid'
            ? { status: 'verified', verified_at: new Date().toISOString() }
            : { status: 'created', verified_at: null }
        )
        .eq('order_id', Number(data.id));
    }
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

export interface SupabaseFetchedOrdersResult {
  source: 'supabase' | 'sqlite';
  orders: Array<Record<string, unknown>>;
  error?: string;
}

/**
 * Fetches orders, order_items, and payments directly from Supabase when the
 * service-role key is configured. Maps fields to ZENZE's existing admin order
 * shape so AdminOperations and AdminSimpleOrders continue working seamlessly.
 */
export async function fetchOrdersFromSupabase(): Promise<SupabaseFetchedOrdersResult> {
  const { client, reason } = getServiceRoleClient();
  if (!client) {
    return { source: 'sqlite', orders: [], error: reason || undefined };
  }

  try {
    const { data: orderRows, error: ordErr } = await client
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (ordErr) {
      return { source: 'sqlite', orders: [], error: ordErr.message };
    }

    const rows = (orderRows || []) as Array<Record<string, unknown>>;
    if (rows.length === 0) {
      return { source: 'supabase', orders: [] };
    }

    const supabaseIds = rows.map((r) => Number(r.id)).filter((n) => Number.isFinite(n) && n > 0);
    const [itemsRes, paymentsRes] = await Promise.all([
      client.from('order_items').select('*').in('order_id', supabaseIds).order('id', { ascending: true }),
      client.from('payments').select('*').in('order_id', supabaseIds).order('id', { ascending: true }),
    ]);

    const itemsByOrder = new Map<number, Array<Record<string, unknown>>>();
    for (const item of (itemsRes.data || []) as Array<Record<string, unknown>>) {
      const oid = Number(item.order_id);
      const list = itemsByOrder.get(oid) || [];
      list.push(item);
      itemsByOrder.set(oid, list);
    }

    const paymentsByOrder = new Map<number, Array<Record<string, unknown>>>();
    for (const pay of (paymentsRes.data || []) as Array<Record<string, unknown>>) {
      const oid = Number(pay.order_id);
      const list = paymentsByOrder.get(oid) || [];
      list.push(pay);
      paymentsByOrder.set(oid, list);
    }

    const merged = rows.map((sbOrder) => {
      const sbId = Number(sbOrder.id);
      const orderNum = String(sbOrder.order_number || '');
      const localMatch = db
        .prepare(`SELECT * FROM orders WHERE order_number = ?`)
        .get(orderNum) as Record<string, unknown> | undefined;

      return {
        ...(localMatch || {}),
        ...sbOrder,
        id: localMatch ? Number(localMatch.id) : sbId,
        supabase_order_id: sbId,
        discount_total: sbOrder.discount_amount ?? localMatch?.discount_total ?? 0,
        delivery_address_json:
          typeof sbOrder.delivery_address_json === 'string'
            ? sbOrder.delivery_address_json
            : JSON.stringify(sbOrder.delivery_address_json || {}),
        _supabaseItems: itemsByOrder.get(sbId) || [],
        _supabasePayments: paymentsByOrder.get(sbId) || [],
      };
    });

    return { source: 'supabase', orders: merged };
  } catch (err) {
    return {
      source: 'sqlite',
      orders: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Safely backfills all existing local SQLite orders into Supabase without
 * deleting or overwriting any local records.
 */
export async function syncAllLocalOrdersToSupabase(): Promise<{
  totalLocal: number;
  synced: number;
  failed: number;
  results: SupabaseOrderSyncResult[];
}> {
  const localOrders = db.prepare(`SELECT id FROM orders ORDER BY id ASC`).all() as Array<{ id: number }>;
  const results: SupabaseOrderSyncResult[] = [];
  let synced = 0;
  let failed = 0;

  for (const row of localOrders) {
    const res = await syncOrderToSupabaseById(Number(row.id));
    results.push(res);
    if (res.synced) synced += 1;
    else failed += 1;
  }

  return { totalLocal: localOrders.length, synced, failed, results };
}
