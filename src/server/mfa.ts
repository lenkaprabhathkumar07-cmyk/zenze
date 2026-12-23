import crypto from 'node:crypto';
import { db } from './db.ts';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const TOTP_WINDOW = 1; // +/- 30s clock skew tolerance

function getMfaEncryptionKey(): Buffer {
  const raw = String(process.env.MFA_ENCRYPTION_KEY || process.env.SESSION_SECRET || '').trim();
  if (raw.length >= 16) {
    return crypto.scryptSync(raw, 'zenze-mfa-secret-salt-v1', 32);
  }
  const row = db
    .prepare(`SELECT value_json FROM admin_settings WHERE key = 'session_signing_secret'`)
    .get() as { value_json: string } | undefined;
  if (row) {
    try {
      const parsed = JSON.parse(row.value_json) as { secret?: string };
      if (parsed.secret) {
        return crypto.scryptSync(parsed.secret, 'zenze-mfa-secret-salt-v1', 32);
      }
    } catch {
      // fall through to regenerate
    }
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
    'session_signing_secret',
    JSON.stringify({ secret: generated })
  );
  return crypto.scryptSync(generated, 'zenze-mfa-secret-salt-v1', 32);
}

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = String(input || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function encryptMfaSecret(secretBase32: string): string {
  const key = getMfaEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `mfa1:${iv.toString('hex')}:${tag.toString('hex')}:${ciphertext.toString('hex')}`;
}

export function decryptMfaSecret(payload: string): string {
  const parts = String(payload || '').split(':');
  if (parts.length !== 4 || parts[0] !== 'mfa1') {
    throw new Error('Invalid encrypted MFA secret format.');
  }
  const iv = Buffer.from(parts[1], 'hex');
  const tag = Buffer.from(parts[2], 'hex');
  const ciphertext = Buffer.from(parts[3], 'hex');
  const key = getMfaEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUri(params: { email: string; secretBase32: string; issuer?: string }): string {
  const issuer = params.issuer || 'ZENZE Admin';
  const label = encodeURIComponent(`${issuer}:${params.email}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(params.secretBase32)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_STEP_SECONDS}`;
}

function computeTotpAtStep(secretBytes: Buffer, step: number): string {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(Math.floor(step)));
  const hmac = crypto.createHmac('sha1', secretBytes).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const code = binary % 10 ** TOTP_DIGITS;
  return String(code).padStart(TOTP_DIGITS, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  submittedCode: string,
  lastUsedStep: number | null = null,
  nowMs: number = Date.now()
): { valid: boolean; matchedStep: number | null } {
  const cleanCode = String(submittedCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) {
    return { valid: false, matchedStep: null };
  }
  const secretBytes = base32Decode(secretBase32);
  if (secretBytes.length < 10) {
    return { valid: false, matchedStep: null };
  }
  const currentStep = Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
  const submittedBuf = Buffer.from(cleanCode, 'utf8');

  for (let offset = -TOTP_WINDOW; offset <= TOTP_WINDOW; offset++) {
    const step = currentStep + offset;
    if (lastUsedStep !== null && step <= lastUsedStep) continue;
    const expected = computeTotpAtStep(secretBytes, step);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (expectedBuf.length === submittedBuf.length && crypto.timingSafeEqual(expectedBuf, submittedBuf)) {
      return { valid: true, matchedStep: step };
    }
  }
  return { valid: false, matchedStep: null };
}

function hashRecoveryCode(code: string): string {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const salt = crypto.randomBytes(12).toString('hex');
  const derived = crypto.scryptSync(normalized, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyRecoveryCodeHash(code: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const derived = crypto.scryptSync(normalized, salt, 32);
  const keyBuf = Buffer.from(keyHex, 'hex');
  return derived.length === keyBuf.length && crypto.timingSafeEqual(derived, keyBuf);
}

export function generateRecoveryCodes(count = 8): { plainCodes: string[]; hashedCodes: string[] } {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
    plainCodes.push(formatted);
    hashedCodes.push(hashRecoveryCode(formatted));
  }
  return { plainCodes, hashedCodes };
}

export function getAdminMfaStatus(userId: number): {
  enabled: boolean;
  pendingSetup: boolean;
  enrolledAt: string | null;
  recoveryCodesRemaining: number;
} {
  if (userId <= 0) {
    return { enabled: false, pendingSetup: false, enrolledAt: null, recoveryCodesRemaining: 0 };
  }
  const row = db
    .prepare(`SELECT enabled, recovery_codes_json, enrolled_at FROM admin_mfa WHERE user_id = ? LIMIT 1`)
    .get(userId) as
    | { enabled: number; recovery_codes_json: string; enrolled_at: string | null }
    | undefined;
  if (!row) {
    return { enabled: false, pendingSetup: false, enrolledAt: null, recoveryCodesRemaining: 0 };
  }
  let remaining = 0;
  try {
    const arr = JSON.parse(row.recovery_codes_json || '[]') as unknown[];
    remaining = Array.isArray(arr) ? arr.length : 0;
  } catch {
    remaining = 0;
  }
  return {
    enabled: Boolean(row.enabled),
    pendingSetup: !row.enabled,
    enrolledAt: row.enrolled_at || null,
    recoveryCodesRemaining: remaining,
  };
}

export function beginAdminMfaSetup(userId: number, email: string): {
  secret: string;
  otpAuthUri: string;
  issuer: string;
  digits: number;
  periodSeconds: number;
} {
  const secret = generateTotpSecret();
  const encrypted = encryptMfaSecret(secret);
  db.prepare(
    `INSERT INTO admin_mfa (user_id, secret_encrypted, recovery_codes_json, enabled, last_used_step, updated_at)
     VALUES (?, ?, '[]', 0, NULL, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       secret_encrypted = excluded.secret_encrypted,
       recovery_codes_json = '[]',
       enabled = 0,
       last_used_step = NULL,
       updated_at = datetime('now')`
  ).run(userId, encrypted);
  return {
    secret,
    otpAuthUri: buildOtpAuthUri({ email, secretBase32: secret, issuer: 'ZENZE Admin' }),
    issuer: 'ZENZE Admin',
    digits: TOTP_DIGITS,
    periodSeconds: TOTP_STEP_SECONDS,
  };
}

export function enableAdminMfaWithCode(
  userId: number,
  totpCode: string
): { ok: boolean; error?: string; recoveryCodes?: string[] } {
  const row = db
    .prepare(`SELECT secret_encrypted, enabled FROM admin_mfa WHERE user_id = ? LIMIT 1`)
    .get(userId) as { secret_encrypted: string; enabled: number } | undefined;
  if (!row) {
    return { ok: false, error: 'Start MFA setup first before verifying a code.' };
  }
  const secret = decryptMfaSecret(row.secret_encrypted);
  const check = verifyTotpCode(secret, totpCode, null);
  if (!check.valid || check.matchedStep === null) {
    return { ok: false, error: 'Invalid 6-digit authenticator code. Check your device clock and try again.' };
  }
  const { plainCodes, hashedCodes } = generateRecoveryCodes(8);
  db.prepare(
    `UPDATE admin_mfa
     SET enabled = 1,
         recovery_codes_json = ?,
         last_used_step = ?,
         enrolled_at = datetime('now'),
         updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(JSON.stringify(hashedCodes), check.matchedStep, userId);
  return { ok: true, recoveryCodes: plainCodes };
}

export function verifyAdminMfaLoginCode(
  userId: number,
  codeOrRecovery: string
): { ok: boolean; method?: 'totp' | 'recovery'; recoveryCodesRemaining?: number } {
  const row = db
    .prepare(
      `SELECT secret_encrypted, recovery_codes_json, enabled, last_used_step
       FROM admin_mfa WHERE user_id = ? LIMIT 1`
    )
    .get(userId) as
    | {
        secret_encrypted: string;
        recovery_codes_json: string;
        enabled: number;
        last_used_step: number | null;
      }
    | undefined;
  if (!row || !row.enabled) {
    return { ok: false };
  }

  const clean = String(codeOrRecovery || '').trim();
  const digitsOnly = clean.replace(/\s+/g, '');

  // Try TOTP 6-digit code first
  if (/^\d{6}$/.test(digitsOnly)) {
    const secret = decryptMfaSecret(row.secret_encrypted);
    const check = verifyTotpCode(
      secret,
      digitsOnly,
      row.last_used_step !== null && row.last_used_step !== undefined ? Number(row.last_used_step) : null
    );
    if (check.valid && check.matchedStep !== null) {
      db.prepare(`UPDATE admin_mfa SET last_used_step = ?, updated_at = datetime('now') WHERE user_id = ?`).run(
        check.matchedStep,
        userId
      );
      return { ok: true, method: 'totp' };
    }
    return { ok: false };
  }

  // Fallback: single-use recovery code
  let storedHashes: string[] = [];
  try {
    const parsed = JSON.parse(row.recovery_codes_json || '[]') as unknown[];
    storedHashes = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    storedHashes = [];
  }
  const matchIdx = storedHashes.findIndex((h) => verifyRecoveryCodeHash(clean, h));
  if (matchIdx === -1) {
    return { ok: false };
  }
  storedHashes.splice(matchIdx, 1);
  db.prepare(
    `UPDATE admin_mfa SET recovery_codes_json = ?, updated_at = datetime('now') WHERE user_id = ?`
  ).run(JSON.stringify(storedHashes), userId);
  return { ok: true, method: 'recovery', recoveryCodesRemaining: storedHashes.length };
}

export function disableAdminMfa(userId: number): void {
  db.prepare(`DELETE FROM admin_mfa WHERE user_id = ?`).run(userId);
}
