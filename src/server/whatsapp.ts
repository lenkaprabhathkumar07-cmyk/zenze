import { db } from './db.ts';
import { signMeasurementToken } from './auth.ts';

export function getWhatsAppConfigStatus(): {
  isConfigured: boolean;
  templateName: string;
} {
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  return {
    isConfigured: phoneNumberId.length > 0 && accessToken.length > 0,
    templateName: (process.env.WHATSAPP_TEMPLATE_NAME || 'zenkart_measurement_request').trim(),
  };
}

function normalizePhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildManualWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizePhoneForWhatsApp(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export async function dispatchCustomMeasurementWhatsApp(params: {
  orderId: number;
  orderNumber: string;
  userId: number;
  customerPhone: string;
  customerName: string;
  designName: string;
  colorName: string;
  fabricSelected: string;
  appBaseUrl: string;
}): Promise<{
  notificationId: number;
  apiStatus: 'sent' | 'failed' | 'not_configured';
  measurementLink: string;
  manualWhatsAppUrl: string;
  messageBody: string;
  errorDetail: string;
}> {
  const token = signMeasurementToken(params.orderNumber, params.userId);
  const measurementLink = `${params.appBaseUrl.replace(/\/$/, '')}/measurements/${params.orderNumber}?token=${encodeURIComponent(token)}`;
  const messageBody = [
    `Hello ${params.customerName}, thank you for your ZENZE Custom-Stitching order.`,
    `Order ID: ${params.orderNumber}`,
    `Design: ${params.designName}`,
    `Colour: ${params.colorName}`,
    `Fabric: ${params.fabricSelected || 'Atelier Selected'}`,
    `Please submit your body measurements & customization preferences within 12 hours using your secure link:`,
    measurementLink,
  ].join('\n');

  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const templateName = (process.env.WHATSAPP_TEMPLATE_NAME || 'zenkart_measurement_request').trim();
  const recipient = normalizePhoneForWhatsApp(params.customerPhone);
  const manualWhatsAppUrl = buildManualWhatsAppUrl(params.customerPhone, messageBody);

  let apiStatus: 'sent' | 'failed' | 'not_configured' = 'not_configured';
  let providerMessageId = '';
  let errorDetail = '';
  let sentAt: string | null = null;

  if (phoneNumberId && accessToken && recipient) {
    try {
      const resp = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'text',
          text: { body: messageBody },
        }),
      });
      const json = (await resp.json()) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };
      if (resp.ok && json.messages?.[0]?.id) {
        apiStatus = 'sent';
        providerMessageId = json.messages[0].id;
        sentAt = new Date().toISOString();
      } else {
        apiStatus = 'failed';
        errorDetail = json.error?.message || `WhatsApp Cloud API returned HTTP ${resp.status}`;
      }
    } catch (err) {
      apiStatus = 'failed';
      errorDetail = err instanceof Error ? err.message : 'Network error contacting WhatsApp Cloud API';
    }
  } else {
    apiStatus = 'not_configured';
    errorDetail = 'WhatsApp Business Cloud API credentials are not configured in server environment. Use manual WhatsApp dispatch or direct form link.';
  }

  const res = db
    .prepare(
      `INSERT INTO notifications (
        order_id, user_id, channel, recipient_phone, template_name,
        message_body, measurement_link, api_status, provider_message_id, error_detail, sent_at
      ) VALUES (?, ?, 'whatsapp', ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.orderId,
      params.userId,
      params.customerPhone,
      templateName,
      messageBody,
      measurementLink,
      apiStatus,
      providerMessageId,
      errorDetail,
      sentAt
    );

  db.prepare(`UPDATE orders SET whatsapp_dispatch_status = ? WHERE id = ?`).run(apiStatus, params.orderId);

  return {
    notificationId: Number(res.lastInsertRowid),
    apiStatus,
    measurementLink,
    manualWhatsAppUrl,
    messageBody,
    errorDetail,
  };
}
