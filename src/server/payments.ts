import crypto from 'node:crypto';

export function getRazorpayConfig(): {
  isConfigured: boolean;
  keyId: string;
  mode: 'live' | 'demo';
} {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const isConfigured = keyId.length > 0 && keySecret.length > 0;
  return {
    isConfigured,
    keyId: isConfigured ? keyId : '',
    mode: isConfigured ? 'live' : 'demo',
  };
}

export async function createGatewayOrder(params: {
  amountInr: number;
  receipt: string;
}): Promise<{
  gateway: 'razorpay' | 'demo_verified';
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  mode: 'live' | 'demo';
}> {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const amountPaise = Math.max(100, Math.round(params.amountInr * 100));

  if (keyId && keySecret) {
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const resp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: params.receipt,
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Razorpay order creation failed: ${errText}`);
    }
    const data = (await resp.json()) as { id: string; amount: number; currency: string };
    return {
      gateway: 'razorpay',
      gatewayOrderId: data.id,
      amountPaise: data.amount,
      currency: data.currency,
      keyId,
      mode: 'live',
    };
  }

  return {
    gateway: 'demo_verified',
    gatewayOrderId: `demo_ord_${crypto.randomBytes(8).toString('hex')}`,
    amountPaise,
    currency: 'INR',
    keyId: '',
    mode: 'demo',
  };
}

export function verifyRazorpaySignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): boolean {
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keySecret) return false;
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex');
  const sigBuf = Buffer.from(params.razorpaySignature);
  const expBuf = Buffer.from(expected);
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}

export function verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean {
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  if (!webhookSecret || !signatureHeader) return false;
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}
