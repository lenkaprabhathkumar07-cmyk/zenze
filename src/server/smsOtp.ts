import crypto from 'node:crypto';
import { normalizeEnvSecret } from './auth.ts';

export type SmsOtpProviderName = 'twilio_verify' | 'twilio_sms' | 'msg91' | 'fast2sms';

export interface NormalizedPhone {
  valid: boolean;
  e164: string;
  digitsOnly: string;
  last10: string;
  masked: string;
}

export function normalizePhoneNumber(raw: string): NormalizedPhone {
  const trimmed = String(raw || '').trim();
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (!digitsOnly) {
    return { valid: false, e164: '', digitsOnly: '', last10: '', masked: '' };
  }

  let canonicalDigits = digitsOnly;
  if (trimmed.startsWith('+')) {
    if (canonicalDigits.length < 10 || canonicalDigits.length > 15) {
      return { valid: false, e164: '', digitsOnly, last10: '', masked: '' };
    }
  } else {
    // Strip leading trunk zero on 11-digit local numbers (e.g., 09820011223)
    if (canonicalDigits.length === 11 && canonicalDigits.startsWith('0')) {
      canonicalDigits = canonicalDigits.slice(1);
    }
    if (canonicalDigits.length === 10) {
      canonicalDigits = `91${canonicalDigits}`;
    } else if (canonicalDigits.length < 10 || canonicalDigits.length > 15) {
      return { valid: false, e164: '', digitsOnly, last10: '', masked: '' };
    }
  }

  if (!/^[1-9]\d{9,14}$/.test(canonicalDigits)) {
    return { valid: false, e164: '', digitsOnly, last10: '', masked: '' };
  }

  const e164 = `+${canonicalDigits}`;
  const last10 = canonicalDigits.slice(-10);
  const masked = `${e164.slice(0, 3)}******${e164.slice(-4)}`;
  return { valid: true, e164, digitsOnly: canonicalDigits, last10, masked };
}

export function getSmsOtpProviderStatus(): {
  configured: boolean;
  provider: SmsOtpProviderName | null;
  message: string;
} {
  const twilioSid = normalizeEnvSecret(process.env.TWILIO_ACCOUNT_SID);
  const twilioToken = normalizeEnvSecret(process.env.TWILIO_AUTH_TOKEN);
  const twilioVerifySid = normalizeEnvSecret(process.env.TWILIO_VERIFY_SERVICE_SID);
  const twilioFrom = normalizeEnvSecret(process.env.TWILIO_FROM_NUMBER);

  if (twilioSid && twilioToken && twilioVerifySid) {
    return {
      configured: true,
      provider: 'twilio_verify',
      message: 'Real SMS OTP configured via Twilio Verify.',
    };
  }
  if (twilioSid && twilioToken && twilioFrom) {
    return {
      configured: true,
      provider: 'twilio_sms',
      message: 'Real SMS OTP configured via Twilio Messaging.',
    };
  }

  const msg91Key = normalizeEnvSecret(process.env.MSG91_AUTH_KEY);
  const msg91Template = normalizeEnvSecret(process.env.MSG91_TEMPLATE_ID);
  if (msg91Key && msg91Template) {
    return {
      configured: true,
      provider: 'msg91',
      message: 'Real SMS OTP configured via MSG91.',
    };
  }

  const fast2SmsKey = normalizeEnvSecret(process.env.FAST2SMS_API_KEY);
  if (fast2SmsKey) {
    return {
      configured: true,
      provider: 'fast2sms',
      message: 'Real SMS OTP configured via Fast2SMS.',
    };
  }

  return {
    configured: false,
    provider: null,
    message:
      'SMS OTP service is not configured on the server. Add Twilio, MSG91, or Fast2SMS credentials in server environment secrets to send real SMS OTPs.',
  };
}

export function generateNumericOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export async function dispatchSmsOtp(params: {
  phoneE164: string;
  last10: string;
  purpose: 'register' | 'forgot_password';
  otpCode?: string;
}): Promise<{ provider: SmsOtpProviderName }> {
  const status = getSmsOtpProviderStatus();
  if (!status.configured || !status.provider) {
    const err = new Error(status.message);
    (err as Error & { code?: string }).code = 'SMS_PROVIDER_NOT_CONFIGURED';
    throw err;
  }

  const actionText =
    params.purpose === 'forgot_password' ? 'password reset' : 'account registration';

  if (status.provider === 'twilio_verify') {
    const sid = normalizeEnvSecret(process.env.TWILIO_ACCOUNT_SID);
    const token = normalizeEnvSecret(process.env.TWILIO_AUTH_TOKEN);
    const serviceSid = normalizeEnvSecret(process.env.TWILIO_VERIFY_SERVICE_SID);
    const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;
    const body = new URLSearchParams({
      To: params.phoneE164,
      Channel: 'sms',
    });
    const resp = await fetch(
      `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/Verifications`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      }
    );
    if (!resp.ok) {
      const detail = await resp.text().catch(() => '');
      throw new Error(`Twilio Verify failed (${resp.status}): ${detail.slice(0, 180) || 'Unable to dispatch SMS OTP.'}`);
    }
    return { provider: 'twilio_verify' };
  }

  const code = params.otpCode || generateNumericOtp();

  if (status.provider === 'twilio_sms') {
    const sid = normalizeEnvSecret(process.env.TWILIO_ACCOUNT_SID);
    const token = normalizeEnvSecret(process.env.TWILIO_AUTH_TOKEN);
    const from = normalizeEnvSecret(process.env.TWILIO_FROM_NUMBER);
    const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;
    const body = new URLSearchParams({
      To: params.phoneE164,
      From: from,
      Body: `Your ZENZE verification OTP for ${actionText} is ${code}. It expires in 10 minutes. Do not share this code with anyone.`,
    });
    const resp = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      }
    );
    if (!resp.ok) {
      const detail = await resp.text().catch(() => '');
      throw new Error(`Twilio SMS failed (${resp.status}): ${detail.slice(0, 180) || 'Unable to send SMS OTP.'}`);
    }
    return { provider: 'twilio_sms' };
  }

  if (status.provider === 'msg91') {
    const authKey = normalizeEnvSecret(process.env.MSG91_AUTH_KEY);
    const templateId = normalizeEnvSecret(process.env.MSG91_TEMPLATE_ID);
    const mobileNoPlus = params.phoneE164.replace(/^\+/, '');
    const resp = await fetch('https://control.msg91.com/api/v5/otp', {
      method: 'POST',
      headers: {
        authkey: authKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        template_id: templateId,
        mobile: mobileNoPlus,
        otp: code,
        otp_expiry: 10,
      }),
    });
    if (!resp.ok) {
      const detail = await resp.text().catch(() => '');
      throw new Error(`MSG91 SMS failed (${resp.status}): ${detail.slice(0, 180) || 'Unable to send SMS OTP.'}`);
    }
    return { provider: 'msg91' };
  }

  // Fast2SMS
  const fast2SmsKey = normalizeEnvSecret(process.env.FAST2SMS_API_KEY);
  const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
    method: 'POST',
    headers: {
      authorization: fast2SmsKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      route: 'otp',
      variables_values: code,
      numbers: params.last10,
    }),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Fast2SMS failed (${resp.status}): ${detail.slice(0, 180) || 'Unable to send SMS OTP.'}`);
  }
  return { provider: 'fast2sms' };
}

export async function verifyExternalTwilioOtp(params: {
  phoneE164: string;
  otpCode: string;
}): Promise<boolean> {
  const sid = normalizeEnvSecret(process.env.TWILIO_ACCOUNT_SID);
  const token = normalizeEnvSecret(process.env.TWILIO_AUTH_TOKEN);
  const serviceSid = normalizeEnvSecret(process.env.TWILIO_VERIFY_SERVICE_SID);
  if (!sid || !token || !serviceSid) {
    throw new Error('Twilio Verify credentials are missing.');
  }
  const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;
  const body = new URLSearchParams({
    To: params.phoneE164,
    Code: params.otpCode,
  });
  const resp = await fetch(
    `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/VerificationCheck`,
    {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    }
  );
  if (!resp.ok) {
    return false;
  }
  const data = (await resp.json().catch(() => ({}))) as { status?: string; valid?: boolean };
  return data.status === 'approved' || data.valid === true;
}
