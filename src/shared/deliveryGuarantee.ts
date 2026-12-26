export const DELIVERY_GUARANTEE_DAYS = 7;

export const DELIVERY_PROMISE_SHORT = 'Delivery within 7 days from the order date.';
export const DELIVERY_GUARANTEE_TITLE = '7-Day Delivery Guarantee';
export const DELIVERY_GUARANTEE_SUBTEXT =
  'If your order is not delivered within 7 days, your delivery charges will be completely FREE.';
export const DELIVERY_POLICY_INLINE_NOTE =
  'Delivery within 7 days from the order date. If your order is not delivered within 7 days, your delivery charges will be completely FREE.';
export const DELIVERY_DELAYED_CUSTOMER_MESSAGE =
  'Sorry! Your order was not delivered within 7 days. Your delivery charges are now completely FREE (₹0).';

// Preserves the existing Custom Stitching delivery policy note untouched.
export const CUSTOM_STITCHING_DELIVERY_POLICY_NOTE =
  '(Delivered within 5 days from the date of order. If we fail to deliver within 5 days, the delivery charge will be ₹0.)';

export type DeliveryGuaranteeDelayStatus =
  | 'on_time'
  | 'delayed'
  | 'delivered_on_time'
  | 'delivered_delayed'
  | 'not_guaranteed';

export type DeliveryRefundStatus = 'none' | 'waived_cod' | 'eligible_for_refund' | 'refunded';

export interface DeliveryGuaranteeSummary {
  eligible: boolean;
  orderConfirmedAt: string | null;
  promisedDeliveryDeadline: string | null;
  isDelayed: boolean;
  delayStatus: DeliveryGuaranteeDelayStatus;
  statusLabel: string;
  originalDeliveryCharge: number;
  currentDeliveryCharge: number;
  waivedDeliveryAmount: number;
  freeDeliveryBenefitApplied: boolean;
  deliveryRefundEligibleAmount: number;
  deliveryRefundStatus: DeliveryRefundStatus;
  delayedAt: string | null;
  customerMessage: string | null;
}

/**
 * Normalizes SQLite UTC datetime strings (`YYYY-MM-DD HH:MM:SS`) and ISO-8601
 * strings into UTC epoch milliseconds without timezone drift.
 */
export function parseUtcTimestampMs(raw?: string | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let normalized = trimmed;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(trimmed)) {
    normalized = `${trimmed.replace(' ', 'T')}Z`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(trimmed)) {
    normalized = `${trimmed}Z`;
  }

  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Adds exact calendar days in UTC so month lengths, leap years (e.g. Feb 28/29),
 * and year boundaries (Dec 30 -> Jan 3) always resolve accurately without DST drift.
 */
export function calculatePromisedDeliveryDeadline(
  confirmedAtRaw?: string | null,
  days: number = DELIVERY_GUARANTEE_DAYS
): string {
  const confirmedMs = parseUtcTimestampMs(confirmedAtRaw) ?? Date.now();
  const safeDays = Number.isFinite(days) ? Math.max(1, Math.round(days)) : DELIVERY_GUARANTEE_DAYS;
  const deadline = new Date(confirmedMs);
  deadline.setUTCDate(deadline.getUTCDate() + safeDays);
  return deadline.toISOString();
}

export function formatGuaranteeDate(raw?: string | null): string {
  const ms = parseUtcTimestampMs(raw);
  if (ms === null) return '—';
  return new Date(ms).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export function formatGuaranteeDateTime(raw?: string | null): string {
  const ms = parseUtcTimestampMs(raw);
  if (ms === null) return '—';
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

export function evaluateOrderDeliveryState(params: {
  orderStatus: string;
  confirmedAt?: string | null;
  deadlineAt?: string | null;
  deliveredAt?: string | null;
  fourDayGuaranteeEligible: boolean;
  isDeliveryDelayedFlag?: boolean;
  nowMs?: number;
}): {
  isDelayed: boolean;
  delayStatus: DeliveryGuaranteeDelayStatus;
  statusLabel: string;
  shouldApplyLateBenefit: boolean;
} {
  const nowMs = params.nowMs ?? Date.now();
  const status = String(params.orderStatus || '').trim();
  const deadlineMs = parseUtcTimestampMs(params.deadlineAt);
  const deliveredMs = parseUtcTimestampMs(params.deliveredAt);

  if (!params.fourDayGuaranteeEligible) {
    return {
      isDelayed: false,
      delayStatus: 'not_guaranteed',
      statusLabel: status === 'Delivered' ? 'Delivered' : 'Standard Delivery',
      shouldApplyLateBenefit: false,
    };
  }

  if (status === 'Cancelled') {
    const wasDelayed = Boolean(params.isDeliveryDelayedFlag);
    return {
      isDelayed: wasDelayed,
      delayStatus: wasDelayed ? 'delayed' : 'on_time',
      statusLabel: wasDelayed ? 'Delivery Delayed (Cancelled)' : 'Cancelled',
      shouldApplyLateBenefit: false,
    };
  }

  if (status === 'Delivered') {
    const deliveredAfterDeadline =
      Boolean(params.isDeliveryDelayedFlag) ||
      (deadlineMs !== null && deliveredMs !== null && deliveredMs > deadlineMs) ||
      (deadlineMs !== null && deliveredMs === null && nowMs > deadlineMs);

    if (deliveredAfterDeadline) {
      return {
        isDelayed: true,
        delayStatus: 'delivered_delayed',
        statusLabel: 'Delivery Delayed (Delivered Late)',
        shouldApplyLateBenefit: true,
      };
    }

    return {
      isDelayed: false,
      delayStatus: 'delivered_on_time',
      statusLabel: 'Delivered On Time',
      shouldApplyLateBenefit: false,
    };
  }

  const overdue = Boolean(params.isDeliveryDelayedFlag) || (deadlineMs !== null && nowMs > deadlineMs);
  if (overdue) {
    return {
      isDelayed: true,
      delayStatus: 'delayed',
      statusLabel: 'Delivery Delayed',
      shouldApplyLateBenefit: true,
    };
  }

  return {
    isDelayed: false,
    delayStatus: 'on_time',
    statusLabel: 'On Time',
    shouldApplyLateBenefit: false,
  };
}
