import { db } from './db.ts';
import { logBusinessAudit } from './business.ts';
import { sendAdminOrderEmailNotification } from './email.ts';
import {
  calculatePromisedDeliveryDeadline,
  DELIVERY_DELAYED_CUSTOMER_MESSAGE,
  evaluateOrderDeliveryState,
  type DeliveryGuaranteeSummary,
  type DeliveryRefundStatus,
} from '../shared/deliveryGuarantee.ts';

function roundMoney(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function runDeliverySavepoint<T>(name: string, fn: () => T): T {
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

export function buildDeliveryGuaranteeOrderSummary(
  orderRow: Record<string, unknown>,
  nowMs?: number
): DeliveryGuaranteeSummary {
  const eligible =
    orderRow.four_day_guarantee_eligible === undefined ||
    orderRow.four_day_guarantee_eligible === null
      ? true
      : Number(orderRow.four_day_guarantee_eligible) === 1;

  const confirmedAtRaw = String(orderRow.order_confirmed_at || orderRow.created_at || '');
  const confirmedAt = confirmedAtRaw ? confirmedAtRaw : null;
  const promisedDeadlineRaw = String(orderRow.promised_delivery_deadline || '');
  const promisedDeliveryDeadline = promisedDeadlineRaw
    ? promisedDeadlineRaw
    : confirmedAt
      ? calculatePromisedDeliveryDeadline(confirmedAt)
      : null;

  const evalState = evaluateOrderDeliveryState({
    orderStatus: String(orderRow.order_status || ''),
    confirmedAt,
    deadlineAt: promisedDeliveryDeadline,
    deliveredAt: orderRow.delivered_at ? String(orderRow.delivered_at) : null,
    fourDayGuaranteeEligible: eligible,
    isDeliveryDelayedFlag: Number(orderRow.is_delivery_delayed || 0) === 1,
    nowMs,
  });

  const currentDeliveryCharge = roundMoney(Math.max(0, Number(orderRow.delivery_charge || 0)));
  const freeApplied = Number(orderRow.free_delivery_benefit_applied || 0) === 1;
  const storedOriginalDelivery = roundMoney(Math.max(0, Number(orderRow.original_delivery_charge || 0)));
  const originalDeliveryCharge =
    storedOriginalDelivery > 0
      ? storedOriginalDelivery
      : freeApplied
        ? 0
        : currentDeliveryCharge;

  const waivedDeliveryAmount = freeApplied
    ? roundMoney(Math.max(0, originalDeliveryCharge - currentDeliveryCharge))
    : 0;

  const deliveryRefundEligibleAmount = roundMoney(
    Math.max(0, Number(orderRow.delivery_refund_eligible_amount || 0))
  );
  const rawRefundStatus = String(orderRow.delivery_refund_status || 'none');
  const deliveryRefundStatus: DeliveryRefundStatus = (
    ['none', 'waived_cod', 'eligible_for_refund', 'refunded'].includes(rawRefundStatus)
      ? rawRefundStatus
      : 'none'
  ) as DeliveryRefundStatus;

  return {
    eligible,
    orderConfirmedAt: confirmedAt,
    promisedDeliveryDeadline,
    isDelayed: evalState.isDelayed,
    delayStatus: evalState.delayStatus,
    statusLabel: evalState.statusLabel,
    originalDeliveryCharge,
    currentDeliveryCharge,
    waivedDeliveryAmount,
    freeDeliveryBenefitApplied: freeApplied,
    deliveryRefundEligibleAmount,
    deliveryRefundStatus,
    delayedAt: orderRow.delivery_delayed_at ? String(orderRow.delivery_delayed_at) : null,
    customerMessage: evalState.isDelayed && eligible ? DELIVERY_DELAYED_CUSTOMER_MESSAGE : null,
  };
}

export function evaluateAndApplyDelayedDeliveryBenefits(params?: {
  orderId?: number;
  nowMs?: number;
  skipEmailDispatch?: boolean;
}): {
  evaluatedCount: number;
  newlyDelayedOrderIds: number[];
} {
  const nowMs = params?.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const newlyDelayedOrderIds: number[] = [];
  const ordersToNotifyAdmin: Array<{ orderId: number; eventContext: string }> = [];

  const rows = (
    params?.orderId
      ? db.prepare(`SELECT * FROM orders WHERE id = ?`).all(params.orderId)
      : db
          .prepare(
            `SELECT * FROM orders
             WHERE four_day_guarantee_eligible = 1
               AND order_status != 'Cancelled'`
          )
          .all()
  ) as Array<Record<string, unknown>>;

  for (const row of rows) {
    const orderId = Number(row.id);
    const eligible =
      row.four_day_guarantee_eligible === undefined ||
      row.four_day_guarantee_eligible === null
        ? true
        : Number(row.four_day_guarantee_eligible) === 1;

    if (!eligible || String(row.order_status) === 'Cancelled') {
      continue;
    }

    const confirmedAt = String(row.order_confirmed_at || row.created_at || '');
    const promisedDeadline =
      String(row.promised_delivery_deadline || '').trim() ||
      calculatePromisedDeliveryDeadline(confirmedAt);

    const state = evaluateOrderDeliveryState({
      orderStatus: String(row.order_status || ''),
      confirmedAt,
      deadlineAt: promisedDeadline,
      deliveredAt: row.delivered_at ? String(row.delivered_at) : null,
      fourDayGuaranteeEligible: eligible,
      isDeliveryDelayedFlag: Number(row.is_delivery_delayed || 0) === 1,
      nowMs,
    });

    // If order was delivered on time, record 'delivered_on_time' without touching deadline or fees
    if (
      state.delayStatus === 'delivered_on_time' &&
      String(row.delivery_delay_status || '') !== 'delivered_on_time' &&
      Number(row.is_delivery_delayed || 0) === 0
    ) {
      db.prepare(
        `UPDATE orders
         SET delivery_delay_status = 'delivered_on_time',
             updated_at = datetime('now')
         WHERE id = ? AND is_delivery_delayed = 0`
      ).run(orderId);
      continue;
    }

    if (!state.shouldApplyLateBenefit) {
      continue;
    }

    runDeliverySavepoint(`dg_delay_${orderId}`, () => {
      const fresh = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as
        | Record<string, unknown>
        | undefined;
      if (!fresh) return;
      if (String(fresh.order_status) === 'Cancelled') return;
      if (Number(fresh.four_day_guarantee_eligible ?? 1) !== 1) return;

      const targetDelayStatus =
        String(fresh.order_status) === 'Delivered' ? 'delivered_delayed' : 'delayed';
      const alreadyBenefitApplied = Number(fresh.free_delivery_benefit_applied || 0) === 1;
      const alreadyDelayedFlag = Number(fresh.is_delivery_delayed || 0) === 1;

      const storedOrigDelivery = roundMoney(Math.max(0, Number(fresh.original_delivery_charge || 0)));
      const currentDelivery = roundMoney(Math.max(0, Number(fresh.delivery_charge || 0)));
      const originalDelivery = storedOrigDelivery > 0 ? storedOrigDelivery : currentDelivery;

      let nextTotal = roundMoney(Math.max(0, Number(fresh.total_amount || 0)));
      let nextRemaining = roundMoney(Math.max(0, Number(fresh.remaining_balance || 0)));
      let refundEligible = roundMoney(Math.max(0, Number(fresh.delivery_refund_eligible_amount || 0)));
      let nextRefundStatus = String(fresh.delivery_refund_status || 'none');

      if (!alreadyBenefitApplied) {
        const currentPaid = roundMoney(Math.max(0, Number(fresh.amount_paid || 0)));
        if (currentDelivery > 0) {
          nextTotal = roundMoney(Math.max(0, nextTotal - currentDelivery));
        }

        if (currentPaid > nextTotal && originalDelivery > 0) {
          refundEligible = roundMoney(Math.min(originalDelivery, currentPaid - nextTotal));
          nextRemaining = 0;
          nextRefundStatus = refundEligible > 0 ? 'eligible_for_refund' : 'waived_cod';
        } else {
          refundEligible = 0;
          nextRemaining = roundMoney(Math.max(0, nextTotal - currentPaid));
          nextRefundStatus = originalDelivery > 0 ? 'waived_cod' : 'none';
        }

        // Preserve order_confirmed_at, promised_delivery_deadline, and order_status strictly intact
        db.prepare(
          `UPDATE orders
           SET original_delivery_charge = ?,
               delivery_charge = 0,
               total_amount = ?,
               remaining_balance = ?,
               is_delivery_delayed = 1,
               delivery_delay_status = ?,
               delivery_delayed_at = COALESCE(delivery_delayed_at, ?),
               free_delivery_benefit_applied = 1,
               delivery_refund_eligible_amount = ?,
               delivery_refund_status = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          originalDelivery,
          nextTotal,
          nextRemaining,
          targetDelayStatus,
          nowIso,
          refundEligible,
          nextRefundStatus,
          orderId
        );

        const currentOrderStatus = String(fresh.order_status || 'Order Received');
        const historyNote =
          originalDelivery > 0
            ? refundEligible > 0
              ? `4-Day Delivery Guarantee exceeded. Delivery Delayed — parcel delivery is FREE (delivery charge ₹${Math.round(originalDelivery)} eligible for refund).`
              : `4-Day Delivery Guarantee exceeded. Delivery Delayed — parcel delivery is FREE (delivery charge ₹${Math.round(originalDelivery)} waived; COD payable reduced to ₹${Math.round(nextRemaining)}).`
            : `4-Day Delivery Guarantee exceeded. Marked Delivery Delayed — parcel delivery is FREE.`;

        db.prepare(
          `INSERT INTO order_status_history (order_id, status, note, updated_by, created_at)
           VALUES (?, ?, ?, 'system_delivery_guarantee', datetime('now'))`
        ).run(orderId, currentOrderStatus, historyNote);

        const customerMsg =
          refundEligible > 0
            ? `${DELIVERY_DELAYED_CUSTOMER_MESSAGE} Delivery charge ₹${Math.round(refundEligible)} is eligible for refund according to your payment method.`
            : originalDelivery > 0
              ? `${DELIVERY_DELAYED_CUSTOMER_MESSAGE} Delivery charge of ₹${Math.round(originalDelivery)} has been waived from your order total.`
              : DELIVERY_DELAYED_CUSTOMER_MESSAGE;

        db.prepare(
          `INSERT INTO notifications (
            order_id, user_id, channel, recipient_phone, template_name,
            message_body, api_status, sent_at, created_at
          ) VALUES (?, ?, 'system', ?, 'zenze_delivery_delay_free_parcel', ?, 'sent', datetime('now'), datetime('now'))`
        ).run(
          orderId,
          Number(fresh.user_id),
          String(fresh.customer_phone || ''),
          customerMsg
        );

        logBusinessAudit({
          entityType: 'order',
          entityId: String(fresh.order_number),
          action: 'delivery_guarantee_delayed',
          summary: `Order ${String(fresh.order_number)} exceeded 4-day delivery deadline (${promisedDeadline}). Delivery marked delayed; delivery charge waived to ₹0.`,
          before: {
            deliveryCharge: currentDelivery,
            totalAmount: Number(fresh.total_amount || 0),
            remainingBalance: Number(fresh.remaining_balance || 0),
            orderStatus: currentOrderStatus,
          },
          after: {
            deliveryCharge: 0,
            totalAmount: nextTotal,
            remainingBalance: nextRemaining,
            deliveryDelayStatus: targetDelayStatus,
            deliveryRefundEligibleAmount: refundEligible,
            deliveryRefundStatus: nextRefundStatus,
            orderStatus: currentOrderStatus,
          },
          actorEmail: 'system_delivery_guarantee',
        });

        newlyDelayedOrderIds.push(orderId);
      } else if (
        !alreadyDelayedFlag ||
        String(fresh.delivery_delay_status || '') !== targetDelayStatus
      ) {
        db.prepare(
          `UPDATE orders
           SET is_delivery_delayed = 1,
               delivery_delay_status = ?,
               delivery_delayed_at = COALESCE(delivery_delayed_at, ?),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(targetDelayStatus, nowIso, orderId);
      }

      if (!fresh.delay_admin_notified_at) {
        db.prepare(
          `UPDATE orders SET delay_admin_notified_at = COALESCE(delay_admin_notified_at, ?) WHERE id = ?`
        ).run(nowIso, orderId);
        ordersToNotifyAdmin.push({
          orderId,
          eventContext: `4-Day Delivery Guarantee exceeded (deadline: ${promisedDeadline}). Order marked Delivery Delayed and parcel delivery made FREE (₹0 delivery charge).`,
        });
      }
    });
  }

  if (!params?.skipEmailDispatch && ordersToNotifyAdmin.length > 0) {
    for (const item of ordersToNotifyAdmin) {
      void sendAdminOrderEmailNotification({
        orderId: item.orderId,
        eventType: 'delivery_delayed',
        eventContext: item.eventContext,
      }).catch(() => {});
    }
  }

  return {
    evaluatedCount: rows.length,
    newlyDelayedOrderIds,
  };
}

let schedulerStarted = false;

export function startDeliveryGuaranteeScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  try {
    evaluateAndApplyDelayedDeliveryBenefits();
  } catch (err) {
    console.error('[ZENZE DeliveryGuarantee] Initial evaluation error:', err);
  }
  const timer = setInterval(() => {
    try {
      evaluateAndApplyDelayedDeliveryBenefits();
    } catch (err) {
      console.error('[ZENZE DeliveryGuarantee] Scheduled evaluation error:', err);
    }
  }, 5 * 60 * 1000);
  timer.unref();
}
