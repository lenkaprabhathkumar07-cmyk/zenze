import crypto from 'node:crypto';
import { db } from './db.ts';
import { getStaffById, listParcels, recalculateSalaryRecord } from './business.ts';
import type {
  AdminReturnsSummary,
  DriverPickupDashboardData,
  DriverPickupTask,
  ExchangeStockOption,
  ProductType,
  ReturnEligibilityInfo,
  ReturnExchangeRecord,
  ReturnImageRecord,
  ReturnLifecycleStatus,
  ReturnPickupRecord,
  ReturnReasonCode,
  ReturnRefundCalculation,
  ReturnRefundRecord,
  ReturnRequestDetail,
  ReturnRequestItemRecord,
  ReturnRequestType,
  ReturnStatusHistoryRecord,
} from '../shared/types.ts';

export const DEFAULT_APP_TIMEZONE = 'Asia/Kolkata';

export function getAppTimezone(): string {
  const configured = String(process.env.APP_TIMEZONE || DEFAULT_APP_TIMEZONE).trim();
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: configured }).format(new Date());
    return configured;
  } catch {
    return DEFAULT_APP_TIMEZONE;
  }
}

function getZonedDateParts(ms: number, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ms));
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Computes the UTC epoch ms corresponding to the end of the Nth calendar day
 * (23:59:59.999 local time) after `deliveredMs` in `timeZone`, handling month/year
 * rollovers, leap years, and DST transitions accurately.
 */
export function computeThreeCalendarDayDeadline(
  deliveredMs: number,
  timeZone: string = getAppTimezone(),
  calendarDays = 3
): number {
  if (!Number.isFinite(deliveredMs)) return NaN;
  const start = getZonedDateParts(deliveredMs, timeZone);
  const targetCalendar = new Date(Date.UTC(start.year, start.month - 1, start.day + calendarDays));
  const tYear = targetCalendar.getUTCFullYear();
  const tMonth = targetCalendar.getUTCMonth() + 1;
  const tDay = targetCalendar.getUTCDate();

  // Target local wall clock: tYear-tMonth-tDay 23:59:59.999 in `timeZone`.
  const targetWallUtc = Date.UTC(tYear, tMonth - 1, tDay, 23, 59, 59, 999);
  let guess = targetWallUtc;
  // Two-pass offset adjustment handles DST boundaries cleanly.
  for (let i = 0; i < 3; i++) {
    const p = getZonedDateParts(guess, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 999);
    const offset = asUtc - guess;
    const next = targetWallUtc - offset;
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

export function formatDeadlineInTimezone(ms: number, timeZone: string = getAppTimezone()): string {
  if (!Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).format(new Date(ms));
}

export const RETURN_REASON_CATALOG: Record<
  ReturnReasonCode,
  { label: string; isStatutory: boolean; customStitchingAllowed: boolean; readyToShipAllowed: boolean }
> = {
  damaged_product: {
    label: 'Damaged product',
    isStatutory: true,
    customStitchingAllowed: true,
    readyToShipAllowed: true,
  },
  wrong_product: {
    label: 'Wrong product received',
    isStatutory: true,
    customStitchingAllowed: true,
    readyToShipAllowed: true,
  },
  not_as_described: {
    label: 'Colour or design difference',
    isStatutory: true,
    customStitchingAllowed: true,
    readyToShipAllowed: true,
  },
  defective_stitching: {
    label: 'Defective stitching',
    isStatutory: true,
    customStitchingAllowed: true,
    readyToShipAllowed: false,
  },
  incorrect_measurements: {
    label: 'Incorrect measurements against confirmed specifications',
    isStatutory: true,
    customStitchingAllowed: true,
    readyToShipAllowed: false,
  },
  size_fit: {
    label: 'Size or fitting issue',
    isStatutory: false,
    customStitchingAllowed: true,
    readyToShipAllowed: true,
  },
  quality_issue: {
    label: 'Quality issue',
    isStatutory: true,
    customStitchingAllowed: true,
    readyToShipAllowed: true,
  },
  changed_mind: {
    label: 'Customer changed mind',
    isStatutory: false,
    customStitchingAllowed: false,
    readyToShipAllowed: true,
  },
  other: {
    label: 'Other',
    isStatutory: false,
    customStitchingAllowed: true,
    readyToShipAllowed: true,
  },
};

export const CANONICAL_RETURN_STATUSES: ReturnLifecycleStatus[] = [
  'Return Requested',
  'Approved',
  'Admin Review',
  'Return Approved',
  'Pickup Assigned',
  'Pickup Scheduled',
  'Driver On The Way',
  'Return In Transit',
  'Dress Collected',
  'Received',
  'Received at Inspection Location',
  'Verified',
  'Quality Inspection',
  'Refund Processing',
  'Refunded',
  'Refund Completed',
  'Rejected',
  'Return Rejected',
];

export const VALID_RETURN_STATUSES: ReturnLifecycleStatus[] = [
  ...CANONICAL_RETURN_STATUSES,
  'Request Submitted',
  'Under Review',
  'Product Picked Up',
  'Product Received',
  'Quality Check',
  'Exchange Processing',
  'Exchange Shipped',
  'Exchange Delivered',
];

export function parseTimestampMs(raw: string | null | undefined): number {
  const s = String(raw || '').trim();
  if (!s) return NaN;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)
    ? s.replace(' ', 'T') + 'Z'
    : s;
  return Date.parse(normalized);
}

export function isSafeReturnImageUrl(url: string): boolean {
  const clean = String(url || '').trim();
  if (!clean) return false;
  return clean.startsWith('/uploads/');
}

export function computeOrderItemEligibility(params: {
  orderStatus: string;
  deliveredAt: string | null | undefined;
  orderItemId: number;
  productType: ProductType;
  nowMs?: number;
  timeZone?: string;
}): ReturnEligibilityInfo {
  const nowMs = params.nowMs ?? Date.now();
  const timeZone = params.timeZone || getAppTimezone();
  const isDelivered = String(params.orderStatus) === 'Delivered';
  const deliveredMs = parseTimestampMs(params.deliveredAt);
  const hasValidDeliveryTs = isDelivered && Number.isFinite(deliveredMs);
  const deadlineMs = hasValidDeliveryTs ? computeThreeCalendarDayDeadline(deliveredMs, timeZone, 3) : NaN;
  const withinStandardWindow = Number.isFinite(deadlineMs) ? nowMs <= deadlineMs : false;
  const remainingMs = Number.isFinite(deadlineMs) ? Math.max(0, deadlineMs - nowMs) : 0;

  const activeRow = db
    .prepare(
      `SELECT rr.id, rr.return_number, rr.allow_re_request
       FROM return_request_items rri
       JOIN return_requests rr ON rr.id = rri.return_request_id
       WHERE rri.order_item_id = ?
       ORDER BY rr.id DESC
       LIMIT 1`
    )
    .get(params.orderItemId) as { id: number; return_number: string; allow_re_request?: number } | undefined;

  const allowReRequest = Boolean(activeRow && Number(activeRow.allow_re_request || 0) === 1);
  const hasActiveRequest = Boolean(activeRow) && !allowReRequest;
  const isCustomStitching = params.productType === 'custom_stitching';

  let blockedReason: string | null = null;
  if (!isDelivered) {
    blockedReason = 'Return requests are only available after the order has been delivered.';
  } else if (!hasValidDeliveryTs) {
    blockedReason = 'Delivery date is not recorded yet. Please contact Customer Care.';
  } else if (!withinStandardWindow) {
    blockedReason = 'Return period has expired. Returns are accepted only within 3 calendar days of delivery.';
  } else if (hasActiveRequest) {
    blockedReason = `A return request (${activeRow!.return_number}) has already been submitted for this order item.`;
  }

  const canReturnNow = isDelivered && hasValidDeliveryTs && withinStandardWindow && !hasActiveRequest;

  return {
    orderItemId: params.orderItemId,
    isDelivered,
    deliveredAt: hasValidDeliveryTs ? new Date(deliveredMs).toISOString() : null,
    returnDeadlineAt: Number.isFinite(deadlineMs) ? new Date(deadlineMs).toISOString() : null,
    returnDeadlineFormatted: Number.isFinite(deadlineMs) ? formatDeadlineInTimezone(deadlineMs, timeZone) : null,
    returnDeadlineTimezone: timeZone,
    withinStandardWindow: hasValidDeliveryTs ? withinStandardWindow : false,
    remainingMs,
    hasActiveRequest,
    activeReturnId: activeRow ? Number(activeRow.id) : null,
    activeReturnNumber: activeRow ? String(activeRow.return_number) : null,
    isCustomStitching,
    canSubmitStandardReturn: canReturnNow,
    canSubmitStandardExchange: false,
    canSubmitStatutoryComplaint: canReturnNow,
    allowReRequest,
    blockedReason,
  };
}

export function getExchangeStockOptionsForOrderItem(
  orderItemId: number,
  requiredQty: number
): ExchangeStockOption[] {
  const itemRow = db
    .prepare(`SELECT product_id FROM order_items WHERE id = ?`)
    .get(orderItemId) as { product_id: number | null } | undefined;
  if (!itemRow || !itemRow.product_id) return [];

  const variants = db
    .prepare(
      `SELECT id, color_name, color_hex
       FROM product_variants
       WHERE product_id = ? AND is_enabled = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all(Number(itemRow.product_id)) as Array<{ id: number; color_name: string; color_hex: string }>;

  return variants.map((v) => {
    const imgRow = db
      .prepare(
        `SELECT image_url FROM variant_images WHERE variant_id = ? ORDER BY is_primary DESC, sort_order ASC LIMIT 1`
      )
      .get(Number(v.id)) as { image_url: string } | undefined;

    const invRows = db
      .prepare(
        `SELECT i.size_code, i.stock_qty
         FROM inventory i
         LEFT JOIN sizes s ON s.code = i.size_code
         WHERE i.variant_id = ? AND COALESCE(i.is_enabled, 1) = 1
         ORDER BY COALESCE(s.sort_order, 99) ASC, i.id ASC`
      )
      .all(Number(v.id)) as Array<{ size_code: string; stock_qty: number }>;

    return {
      variantId: Number(v.id),
      colorName: String(v.color_name),
      colorHex: String(v.color_hex),
      imageUrl: imgRow ? String(imgRow.image_url) : '',
      sizes: invRows.map((inv) => ({
        sizeCode: String(inv.size_code),
        stockQty: Number(inv.stock_qty),
        inStock: Number(inv.stock_qty) >= Math.max(1, requiredQty),
      })),
    };
  });
}

export function recordCustomerReturnNotification(params: {
  orderId: number;
  userId: number;
  customerPhone: string;
  returnNumber: string;
  status: string;
  message: string;
}): void {
  db.prepare(
    `INSERT INTO notifications (
      order_id, user_id, channel, recipient_phone, template_name,
      message_body, measurement_link, api_status, error_detail, sent_at
    ) VALUES (?, ?, 'system', ?, 'zenkart_return_update', ?, '', 'sent', '', datetime('now'))`
  ).run(
    params.orderId,
    params.userId,
    params.customerPhone,
    `[${params.returnNumber} · ${params.status}] ${params.message}`
  );
}

export function hydrateReturnRequest(
  row: Record<string, unknown>,
  includeAdminFields: boolean
): ReturnRequestDetail {
  const id = Number(row.id);

  const orderRow = db
    .prepare(
      `SELECT order_number, customer_name, customer_email, customer_phone, delivery_address_json,
              total_amount, amount_paid, payment_status, order_status, created_at, delivered_at
       FROM orders WHERE id = ?`
    )
    .get(Number(row.order_id)) as Record<string, unknown> | undefined;

  const itemRows = db
    .prepare(`SELECT * FROM return_request_items WHERE return_request_id = ? ORDER BY id ASC`)
    .all(id) as Array<Record<string, unknown>>;

  const imageRows = db
    .prepare(`SELECT * FROM return_images WHERE return_request_id = ? ORDER BY id ASC`)
    .all(id) as Array<Record<string, unknown>>;

  const historyRows = db
    .prepare(
      includeAdminFields
        ? `SELECT * FROM return_status_history WHERE return_request_id = ? ORDER BY created_at ASC, id ASC`
        : `SELECT * FROM return_status_history WHERE return_request_id = ? AND internal_only = 0 ORDER BY created_at ASC, id ASC`
    )
    .all(id) as Array<Record<string, unknown>>;

  const pickupRow = db
    .prepare(`SELECT * FROM return_pickups WHERE return_request_id = ?`)
    .get(id) as Record<string, unknown> | undefined;

  const refundRow = db
    .prepare(`SELECT * FROM refund_records WHERE return_request_id = ?`)
    .get(id) as Record<string, unknown> | undefined;

  const calcRow = db
    .prepare(`SELECT * FROM refund_calculations WHERE return_request_id = ?`)
    .get(id) as Record<string, unknown> | undefined;

  const exchangeRow = db
    .prepare(`SELECT * FROM exchange_records WHERE return_request_id = ?`)
    .get(id) as Record<string, unknown> | undefined;

  const items: ReturnRequestItemRecord[] = itemRows.map((it) => ({
    id: Number(it.id),
    returnRequestId: id,
    orderItemId: Number(it.order_item_id),
    productId: Number(it.product_id),
    variantId: Number(it.variant_id),
    productName: String(it.product_name),
    productType: it.product_type as ProductType,
    colorName: String(it.color_name),
    colorImageUrl: String(it.color_image_url),
    sizeCode: String(it.size_code),
    quantity: Number(it.quantity),
    purchaseUnitPrice: Number(it.purchase_unit_price),
    purchaseLineTotal: Number(it.purchase_line_total),
  }));

  const images: ReturnImageRecord[] = imageRows.map((im) => ({
    id: Number(im.id),
    returnRequestId: id,
    imageUrl: String(im.image_url),
    caption: String(im.caption || ''),
    createdAt: String(im.created_at),
  }));

  const history: ReturnStatusHistoryRecord[] = historyRows.map((h) => ({
    id: Number(h.id),
    returnRequestId: id,
    status: String(h.status),
    note: String(h.note || ''),
    internalOnly: Boolean(h.internal_only),
    actorRole: h.actor_role as 'customer' | 'admin' | 'driver' | 'system',
    actorEmail: includeAdminFields ? String(h.actor_email || '') : undefined,
    createdAt: String(h.created_at),
  }));

  const pickup: ReturnPickupRecord | null = pickupRow
    ? {
        id: Number(pickupRow.id),
        returnRequestId: id,
        pickupDate: String(pickupRow.pickup_date || ''),
        pickupSlot: String(pickupRow.pickup_slot || ''),
        courierPartner: String(pickupRow.courier_partner || ''),
        trackingNumber: String(pickupRow.tracking_number || ''),
        pickupStatus: pickupRow.pickup_status as ReturnPickupRecord['pickupStatus'],
        assignedStaffId: pickupRow.assigned_staff_id ? Number(pickupRow.assigned_staff_id) : null,
        assignedStaffCode: String(pickupRow.assigned_staff_code || ''),
        assignedStaffName: String(pickupRow.assigned_staff_name || ''),
        assignedAt: pickupRow.assigned_at ? String(pickupRow.assigned_at) : null,
        acceptedAt: pickupRow.accepted_at ? String(pickupRow.accepted_at) : null,
        driverOnTheWayAt: pickupRow.driver_on_the_way_at ? String(pickupRow.driver_on_the_way_at) : null,
        scheduledAt: pickupRow.scheduled_at ? String(pickupRow.scheduled_at) : null,
        pickedUpAt: pickupRow.picked_up_at ? String(pickupRow.picked_up_at) : null,
        receivedAt: pickupRow.received_at ? String(pickupRow.received_at) : null,
        pickupConfirmedAt: pickupRow.pickup_confirmed_at ? String(pickupRow.pickup_confirmed_at) : null,
        pickupConfirmedBy: String(pickupRow.pickup_confirmed_by || ''),
        confirmationPhotoUrl: String(pickupRow.confirmation_photo_url || ''),
        collectedDate: String(pickupRow.collected_date || ''),
        collectedTime: String(pickupRow.collected_time || ''),
        pickupIncentiveAmount: Number(pickupRow.pickup_incentive_amount || 0),
        notes: String(pickupRow.notes || ''),
        updatedBy: includeAdminFields ? String(pickupRow.updated_by || '') : '',
        updatedAt: String(pickupRow.updated_at),
      }
    : null;

  const refund: ReturnRefundRecord | null = refundRow
    ? {
        id: Number(refundRow.id),
        returnRequestId: id,
        orderId: Number(refundRow.order_id),
        paymentId: refundRow.payment_id ? Number(refundRow.payment_id) : null,
        refundId: refundRow.refund_id ? Number(refundRow.refund_id) : null,
        amount: Number(refundRow.amount),
        refundMode: refundRow.refund_mode as ReturnRefundRecord['refundMode'],
        status: refundRow.status as ReturnRefundRecord['status'],
        transactionReference: String(refundRow.transaction_reference || ''),
        initiatedAt: refundRow.initiated_at ? String(refundRow.initiated_at) : null,
        completedAt: refundRow.completed_at ? String(refundRow.completed_at) : null,
        processedByAdmin: includeAdminFields ? String(refundRow.processed_by_admin || '') : '',
        notes: String(refundRow.notes || ''),
        updatedAt: String(refundRow.updated_at),
      }
    : null;

  const refundCalculation: ReturnRefundCalculation | null = calcRow
    ? {
        id: Number(calcRow.id),
        returnRequestId: id,
        orderId: Number(calcRow.order_id),
        orderItemId: Number(calcRow.order_item_id),
        productId: Number(calcRow.product_id),
        customerPaidAmount: Number(calcRow.customer_paid_amount),
        productSellingPrice: Number(calcRow.product_selling_price),
        returnPickupCharge: Number(calcRow.return_pickup_charge),
        otherDisclosedDeductions: Number(calcRow.other_disclosed_deductions),
        applicableDeductions: Number(calcRow.applicable_deductions),
        deductionDisclosed: Boolean(calcRow.deduction_disclosed),
        deductionReason: String(calcRow.deduction_reason || ''),
        finalRefundAmount: Number(calcRow.final_refund_amount),
        createdAt: String(calcRow.created_at),
      }
    : null;

  const exchange: ReturnExchangeRecord | null = exchangeRow
    ? {
        id: Number(exchangeRow.id),
        returnRequestId: id,
        orderId: Number(exchangeRow.order_id),
        originalOrderItemId: Number(exchangeRow.original_order_item_id),
        replacementProductId: Number(exchangeRow.replacement_product_id),
        replacementVariantId: Number(exchangeRow.replacement_variant_id),
        replacementColorName: String(exchangeRow.replacement_color_name),
        replacementSizeCode: String(exchangeRow.replacement_size_code),
        stockVerified: Boolean(exchangeRow.stock_verified),
        stockQtySnapshot: Number(exchangeRow.stock_qty_snapshot || 0),
        status: exchangeRow.status as ReturnExchangeRecord['status'],
        courierName: String(exchangeRow.courier_name || ''),
        trackingNumber: String(exchangeRow.tracking_number || ''),
        shippedAt: exchangeRow.shipped_at ? String(exchangeRow.shipped_at) : null,
        deliveredAt: exchangeRow.delivered_at ? String(exchangeRow.delivered_at) : null,
        notes: String(exchangeRow.notes || ''),
        updatedAt: String(exchangeRow.updated_at),
      }
    : null;

  let parsedAddress: Record<string, unknown> = {};
  if (orderRow?.delivery_address_json) {
    try {
      parsedAddress = JSON.parse(String(orderRow.delivery_address_json)) as Record<string, unknown>;
    } catch {
      parsedAddress = {};
    }
  }

  return {
    id,
    returnNumber: String(row.return_number),
    orderId: Number(row.order_id),
    orderNumber: orderRow ? String(orderRow.order_number) : '',
    userId: Number(row.user_id),
    requestType: row.request_type as ReturnRequestType,
    reasonCode: row.reason_code as ReturnReasonCode,
    reasonLabel: String(row.reason_label),
    customerExplanation: String(row.customer_explanation),
    isStatutoryException: Boolean(row.is_statutory_exception),
    isCustomStitching: Boolean(row.is_custom_stitching),
    deliveredAtSnapshot: String(row.delivered_at_snapshot),
    returnDeadlineAt: String(row.return_deadline_at),
    pickupDeadlineAt: row.pickup_deadline_at ? String(row.pickup_deadline_at) : null,
    pickupConfirmedAt: row.pickup_confirmed_at ? String(row.pickup_confirmed_at) : null,
    refundDeadlineAt: row.refund_deadline_at ? String(row.refund_deadline_at) : null,
    assignedStaffId: row.assigned_staff_id ? Number(row.assigned_staff_id) : pickup?.assignedStaffId ?? null,
    assignedStaffCode: String(row.assigned_staff_code || pickup?.assignedStaffCode || ''),
    assignedStaffName: String(row.assigned_staff_name || pickup?.assignedStaffName || ''),
    refundRejectionReason: String(row.refund_rejection_reason || ''),
    status: row.status as ReturnLifecycleStatus,
    customerComment: String(row.customer_comment || ''),
    adminNotes: includeAdminFields ? String(row.admin_notes || '') : undefined,
    rejectionReason: String(row.rejection_reason || ''),
    inspectionStatus: row.inspection_status as 'pending' | 'passed' | 'failed',
    inspectionNotes: String(row.inspection_notes || ''),
    itemCondition: String(row.item_condition || ''),
    conditionNotes: String(row.condition_notes || ''),
    conditionRecordedAt: row.condition_recorded_at ? String(row.condition_recorded_at) : null,
    createdByRole: String(row.created_by_role || 'customer'),
    createdByEmail: includeAdminFields ? String(row.created_by_email || '') : undefined,
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    inTransitAt: row.in_transit_at ? String(row.in_transit_at) : null,
    receivedAt: row.received_at ? String(row.received_at) : null,
    verifiedAt: row.verified_at ? String(row.verified_at) : null,
    refundedAt: row.refunded_at ? String(row.refunded_at) : null,
    rejectedAt: row.rejected_at ? String(row.rejected_at) : null,
    refundApproved: Boolean(row.refund_approved),
    escalatedToAdmin: includeAdminFields ? Boolean(row.escalated_to_admin) : undefined,
    escalationNote: includeAdminFields ? String(row.escalation_note || '') : undefined,
    escalatedBy: includeAdminFields ? String(row.escalated_by || '') : undefined,
    escalatedAt: includeAdminFields ? (row.escalated_at ? String(row.escalated_at) : null) : undefined,
    hasOriginalPackaging: Boolean(row.has_original_packaging),
    allowReRequest: Boolean(row.allow_re_request),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    customer:
      includeAdminFields && orderRow
        ? {
            name: String(orderRow.customer_name),
            email: String(orderRow.customer_email),
            phone: String(orderRow.customer_phone),
            deliveryAddress: parsedAddress,
          }
        : undefined,
    orderSummary: orderRow
      ? {
          orderDate: String(orderRow.created_at),
          deliveredAt: orderRow.delivered_at ? String(orderRow.delivered_at) : null,
          totalAmount: Number(orderRow.total_amount),
          amountPaid: Number(orderRow.amount_paid),
          paymentStatus: String(orderRow.payment_status),
          orderStatus: String(orderRow.order_status),
        }
      : undefined,
    items,
    images,
    history,
    pickup,
    refund,
    refundCalculation,
    exchange,
  };
}

export function getCustomerReturnRequests(userId: number): ReturnRequestDetail[] {
  const rows = db
    .prepare(`SELECT * FROM return_requests WHERE user_id = ? ORDER BY created_at DESC, id DESC`)
    .all(userId) as Array<Record<string, unknown>>;
  return rows.map((r) => hydrateReturnRequest(r, false));
}

export function getAdminReturnsDashboard(
  filterOrOpts:
    | string
    | { filter?: string; q?: string; refundStatus?: string; dateFrom?: string; dateTo?: string } = 'all'
): {
  summary: AdminReturnsSummary;
  requests: ReturnRequestDetail[];
} {
  const opts = typeof filterOrOpts === 'string' ? { filter: filterOrOpts } : filterOrOpts;
  const filter = opts.filter || 'all';

  const allRows = db
    .prepare(`SELECT * FROM return_requests ORDER BY created_at DESC, id DESC`)
    .all() as Array<Record<string, unknown>>;
  const allHydrated = allRows.map((r) => hydrateReturnRequest(r, true));

  const pendingStatuses = new Set(['Return Requested', 'Admin Review', 'Request Submitted', 'Under Review']);
  const pickupPendingStatuses = new Set([
    'Return Approved',
    'Approved',
    'Pickup Assigned',
    'Pickup Scheduled',
    'Driver On The Way',
  ]);
  const collectedStatuses = new Set([
    'Return In Transit',
    'Dress Collected',
    'Product Picked Up',
    'Received',
    'Received at Inspection Location',
    'Product Received',
    'Verified',
    'Quality Inspection',
    'Quality Check',
  ]);
  const inspectionPendingStatuses = new Set([
    'Return In Transit',
    'Dress Collected',
    'Product Picked Up',
    'Received',
    'Received at Inspection Location',
    'Product Received',
  ]);
  const approvedStatuses = new Set([...pickupPendingStatuses, ...collectedStatuses]);
  const completedStatuses = new Set(['Refunded', 'Refund Completed', 'Exchange Delivered']);
  const rejectedStatuses = new Set(['Return Rejected', 'Rejected']);

  const summary: AdminReturnsSummary = {
    totalRequests: allHydrated.length,
    pendingRequests: allHydrated.filter((r) => pendingStatuses.has(r.status)).length,
    approvedReturns: allHydrated.filter((r) => approvedStatuses.has(r.status)).length,
    pickupPending: allHydrated.filter((r) => pickupPendingStatuses.has(r.status)).length,
    dressesCollected: allHydrated.filter((r) => Boolean(r.pickupConfirmedAt) || collectedStatuses.has(r.status)).length,
    inspectionPending: allHydrated.filter(
      (r) => inspectionPendingStatuses.has(r.status) || (r.status === 'Quality Inspection' && r.inspectionStatus === 'pending')
    ).length,
    refundsPending: allHydrated.filter(
      (r) =>
        r.status === 'Refund Processing' ||
        r.status === 'Verified' ||
        (r.status === 'Quality Inspection' && r.inspectionStatus === 'passed' && r.requestType === 'return') ||
        (r.refund && r.refund.status === 'processing')
    ).length,
    completedReturns: allHydrated.filter((r) => completedStatuses.has(r.status)).length,
    rejectedRequests: allHydrated.filter((r) => rejectedStatuses.has(r.status)).length,
    refundsRejected: allHydrated.filter(
      (r) => r.refund?.status === 'rejected' || Boolean(r.refundRejectionReason)
    ).length,
    exchangeRequests: allHydrated.filter((r) => r.requestType === 'exchange').length,
  };

  let requests = allHydrated;
  if (filter === 'pending') {
    requests = requests.filter((r) => pendingStatuses.has(r.status));
  } else if (filter === 'approved') {
    requests = requests.filter((r) => approvedStatuses.has(r.status));
  } else if (filter === 'pickup_pending') {
    requests = requests.filter((r) => pickupPendingStatuses.has(r.status));
  } else if (filter === 'collected') {
    requests = requests.filter((r) => Boolean(r.pickupConfirmedAt) || collectedStatuses.has(r.status));
  } else if (filter === 'inspection_pending') {
    requests = requests.filter(
      (r) => inspectionPendingStatuses.has(r.status) || (r.status === 'Quality Inspection' && r.inspectionStatus === 'pending')
    );
  } else if (filter === 'refund_processing') {
    requests = requests.filter(
      (r) =>
        r.status === 'Refund Processing' ||
        (r.status === 'Quality Inspection' && r.inspectionStatus === 'passed' && r.requestType === 'return') ||
        (r.refund && r.refund.status === 'processing')
    );
  } else if (filter === 'completed') {
    requests = requests.filter((r) => completedStatuses.has(r.status));
  } else if (filter === 'rejected') {
    requests = requests.filter((r) => rejectedStatuses.has(r.status));
  }

  if (opts.q && opts.q.trim()) {
    const q = opts.q.trim().toLowerCase();
    requests = requests.filter((r) => {
      const fields = [
        r.returnNumber,
        r.orderNumber,
        r.customer?.name || '',
        r.customer?.email || '',
        r.customer?.phone || '',
        r.assignedStaffName,
        r.assignedStaffCode,
        ...r.items.map((i) => i.productName),
      ];
      return fields.some((f) => f.toLowerCase().includes(q));
    });
  }

  if (opts.refundStatus && opts.refundStatus !== 'all') {
    requests = requests.filter((r) => {
      const st = r.refund?.status || 'pending';
      return st === opts.refundStatus;
    });
  }

  if (opts.dateFrom && opts.dateFrom.trim()) {
    const fromStr = opts.dateFrom.trim();
    requests = requests.filter((r) => r.createdAt.slice(0, 10) >= fromStr);
  }
  if (opts.dateTo && opts.dateTo.trim()) {
    const toStr = opts.dateTo.trim();
    requests = requests.filter((r) => r.createdAt.slice(0, 10) <= toStr);
  }

  return { summary, requests };
}

export function getDriverPickupDashboard(
  staffId: number,
  month?: number,
  year?: number
): DriverPickupDashboardData | null {
  const staff = getStaffById(staffId);
  if (!staff) return null;

  // Strict staff_id isolation: ONLY fetch parcel deliveries assigned to THIS driver's staff.id
  const deliveries = listParcels({ staffId, includeHistory: true }).sort((a, b) => {
    const aDone = a.parcelStatus === 'Delivered' || a.parcelStatus === 'Returned' ? 1 : 0;
    const bDone = b.parcelStatus === 'Delivered' || b.parcelStatus === 'Returned' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return b.id - a.id;
  });

  // Strict staff_id isolation: ONLY fetch pickup tasks assigned to THIS driver's staff.id
  const rows = db
    .prepare(
      `SELECT rr.*
       FROM return_requests rr
       JOIN return_pickups rp ON rp.return_request_id = rr.id
       WHERE rp.assigned_staff_id = ?
       ORDER BY
         CASE WHEN rp.pickup_confirmed_at IS NULL THEN 0 ELSE 1 END ASC,
         rp.updated_at DESC,
         rr.id DESC`
    )
    .all(staffId) as Array<Record<string, unknown>>;

  const tasks: DriverPickupTask[] = rows.map((r) => {
    const hydrated = hydrateReturnRequest(r, true);
    const firstItem = hydrated.items[0];
    return {
      returnRequestId: hydrated.id,
      returnNumber: hydrated.returnNumber,
      orderNumber: hydrated.orderNumber,
      productName: firstItem?.productName || 'ZENZE Garment',
      productImage: firstItem?.colorImageUrl || '',
      colorName: firstItem?.colorName || '',
      sizeCode: firstItem?.sizeCode || '',
      quantity: firstItem?.quantity || 1,
      reasonLabel: hydrated.reasonLabel,
      returnStatus: hydrated.status,
      pickupDeadlineAt: hydrated.pickupDeadlineAt,
      refundDeadlineAt: hydrated.refundDeadlineAt,
      customerName: hydrated.customer?.name || 'Customer',
      customerPhone: hydrated.customer?.phone || '',
      deliveryAddress: hydrated.customer?.deliveryAddress || {},
      pickup: hydrated.pickup!,
    };
  });

  const now = new Date();
  const targetMonth = Math.min(12, Math.max(1, month || now.getUTCMonth() + 1));
  const targetYear = Math.min(2100, Math.max(2000, year || now.getUTCFullYear()));
  const monthStr = String(targetMonth).padStart(2, '0');
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const startIso = `${targetYear}-${monthStr}-01 00:00:00`;
  const endIso = `${targetYear}-${monthStr}-${String(lastDay).padStart(2, '0')} 23:59:59`;

  const monthPickups = db
    .prepare(
      `SELECT rp.pickup_incentive_amount
       FROM return_pickups rp
       JOIN return_requests rr ON rr.id = rp.return_request_id
       WHERE rp.assigned_staff_id = ?
         AND rp.pickup_confirmed_at IS NOT NULL
         AND rp.confirmation_photo_url != ''
         AND rr.status NOT IN ('Rejected', 'Return Rejected')
         AND rp.pickup_confirmed_at >= ?
         AND rp.pickup_confirmed_at <= ?`
    )
    .all(staffId, startIso, endIso) as Array<{ pickup_incentive_amount: number }>;

  const totalPickupEarnings =
    Math.round(
      monthPickups.reduce(
        (sum, p) =>
          sum + (Number(p.pickup_incentive_amount) > 0 ? Number(p.pickup_incentive_amount) : staff.returnPickupIncentive),
        0
      ) * 100
    ) / 100;

  const salaryRec = recalculateSalaryRecord(staffId, targetMonth, targetYear);
  const deliveredParcels = salaryRec
    ? salaryRec.deliveredParcelsCount
    : deliveries.filter((d) => d.parcelStatus === 'Delivered').length;
  const pendingDeliveries = deliveries.filter(
    (d) => !['Delivered', 'Returned', 'Delivery Failed'].includes(d.parcelStatus)
  ).length;
  const deliveryEarnings = salaryRec ? salaryRec.baseEarnings : Math.round(deliveredParcels * staff.perParcelAmount * 100) / 100;

  return {
    staff,
    deliveries,
    tasks,
    monthlyStats: {
      month: targetMonth,
      year: targetYear,
      deliveredParcels,
      pendingDeliveries,
      perParcelRate: staff.perParcelAmount,
      deliveryEarnings,
      completedPickups: monthPickups.length,
      pendingPickups: tasks.filter(
        (t) =>
          !t.pickup.pickupConfirmedAt &&
          t.returnStatus !== 'Return Rejected' &&
          t.returnStatus !== 'Rejected'
      ).length,
      incentiveRate: staff.returnPickupIncentive,
      totalPickupEarnings,
      totalBonuses: salaryRec?.totalBonuses ?? 0,
      totalDeductions: salaryRec?.totalDeductions ?? 0,
      totalPaid: salaryRec?.totalPaid ?? 0,
      remainingSalary: salaryRec?.remainingSalary ?? Math.round((deliveryEarnings + totalPickupEarnings) * 100) / 100,
      finalMonthlyPayable:
        salaryRec?.finalSalary ?? Math.round((deliveryEarnings + totalPickupEarnings) * 100) / 100,
    },
  };
}

export function generateReturnNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `RET-${datePart}-${rand}`;
}
