import { db } from './db.ts';
import { normalizeEnvEmail } from './auth.ts';

export type AdminEmailEventType =
  | 'new_order'
  | 'payment_update'
  | 'order_cancellation'
  | 'delivery_delayed';

export type EmailDeliveryStatus = 'pending' | 'sent' | 'failed' | 'not_configured' | 'blocked';

export interface EmailDispatchResult {
  logId: number;
  eventType: AdminEmailEventType;
  deliveryStatus: EmailDeliveryStatus;
  recipientEmail: string;
  providerMessageId: string;
  errorDetail: string;
}

interface OrderRecordRow {
  id: number;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  product_type_summary: string;
  total_amount: number;
  amount_paid: number;
  remaining_balance: number;
  payment_status: string;
  order_status: string;
  created_at: string;
}

interface OrderItemRecordRow {
  product_name: string;
  product_type: string;
  color_name: string;
  size_code: string;
  quantity: number;
  unit_price: number;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatINR(amount: number): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

function formatOrderTypeLabel(summaryType: string): string {
  if (summaryType === 'custom_stitching') return 'Custom Stitching';
  if (summaryType === 'ready_to_ship') return 'Ready-to-Ship';
  return 'Mixed (Ready-to-Ship & Custom Stitching)';
}

function formatItemTypeLabel(itemType: string): string {
  return itemType === 'custom_stitching' ? 'Custom Stitching' : 'Ready-to-Ship';
}

function getPersonalAdminLoginEmails(): Set<string> {
  const emails = new Set<string>();
  const envAdminEmail = normalizeEnvEmail(process.env.ADMIN_EMAIL);
  if (envAdminEmail) {
    emails.add(envAdminEmail);
  }
  const rows = db
    .prepare(`SELECT email FROM users WHERE role = 'admin'`)
    .all() as Array<{ email: string }>;
  for (const row of rows) {
    const clean = String(row.email || '').trim().toLowerCase();
    if (clean) emails.add(clean);
  }
  return emails;
}

export function getResendConfigStatus(): {
  hasApiKey: boolean;
  hasFromEmail: boolean;
  hasOrderNotificationEmail: boolean;
  isReady: boolean;
  fromEmail: string;
  orderNotificationEmail: string;
  conflictsWithPersonalLoginEmail: boolean;
} {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.RESEND_FROM_EMAIL || '').trim();
  const orderEmail = (process.env.ORDER_NOTIFICATION_EMAIL || '').trim();
  const personalEmails = getPersonalAdminLoginEmails();
  const conflicts = Boolean(orderEmail) && personalEmails.has(orderEmail.toLowerCase());

  return {
    hasApiKey: apiKey.length > 0,
    hasFromEmail: fromEmail.length > 0,
    hasOrderNotificationEmail: orderEmail.length > 0,
    isReady: apiKey.length > 0 && fromEmail.length > 0 && orderEmail.length > 0 && !conflicts,
    fromEmail,
    orderNotificationEmail: orderEmail,
    conflictsWithPersonalLoginEmail: conflicts,
  };
}

function buildEmailContent(params: {
  eventType: AdminEmailEventType;
  order: OrderRecordRow;
  items: OrderItemRecordRow[];
  eventContext?: string;
}): { subject: string; html: string; text: string; summary: Record<string, unknown> } {
  const { eventType, order, items, eventContext } = params;
  const totalQuantity = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const productNamesSummary = items.map((i) => `${i.product_name} (${i.color_name}, ${i.size_code})`).join(', ');
  const orderTypeLabel = formatOrderTypeLabel(order.product_type_summary);

  const eventLabel =
    eventType === 'new_order'
      ? 'New Order Placed'
      : eventType === 'payment_update'
        ? 'Payment Update'
        : eventType === 'delivery_delayed'
          ? 'Order Delayed — 7-Day Guarantee Exceeded'
          : 'Order Cancelled';

  const subject = `[ZENZE] ${eventLabel} — ${order.order_number} (${formatINR(Number(order.total_amount))})`;

  const itemRowsHtml = items
    .map(
      (item) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e8e4dc;">${escapeHtml(item.product_name)}<br/><span style="color:#6b6862;font-size:12px;">${escapeHtml(item.color_name)} · Size ${escapeHtml(item.size_code)}</span></td>
        <td style="padding:8px 10px;border-bottom:1px solid #e8e4dc;">${escapeHtml(formatItemTypeLabel(item.product_type))}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e8e4dc;text-align:right;">${Number(item.quantity)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e8e4dc;text-align:right;">${escapeHtml(formatINR(Number(item.unit_price) * Number(item.quantity)))}</td>
      </tr>`
    )
    .join('');

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;color:#141413;background:#faf9f7;padding:24px;border:1px solid #e8e4dc;">
    <h2 style="margin:0 0 6px 0;color:#8c1d2f;">ZENZE — ${escapeHtml(eventLabel)}</h2>
    <p style="margin:0 0 18px 0;font-size:13px;color:#6b6862;">${escapeHtml(eventContext || 'Admin order notification from ZENZE backend.')}</p>
    <table style="width:100%;border-collapse:collapse;background:#ffffff;border:1px solid #e8e4dc;font-size:13px;margin-bottom:18px;">
      <tr><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;color:#6b6862;width:38%;">Order ID</td><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;font-weight:bold;">${escapeHtml(order.order_number)}</td></tr>
      <tr><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;color:#6b6862;">Customer Name</td><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;">${escapeHtml(order.customer_name)}</td></tr>
      <tr><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;color:#6b6862;">Phone Number</td><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;">${escapeHtml(order.customer_phone)}</td></tr>
      <tr><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;color:#6b6862;">Product / Design Name</td><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;">${escapeHtml(productNamesSummary || 'N/A')}</td></tr>
      <tr><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;color:#6b6862;">Order Type</td><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;">${escapeHtml(orderTypeLabel)}</td></tr>
      <tr><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;color:#6b6862;">Total Quantity</td><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;">${totalQuantity}</td></tr>
      <tr><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;color:#6b6862;">Total Amount</td><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;font-weight:bold;">${escapeHtml(formatINR(Number(order.total_amount)))}</td></tr>
      <tr><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;color:#6b6862;">Amount Paid / Balance</td><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;">Paid ${escapeHtml(formatINR(Number(order.amount_paid)))} · Balance ${escapeHtml(formatINR(Number(order.remaining_balance)))}</td></tr>
      <tr><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;color:#6b6862;">Payment Status</td><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;">${escapeHtml(order.payment_status)}</td></tr>
      <tr><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;color:#6b6862;">Order Status</td><td style="padding:8px 12px;border-bottom:1px solid #e8e4dc;">${escapeHtml(order.order_status)}</td></tr>
      <tr><td style="padding:8px 12px;color:#6b6862;">Order Date</td><td style="padding:8px 12px;">${escapeHtml(order.created_at)}</td></tr>
    </table>
    <table style="width:100%;border-collapse:collapse;background:#ffffff;border:1px solid #e8e4dc;font-size:13px;">
      <thead>
        <tr style="background:#f2efe9;text-align:left;">
          <th style="padding:8px 10px;">Item</th>
          <th style="padding:8px 10px;">Type</th>
          <th style="padding:8px 10px;text-align:right;">Qty</th>
          <th style="padding:8px 10px;text-align:right;">Line Total</th>
        </tr>
      </thead>
      <tbody>${itemRowsHtml}</tbody>
    </table>
  </div>`;

  const text = [
    `ZENZE — ${eventLabel}`,
    eventContext ? `Note: ${eventContext}` : '',
    `Order ID: ${order.order_number}`,
    `Customer Name: ${order.customer_name}`,
    `Phone Number: ${order.customer_phone}`,
    `Product / Design Name: ${productNamesSummary || 'N/A'}`,
    `Order Type: ${orderTypeLabel}`,
    `Quantity: ${totalQuantity}`,
    `Total Amount: ${formatINR(Number(order.total_amount))}`,
    `Amount Paid: ${formatINR(Number(order.amount_paid))} | Remaining Balance: ${formatINR(Number(order.remaining_balance))}`,
    `Payment Status: ${order.payment_status}`,
    `Order Status: ${order.order_status}`,
    `Order Date: ${order.created_at}`,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    html,
    text,
    summary: {
      orderNumber: order.order_number,
      customerName: order.customer_name,
      customerPhone: order.customer_phone,
      productNamesSummary,
      orderType: orderTypeLabel,
      quantity: totalQuantity,
      totalAmount: Number(order.total_amount),
      paymentStatus: order.payment_status,
      orderStatus: order.order_status,
      orderDate: order.created_at,
    },
  };
}

export async function sendAdminOrderEmailNotification(params: {
  orderId: number;
  eventType: AdminEmailEventType;
  eventContext?: string;
}): Promise<EmailDispatchResult | null> {
  try {
    const order = db
      .prepare(
        `SELECT id, order_number, customer_name, customer_phone, product_type_summary,
                total_amount, amount_paid, remaining_balance, payment_status, order_status, created_at
         FROM orders WHERE id = ?`
      )
      .get(params.orderId) as unknown as OrderRecordRow | undefined;

    if (!order) {
      console.error(`[ZENZE Email] Order id=${params.orderId} not found for ${params.eventType}.`);
      return null;
    }

    const items = db
      .prepare(
        `SELECT product_name, product_type, color_name, size_code, quantity, unit_price
         FROM order_items WHERE order_id = ?`
      )
      .all(order.id) as unknown as OrderItemRecordRow[];

    const { subject, html, text, summary } = buildEmailContent({
      eventType: params.eventType,
      order,
      items,
      eventContext: params.eventContext,
    });

    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    const fromEmail = (process.env.RESEND_FROM_EMAIL || '').trim();
    const recipientEmail = (process.env.ORDER_NOTIFICATION_EMAIL || '').trim();
    const personalEmails = getPersonalAdminLoginEmails();

    const insertRes = db
      .prepare(
        `INSERT INTO email_notifications (
          order_id, order_number, event_type, recipient_email, from_email,
          subject, payload_summary_json, delivery_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
      )
      .run(
        order.id,
        order.order_number,
        params.eventType,
        recipientEmail,
        fromEmail,
        subject,
        JSON.stringify(summary)
      );

    const logId = Number(insertRes.lastInsertRowid);

    // Guard 1: Separate order notification email from personal admin login email
    if (recipientEmail && personalEmails.has(recipientEmail.toLowerCase())) {
      const errMsg =
        'Blocked: ORDER_NOTIFICATION_EMAIL matches the personal admin login email. Order details are never sent to the personal login email.';
      db.prepare(
        `UPDATE email_notifications SET delivery_status = 'blocked', error_detail = ? WHERE id = ?`
      ).run(errMsg, logId);
      console.error(`[ZENZE Email] ${errMsg} (order=${order.order_number})`);
      return {
        logId,
        eventType: params.eventType,
        deliveryStatus: 'blocked',
        recipientEmail,
        providerMessageId: '',
        errorDetail: errMsg,
      };
    }

    // Guard 2: Verify required environment variables exist (never fall back to ADMIN_EMAIL or fake success)
    if (!apiKey || !recipientEmail || !fromEmail) {
      const missing: string[] = [];
      if (!apiKey) missing.push('RESEND_API_KEY');
      if (!fromEmail) missing.push('RESEND_FROM_EMAIL');
      if (!recipientEmail) missing.push('ORDER_NOTIFICATION_EMAIL');
      const errMsg = `Missing required environment variable(s): ${missing.join(', ')}.`;
      db.prepare(
        `UPDATE email_notifications SET delivery_status = 'not_configured', error_detail = ? WHERE id = ?`
      ).run(errMsg, logId);
      console.warn(`[ZENZE Email] Skipped ${params.eventType} for ${order.order_number}: ${errMsg}`);
      return {
        logId,
        eventType: params.eventType,
        deliveryStatus: 'not_configured',
        recipientEmail,
        providerMessageId: '',
        errorDetail: errMsg,
      };
    }

    // Real server-side call to Resend REST API
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [recipientEmail],
          subject,
          html,
          text,
        }),
        signal: controller.signal,
      });

      const respJson = (await resp.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
        name?: string;
      };

      if (resp.ok && respJson.id) {
        db.prepare(
          `UPDATE email_notifications
           SET delivery_status = 'sent', provider_message_id = ?, http_status = ?, sent_at = datetime('now')
           WHERE id = ?`
        ).run(respJson.id, resp.status, logId);
        console.info(
          `[ZENZE Email] Sent ${params.eventType} for ${order.order_number} (resendId=${respJson.id})`
        );
        return {
          logId,
          eventType: params.eventType,
          deliveryStatus: 'sent',
          recipientEmail,
          providerMessageId: respJson.id,
          errorDetail: '',
        };
      }

      const errMsg = respJson.message || `Resend API returned HTTP ${resp.status}`;
      db.prepare(
        `UPDATE email_notifications
         SET delivery_status = 'failed', http_status = ?, error_detail = ?
         WHERE id = ?`
      ).run(resp.status, errMsg, logId);
      console.error(
        `[ZENZE Email] Failed ${params.eventType} for ${order.order_number}: HTTP ${resp.status} — ${errMsg}`
      );
      return {
        logId,
        eventType: params.eventType,
        deliveryStatus: 'failed',
        recipientEmail,
        providerMessageId: '',
        errorDetail: errMsg,
      };
    } catch (fetchErr) {
      const errMsg =
        fetchErr instanceof Error ? fetchErr.message : 'Network error calling Resend API';
      db.prepare(
        `UPDATE email_notifications SET delivery_status = 'failed', error_detail = ? WHERE id = ?`
      ).run(errMsg, logId);
      console.error(
        `[ZENZE Email] Exception sending ${params.eventType} for ${order.order_number}: ${errMsg}`
      );
      return {
        logId,
        eventType: params.eventType,
        deliveryStatus: 'failed',
        recipientEmail,
        providerMessageId: '',
        errorDetail: errMsg,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (err) {
    // Non-fatal: never abort, delete, or duplicate saved orders if notification fails
    console.error('[ZENZE Email] Unexpected error in notification handler:', err);
    return null;
  }
}

export async function sendAdminPasswordResetEmail(
  recipientEmail: string,
  resetUrl: string
): Promise<{ sent: boolean; configured: boolean; error?: string }> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.RESEND_FROM_EMAIL || '').trim();
  if (!apiKey || !fromEmail) {
    return { sent: false, configured: false, error: 'Email delivery is not configured.' };
  }
  const safeUrl = escapeHtml(resetUrl);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [recipientEmail],
        subject: 'ZENZE Admin — Reset Your Password',
        text: `A password reset was requested for your ZENZE Admin account.\n\nUse this single-use link (expires in 15 minutes):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
        html: `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e8e4dc;border-radius:12px;">
          <h2 style="margin:0 0 12px;color:#141413;">Reset Your ZENZE Admin Password</h2>
          <p style="font-size:14px;color:#4b5563;line-height:1.6;">A password reset was requested for your ZENZE Administrator account. This single-use link expires in 15 minutes.</p>
          <p style="margin:24px 0;"><a href="${safeUrl}" style="background:#8C1D2F;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">Reset Admin Password</a></p>
          <p style="font-size:12px;color:#6b7280;">If you did not request this reset, you can safely ignore this email.</p>
        </div>`,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const json = (await resp.json().catch(() => ({}))) as { message?: string };
      return { sent: false, configured: true, error: json.message || `Email provider returned HTTP ${resp.status}.` };
    }
    return { sent: true, configured: true };
  } catch (err) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Unable to reach email provider.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function sendCustomerPasswordResetEmail(
  recipientEmail: string,
  customerName: string,
  resetUrl: string
): Promise<{ sent: boolean; configured: boolean; error?: string }> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.RESEND_FROM_EMAIL || '').trim();
  if (!apiKey || !fromEmail) {
    return { sent: false, configured: false, error: 'Email delivery is not configured.' };
  }
  const safeName = escapeHtml(customerName || 'Customer');
  const safeUrl = escapeHtml(resetUrl);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [recipientEmail],
        subject: 'ZENZE — Reset Your Account Password',
        text: `Hello ${customerName || 'Customer'},\n\nA password reset was initiated for your ZENZE account.\n\nUse this single-use link (expires in 30 minutes):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
        html: `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e8e4dc;border-radius:12px;">
          <h2 style="margin:0 0 12px;color:#141413;">Reset Your ZENZE Password</h2>
          <p style="font-size:14px;color:#4b5563;line-height:1.6;">Hello ${safeName}, a password reset was initiated for your ZENZE customer account. This single-use link expires in 30 minutes.</p>
          <p style="margin:24px 0;"><a href="${safeUrl}" style="background:#8C1D2F;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">Reset My Password</a></p>
          <p style="font-size:12px;color:#6b7280;">If you did not expect this email, you can safely ignore it — your password has not changed.</p>
        </div>`,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const json = (await resp.json().catch(() => ({}))) as { message?: string };
      return { sent: false, configured: true, error: json.message || `Email provider returned HTTP ${resp.status}.` };
    }
    return { sent: true, configured: true };
  } catch (err) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Unable to reach email provider.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

