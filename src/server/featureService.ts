import { db } from './db.ts';
import {
  getProductSalesCountsMap,
  getUnlockedProductIdsForCustomerOrSession,
  hydrateProduct,
} from './catalog.ts';
import { evaluateAndApplyDelayedDeliveryBenefits } from './deliveryGuaranteeService.ts';
import {
  InsufficientStockError,
  reReserveOrderInventoryOnReinstate,
  restoreOrderInventoryOnCancellation,
} from './inventoryService.ts';
import { resolveDepartmentGender, type DepartmentGender } from '../shared/gender.ts';
import {
  MANUAL_ORDER_STATUSES,
  type CustomerReferralRecord,
  type ManualOrderStatus,
  type OrderStatusHistoryItem,
  type Product,
  type ProductReviewRecord,
  type ProductReviewSummary,
  type ProductType,
  type ReferralProgramConfig,
  type ReviewEligibilityPurchase,
  type RewardTransactionRecord,
  type SupportCenterSettings,
} from '../shared/types.ts';

function runSavepoint<T>(name: string, fn: () => T): T {
  const safeName = name.replace(/[^a-zA-Z0-9_]/g, '_');
  db.exec(`SAVEPOINT ${safeName};`);
  try {
    const result = fn();
    db.exec(`RELEASE SAVEPOINT ${safeName};`);
    return result;
  } catch (err) {
    try {
      db.exec(`ROLLBACK TO SAVEPOINT ${safeName};`);
      db.exec(`RELEASE SAVEPOINT ${safeName};`);
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

// ==================== 1. MANUAL ORDER STATUS MANAGEMENT ====================

export function isManualOrderStatus(value: string): value is ManualOrderStatus {
  return (MANUAL_ORDER_STATUSES as readonly string[]).includes(value);
}

export function recordOrderStatusHistory(
  orderId: number,
  status: string,
  note: string,
  updatedBy: string
): void {
  db.prepare(
    `INSERT INTO order_status_history (order_id, status, note, updated_by, created_at)
     VALUES (?, ?, ?, ?, datetime('now'))`
  ).run(orderId, status, note.trim(), updatedBy.trim() || 'system');
}

export function listOrderStatusHistory(orderId: number): OrderStatusHistoryItem[] {
  const rows = db
    .prepare(
      `SELECT id, order_id, status, note, updated_by, created_at
       FROM order_status_history
       WHERE order_id = ?
       ORDER BY id ASC`
    )
    .all(orderId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    orderId: Number(r.order_id),
    status: String(r.status || ''),
    note: String(r.note || ''),
    updatedBy: String(r.updated_by || 'system'),
    createdAt: String(r.created_at || ''),
  }));
}

export function setManualOrderStatus(params: {
  orderId: number;
  nextOrderStatus: string;
  nextPaymentStatus?: string;
  note?: string;
  updatedBy: string;
}): { error?: string; statusCode?: number; orderStatus?: ManualOrderStatus; paymentStatus?: string } {
  const cleanStatus = String(params.nextOrderStatus || '').trim();
  if (!isManualOrderStatus(cleanStatus)) {
    return {
      error: `Invalid manual order status "${cleanStatus}". Allowed statuses: ${MANUAL_ORDER_STATUSES.join(', ')}.`,
      statusCode: 400,
    };
  }

  const existing = db
    .prepare(`SELECT id, order_status, payment_status, payment_method, delivered_at FROM orders WHERE id = ?`)
    .get(params.orderId) as
    | { id: number; order_status: string; payment_status: string; payment_method: string; delivered_at: string | null }
    | undefined;
  if (!existing) {
    return { error: 'Order not found.', statusCode: 404 };
  }

  const isCodOrder = String(existing.payment_method || 'COD').toUpperCase() === 'COD';
  const validPaymentStatuses = isCodOrder
    ? ['pending', 'paid', 'partially_refunded', 'refunded', 'failed']
    : ['pending', 'advance_paid', 'paid', 'partially_refunded', 'refunded', 'failed'];
  if (params.nextPaymentStatus && !validPaymentStatuses.includes(params.nextPaymentStatus)) {
    return {
      error: isCodOrder
        ? `Invalid COD payment status "${params.nextPaymentStatus}". Allowed statuses: ${validPaymentStatuses.join(', ')}.`
        : `Invalid payment status "${params.nextPaymentStatus}".`,
      statusCode: 400,
    };
  }
  const nextPaymentStatus = params.nextPaymentStatus || existing.payment_status;

  let stockError: { error: string; statusCode: number } | null = null;
  let inventoryRestoredCount = 0;

  try {
    runSavepoint('manual_order_status', () => {
      const syncPaidAmounts = nextPaymentStatus === 'paid' && existing.payment_status !== 'paid';
      const syncPendingAmounts = nextPaymentStatus === 'pending' && existing.payment_status !== 'pending';
      if (cleanStatus === 'Delivered') {
        db.prepare(
          `UPDATE orders
           SET order_status = ?,
               payment_status = ?,
               amount_paid = CASE WHEN ? = 1 THEN total_amount WHEN ? = 1 THEN 0 ELSE amount_paid END,
               remaining_balance = CASE WHEN ? = 1 THEN 0 WHEN ? = 1 THEN total_amount ELSE remaining_balance END,
               delivered_at = COALESCE(delivered_at, datetime('now')),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          cleanStatus,
          nextPaymentStatus,
          syncPaidAmounts ? 1 : 0,
          syncPendingAmounts ? 1 : 0,
          syncPaidAmounts ? 1 : 0,
          syncPendingAmounts ? 1 : 0,
          params.orderId
        );
      } else {
        db.prepare(
          `UPDATE orders
           SET order_status = ?,
               payment_status = ?,
               amount_paid = CASE WHEN ? = 1 THEN total_amount WHEN ? = 1 THEN 0 ELSE amount_paid END,
               remaining_balance = CASE WHEN ? = 1 THEN 0 WHEN ? = 1 THEN total_amount ELSE remaining_balance END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          cleanStatus,
          nextPaymentStatus,
          syncPaidAmounts ? 1 : 0,
          syncPendingAmounts ? 1 : 0,
          syncPaidAmounts ? 1 : 0,
          syncPendingAmounts ? 1 : 0,
          params.orderId
        );
      }

      if (cleanStatus === 'Cancelled' && existing.order_status !== 'Cancelled') {
        const restored = restoreOrderInventoryOnCancellation({
          orderId: params.orderId,
          previousOrderStatus: existing.order_status,
          actorEmail: params.updatedBy,
          note: String(params.note || '').trim() || undefined,
        });
        inventoryRestoredCount = restored.itemsRestored;
      } else if (existing.order_status === 'Cancelled' && cleanStatus !== 'Cancelled') {
        reReserveOrderInventoryOnReinstate({
          orderId: params.orderId,
          actorEmail: params.updatedBy,
        });
      }

      if (syncPaidAmounts) {
        db.prepare(
          `UPDATE payments SET status = 'verified', verified_at = COALESCE(verified_at, datetime('now')) WHERE order_id = ?`
        ).run(params.orderId);
      } else if (syncPendingAmounts) {
        db.prepare(`UPDATE payments SET status = 'created', verified_at = NULL WHERE order_id = ?`).run(
          params.orderId
        );
      }

      const defaultNote =
        existing.order_status !== cleanStatus
          ? `Status updated manually by Admin from "${existing.order_status}" to "${cleanStatus}".${
              inventoryRestoredCount > 0 ? ' Reserved stock automatically restored.' : ''
            }`
          : `Order details updated manually by Admin (${cleanStatus}).`;

      recordOrderStatusHistory(
        params.orderId,
        cleanStatus,
        String(params.note || '').trim() || defaultNote,
        params.updatedBy
      );

      evaluateOrderReferralReward(params.orderId);
    });
  } catch (err) {
    if (err instanceof InsufficientStockError) {
      stockError = { error: err.message, statusCode: err.statusCode };
    } else {
      throw err;
    }
  }

  if (stockError) {
    return stockError;
  }

  evaluateAndApplyDelayedDeliveryBenefits({ orderId: params.orderId });

  return {
    orderStatus: cleanStatus,
    paymentStatus: nextPaymentStatus,
  };
}

// ==================== 2. CUSTOMER REVIEWS & REAL PHOTOS ====================

function mapReviewRow(r: Record<string, unknown>, includeAdminFields = false): ProductReviewRecord {
  let photoUrls: string[] = [];
  try {
    const parsed = JSON.parse(String(r.photo_urls_json || '[]'));
    if (Array.isArray(parsed)) {
      photoUrls = parsed.map((u) => String(u)).filter(Boolean);
    }
  } catch {
    photoUrls = [];
  }

  return {
    id: Number(r.id),
    productId: Number(r.product_id),
    productName: r.product_name ? String(r.product_name) : undefined,
    productSlug: r.product_slug ? String(r.product_slug) : undefined,
    productImageUrl: r.product_image_url ? String(r.product_image_url) : undefined,
    productType: r.product_type ? (String(r.product_type) as ProductType) : undefined,
    productSection: r.product_section ? String(r.product_section) : undefined,
    categoryName: r.category_name ? String(r.category_name) : undefined,
    colorName: r.color_name ? String(r.color_name) : undefined,
    sizeCode: r.size_code ? String(r.size_code) : undefined,
    userId: Number(r.user_id),
    customerName: String(r.customer_name || 'ZENZE Customer'),
    customerEmail: includeAdminFields && r.customer_email ? String(r.customer_email) : undefined,
    orderId: Number(r.order_id),
    orderNumber: String(r.order_number || ''),
    orderItemId: Number(r.order_item_id),
    rating: Number(r.rating),
    title: String(r.title || ''),
    comment: String(r.comment || ''),
    photoUrls,
    verifiedPurchase: Boolean(r.verified_purchase),
    moderationStatus: (String(r.moderation_status || 'approved') as ProductReviewRecord['moderationStatus']),
    adminNote: includeAdminFields ? String(r.admin_note || '') : '',
    moderatedBy: includeAdminFields ? String(r.moderated_by || '') : '',
    moderatedAt: includeAdminFields && r.moderated_at ? String(r.moderated_at) : null,
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

export function getProductReviewSummary(productId: number): ProductReviewSummary {
  const rows = db
    .prepare(
      `SELECT rating, COUNT(*) AS cnt
       FROM product_reviews
       WHERE product_id = ? AND moderation_status = 'approved'
       GROUP BY rating`
    )
    .all(productId) as Array<{ rating: number; cnt: number }>;

  const ratingCounts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let reviewCount = 0;
  let weighted = 0;
  for (const row of rows) {
    const star = Math.min(5, Math.max(1, Math.round(Number(row.rating)))) as 1 | 2 | 3 | 4 | 5;
    const cnt = Number(row.cnt) || 0;
    ratingCounts[star] += cnt;
    reviewCount += cnt;
    weighted += star * cnt;
  }

  return {
    averageRating: reviewCount > 0 ? Number((weighted / reviewCount).toFixed(1)) : 0,
    reviewCount,
    ratingCounts,
  };
}

export function getEligibleOrderItemsForReview(productId: number, userId: number): ReviewEligibilityPurchase[] {
  const rows = db
    .prepare(
      `SELECT oi.id AS order_item_id, oi.order_id, oi.product_id, oi.product_name, oi.color_name, oi.size_code,
              o.order_number, o.delivered_at
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.user_id = ?
         AND oi.product_id = ?
         AND o.order_status = 'Delivered'
         AND NOT EXISTS (
           SELECT 1 FROM product_reviews pr WHERE pr.order_item_id = oi.id
         )
       ORDER BY o.id DESC, oi.id DESC`
    )
    .all(userId, productId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    orderId: Number(r.order_id),
    orderNumber: String(r.order_number || ''),
    orderItemId: Number(r.order_item_id),
    productId: Number(r.product_id),
    productName: String(r.product_name || ''),
    colorName: String(r.color_name || ''),
    sizeCode: String(r.size_code || ''),
    deliveredAt: r.delivered_at ? String(r.delivered_at) : null,
  }));
}

export function getCustomerReviewsByOrderItemIds(
  userId: number,
  orderItemIds: number[]
): Record<number, ProductReviewRecord> {
  const uniqueIds = Array.from(
    new Set(orderItemIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
  );
  if (uniqueIds.length === 0) return {};
  const placeholders = uniqueIds.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT pr.*, u.name AS customer_name, o.order_number,
              p.name AS product_name, p.slug AS product_slug, p.product_type,
              c.name AS category_name, c.parent_section AS product_section,
              oi.color_name, oi.size_code, oi.color_image_url AS product_image_url
       FROM product_reviews pr
       JOIN users u ON u.id = pr.user_id
       JOIN orders o ON o.id = pr.order_id
       JOIN products p ON p.id = pr.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN order_items oi ON oi.id = pr.order_item_id
       WHERE pr.user_id = ? AND pr.order_item_id IN (${placeholders})`
    )
    .all(userId, ...uniqueIds) as Array<Record<string, unknown>>;

  const map: Record<number, ProductReviewRecord> = {};
  for (const row of rows) {
    const mapped = mapReviewRow(row, false);
    map[mapped.orderItemId] = mapped;
  }
  return map;
}

export function getProductReviewsData(
  productId: number,
  userId?: number | null
): {
  summary: ProductReviewSummary;
  reviews: ProductReviewRecord[];
  eligiblePurchases: ReviewEligibilityPurchase[];
  myReviews: ProductReviewRecord[];
} {
  const summary = getProductReviewSummary(productId);
  const rows = db
    .prepare(
      `SELECT pr.*, u.name AS customer_name, o.order_number,
              oi.color_name, oi.size_code, oi.color_image_url AS product_image_url
       FROM product_reviews pr
       JOIN users u ON u.id = pr.user_id
       JOIN orders o ON o.id = pr.order_id
       LEFT JOIN order_items oi ON oi.id = pr.order_item_id
       WHERE pr.product_id = ? AND pr.moderation_status = 'approved'
       ORDER BY pr.created_at DESC, pr.id DESC`
    )
    .all(productId) as Array<Record<string, unknown>>;

  const eligiblePurchases = userId ? getEligibleOrderItemsForReview(productId, userId) : [];
  const myReviewRows = userId
    ? (db
        .prepare(
          `SELECT pr.*, u.name AS customer_name, o.order_number,
                  oi.color_name, oi.size_code, oi.color_image_url AS product_image_url
           FROM product_reviews pr
           JOIN users u ON u.id = pr.user_id
           JOIN orders o ON o.id = pr.order_id
           LEFT JOIN order_items oi ON oi.id = pr.order_item_id
           WHERE pr.product_id = ? AND pr.user_id = ?
           ORDER BY pr.updated_at DESC, pr.id DESC`
        )
        .all(productId, userId) as Array<Record<string, unknown>>)
    : [];

  return {
    summary,
    reviews: rows.map((r) => mapReviewRow(r, false)),
    eligiblePurchases,
    myReviews: myReviewRows.map((r) => mapReviewRow(r, false)),
  };
}

export function createVerifiedReview(params: {
  userId: number;
  productId: number;
  orderItemId?: number;
  rating: number;
  title?: string;
  comment: string;
  photoUrls?: string[];
}): { review?: ProductReviewRecord; summary?: ProductReviewSummary; error?: string; statusCode?: number } {
  const ratingInt = Math.round(Number(params.rating));
  if (!Number.isInteger(ratingInt) || ratingInt < 1 || ratingInt > 5) {
    return { error: 'Please select a rating between 1 and 5 stars.', statusCode: 400 };
  }

  const comment = String(params.comment || '').trim();
  if (comment.length < 5 || comment.length > 2000) {
    return { error: 'Please write a review between 5 and 2000 characters.', statusCode: 400 };
  }

  const title = String(params.title || '').trim().slice(0, 120);
  const rawPhotos = Array.isArray(params.photoUrls) ? params.photoUrls : [];
  const safePhotos = rawPhotos
    .map((u) => String(u || '').trim())
    .filter((u) => u.startsWith('/uploads/') && !u.includes('..'))
    .slice(0, 5);

  let targetRow: Record<string, unknown> | undefined;
  if (params.orderItemId && Number.isInteger(Number(params.orderItemId))) {
    targetRow = db
      .prepare(
        `SELECT oi.id AS order_item_id, oi.order_id, oi.product_id, o.user_id, o.order_status
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE oi.id = ? AND oi.product_id = ? AND o.user_id = ?`
      )
      .get(Number(params.orderItemId), params.productId, params.userId) as Record<string, unknown> | undefined;

    if (!targetRow) {
      return { error: 'No matching verified purchase was found for your account.', statusCode: 403 };
    }
    if (String(targetRow.order_status) !== 'Delivered') {
      return { error: 'Only verified Delivered orders can be reviewed.', statusCode: 403 };
    }
    const alreadyReviewed = db
      .prepare(`SELECT id FROM product_reviews WHERE order_item_id = ?`)
      .get(Number(targetRow.order_item_id));
    if (alreadyReviewed) {
      return { error: 'You have already submitted a review for this purchase.', statusCode: 409 };
    }
  } else {
    const anyOrderRow = db
      .prepare(
        `SELECT oi.id AS order_item_id, oi.order_id, oi.product_id, o.user_id, o.order_status
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE oi.product_id = ? AND o.user_id = ?
         ORDER BY CASE WHEN o.order_status = 'Delivered' THEN 0 ELSE 1 END, o.id DESC`
      )
      .all(params.productId, params.userId) as Array<Record<string, unknown>>;

    if (anyOrderRow.length === 0) {
      return { error: 'Only customers with a verified Delivered purchase can review this dress.', statusCode: 403 };
    }
    const deliveredRows = anyOrderRow.filter((r) => String(r.order_status) === 'Delivered');
    if (deliveredRows.length === 0) {
      return { error: 'Reviews unlock only after your order status is marked Delivered.', statusCode: 403 };
    }
    targetRow = deliveredRows.find(
      (r) => !db.prepare(`SELECT id FROM product_reviews WHERE order_item_id = ?`).get(Number(r.order_item_id))
    );
    if (!targetRow) {
      return { error: 'You have already reviewed all delivered purchases of this product.', statusCode: 409 };
    }
  }

  const orderId = Number(targetRow.order_id);
  const orderItemId = Number(targetRow.order_item_id);

  const info = db
    .prepare(
      `INSERT INTO product_reviews (
        product_id, user_id, order_id, order_item_id, rating, title, comment,
        photo_urls_json, verified_purchase, moderation_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'approved')`
    )
    .run(params.productId, params.userId, orderId, orderItemId, ratingInt, title, comment, JSON.stringify(safePhotos));

  const created = db
    .prepare(
      `SELECT pr.*, u.name AS customer_name, o.order_number,
              p.name AS product_name, p.slug AS product_slug, p.product_type,
              c.name AS category_name, c.parent_section AS product_section,
              oi.color_name, oi.size_code, oi.color_image_url AS product_image_url
       FROM product_reviews pr
       JOIN users u ON u.id = pr.user_id
       JOIN orders o ON o.id = pr.order_id
       JOIN products p ON p.id = pr.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN order_items oi ON oi.id = pr.order_item_id
       WHERE pr.id = ?`
    )
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

  return {
    review: mapReviewRow(created, false),
    summary: getProductReviewSummary(params.productId),
  };
}

export function updateVerifiedReview(params: {
  reviewId: number;
  userId: number;
  rating: number;
  title?: string;
  comment: string;
  photoUrls?: string[];
}): { review?: ProductReviewRecord; summary?: ProductReviewSummary; error?: string; statusCode?: number } {
  const reviewId = Number(params.reviewId);
  if (!Number.isInteger(reviewId) || reviewId <= 0) {
    return { error: 'Invalid review ID.', statusCode: 400 };
  }

  const ratingInt = Math.round(Number(params.rating));
  if (!Number.isInteger(ratingInt) || ratingInt < 1 || ratingInt > 5) {
    return { error: 'Please select a rating between 1 and 5 stars.', statusCode: 400 };
  }

  const comment = String(params.comment || '').trim();
  if (comment.length < 5 || comment.length > 2000) {
    return { error: 'Please write a review between 5 and 2000 characters.', statusCode: 400 };
  }

  const title = String(params.title || '').trim().slice(0, 120);
  const rawPhotos = Array.isArray(params.photoUrls) ? params.photoUrls : [];
  const safePhotos = rawPhotos
    .map((u) => String(u || '').trim())
    .filter((u) => u.startsWith('/uploads/') && !u.includes('..'))
    .slice(0, 5);

  const existing = db
    .prepare(
      `SELECT pr.id, pr.product_id, pr.user_id, pr.moderation_status, o.order_status
       FROM product_reviews pr
       JOIN orders o ON o.id = pr.order_id
       WHERE pr.id = ?`
    )
    .get(reviewId) as
    | { id: number; product_id: number; user_id: number; moderation_status: string; order_status: string }
    | undefined;

  if (!existing) {
    return { error: 'Review not found.', statusCode: 404 };
  }
  if (Number(existing.user_id) !== Number(params.userId)) {
    return { error: 'You can only edit your own reviews.', statusCode: 403 };
  }
  if (String(existing.order_status) !== 'Delivered') {
    return { error: 'Only reviews for Delivered orders can be edited.', statusCode: 403 };
  }

  // Intentionally preserve moderation_status so buyers cannot bypass hidden/rejected moderation
  db.prepare(
    `UPDATE product_reviews
     SET rating = ?,
         title = ?,
         comment = ?,
         photo_urls_json = ?,
         updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(ratingInt, title, comment, JSON.stringify(safePhotos), reviewId, params.userId);

  const updated = db
    .prepare(
      `SELECT pr.*, u.name AS customer_name, o.order_number,
              p.name AS product_name, p.slug AS product_slug, p.product_type,
              c.name AS category_name, c.parent_section AS product_section,
              oi.color_name, oi.size_code, oi.color_image_url AS product_image_url
       FROM product_reviews pr
       JOIN users u ON u.id = pr.user_id
       JOIN orders o ON o.id = pr.order_id
       JOIN products p ON p.id = pr.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN order_items oi ON oi.id = pr.order_item_id
       WHERE pr.id = ?`
    )
    .get(reviewId) as Record<string, unknown>;

  return {
    review: mapReviewRow(updated, false),
    summary: getProductReviewSummary(Number(existing.product_id)),
  };
}

export function listAdminReviews(statusFilter?: string): ProductReviewRecord[] {
  const cleanFilter = String(statusFilter || 'all').trim();
  const validStatuses = ['approved', 'pending', 'rejected', 'hidden'];
  const where = validStatuses.includes(cleanFilter) ? `WHERE pr.moderation_status = ?` : '';
  const sql = `SELECT pr.*, u.name AS customer_name, u.email AS customer_email, o.order_number,
                      p.name AS product_name, p.slug AS product_slug, p.product_type,
                      c.name AS category_name, c.parent_section AS product_section,
                      oi.color_name, oi.size_code, oi.color_image_url AS product_image_url
               FROM product_reviews pr
               JOIN users u ON u.id = pr.user_id
               JOIN orders o ON o.id = pr.order_id
               JOIN products p ON p.id = pr.product_id
               LEFT JOIN categories c ON c.id = p.category_id
               LEFT JOIN order_items oi ON oi.id = pr.order_item_id
               ${where}
               ORDER BY pr.created_at DESC, pr.id DESC`;
  const rows = validStatuses.includes(cleanFilter)
    ? (db.prepare(sql).all(cleanFilter) as Array<Record<string, unknown>>)
    : (db.prepare(sql).all() as Array<Record<string, unknown>>);

  return rows.map((r) => mapReviewRow(r, true));
}

export function moderateReview(
  reviewId: number,
  input: { moderationStatus: 'approved' | 'pending' | 'rejected' | 'hidden'; adminNote?: string; actorEmail: string }
): { review?: ProductReviewRecord; error?: string; statusCode?: number } {
  const validStatuses = ['approved', 'pending', 'rejected', 'hidden'];
  if (!validStatuses.includes(input.moderationStatus)) {
    return { error: 'Invalid moderation status.', statusCode: 400 };
  }
  const existing = db.prepare(`SELECT id FROM product_reviews WHERE id = ?`).get(reviewId);
  if (!existing) {
    return { error: 'Review not found.', statusCode: 404 };
  }
  db.prepare(
    `UPDATE product_reviews
     SET moderation_status = ?,
         admin_note = ?,
         moderated_by = ?,
         moderated_at = datetime('now'),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(input.moderationStatus, String(input.adminNote || '').trim(), input.actorEmail, reviewId);

  const updated = db
    .prepare(
      `SELECT pr.*, u.name AS customer_name, u.email AS customer_email, o.order_number,
              p.name AS product_name, p.slug AS product_slug, p.product_type,
              c.name AS category_name, c.parent_section AS product_section,
              oi.color_name, oi.size_code, oi.color_image_url AS product_image_url
       FROM product_reviews pr
       JOIN users u ON u.id = pr.user_id
       JOIN orders o ON o.id = pr.order_id
       JOIN products p ON p.id = pr.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN order_items oi ON oi.id = pr.order_item_id
       WHERE pr.id = ?`
    )
    .get(reviewId) as Record<string, unknown>;
  return { review: mapReviewRow(updated, true) };
}

export function deleteAdminReview(reviewId: number): boolean {
  const res = db.prepare(`DELETE FROM product_reviews WHERE id = ?`).run(reviewId);
  return Number(res.changes || 0) > 0;
}

// ==================== 3. PERSONALIZED RECOMMENDATIONS ====================

export function recordProductView(productId: number, userId: number | null, visitorKey: string): void {
  const cleanVisitor = String(visitorKey || '').trim().slice(0, 120);
  if (!userId && !cleanVisitor) return;

  // Deduplicate rapid repeated hits within 1 minute
  const recent = userId
    ? db
        .prepare(
          `SELECT id FROM product_views
           WHERE product_id = ? AND user_id = ? AND viewed_at >= datetime('now', '-1 minute')
           LIMIT 1`
        )
        .get(productId, userId)
    : db
        .prepare(
          `SELECT id FROM product_views
           WHERE product_id = ? AND visitor_key = ? AND viewed_at >= datetime('now', '-1 minute')
           LIMIT 1`
        )
        .get(productId, cleanVisitor);

  if (recent) return;

  db.prepare(`INSERT INTO product_views (product_id, user_id, visitor_key) VALUES (?, ?, ?)`).run(
    productId,
    userId,
    cleanVisitor
  );
}

export function getPersonalizedRecommendations(params: {
  currentProductId?: number | null;
  userId?: number | null;
  visitorKey?: string;
  viewedIds?: number[];
  department?: string;
  limit?: number;
}): { products: Product[]; basedOnSignals: boolean; basisSummary: string } {
  const limit = Math.min(12, Math.max(2, Number(params.limit) || 4));
  const currentProductId = params.currentProductId ? Number(params.currentProductId) : null;
  const userId = params.userId ? Number(params.userId) : null;
  const visitorKey = String(params.visitorKey || '').trim();

  const allPublishedRows = db
    .prepare(`SELECT * FROM products WHERE is_published = 1 ORDER BY is_trending DESC, id DESC`)
    .all() as Array<Record<string, unknown>>;

  const salesMap = getProductSalesCountsMap();
  const unlockedIds = getUnlockedProductIdsForCustomerOrSession({ userId, sessionKey: visitorKey });
  const allProducts = allPublishedRows.map((r) => hydrateProduct(r, false, salesMap, unlockedIds));
  const byId = new Map<number, Product>(allProducts.map((p) => [p.id, p]));

  const wishlistIds = new Set<number>();
  const purchasedIds = new Set<number>();
  const viewedSet = new Set<number>(
    (params.viewedIds || []).map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)
  );

  if (userId) {
    const wRows = db.prepare(`SELECT product_id FROM wishlist WHERE user_id = ?`).all(userId) as Array<{
      product_id: number;
    }>;
    wRows.forEach((r) => wishlistIds.add(Number(r.product_id)));

    const oRows = db
      .prepare(
        `SELECT DISTINCT oi.product_id
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE o.user_id = ? AND oi.product_id IS NOT NULL AND o.order_status != 'Cancelled'`
      )
      .all(userId) as Array<{ product_id: number }>;
    oRows.forEach((r) => purchasedIds.add(Number(r.product_id)));

    const vRows = db
      .prepare(
        `SELECT DISTINCT product_id FROM product_views WHERE user_id = ? ORDER BY viewed_at DESC LIMIT 20`
      )
      .all(userId) as Array<{ product_id: number }>;
    vRows.forEach((r) => viewedSet.add(Number(r.product_id)));
  }

  if (visitorKey) {
    const vRows = db
      .prepare(
        `SELECT DISTINCT product_id FROM product_views WHERE visitor_key = ? ORDER BY viewed_at DESC LIMIT 20`
      )
      .all(visitorKey) as Array<{ product_id: number }>;
    vRows.forEach((r) => viewedSet.add(Number(r.product_id)));
  }

  // Build real signal affinity profile
  const seedProductIds = new Set<number>([...wishlistIds, ...purchasedIds, ...viewedSet]);
  if (currentProductId) seedProductIds.add(currentProductId);

  const catScores = new Map<number, number>();
  const sectionScores = new Map<string, number>();
  const tagScores = new Map<string, number>();
  const typeScores = new Map<string, number>();

  for (const pid of seedProductIds) {
    const prod = byId.get(pid);
    if (!prod) continue;
    const weight =
      pid === currentProductId
        ? 5
        : purchasedIds.has(pid)
          ? 4
          : wishlistIds.has(pid)
            ? 3
            : 2;
    catScores.set(prod.categoryId, (catScores.get(prod.categoryId) || 0) + weight);
    sectionScores.set(prod.parentSection, (sectionScores.get(prod.parentSection) || 0) + weight);
    typeScores.set(prod.productType, (typeScores.get(prod.productType) || 0) + weight);
    for (const t of [...(prod.styleTags || []), ...(prod.productTags || [])]) {
      const key = t.trim().toLowerCase();
      if (key) tagScores.set(key, (tagScores.get(key) || 0) + weight);
    }
  }

  // Genuine co-purchase counts across real orders
  const coPurchaseScores = new Map<number, number>();
  if (seedProductIds.size > 0) {
    const seedArr = Array.from(seedProductIds);
    const placeholders = seedArr.map(() => '?').join(',');
    const coRows = db
      .prepare(
        `SELECT oi2.product_id, COUNT(*) AS cnt
         FROM order_items oi1
         JOIN order_items oi2 ON oi1.order_id = oi2.order_id AND oi2.product_id IS NOT NULL
         WHERE oi1.product_id IN (${placeholders}) AND oi2.product_id NOT IN (${placeholders})
         GROUP BY oi2.product_id`
      )
      .all(...seedArr, ...seedArr) as Array<{ product_id: number; cnt: number }>;
    for (const r of coRows) {
      coPurchaseScores.set(Number(r.product_id), Number(r.cnt));
    }
  }

  // Global real popularity fallback (genuine orders + views)
  const popOrderCounts = new Map<number, number>();
  const orderPopRows = db
    .prepare(
      `SELECT oi.product_id, COUNT(*) AS cnt
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE oi.product_id IS NOT NULL AND o.order_status != 'Cancelled'
       GROUP BY oi.product_id`
    )
    .all() as Array<{ product_id: number; cnt: number }>;
  orderPopRows.forEach((r) => popOrderCounts.set(Number(r.product_id), Number(r.cnt)));

  const viewPopCounts = new Map<number, number>();
  const viewPopRows = db
    .prepare(`SELECT product_id, COUNT(*) AS cnt FROM product_views GROUP BY product_id`)
    .all() as Array<{ product_id: number; cnt: number }>;
  viewPopRows.forEach((r) => viewPopCounts.set(Number(r.product_id), Number(r.cnt)));

  const hasCustomerActivity =
    wishlistIds.size > 0 || purchasedIds.size > 0 || viewedSet.size > 0 || Boolean(currentProductId);

  const rawDept = String(params.department || '').trim();
  const currentProdObj = currentProductId ? byId.get(currentProductId) : undefined;
  const lockedGender: DepartmentGender | null = rawDept
    ? resolveDepartmentGender(rawDept)
    : currentProdObj
      ? resolveDepartmentGender(currentProdObj.parentSection)
      : null;

  const candidates = allProducts.filter((p) => {
    if (currentProductId && p.id === currentProductId) return false;
    if (lockedGender && resolveDepartmentGender(p.parentSection) !== lockedGender) {
      return false;
    }
    return true;
  });

  const scored = candidates.map((p) => {
    let score = 0;

    if (hasCustomerActivity) {
      score += (catScores.get(p.categoryId) || 0) * 6;
      score += (sectionScores.get(p.parentSection) || 0) * 3;
      score += (typeScores.get(p.productType) || 0) * 2;
      for (const t of [...(p.styleTags || []), ...(p.productTags || [])]) {
        const key = t.trim().toLowerCase();
        if (key && tagScores.has(key)) {
          score += (tagScores.get(key) || 0) * 2.5;
        }
      }
      score += (coPurchaseScores.get(p.id) || 0) * 8;
      // Slightly prefer items not yet purchased so recommendations remain fresh
      if (purchasedIds.has(p.id)) score -= 2;
    }

    if (lockedGender && resolveDepartmentGender(p.parentSection) === lockedGender) {
      score += 4;
    }

    // Genuine popularity + recency tie-breaker
    score += (popOrderCounts.get(p.id) || 0) * 1.5;
    score += Math.min(5, (viewPopCounts.get(p.id) || 0) * 0.25);
    if (p.isTrending) score += 2;
    if (p.isBestSeller) score += 1.5;
    if (p.isNewArrival) score += 1;

    return { product: p, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.product.id - a.product.id;
  });

  const parts: string[] = [];
  if (currentProductId) parts.push('similar dresses & craftsmanship');
  if (purchasedIds.size > 0) parts.push('your past orders');
  if (wishlistIds.size > 0) parts.push('your wishlist');
  if (viewedSet.size > 0) parts.push('recently viewed styles');

  const basisSummary =
    parts.length > 0
      ? `Tailored from ${parts.join(', ')}.`
      : 'Curated from popular & newly added ZENZE pieces.';

  return {
    products: scored.slice(0, limit).map((s) => s.product),
    basedOnSignals: hasCustomerActivity,
    basisSummary,
  };
}

// ==================== 4. ZENZE REWARDS & REFERRAL PROGRAM ====================

export function getReferralProgramConfig(): ReferralProgramConfig {
  const row = db
    .prepare(`SELECT value_json, updated_at FROM admin_settings WHERE key = 'referral_program_config'`)
    .get() as { value_json: string; updated_at?: string } | undefined;

  const fallback: ReferralProgramConfig = {
    isEnabled: true,
    referrerRewardAmount: 250,
    refereeRewardAmount: 100,
    minOrderAmount: 999,
    requireDeliveredOrder: true,
    requirePaidOrder: true,
    maxRewardsPerReferrer: 20,
    programDescription:
      'Invite friends with your unique referral link. Rewards credit only after their qualifying order is verified.',
    updatedAt: row?.updated_at || undefined,
    updatedBy: 'system',
  };

  if (!row) return fallback;
  try {
    const parsed = JSON.parse(row.value_json) as Partial<ReferralProgramConfig>;
    return {
      isEnabled: parsed.isEnabled !== undefined ? Boolean(parsed.isEnabled) : fallback.isEnabled,
      referrerRewardAmount: Math.max(0, Number(parsed.referrerRewardAmount ?? fallback.referrerRewardAmount) || 0),
      refereeRewardAmount: Math.max(0, Number(parsed.refereeRewardAmount ?? fallback.refereeRewardAmount) || 0),
      minOrderAmount: Math.max(0, Number(parsed.minOrderAmount ?? fallback.minOrderAmount) || 0),
      requireDeliveredOrder:
        parsed.requireDeliveredOrder !== undefined ? Boolean(parsed.requireDeliveredOrder) : true,
      requirePaidOrder: parsed.requirePaidOrder !== undefined ? Boolean(parsed.requirePaidOrder) : true,
      maxRewardsPerReferrer: Math.max(1, Math.floor(Number(parsed.maxRewardsPerReferrer ?? 20) || 20)),
      programDescription: String(parsed.programDescription || fallback.programDescription),
      updatedAt: parsed.updatedAt || row.updated_at || undefined,
      updatedBy: String(parsed.updatedBy || 'admin'),
    };
  } catch {
    return fallback;
  }
}

export function saveReferralProgramConfig(
  input: Record<string, unknown>,
  actorEmail: string
): { config?: ReferralProgramConfig; error?: string; statusCode?: number } {
  const current = getReferralProgramConfig();
  const referrerRewardAmount = Number(input.referrerRewardAmount ?? current.referrerRewardAmount);
  const refereeRewardAmount = Number(input.refereeRewardAmount ?? current.refereeRewardAmount);
  const minOrderAmount = Number(input.minOrderAmount ?? current.minOrderAmount);
  const maxRewardsPerReferrer = Math.floor(Number(input.maxRewardsPerReferrer ?? current.maxRewardsPerReferrer));

  if (
    !Number.isFinite(referrerRewardAmount) ||
    referrerRewardAmount < 0 ||
    !Number.isFinite(refereeRewardAmount) ||
    refereeRewardAmount < 0 ||
    !Number.isFinite(minOrderAmount) ||
    minOrderAmount < 0 ||
    !Number.isFinite(maxRewardsPerReferrer) ||
    maxRewardsPerReferrer < 1
  ) {
    return { error: 'Reward amounts, minimum order value, and cap must be valid non-negative numbers.', statusCode: 400 };
  }

  const next: ReferralProgramConfig = {
    isEnabled: input.isEnabled !== undefined ? Boolean(input.isEnabled) : current.isEnabled,
    referrerRewardAmount: Math.round(referrerRewardAmount),
    refereeRewardAmount: Math.round(refereeRewardAmount),
    minOrderAmount: Math.round(minOrderAmount),
    requireDeliveredOrder:
      input.requireDeliveredOrder !== undefined ? Boolean(input.requireDeliveredOrder) : current.requireDeliveredOrder,
    requirePaidOrder:
      input.requirePaidOrder !== undefined ? Boolean(input.requirePaidOrder) : current.requirePaidOrder,
    maxRewardsPerReferrer,
    programDescription: String(input.programDescription ?? current.programDescription).trim().slice(0, 400),
    updatedAt: new Date().toISOString(),
    updatedBy: actorEmail,
  };

  db.prepare(
    `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at)
     VALUES ('referral_program_config', ?, datetime('now'))`
  ).run(JSON.stringify(next));

  return { config: next };
}

function normalizePhoneDigits(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function registerCustomerReferral(params: {
  referralCode: string;
  newUserId: number;
  newUserEmail: string;
  newUserPhone: string;
  ipHash: string;
  uaHash: string;
}): { applied: boolean; blocked?: boolean; reason?: string } {
  const cleanCode = String(params.referralCode || '').trim().toUpperCase();
  if (!cleanCode) return { applied: false };

  const cfg = getReferralProgramConfig();
  if (!cfg.isEnabled) return { applied: false, reason: 'Referral program is currently paused.' };

  const referrerCustomer = db
    .prepare(
      `SELECT c.user_id, u.email, u.phone
       FROM customers c
       JOIN users u ON u.id = c.user_id
       WHERE UPPER(c.referral_code) = ? AND u.is_active = 1
       LIMIT 1`
    )
    .get(cleanCode) as { user_id: number; email: string; phone: string } | undefined;

  if (!referrerCustomer) {
    return { applied: false, reason: 'Referral code not found.' };
  }

  const referrerUserId = Number(referrerCustomer.user_id);

  // Prevent self-referrals & duplicate account abuse
  if (referrerUserId === params.newUserId || referrerCustomer.email.toLowerCase() === params.newUserEmail.toLowerCase()) {
    db.prepare(
      `INSERT OR IGNORE INTO customer_referrals (
        referrer_user_id, referred_user_id, referral_code_used, status, block_reason, signup_ip_hash, signup_ua_hash
      ) VALUES (?, ?, ?, 'blocked', 'Self-referral is not eligible for rewards.', ?, ?)`
    ).run(referrerUserId, params.newUserId, cleanCode, params.ipHash, params.uaHash);
    return { applied: false, blocked: true, reason: 'Self-referral is not permitted.' };
  }

  const referrerPhone = normalizePhoneDigits(referrerCustomer.phone);
  const refereePhone = normalizePhoneDigits(params.newUserPhone);
  if (referrerPhone.length >= 6 && refereePhone.length >= 6 && referrerPhone === refereePhone) {
    db.prepare(
      `INSERT OR IGNORE INTO customer_referrals (
        referrer_user_id, referred_user_id, referral_code_used, status, block_reason, signup_ip_hash, signup_ua_hash
      ) VALUES (?, ?, ?, 'blocked', 'Matching phone number with referrer account.', ?, ?)`
    ).run(referrerUserId, params.newUserId, cleanCode, params.ipHash, params.uaHash);
    return { applied: false, blocked: true, reason: 'Duplicate account phone detected.' };
  }

  // Same device/IP duplicate referrals for the same referrer within 24h
  if (params.ipHash && params.uaHash) {
    const recentSameDevice = db
      .prepare(
        `SELECT id FROM customer_referrals
         WHERE referrer_user_id = ?
           AND signup_ip_hash = ?
           AND signup_ua_hash = ?
           AND created_at >= datetime('now', '-24 hours')
         LIMIT 1`
      )
      .get(referrerUserId, params.ipHash, params.uaHash);

    if (recentSameDevice) {
      db.prepare(
        `INSERT OR IGNORE INTO customer_referrals (
          referrer_user_id, referred_user_id, referral_code_used, status, block_reason, signup_ip_hash, signup_ua_hash
        ) VALUES (?, ?, ?, 'blocked', 'Repeated signup from same device/network for the same referrer.', ?, ?)`
      ).run(referrerUserId, params.newUserId, cleanCode, params.ipHash, params.uaHash);
      return { applied: false, blocked: true, reason: 'Duplicate device referral blocked.' };
    }
  }

  db.prepare(
    `INSERT OR IGNORE INTO customer_referrals (
      referrer_user_id, referred_user_id, referral_code_used, status, signup_ip_hash, signup_ua_hash
    ) VALUES (?, ?, ?, 'registered', ?, ?)`
  ).run(referrerUserId, params.newUserId, cleanCode, params.ipHash, params.uaHash);

  return { applied: true };
}

export function evaluateOrderReferralReward(orderId: number): void {
  const order = db
    .prepare(
      `SELECT id, order_number, user_id, total_amount, payment_status, order_status
       FROM orders WHERE id = ?`
    )
    .get(orderId) as
    | {
        id: number;
        order_number: string;
        user_id: number;
        total_amount: number;
        payment_status: string;
        order_status: string;
      }
    | undefined;

  if (!order) return;

  const referral = db
    .prepare(`SELECT * FROM customer_referrals WHERE referred_user_id = ? LIMIT 1`)
    .get(Number(order.user_id)) as Record<string, unknown> | undefined;

  if (!referral) return;
  const referralId = Number(referral.id);
  const currentStatus = String(referral.status || '');
  const referrerUserId = Number(referral.referrer_user_id);
  const referredUserId = Number(referral.referred_user_id);

  // Reverse previously granted rewards if this qualifying order is cancelled or refunded
  if (order.order_status === 'Cancelled' || order.payment_status === 'refunded') {
    if (currentStatus === 'rewarded' && Number(referral.qualifying_order_id) === orderId) {
      const refReward = Number(referral.referrer_reward_amount || 0);
      const userReward = Number(referral.referee_reward_amount || 0);
      if (refReward > 0) {
        db.prepare(
          `INSERT INTO reward_transactions (user_id, referral_id, order_id, transaction_type, amount, description)
           VALUES (?, ?, ?, 'reversal', ?, ?)`
        ).run(
          referrerUserId,
          referralId,
          orderId,
          -refReward,
          `Referral bonus reversed because Order ${order.order_number} was ${order.order_status}.`
        );
      }
      if (userReward > 0) {
        db.prepare(
          `INSERT INTO reward_transactions (user_id, referral_id, order_id, transaction_type, amount, description)
           VALUES (?, ?, ?, 'reversal', ?, ?)`
        ).run(
          referredUserId,
          referralId,
          orderId,
          -userReward,
          `Welcome referral bonus reversed because Order ${order.order_number} was ${order.order_status}.`
        );
      }
      db.prepare(
        `UPDATE customer_referrals
         SET status = 'reversed', block_reason = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(`Order ${order.order_number} cancelled/refunded`, referralId);
    }
    return;
  }

  if (currentStatus === 'blocked' || currentStatus === 'rewarded' || currentStatus === 'reversed') {
    return;
  }

  const cfg = getReferralProgramConfig();
  if (!cfg.isEnabled) return;

  const meetsAmount = Number(order.total_amount) >= cfg.minOrderAmount;
  const meetsDelivered = !cfg.requireDeliveredOrder || order.order_status === 'Delivered';
  const meetsPaid = !cfg.requirePaidOrder || order.payment_status === 'paid';

  if (!meetsAmount || !meetsDelivered || !meetsPaid) {
    // Track qualifying progress accurately without awarding any premature reward
    db.prepare(
      `UPDATE customer_referrals
       SET status = 'pending_order',
           qualifying_order_id = ?,
           qualifying_order_number = ?,
           qualifying_order_amount = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(orderId, order.order_number, Number(order.total_amount), referralId);
    return;
  }

  const rewardedCountRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM customer_referrals WHERE referrer_user_id = ? AND status = 'rewarded'`
    )
    .get(referrerUserId) as { cnt: number };
  if (Number(rewardedCountRow.cnt) >= cfg.maxRewardsPerReferrer) {
    db.prepare(
      `UPDATE customer_referrals
       SET status = 'blocked', block_reason = 'Referrer maximum reward cap reached.', updated_at = datetime('now')
       WHERE id = ?`
    ).run(referralId);
    return;
  }

  const referrerBonus = cfg.referrerRewardAmount;
  const refereeBonus = cfg.refereeRewardAmount;

  db.prepare(
    `UPDATE customer_referrals
     SET status = 'rewarded',
         qualifying_order_id = ?,
         qualifying_order_number = ?,
         qualifying_order_amount = ?,
         referrer_reward_amount = ?,
         referee_reward_amount = ?,
         rewarded_at = datetime('now'),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(orderId, order.order_number, Number(order.total_amount), referrerBonus, refereeBonus, referralId);

  if (referrerBonus > 0) {
    db.prepare(
      `INSERT INTO reward_transactions (user_id, referral_id, order_id, transaction_type, amount, description)
       VALUES (?, ?, ?, 'referral_referrer_bonus', ?, ?)`
    ).run(
      referrerUserId,
      referralId,
      orderId,
      referrerBonus,
      `Referral bonus earned for verified friend order ${order.order_number}`
    );
  }
  if (refereeBonus > 0) {
    db.prepare(
      `INSERT INTO reward_transactions (user_id, referral_id, order_id, transaction_type, amount, description)
       VALUES (?, ?, ?, 'referral_referee_bonus', ?, ?)`
    ).run(
      referredUserId,
      referralId,
      orderId,
      refereeBonus,
      `Welcome referral bonus credited on verified order ${order.order_number}`
    );
  }
}

function mapCustomerReferralRow(r: Record<string, unknown>, includeEmails = false): CustomerReferralRecord {
  return {
    id: Number(r.id),
    referrerUserId: Number(r.referrer_user_id),
    referrerName: r.referrer_name ? String(r.referrer_name) : undefined,
    referrerEmail: includeEmails && r.referrer_email ? String(r.referrer_email) : undefined,
    referredUserId: Number(r.referred_user_id),
    referredName: String(r.referred_name || 'Customer'),
    referredEmail: includeEmails && r.referred_email ? String(r.referred_email) : undefined,
    referralCodeUsed: String(r.referral_code_used || ''),
    status: (String(r.status || 'registered') as CustomerReferralRecord['status']),
    blockReason: String(r.block_reason || ''),
    qualifyingOrderId: r.qualifying_order_id ? Number(r.qualifying_order_id) : null,
    qualifyingOrderNumber: String(r.qualifying_order_number || ''),
    qualifyingOrderAmount: Number(r.qualifying_order_amount || 0),
    referrerRewardAmount: Number(r.referrer_reward_amount || 0),
    refereeRewardAmount: Number(r.referee_reward_amount || 0),
    rewardedAt: r.rewarded_at ? String(r.rewarded_at) : null,
    createdAt: String(r.created_at || ''),
  };
}

export function getCustomerReferralOverview(
  userId: number,
  referralCode: string,
  baseUrl: string
): {
  referralCode: string;
  referralLink: string;
  rewardBalance: number;
  totalEarnedRewards: number;
  pendingReferralRewards: number;
  referralStats: {
    totalInvited: number;
    registeredCount: number;
    rewardedCount: number;
    blockedCount: number;
  };
  eligibilityConfig: ReferralProgramConfig;
  referralHistory: CustomerReferralRecord[];
  rewardTransactions: RewardTransactionRecord[];
} {
  const eligibilityConfig = getReferralProgramConfig();
  const referralLink = baseUrl ? `${baseUrl.replace(/\/$/, '')}/?ref=${encodeURIComponent(referralCode)}` : `/?ref=${encodeURIComponent(referralCode)}`;

  const refRows = db
    .prepare(
      `SELECT cr.*, u.name AS referred_name
       FROM customer_referrals cr
       JOIN users u ON u.id = cr.referred_user_id
       WHERE cr.referrer_user_id = ?
       ORDER BY cr.id DESC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  const referralHistory = refRows.map((r) => mapCustomerReferralRow(r, false));

  const txRows = db
    .prepare(
      `SELECT id, user_id, referral_id, order_id, transaction_type, amount, description, created_at
       FROM reward_transactions
       WHERE user_id = ?
       ORDER BY id DESC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  const rewardTransactions: RewardTransactionRecord[] = txRows.map((t) => ({
    id: Number(t.id),
    userId: Number(t.user_id),
    referralId: t.referral_id ? Number(t.referral_id) : null,
    orderId: t.order_id ? Number(t.order_id) : null,
    transactionType: String(t.transaction_type) as RewardTransactionRecord['transactionType'],
    amount: Number(t.amount || 0),
    description: String(t.description || ''),
    createdAt: String(t.created_at || ''),
  }));

  const rewardBalance = Math.max(
    0,
    Number(rewardTransactions.reduce((sum, tx) => sum + tx.amount, 0).toFixed(2))
  );
  const totalEarnedRewards = Number(
    rewardTransactions
      .filter((tx) => tx.amount > 0)
      .reduce((sum, tx) => sum + tx.amount, 0)
      .toFixed(2)
  );

  const pendingCount = referralHistory.filter(
    (r) => r.status === 'registered' || r.status === 'pending_order'
  ).length;

  return {
    referralCode,
    referralLink,
    rewardBalance,
    totalEarnedRewards,
    pendingReferralRewards: pendingCount * eligibilityConfig.referrerRewardAmount,
    referralStats: {
      totalInvited: referralHistory.length,
      registeredCount: referralHistory.filter((r) => r.status !== 'blocked').length,
      rewardedCount: referralHistory.filter((r) => r.status === 'rewarded').length,
      blockedCount: referralHistory.filter((r) => r.status === 'blocked').length,
    },
    eligibilityConfig,
    referralHistory,
    rewardTransactions,
  };
}

export function listAdminReferrals(): CustomerReferralRecord[] {
  const rows = db
    .prepare(
      `SELECT cr.*,
              ur.name AS referrer_name, ur.email AS referrer_email,
              ud.name AS referred_name, ud.email AS referred_email
       FROM customer_referrals cr
       JOIN users ur ON ur.id = cr.referrer_user_id
       JOIN users ud ON ud.id = cr.referred_user_id
       ORDER BY cr.id DESC`
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => mapCustomerReferralRow(r, true));
}

// ==================== 5. SUPPORT CENTER SETTINGS (ADMIN CONTROLLED PHONE) ====================

export function validateSupportPhone(rawPhone: string): {
  valid: boolean;
  display: string;
  dialable: string;
  error?: string;
} {
  const display = String(rawPhone || '').trim();
  if (!display) {
    return { valid: false, display: '', dialable: '', error: 'Customer Support Phone Number is required.' };
  }
  const stripped = display.replace(/[\s\-().]/g, '');
  if (!/^\+?[0-9]{7,15}$/.test(stripped)) {
    return {
      valid: false,
      display,
      dialable: '',
      error: 'Enter a valid phone number (7 to 15 digits, optional leading +, spaces or dashes allowed).',
    };
  }
  if (/^\+?0+$/.test(stripped)) {
    return {
      valid: false,
      display,
      dialable: '',
      error: 'Enter a real active customer support phone number.',
    };
  }
  return { valid: true, display, dialable: stripped };
}

function validateSupportEmail(rawEmail: string): { valid: boolean; email: string; error?: string } {
  const trimmed = String(rawEmail || '').trim().toLowerCase();
  if (!trimmed) {
    return { valid: true, email: '' };
  }
  if (trimmed.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return {
      valid: false,
      email: '',
      error: 'Enter a valid Customer Care Email address (e.g. support@yourdomain.com).',
    };
  }
  return { valid: true, email: trimmed };
}

export function getSupportCenterSettings(): SupportCenterSettings {
  const row = db
    .prepare(`SELECT value_json, updated_at FROM admin_settings WHERE key = 'support_center_settings'`)
    .get() as { value_json: string; updated_at?: string } | undefined;

  if (!row) {
    return {
      supportEnabled: false,
      supportPhone: '',
      supportEmail: '',
      supportHours: '',
      supportNote: '',
      isCallable: false,
      dialablePhone: '',
    };
  }

  try {
    const parsed = JSON.parse(row.value_json) as Partial<SupportCenterSettings>;
    const rawPhone = String(parsed.supportPhone || '').trim();
    const checked = validateSupportPhone(rawPhone);
    const supportEnabled = Boolean(parsed.supportEnabled);
    const isCallable = supportEnabled && checked.valid;
    const rawEmail = String(parsed.supportEmail || '').trim();
    const emailChecked = validateSupportEmail(rawEmail);
    return {
      supportEnabled,
      supportPhone: checked.valid ? checked.display : '',
      supportEmail: emailChecked.valid ? emailChecked.email : '',
      supportHours: String(parsed.supportHours || '').trim(),
      supportNote: String(parsed.supportNote || '').trim(),
      isCallable,
      dialablePhone: isCallable ? checked.dialable : '',
      updatedAt: parsed.updatedAt || row.updated_at || undefined,
      updatedBy: parsed.updatedBy ? String(parsed.updatedBy) : undefined,
    };
  } catch {
    return {
      supportEnabled: false,
      supportPhone: '',
      supportEmail: '',
      supportHours: '',
      supportNote: '',
      isCallable: false,
      dialablePhone: '',
    };
  }
}

export function saveSupportCenterSettings(
  input: Record<string, unknown>,
  actorEmail: string
): { settings?: SupportCenterSettings; error?: string; statusCode?: number } {
  const current = getSupportCenterSettings();
  const rawPhone =
    input.supportPhone !== undefined ? String(input.supportPhone || '').trim() : current.supportPhone;
  const rawEmail =
    input.supportEmail !== undefined ? String(input.supportEmail || '').trim() : String(current.supportEmail || '');

  let storedPhone = '';
  if (rawPhone) {
    const validation = validateSupportPhone(rawPhone);
    if (!validation.valid) {
      return { error: validation.error, statusCode: 400 };
    }
    storedPhone = validation.display;
  }

  const emailValidation = validateSupportEmail(rawEmail);
  if (!emailValidation.valid) {
    return { error: emailValidation.error, statusCode: 400 };
  }
  const storedEmail = emailValidation.email;

  const hasExplicitEnabled = input.supportEnabled !== undefined;
  const nextEnabled = hasExplicitEnabled ? Boolean(input.supportEnabled) : Boolean(storedPhone);

  if (hasExplicitEnabled && nextEnabled && !storedPhone) {
    return {
      error: 'A valid Customer Care Phone Number is required when phone support is enabled.',
      statusCode: 400,
    };
  }

  const nextPayload = {
    supportEnabled: Boolean(storedPhone) && nextEnabled,
    supportPhone: storedPhone,
    supportEmail: storedEmail,
    supportHours: String(input.supportHours ?? current.supportHours).trim().slice(0, 140),
    supportNote: String(input.supportNote ?? current.supportNote).trim().slice(0, 400),
    updatedAt: new Date().toISOString(),
    updatedBy: actorEmail,
  };

  runSavepoint('save_support_settings', () => {
    db.prepare(
      `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at)
       VALUES ('support_center_settings', ?, datetime('now'))`
    ).run(JSON.stringify(nextPayload));

    // Synchronize website_settings contact fields so legacy references never drift out of sync
    const wsRow = db.prepare(`SELECT value_json FROM admin_settings WHERE key = 'website_settings'`).get() as
      | { value_json: string }
      | undefined;
    if (wsRow) {
      try {
        const ws = JSON.parse(wsRow.value_json) as Record<string, unknown>;
        ws.supportPhone = nextPayload.supportEnabled && storedPhone ? storedPhone : '';
        if (input.supportEmail !== undefined) {
          ws.supportEmail = storedEmail;
        }
        db.prepare(
          `UPDATE admin_settings SET value_json = ?, updated_at = datetime('now') WHERE key = 'website_settings'`
        ).run(JSON.stringify(ws));
      } catch {
        // ignore malformed json
      }
    }
  });

  return { settings: getSupportCenterSettings() };
}
