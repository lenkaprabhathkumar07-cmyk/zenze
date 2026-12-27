import { db } from './db.ts';
import { sortInventoryBySize } from '../shared/types.ts';

export const LOW_STOCK_THRESHOLD = 3;

export const POST_DISPATCH_ORDER_STATUSES = new Set([
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Returned',
  'Refunded',
]);

export const POST_DISPATCH_PARCEL_STATUSES = new Set([
  'Dispatched',
  'In Transit',
  'Out for Delivery',
  'Delivered',
]);

export type InventoryEventType =
  | 'initial'
  | 'order_reserved'
  | 'order_cancelled_restore'
  | 'order_reinstated_reserve'
  | 'restock_added'
  | 'exchange_deducted'
  | 'admin_set';

export class InsufficientStockError extends Error {
  statusCode: number;
  productName?: string;
  sizeCode?: string;
  availableQty?: number;

  constructor(
    message: string,
    opts?: { statusCode?: number; productName?: string; sizeCode?: string; availableQty?: number }
  ) {
    super(message);
    this.name = 'InsufficientStockError';
    this.statusCode = opts?.statusCode ?? 409;
    this.productName = opts?.productName;
    this.sizeCode = opts?.sizeCode;
    this.availableQty = opts?.availableQty;
  }
}

export function normalizeIdempotencyKey(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const cleaned = s.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  return cleaned.length >= 8 ? cleaned : '';
}

export function findExistingOrderByIdempotencyKey(idempotencyKey: string, userId?: number | null) {
  const cleanKey = normalizeIdempotencyKey(idempotencyKey);
  if (!cleanKey) return null;
  const row = db
    .prepare(`SELECT * FROM orders WHERE idempotency_key = ? LIMIT 1`)
    .get(cleanKey) as Record<string, unknown> | undefined;
  if (!row) return null;
  if (userId != null && Number(row.user_id) !== Number(userId)) {
    return null;
  }
  return row;
}

export function logInventoryMovement(params: {
  productId: number;
  variantId: number;
  sizeCode: string;
  orderId?: number | null;
  orderNumber?: string;
  eventType: InventoryEventType;
  deltaQty: number;
  previousQty: number;
  newQty: number;
  note?: string;
  actorEmail?: string;
}) {
  db.prepare(
    `INSERT INTO inventory_logs (
      product_id, variant_id, size_code, order_id, order_number,
      event_type, delta_qty, previous_qty, new_qty, note, actor_email
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.productId,
    params.variantId,
    String(params.sizeCode || ''),
    params.orderId ?? null,
    String(params.orderNumber || ''),
    params.eventType,
    Math.trunc(params.deltaQty),
    Math.max(0, Math.trunc(params.previousQty)),
    Math.max(0, Math.trunc(params.newQty)),
    String(params.note || '').slice(0, 500),
    String(params.actorEmail || 'system').slice(0, 160)
  );
}

/**
 * Automatically keeps product_variants.is_out_of_stock in sync with total
 * available ready-to-ship size stock so catalog listings stay accurate.
 */
export function syncVariantOutOfStockFlag(variantId: number) {
  const meta = db
    .prepare(
      `SELECT pv.id, p.product_type
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.id = ?`
    )
    .get(variantId) as { id: number; product_type: string } | undefined;

  if (!meta || meta.product_type !== 'ready_to_ship') return;

  const agg = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN COALESCE(is_enabled, 1) = 1 THEN stock_qty ELSE 0 END), 0) AS total_stock,
        COUNT(*) AS size_count
       FROM inventory
       WHERE variant_id = ?`
    )
    .get(variantId) as { total_stock: number; size_count: number };

  if (Number(agg.size_count) === 0) return;

  const isOut = Number(agg.total_stock) <= 0 ? 1 : 0;
  db.prepare(`UPDATE product_variants SET is_out_of_stock = ? WHERE id = ?`).run(isOut, variantId);
}

/**
 * Atomically decrements stock for a single ready-to-ship item line.
 * Must be called inside an active BEGIN IMMEDIATE or SAVEPOINT transaction.
 */
export function reserveReadyStockLine(params: {
  productId: number;
  variantId: number;
  sizeCode: string;
  quantity: number;
  orderId: number;
  orderNumber: string;
  productName: string;
  variantLabel: string;
  actorEmail: string;
  eventType?: 'order_reserved' | 'order_reinstated_reserve' | 'exchange_deducted';
  note?: string;
}): { previousQty: number; newQty: number } {
  const qty = Math.floor(Number(params.quantity));
  if (!Number.isFinite(qty) || qty < 1) {
    throw new InsufficientStockError('Quantity must be at least 1.', { statusCode: 400 });
  }

  const before = db
    .prepare(`SELECT stock_qty, COALESCE(is_enabled, 1) AS is_enabled FROM inventory WHERE variant_id = ? AND size_code = ?`)
    .get(params.variantId, params.sizeCode) as { stock_qty: number; is_enabled: number } | undefined;

  const previousQty = before ? Number(before.stock_qty) : 0;
  const label = params.variantLabel ? `${params.variantLabel}, ` : '';

  if (!before || Number(before.is_enabled) === 0) {
    throw new InsufficientStockError(
      `Size ${params.sizeCode} (${params.variantLabel || 'Standard'}) is not available for ${params.productName}.`,
      { statusCode: 409, productName: params.productName, sizeCode: params.sizeCode, availableQty: 0 }
    );
  }

  if (previousQty <= 0) {
    throw new InsufficientStockError(
      `Size ${params.sizeCode} (${params.variantLabel || 'Standard'}) is currently out of stock for ${params.productName}.`,
      { statusCode: 409, productName: params.productName, sizeCode: params.sizeCode, availableQty: 0 }
    );
  }

  const deduct = db
    .prepare(
      `UPDATE inventory
       SET stock_qty = stock_qty - ?, updated_at = datetime('now')
       WHERE variant_id = ? AND size_code = ? AND COALESCE(is_enabled, 1) = 1 AND stock_qty >= ?`
    )
    .run(qty, params.variantId, params.sizeCode, qty);

  if (deduct.changes !== 1) {
    throw new InsufficientStockError(
      `Only ${previousQty} left in stock for ${params.productName} (${label}Size ${params.sizeCode}).`,
      { statusCode: 409, productName: params.productName, sizeCode: params.sizeCode, availableQty: previousQty }
    );
  }

  const after = db
    .prepare(`SELECT stock_qty FROM inventory WHERE variant_id = ? AND size_code = ?`)
    .get(params.variantId, params.sizeCode) as { stock_qty: number };
  const newQty = Number(after.stock_qty);

  logInventoryMovement({
    productId: params.productId,
    variantId: params.variantId,
    sizeCode: params.sizeCode,
    orderId: params.orderId,
    orderNumber: params.orderNumber,
    eventType: params.eventType || 'order_reserved',
    deltaQty: -qty,
    previousQty,
    newQty,
    note: params.note || `Reserved ${qty} unit(s) for order ${params.orderNumber}`,
    actorEmail: params.actorEmail,
  });

  syncVariantOutOfStockFlag(params.variantId);
  return { previousQty, newQty };
}

/**
 * Automatically and idempotently restores reserved stock when an order is
 * cancelled BEFORE dispatch. Safe to invoke multiple times on the same order.
 */
export function restoreOrderInventoryOnCancellation(params: {
  orderId: number;
  previousOrderStatus: string;
  actorEmail: string;
  note?: string;
}): { restored: boolean; skippedReason?: string; itemsRestored: number } {
  const order = db
    .prepare(
      `SELECT id, order_number, order_status, stock_reserved, stock_restored
       FROM orders
       WHERE id = ?`
    )
    .get(params.orderId) as
    | {
        id: number;
        order_number: string;
        order_status: string;
        stock_reserved: number;
        stock_restored: number;
      }
    | undefined;

  if (!order) return { restored: false, skippedReason: 'order_not_found', itemsRestored: 0 };
  if (Number(order.stock_restored) === 1) {
    return { restored: false, skippedReason: 'already_restored', itemsRestored: 0 };
  }
  if (Number(order.stock_reserved) !== 1) {
    return { restored: false, skippedReason: 'no_stock_reserved', itemsRestored: 0 };
  }
  if (POST_DISPATCH_ORDER_STATUSES.has(String(params.previousOrderStatus || '').trim())) {
    return { restored: false, skippedReason: 'already_dispatched', itemsRestored: 0 };
  }

  const parcel = db
    .prepare(`SELECT parcel_status, dispatched_at FROM parcels WHERE order_id = ? LIMIT 1`)
    .get(params.orderId) as { parcel_status: string; dispatched_at: string | null } | undefined;
  if (
    parcel &&
    (Boolean(parcel.dispatched_at) ||
      POST_DISPATCH_PARCEL_STATUSES.has(String(parcel.parcel_status || '').trim()))
  ) {
    return { restored: false, skippedReason: 'parcel_dispatched', itemsRestored: 0 };
  }

  // Flip flag atomically so concurrent or repeated cancellations can NEVER double-restore
  const claim = db
    .prepare(
      `UPDATE orders
       SET stock_restored = 1, updated_at = datetime('now')
       WHERE id = ? AND stock_reserved = 1 AND stock_restored = 0`
    )
    .run(params.orderId);

  if (claim.changes !== 1) {
    return { restored: false, skippedReason: 'already_restored', itemsRestored: 0 };
  }

  const items = db
    .prepare(
      `SELECT product_id, variant_id, size_code, quantity, product_type, product_name
       FROM order_items
       WHERE order_id = ? AND product_type = 'ready_to_ship'`
    )
    .all(params.orderId) as Array<{
    product_id: number | null;
    variant_id: number | null;
    size_code: string;
    quantity: number;
    product_type: string;
    product_name: string;
  }>;

  let itemsRestored = 0;
  for (const item of items) {
    if (!item.product_id || !item.variant_id || !item.size_code) continue;
    const qty = Math.max(0, Math.floor(Number(item.quantity)));
    if (qty <= 0) continue;

    const before = db
      .prepare(`SELECT stock_qty FROM inventory WHERE variant_id = ? AND size_code = ?`)
      .get(Number(item.variant_id), String(item.size_code)) as { stock_qty: number } | undefined;

    if (!before) {
      // Variant row still exists? Only recreate inventory row if variant still exists
      const variantExists = db
        .prepare(`SELECT id FROM product_variants WHERE id = ?`)
        .get(Number(item.variant_id));
      if (!variantExists) continue;
      db.prepare(
        `INSERT INTO inventory (product_id, variant_id, size_code, stock_qty, sku, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))`
      ).run(
        Number(item.product_id),
        Number(item.variant_id),
        String(item.size_code),
        qty,
        `ZK-${item.product_id}-${item.variant_id}-${item.size_code}`
      );
      logInventoryMovement({
        productId: Number(item.product_id),
        variantId: Number(item.variant_id),
        sizeCode: String(item.size_code),
        orderId: order.id,
        orderNumber: order.order_number,
        eventType: 'order_cancelled_restore',
        deltaQty: qty,
        previousQty: 0,
        newQty: qty,
        note: params.note || `Restored ${qty} unit(s) after cancelling order ${order.order_number} before dispatch`,
        actorEmail: params.actorEmail,
      });
    } else {
      const prevQty = Number(before.stock_qty);
      db.prepare(
        `UPDATE inventory
         SET stock_qty = stock_qty + ?, updated_at = datetime('now')
         WHERE variant_id = ? AND size_code = ?`
      ).run(qty, Number(item.variant_id), String(item.size_code));
      const newQty = prevQty + qty;
      logInventoryMovement({
        productId: Number(item.product_id),
        variantId: Number(item.variant_id),
        sizeCode: String(item.size_code),
        orderId: order.id,
        orderNumber: order.order_number,
        eventType: 'order_cancelled_restore',
        deltaQty: qty,
        previousQty: prevQty,
        newQty,
        note: params.note || `Restored ${qty} unit(s) after cancelling order ${order.order_number} before dispatch`,
        actorEmail: params.actorEmail,
      });
    }

    syncVariantOutOfStockFlag(Number(item.variant_id));
    itemsRestored += 1;
  }

  return { restored: true, itemsRestored };
}

/**
 * Re-reserves stock atomically if an admin re-opens a previously cancelled order
 * whose stock was already restored.
 */
export function reReserveOrderInventoryOnReinstate(params: {
  orderId: number;
  actorEmail: string;
}) {
  const order = db
    .prepare(
      `SELECT id, order_number, stock_reserved, stock_restored
       FROM orders
       WHERE id = ?`
    )
    .get(params.orderId) as
    | { id: number; order_number: string; stock_reserved: number; stock_restored: number }
    | undefined;

  if (!order || Number(order.stock_restored) !== 1) return;

  const items = db
    .prepare(
      `SELECT product_id, variant_id, size_code, quantity, product_name, color_name
       FROM order_items
       WHERE order_id = ? AND product_type = 'ready_to_ship'`
    )
    .all(params.orderId) as Array<{
    product_id: number | null;
    variant_id: number | null;
    size_code: string;
    quantity: number;
    product_name: string;
    color_name: string;
  }>;

  for (const item of items) {
    if (!item.product_id || !item.variant_id || !item.size_code) continue;
    reserveReadyStockLine({
      productId: Number(item.product_id),
      variantId: Number(item.variant_id),
      sizeCode: String(item.size_code),
      quantity: Number(item.quantity),
      orderId: order.id,
      orderNumber: order.order_number,
      productName: String(item.product_name),
      variantLabel: String(item.color_name || 'Standard'),
      actorEmail: params.actorEmail,
      eventType: 'order_reinstated_reserve',
      note: `Re-reserved ${item.quantity} unit(s) when cancelled order ${order.order_number} was reopened`,
    });
  }

  db.prepare(`UPDATE orders SET stock_restored = 0, stock_reserved = 1, updated_at = datetime('now') WHERE id = ?`).run(
    order.id
  );
}

/**
 * Atomic additive restock when fresh inventory arrives.
 * Adds strictly positive quantity without overwriting concurrent customer order deductions.
 */
export function addStockArrival(params: {
  variantId: number;
  sizeCode: string;
  addQty: number;
  actorEmail: string;
  note?: string;
}) {
  const cleanQty = Math.floor(Number(params.addQty));
  const cleanSize = String(params.sizeCode || '').trim();
  if (!Number.isInteger(params.variantId) || params.variantId <= 0) {
    throw new InsufficientStockError('Valid variant is required.', { statusCode: 400 });
  }
  if (!cleanSize) {
    throw new InsufficientStockError('Size code is required.', { statusCode: 400 });
  }
  if (!Number.isFinite(cleanQty) || cleanQty < 1 || cleanQty > 10000) {
    throw new InsufficientStockError('New stock quantity must be a positive whole number (1 to 10,000).', {
      statusCode: 400,
    });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const variant = db
      .prepare(
        `SELECT pv.id, pv.product_id, pv.color_name, p.name AS product_name
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         WHERE pv.id = ?`
      )
      .get(params.variantId) as
      | { id: number; product_id: number; color_name: string; product_name: string }
      | undefined;

    if (!variant) {
      throw new InsufficientStockError('Product variant not found.', { statusCode: 404 });
    }

    const existing = db
      .prepare(`SELECT stock_qty, sku FROM inventory WHERE variant_id = ? AND size_code = ?`)
      .get(params.variantId, cleanSize) as { stock_qty: number; sku: string } | undefined;

    const previousQty = existing ? Number(existing.stock_qty) : 0;
    let newQty = previousQty + cleanQty;

    if (existing) {
      db.prepare(
        `UPDATE inventory
         SET stock_qty = stock_qty + ?, updated_at = datetime('now')
         WHERE variant_id = ? AND size_code = ?`
      ).run(cleanQty, params.variantId, cleanSize);
      const fresh = db
        .prepare(`SELECT stock_qty FROM inventory WHERE variant_id = ? AND size_code = ?`)
        .get(params.variantId, cleanSize) as { stock_qty: number };
      newQty = Number(fresh.stock_qty);
    } else {
      db.prepare(
        `INSERT INTO inventory (product_id, variant_id, size_code, stock_qty, sku, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))`
      ).run(
        variant.product_id,
        variant.id,
        cleanSize,
        cleanQty,
        `ZK-${variant.product_id}-${variant.id}-${cleanSize}`
      );
    }

    logInventoryMovement({
      productId: variant.product_id,
      variantId: variant.id,
      sizeCode: cleanSize,
      eventType: 'restock_added',
      deltaQty: cleanQty,
      previousQty,
      newQty,
      note:
        String(params.note || '').trim() ||
        `Fresh stock arrival: +${cleanQty} (${variant.product_name}, Size ${cleanSize})`,
      actorEmail: params.actorEmail,
    });

    syncVariantOutOfStockFlag(variant.id);
    db.exec('COMMIT;');

    return {
      productId: variant.product_id,
      productName: variant.product_name,
      variantId: variant.id,
      colorName: variant.color_name,
      sizeCode: cleanSize,
      previousQty,
      addedQty: cleanQty,
      newQty,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      /* ignore */
    }
    throw err;
  }
}

/**
 * Atomic admin update to set an exact whole-number stock quantity (>= 0)
 * and/or toggle enable/disable state for a single (variant_id, size_code).
 */
export function setSizeInventory(params: {
  variantId: number;
  sizeCode: string;
  stockQty?: number;
  isEnabled?: boolean;
  actorEmail: string;
  note?: string;
}) {
  const cleanSize = String(params.sizeCode || '').trim();
  if (!Number.isInteger(params.variantId) || params.variantId <= 0) {
    throw new InsufficientStockError('Valid variant is required.', { statusCode: 400 });
  }
  if (!cleanSize) {
    throw new InsufficientStockError('Size code is required.', { statusCode: 400 });
  }

  let validatedQty: number | undefined;
  if (params.stockQty !== undefined) {
    const rawNum = Number(params.stockQty);
    if (!Number.isFinite(rawNum) || !Number.isInteger(rawNum) || rawNum < 0 || rawNum > 100000) {
      throw new InsufficientStockError('Stock quantity must be a whole number (0 or greater).', {
        statusCode: 400,
      });
    }
    validatedQty = rawNum;
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const variant = db
      .prepare(
        `SELECT pv.id, pv.product_id, pv.color_name, p.name AS product_name
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         WHERE pv.id = ?`
      )
      .get(params.variantId) as
      | { id: number; product_id: number; color_name: string; product_name: string }
      | undefined;

    if (!variant) {
      throw new InsufficientStockError('Product variant not found.', { statusCode: 404 });
    }

    const existing = db
      .prepare(`SELECT stock_qty, COALESCE(is_enabled, 1) AS is_enabled, sku FROM inventory WHERE variant_id = ? AND size_code = ?`)
      .get(params.variantId, cleanSize) as { stock_qty: number; is_enabled: number; sku: string } | undefined;

    const previousQty = existing ? Math.max(0, Number(existing.stock_qty)) : 0;
    const previousEnabled = existing ? Number(existing.is_enabled) !== 0 : false;
    const nextQty = validatedQty !== undefined ? validatedQty : previousQty;
    const nextEnabled = params.isEnabled !== undefined ? Boolean(params.isEnabled) : existing ? previousEnabled : true;

    if (existing) {
      db.prepare(
        `UPDATE inventory
         SET stock_qty = ?, is_enabled = ?, updated_at = datetime('now')
         WHERE variant_id = ? AND size_code = ?`
      ).run(nextQty, nextEnabled ? 1 : 0, params.variantId, cleanSize);
    } else {
      db.prepare(
        `INSERT INTO inventory (product_id, variant_id, size_code, stock_qty, is_enabled, sku, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`
      ).run(
        variant.product_id,
        variant.id,
        cleanSize,
        nextQty,
        nextEnabled ? 1 : 0,
        `ZK-${variant.product_id}-${variant.id}-${cleanSize}`
      );
    }

    const noteParts: string[] = [];
    if (String(params.note || '').trim()) {
      noteParts.push(String(params.note).trim());
    } else {
      if (nextQty !== previousQty) {
        noteParts.push(`Stock set ${previousQty} → ${nextQty}`);
      }
      if (nextEnabled !== previousEnabled) {
        noteParts.push(nextEnabled ? 'Size enabled' : 'Size disabled');
      }
      if (noteParts.length === 0) {
        noteParts.push(`Size ${cleanSize} verified (${nextQty})`);
      }
    }

    logInventoryMovement({
      productId: variant.product_id,
      variantId: variant.id,
      sizeCode: cleanSize,
      eventType: existing ? 'admin_set' : 'initial',
      deltaQty: nextQty - previousQty,
      previousQty,
      newQty: nextQty,
      note: `${noteParts.join(' · ')} (${variant.product_name}, Size ${cleanSize})`,
      actorEmail: params.actorEmail,
    });

    syncVariantOutOfStockFlag(variant.id);
    db.exec('COMMIT;');

    return {
      productId: variant.product_id,
      productName: variant.product_name,
      variantId: variant.id,
      colorName: variant.color_name,
      sizeCode: cleanSize,
      previousQty,
      newQty: nextQty,
      previousEnabled,
      isEnabled: nextEnabled,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      /* ignore */
    }
    throw err;
  }
}

export function getLiveProductStock(slug: string) {
  const prod = db
    .prepare(`SELECT id, slug, name, product_type FROM products WHERE slug = ? AND is_published = 1`)
    .get(slug) as { id: number; slug: string; name: string; product_type: string } | undefined;
  if (!prod) return null;

  const variants = db
    .prepare(
      `SELECT id, color_name, color_hex, is_enabled, is_out_of_stock
       FROM product_variants
       WHERE product_id = ?
       ORDER BY sort_order ASC, id ASC`
    )
    .all(prod.id) as Array<{
    id: number;
    color_name: string;
    color_hex: string;
    is_enabled: number;
    is_out_of_stock: number;
  }>;

  const getInv = db.prepare(
    `SELECT size_code, stock_qty, sku, COALESCE(is_enabled, 1) AS is_enabled, updated_at
     FROM inventory
     WHERE variant_id = ? AND COALESCE(is_enabled, 1) = 1
     ORDER BY id ASC`
  );

  return {
    productId: prod.id,
    slug: prod.slug,
    productType: prod.product_type,
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    fetchedAt: new Date().toISOString(),
    variants: variants.map((v) => {
      const invRows = getInv.all(v.id) as Array<{
        size_code: string;
        stock_qty: number;
        sku: string;
        is_enabled: number;
        updated_at: string;
      }>;
      return {
        variantId: v.id,
        colorName: v.color_name,
        isEnabled: Boolean(v.is_enabled),
        isOutOfStock: Boolean(v.is_out_of_stock),
        inventory: sortInventoryBySize(
          invRows.map((i) => ({
            sizeCode: i.size_code,
            stockQty: Math.max(0, Number(i.stock_qty) || 0),
            sku: i.sku,
            isEnabled: Number(i.is_enabled) !== 0,
            updatedAt: i.updated_at,
          }))
        ),
      };
    }),
  };
}

export function getAdminInventoryOverview(params?: { status?: string; search?: string }) {
  const rows = db
    .prepare(
      `SELECT
        i.id AS inventory_id,
        i.product_id,
        i.variant_id,
        i.size_code,
        i.stock_qty,
        COALESCE(i.is_enabled, 1) AS size_is_enabled,
        i.sku,
        i.updated_at,
        p.name AS product_name,
        p.product_code,
        p.slug,
        p.product_type,
        p.is_published,
        pv.color_name,
        pv.color_hex,
        pv.is_enabled,
        pv.is_out_of_stock,
        (SELECT image_url FROM variant_images vi WHERE vi.variant_id = pv.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1) AS variant_image,
        (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1) AS product_image
       FROM inventory i
       JOIN products p ON p.id = i.product_id
       JOIN product_variants pv ON pv.id = i.variant_id
       WHERE p.product_type = 'ready_to_ship'
       ORDER BY p.name ASC, pv.sort_order ASC, i.id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  let totalUnits = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  const rawAllItems = rows.map((r) => {
    const qty = Math.max(0, Number(r.stock_qty));
    const sizeEnabled = Number(r.size_is_enabled) !== 0;
    if (sizeEnabled) totalUnits += qty;
    const status: 'out_of_stock' | 'low_stock' | 'in_stock' =
      qty <= 0 ? 'out_of_stock' : qty <= LOW_STOCK_THRESHOLD ? 'low_stock' : 'in_stock';
    if (sizeEnabled) {
      if (status === 'out_of_stock') outOfStockCount += 1;
      else if (status === 'low_stock') lowStockCount += 1;
    }

    return {
      inventoryId: Number(r.inventory_id),
      productId: Number(r.product_id),
      productCode: String(r.product_code || ''),
      productName: String(r.product_name || ''),
      slug: String(r.slug || ''),
      isPublished: Boolean(r.is_published),
      variantId: Number(r.variant_id),
      colorName: String(r.color_name || '').trim() || 'Default',
      colorHex: String(r.color_hex || '#141413'),
      imageUrl: String(r.variant_image || r.product_image || ''),
      sizeCode: String(r.size_code || ''),
      stockQty: qty,
      isEnabled: sizeEnabled,
      sku: String(r.sku || ''),
      status,
      updatedAt: String(r.updated_at || ''),
    };
  });

  const allItems = sortInventoryBySize(rawAllItems).sort((a, b) => {
    if (a.productId !== b.productId) return a.productId - b.productId;
    if (a.variantId !== b.variantId) return a.variantId - b.variantId;
    return 0;
  });

  const q = String(params?.search || '').trim().toLowerCase();
  const statusFilter = String(params?.status || 'all').trim().toLowerCase();

  const filteredItems = allItems.filter((item) => {
    if (statusFilter === 'low_stock' && item.status !== 'low_stock') return false;
    if (statusFilter === 'out_of_stock' && item.status !== 'out_of_stock') return false;
    if (statusFilter === 'alerts' && item.status === 'in_stock') return false;
    if (q) {
      const hay = `${item.productName} ${item.productCode} ${item.colorName} ${item.sizeCode} ${item.sku}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const logRows = db
    .prepare(
      `SELECT
        l.*,
        p.name AS product_name,
        pv.color_name
       FROM inventory_logs l
       LEFT JOIN products p ON p.id = l.product_id
       LEFT JOIN product_variants pv ON pv.id = l.variant_id
       ORDER BY l.id DESC
       LIMIT 60`
    )
    .all() as Array<Record<string, unknown>>;

  const recentLogs = logRows.map((l) => ({
    id: Number(l.id),
    productId: Number(l.product_id),
    productName: String(l.product_name || `Product #${l.product_id}`),
    colorName: String(l.color_name || '').trim() || 'Default',
    variantId: Number(l.variant_id),
    sizeCode: String(l.size_code || ''),
    orderId: l.order_id != null ? Number(l.order_id) : null,
    orderNumber: String(l.order_number || ''),
    eventType: String(l.event_type || ''),
    deltaQty: Number(l.delta_qty),
    previousQty: Number(l.previous_qty),
    newQty: Number(l.new_qty),
    note: String(l.note || ''),
    actorEmail: String(l.actor_email || 'system'),
    createdAt: String(l.created_at || ''),
  }));

  const statsRow = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN event_type IN ('order_reserved', 'order_reinstated_reserve') THEN ABS(delta_qty) ELSE 0 END), 0) AS totalReserved,
        COALESCE(SUM(CASE WHEN event_type = 'order_cancelled_restore' THEN delta_qty ELSE 0 END), 0) AS totalRestored,
        COALESCE(SUM(CASE WHEN event_type = 'restock_added' THEN delta_qty ELSE 0 END), 0) AS totalRestocked
       FROM inventory_logs`
    )
    .get() as { totalReserved: number; totalRestored: number; totalRestocked: number };

  return {
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    summary: {
      totalSkus: allItems.length,
      totalUnits,
      lowStockCount,
      outOfStockCount,
      totalReserved: Number(statsRow?.totalReserved || 0),
      totalRestored: Number(statsRow?.totalRestored || 0),
      totalRestocked: Number(statsRow?.totalRestocked || 0),
    },
    items: filteredItems,
    recentLogs,
  };
}
