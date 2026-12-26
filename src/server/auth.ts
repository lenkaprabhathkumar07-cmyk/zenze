import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';
import { ALL_PERMISSION_KEYS, resolveEffectivePermissionsForStaff } from './rbac.ts';
import type { PermissionKey, StaffJobRole, UserProfile, UserRole } from '../shared/types.ts';

export function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  const row = db
    .prepare(`SELECT value_json FROM admin_settings WHERE key = 'session_signing_secret'`)
    .get() as { value_json: string } | undefined;
  if (row) {
    try {
      const parsed = JSON.parse(row.value_json) as { secret?: string };
      if (parsed.secret) return parsed.secret;
    } catch {
      // regenerate below
    }
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
    'session_signing_secret',
    JSON.stringify({ secret: generated })
  );
  return generated;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

interface TokenPayload {
  uid: number;
  email: string;
  role: UserRole;
  jti?: string;
  exp: number;
}

export interface SessionMeta {
  ipHash?: string;
  userAgent?: string;
}

export function getAdminSessionTtlMs(): number {
  const rawHours = Number(process.env.ADMIN_SESSION_TTL_HOURS || 12);
  const hours = Number.isFinite(rawHours) ? Math.max(1, Math.min(72, Math.round(rawHours))) : 12;
  return hours * 60 * 60 * 1000;
}

export function isStrongAdminPassword(password: string): { valid: boolean; error?: string } {
  const raw = String(password || '');
  if (raw.length < 12) {
    return { valid: false, error: 'Admin password must be at least 12 characters long.' };
  }
  if (!/[a-z]/.test(raw) || !/[A-Z]/.test(raw) || !/\d/.test(raw) || !/[^A-Za-z0-9]/.test(raw)) {
    return {
      valid: false,
      error: 'Admin password must include uppercase, lowercase, a number, and a special character.',
    };
  }
  return { valid: true };
}

export function signAuthToken(
  user: { id: number; email: string; role: UserRole },
  meta?: SessionMeta
): string {
  const ttlMs = user.role === 'admin' ? getAdminSessionTtlMs() : 1000 * 60 * 60 * 24 * 7;
  const exp = Date.now() + ttlMs;
  const jti = crypto.randomBytes(18).toString('base64url');
  const payload: TokenPayload = {
    uid: user.id,
    email: user.email,
    role: user.role,
    jti,
    exp,
  };
  try {
    db.prepare(
      `INSERT INTO user_sessions (jti, user_id, role, ip_hash, user_agent, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      jti,
      user.id,
      user.role,
      String(meta?.ipHash || '').slice(0, 32),
      String(meta?.userAgent || '').replace(/[\r\n\t]/g, ' ').slice(0, 180),
      new Date(exp).toISOString()
    );
  } catch {
    // if table isn't ready during early migration, still avoid crashing
  }
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function revokeSessionByJti(jti: string, reason = 'logout'): boolean {
  if (!jti) return false;
  try {
    const res = db
      .prepare(
        `UPDATE user_sessions
         SET revoked_at = datetime('now'), revoked_reason = ?
         WHERE jti = ? AND revoked_at IS NULL`
      )
      .run(String(reason || 'revoked').slice(0, 80), jti);
    return Number(res.changes || 0) > 0;
  } catch {
    return false;
  }
}

export function revokeSessionFromToken(token: string, reason = 'logout'): boolean {
  const payload = verifyAuthToken(token);
  if (!payload?.jti) return false;
  return revokeSessionByJti(payload.jti, reason);
}

export function revokeAllAdminSessions(
  exceptJti?: string | null,
  reason = 'admin_revoke_all'
): number {
  try {
    if (exceptJti) {
      const res = db
        .prepare(
          `UPDATE user_sessions
           SET revoked_at = datetime('now'), revoked_reason = ?
           WHERE role = 'admin' AND revoked_at IS NULL AND jti != ?`
        )
        .run(String(reason).slice(0, 80), exceptJti);
      return Number(res.changes || 0);
    }
    const res = db
      .prepare(
        `UPDATE user_sessions
         SET revoked_at = datetime('now'), revoked_reason = ?
         WHERE role = 'admin' AND revoked_at IS NULL`
      )
      .run(String(reason).slice(0, 80));
    return Number(res.changes || 0);
  } catch {
    return 0;
  }
}

export function listActiveAdminSessions(currentJti?: string | null): Array<{
  jti: string;
  userId: number;
  ipHash: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}> {
  try {
    const rows = db
      .prepare(
        `SELECT jti, user_id, ip_hash, user_agent, created_at, last_seen_at, expires_at
         FROM user_sessions
         WHERE role = 'admin' AND revoked_at IS NULL AND expires_at > ?
         ORDER BY created_at DESC
         LIMIT 50`
      )
      .all(new Date().toISOString()) as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const jti = String(r.jti || '');
      return {
        jti,
        userId: Number(r.user_id),
        ipHash: String(r.ip_hash || ''),
        userAgent: String(r.user_agent || ''),
        createdAt: String(r.created_at || ''),
        lastSeenAt: String(r.last_seen_at || ''),
        expiresAt: String(r.expires_at || ''),
        isCurrent: Boolean(currentJti && jti === currentJti),
      };
    });
  } catch {
    return [];
  }
}

export function signMfaChallengeToken(adminId: number, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: adminId,
      email,
      purpose: 'admin_mfa_challenge',
      exp: Date.now() + 1000 * 60 * 5,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyMfaChallengeToken(token: string): { uid: number; email: string } | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: number;
      email?: string;
      purpose?: string;
      exp?: number;
    };
    if (
      parsed.purpose !== 'admin_mfa_challenge' ||
      typeof parsed.uid !== 'number' ||
      !Number.isInteger(parsed.uid) ||
      parsed.uid <= 0 ||
      !parsed.email ||
      !parsed.exp ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return { uid: parsed.uid, email: parsed.email };
  } catch {
    return null;
  }
}

export function extractBearerJti(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  const payload = verifyAuthToken(token);
  return payload?.jti || null;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (
      typeof parsed.uid !== 'number' ||
      !Number.isInteger(parsed.uid) ||
      parsed.uid < 0 ||
      !parsed.exp ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    if (parsed.jti) {
      try {
        const sess = db
          .prepare(`SELECT revoked_at, expires_at FROM user_sessions WHERE jti = ? LIMIT 1`)
          .get(parsed.jti) as { revoked_at: string | null; expires_at: string } | undefined;
        if (!sess || sess.revoked_at || Date.parse(sess.expires_at) < Date.now()) {
          return null;
        }
      } catch {
        // ignore if user_sessions not initialized yet
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

export function signMeasurementToken(orderNumber: string, userId: number): string {
  const payload = Buffer.from(
    JSON.stringify({ orderNumber, userId, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyMeasurementToken(token: string): { orderNumber: string; userId: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      orderNumber: string;
      userId: number;
      exp: number;
    };
    if (!data.orderNumber || !data.userId || data.exp < Date.now()) return null;
    return { orderNumber: data.orderNumber, userId: data.userId };
  } catch {
    return null;
  }
}

export function signPasswordResetToken(userId: number, email: string, passwordFingerprint: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      userId,
      email,
      fp: passwordFingerprint,
      exp: Date.now() + 1000 * 60 * 10,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyPasswordResetToken(
  token: string
): { userId: number; email: string; fp: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      userId: number;
      email: string;
      fp: string;
      exp: number;
    };
    if (!data.userId || !data.email || !data.fp || data.exp < Date.now()) return null;
    return { userId: data.userId, email: data.email, fp: data.fp };
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  driverStaffId?: number;
}

function getBearerUser(req: Request): UserProfile | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  const payload = verifyAuthToken(token);
  if (!payload) return null;
  const row = db
    .prepare(`SELECT id, email, name, phone, role, is_active, preferred_fashion_section, created_at FROM users WHERE id = ?`)
    .get(payload.uid) as
    | {
        id: number;
        email: string;
        name: string;
        phone: string;
        role: UserRole;
        is_active: number;
        preferred_fashion_section: string | null;
        created_at: string;
      }
    | undefined;
  if (!row || row.role !== payload.role || !row.is_active) return null;

  const prefSection =
    row.preferred_fashion_section === 'Mens' || row.preferred_fashion_section === 'Womens'
      ? row.preferred_fashion_section
      : '';

  if (row.role === 'staff' || row.role === 'driver') {
    const staffRow = db
      .prepare(
        `SELECT id, staff_code, job_role, is_active, custom_permissions_json
         FROM staff WHERE user_id = ? LIMIT 1`
      )
      .get(row.id) as
      | {
          id: number;
          staff_code: string;
          job_role: StaffJobRole;
          is_active: number;
          custom_permissions_json: string | null;
        }
      | undefined;
    if (!staffRow || !staffRow.is_active) return null;

    let customPermissions: PermissionKey[] | null = null;
    if (staffRow.custom_permissions_json && staffRow.custom_permissions_json.trim()) {
      try {
        const parsed = JSON.parse(staffRow.custom_permissions_json) as unknown[];
        customPermissions = parsed.filter((p): p is PermissionKey =>
          ALL_PERMISSION_KEYS.includes(p as PermissionKey)
        );
      } catch {
        customPermissions = null;
      }
    }

    const permissions =
      row.role === 'staff'
        ? resolveEffectivePermissionsForStaff({
            jobRole: staffRow.job_role,
            customPermissions,
          })
        : [];

    return {
      id: row.id,
      email: row.email,
      name: row.name,
      phone: row.phone,
      role: row.role,
      isActive: Boolean(row.is_active && staffRow.is_active),
      staffId: Number(staffRow.id),
      staffCode: String(staffRow.staff_code),
      jobRole: staffRow.job_role,
      permissions,
      preferredFashionSection: prefSection,
      createdAt: row.created_at,
    };
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    phone: row.phone,
    role: row.role,
    isActive: Boolean(row.is_active),
    permissions: row.role === 'admin' ? [...ALL_PERMISSION_KEYS] : undefined,
    preferredFashionSection: prefSection,
    createdAt: row.created_at,
  };
}

function getCustomerOrBearerUser(req: Request): UserProfile | null {
  return getBearerUser(req) || getCustomerUserFromSessionCookie(req)?.user || null;
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const user = getCustomerOrBearerUser(req);
  if (user) req.user = user;
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = getCustomerOrBearerUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.user = user;
  next();
}

export function isEnvAdminSecretOverridden(envPass: string): boolean {
  if (!envPass) return false;
  try {
    const overrideRow = db
      .prepare(`SELECT value_json FROM admin_settings WHERE key = 'admin_env_override_fingerprint'`)
      .get() as { value_json: string } | undefined;
    if (!overrideRow) return false;
    const parsed = JSON.parse(overrideRow.value_json) as { fp?: string };
    return Boolean(parsed.fp && parsed.fp === hashEnvSecretFingerprint(envPass));
  } catch {
    return false;
  }
}

/**
 * Single permanent owner administrator email identity (not a secret).
 * Passwords are NEVER hardcoded; they are initialized securely via first-run
 * claim, rotated via secure password reset, or provided via server-side
 * process.env.ADMIN_PASSWORD when ADMIN_EMAIL matches this account.
 */
export const PRIMARY_ADMIN_EMAIL = 'lenkaprabhathkumar16@gmail.com';

export function isEnvAdminActive(): boolean {
  const envEmail = normalizeEnvEmail(process.env.ADMIN_EMAIL);
  const envPass = normalizeEnvSecret(process.env.ADMIN_PASSWORD);
  if (!envPass || !envEmail.includes('@')) return false;
  // Ignore stale/conflicting ADMIN_EMAIL secrets pointing to a retired admin address
  if (envEmail !== PRIMARY_ADMIN_EMAIL) return false;
  return !isEnvAdminSecretOverridden(envPass);
}

export function consumePendingAdminCredentialReset(): {
  executed: boolean;
  revokedEnvAdmin: boolean;
  revokedSessions: number;
} {
  try {
    const pendingRow = db
      .prepare(`SELECT value_json FROM admin_settings WHERE key = 'admin_credentials_reset_pending'`)
      .get() as { value_json: string } | undefined;
    if (!pendingRow) {
      return { executed: false, revokedEnvAdmin: false, revokedSessions: 0 };
    }

    let revokedEnvAdmin = false;
    const envPass = normalizeEnvSecret(process.env.ADMIN_PASSWORD);
    if (envPass) {
      db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`).run(
        'admin_env_override_fingerprint',
        JSON.stringify({
          fp: hashEnvSecretFingerprint(envPass),
          resetAt: new Date().toISOString(),
        })
      );
      revokedEnvAdmin = true;
    }

    db.prepare(`DELETE FROM admin_mfa`).run();
    const revokedSessions = revokeAllAdminSessions(null, 'admin_credentials_reset');
    db.prepare(`DELETE FROM admin_settings WHERE key = 'admin_credentials_reset_pending'`).run();
    return { executed: true, revokedEnvAdmin, revokedSessions };
  } catch {
    return { executed: false, revokedEnvAdmin: false, revokedSessions: 0 };
  }
}

export function getAuthorizedAdminEmail(): string {
  const claimedRow = db
    .prepare(`SELECT email FROM users WHERE role = 'admin' AND is_active = 1 ORDER BY id ASC LIMIT 1`)
    .get() as { email: string } | undefined;
  if (claimedRow) {
    return String(claimedRow.email).trim().toLowerCase();
  }
  return PRIMARY_ADMIN_EMAIL;
}

export function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  const normalized = String(email || '').trim().toLowerCase();
  const authorized = getAuthorizedAdminEmail();
  return Boolean(normalized) && Boolean(authorized) && normalized === authorized;
}

const ADMIN_PW_RESET_SETTING_KEY = 'admin_password_reset_token';
const ADMIN_PW_RESET_TTL_MS = 1000 * 60 * 15; // 15 minutes

export function createAdminPasswordResetToken(email: string): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token, 'utf8').digest('hex');
  const expiresAt = new Date(Date.now() + ADMIN_PW_RESET_TTL_MS).toISOString();
  db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`).run(
    ADMIN_PW_RESET_SETTING_KEY,
    JSON.stringify({
      email: String(email).trim().toLowerCase(),
      tokenHash,
      expiresAt,
      createdAt: new Date().toISOString(),
    })
  );
  return { token, expiresAt };
}

export function consumeAdminPasswordResetToken(rawToken: string): { ok: true; email: string } | { ok: false; error: string } {
  const cleanToken = String(rawToken || '').trim();
  if (cleanToken.length < 24) {
    return { ok: false, error: 'Reset link is invalid or expired.' };
  }
  const row = db
    .prepare(`SELECT value_json FROM admin_settings WHERE key = ? LIMIT 1`)
    .get(ADMIN_PW_RESET_SETTING_KEY) as { value_json: string } | undefined;
  if (!row) {
    return { ok: false, error: 'Reset link is invalid, expired, or has already been used.' };
  }
  try {
    const parsed = JSON.parse(row.value_json) as {
      email?: string;
      tokenHash?: string;
      expiresAt?: string;
    };
    const expiresMs = Date.parse(String(parsed.expiresAt || ''));
    if (!parsed.email || !parsed.tokenHash || !Number.isFinite(expiresMs) || expiresMs < Date.now()) {
      db.prepare(`DELETE FROM admin_settings WHERE key = ?`).run(ADMIN_PW_RESET_SETTING_KEY);
      return { ok: false, error: 'Reset link has expired. Please request a new one.' };
    }
    const candidateHash = crypto.createHash('sha256').update(cleanToken, 'utf8').digest('hex');
    const a = Buffer.from(candidateHash, 'hex');
    const b = Buffer.from(String(parsed.tokenHash), 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, error: 'Reset link is invalid.' };
    }
    db.prepare(`DELETE FROM admin_settings WHERE key = ?`).run(ADMIN_PW_RESET_SETTING_KEY);
    return { ok: true, email: String(parsed.email).trim().toLowerCase() };
  } catch {
    return { ok: false, error: 'Reset link could not be verified.' };
  }
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = getBearerUser(req);
  if (!user) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  if (user.role !== 'admin' || !isAuthorizedAdminEmail(user.email)) {
    res.status(403).json({ error: 'Administrator authorization required.' });
    return;
  }
  req.user = user;
  next();
}

/**
 * Strictly for read-only admin media preview endpoints (e.g., <video src=...>)
 * where browsers cannot attach an Authorization header. Accepts either a valid
 * admin Bearer token or the HttpOnly admin session cookie.
 */
export function requireAdminStream(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const bearerUser = getBearerUser(req);
  if (bearerUser) {
    if (bearerUser.role !== 'admin' || !isAuthorizedAdminEmail(bearerUser.email)) {
      res.status(403).json({ error: 'Administrator authorization required.' });
      return;
    }
    req.user = bearerUser;
    next();
    return;
  }
  const cookieSession = getAdminUserFromSessionCookie(req);
  if (!cookieSession || cookieSession.user.role !== 'admin' || !isAuthorizedAdminEmail(cookieSession.user.email)) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  req.user = cookieSession.user;
  next();
}

export function requirePermission(allowed: PermissionKey | PermissionKey[]) {
  const allowedList = Array.isArray(allowed) ? allowed : [allowed];
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const user = getBearerUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    if (user.role === 'admin') {
      req.user = user;
      next();
      return;
    }
    if (
      user.role === 'staff' &&
      user.isActive !== false &&
      allowedList.some((perm) => user.permissions?.includes(perm))
    ) {
      req.user = user;
      next();
      return;
    }
    res.status(403).json({
      error: 'Forbidden: you do not have permission to perform this action.',
    });
  };
}

export function requireStaffOrAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = getBearerUser(req);
  if (!user) {
    res.status(401).json({ error: 'Staff authentication required.' });
    return;
  }
  if (user.role !== 'admin' && user.role !== 'staff') {
    res.status(403).json({ error: 'Forbidden: staff or administrator access required.' });
    return;
  }
  req.user = user;
  next();
}

export function requireDriver(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = getBearerUser(req);
  if (!user) {
    res.status(401).json({ error: 'Delivery driver authentication required.' });
    return;
  }
  const staffRow = db
    .prepare(`SELECT id, job_role, is_active FROM staff WHERE user_id = ? LIMIT 1`)
    .get(user.id) as { id: number; job_role: string; is_active: number } | undefined;

  const isDriverAccount =
    Boolean(staffRow && staffRow.is_active) &&
    (user.role === 'driver' || staffRow?.job_role === 'delivery_person');

  if (!isDriverAccount || !staffRow) {
    res.status(403).json({
      error: 'Access restricted: an active ZENZE delivery driver account is required.',
    });
    return;
  }
  req.user = user;
  req.driverStaffId = Number(staffRow.id);
  next();
}

export const ADMIN_SESSION_COOKIE_NAME = 'zenze_admin_session';
export const CUSTOMER_SESSION_COOKIE_NAME = 'zenze_customer_session';

export function normalizeEnvSecret(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

const COMMON_EMAIL_DOMAINS = [
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
  'zenze.fashion',
];

export function normalizeEnvEmail(raw?: string): string {
  const cleaned = normalizeEnvSecret(raw).replace(/\s+/g, '').toLowerCase();
  if (!cleaned) return '';
  if (cleaned.includes('@')) return cleaned;
  for (const domain of COMMON_EMAIL_DOMAINS) {
    if (cleaned.length > domain.length && cleaned.endsWith(domain)) {
      const local = cleaned.slice(0, cleaned.length - domain.length);
      if (local && !local.endsWith('.')) {
        return `${local}@${domain}`;
      }
    }
  }
  return cleaned;
}

export function hashEnvSecretFingerprint(secret: string): string {
  return crypto.createHash('sha256').update(secret, 'utf8').digest('hex');
}

function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return proto.split(',')[0]?.trim() === 'https';
}

export function setAdminSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(getAdminSessionTtlMs() / 1000);
  const parts = [
    `${ADMIN_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearAdminSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${ADMIN_SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function setCustomerSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = 60 * 60 * 24 * 7;
  const parts = [
    `${CUSTOMER_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearCustomerSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${CUSTOMER_SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function getCustomerUserFromSessionCookie(req: Request): { token: string; user: UserProfile } | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawToken = cookies[CUSTOMER_SESSION_COOKIE_NAME];
  if (!rawToken) return null;
  const payload = verifyAuthToken(rawToken);
  if (!payload || payload.role !== 'customer') return null;
  const row = db
    .prepare(
      `SELECT id, email, name, phone, role, is_active, preferred_fashion_section, created_at
       FROM users
       WHERE id = ? AND role = 'customer' AND is_active = 1
       LIMIT 1`
    )
    .get(payload.uid) as
    | {
        id: number;
        email: string;
        name: string;
        phone: string;
        role: UserRole;
        is_active: number;
        preferred_fashion_section: string | null;
        created_at: string;
      }
    | undefined;
  if (!row) return null;
  const prefSection =
    row.preferred_fashion_section === 'Mens' || row.preferred_fashion_section === 'Womens'
      ? row.preferred_fashion_section
      : '';
  return {
    token: rawToken,
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      phone: row.phone,
      role: 'customer',
      isActive: true,
      preferredFashionSection: prefSection,
      createdAt: row.created_at,
    },
  };
}

// Ephemeral dev-bypass admin login has been permanently removed so every environment
// (local development, preview, and production) uses the same database-verified Admin auth.
export function isDevAdminBypassAllowed(): boolean {
  return false;
}

export function loadActiveAdminProfileById(adminId: number): UserProfile | null {
  if (!Number.isInteger(adminId) || adminId <= 0) return null;
  const row = db
    .prepare(
      `SELECT id, email, name, phone, role, is_active, preferred_fashion_section, created_at
       FROM users
       WHERE id = ? AND role = 'admin' AND is_active = 1
       LIMIT 1`
    )
    .get(adminId) as
    | {
        id: number;
        email: string;
        name: string;
        phone: string;
        role: UserRole;
        is_active: number;
        preferred_fashion_section: string | null;
        created_at: string;
      }
    | undefined;
  if (!row || !isAuthorizedAdminEmail(row.email)) return null;
  const prefSection =
    row.preferred_fashion_section === 'Mens' || row.preferred_fashion_section === 'Womens'
      ? row.preferred_fashion_section
      : '';
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    phone: row.phone,
    role: 'admin',
    isActive: true,
    permissions: [...ALL_PERMISSION_KEYS],
    preferredFashionSection: prefSection,
    createdAt: row.created_at,
  };
}

export function getAdminUserFromSessionCookie(req: Request): { token: string; user: UserProfile } | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawToken = cookies[ADMIN_SESSION_COOKIE_NAME];
  if (!rawToken) return null;
  const payload = verifyAuthToken(rawToken);
  if (!payload || payload.role !== 'admin') return null;
  const user = loadActiveAdminProfileById(payload.uid);
  if (!user) return null;
  return { token: rawToken, user };
}

export function getAdminSetupState(): {
  hasEnvAdmin: boolean;
  isClaimed: boolean;
  requiresSetup: boolean;
  authorizedAdminEmail: string;
  devBypassActive: boolean;
} {
  const hasEnvAdmin = isEnvAdminActive();
  const claimedRow = db
    .prepare(`SELECT id, email FROM users WHERE role = 'admin' AND is_active = 1 ORDER BY id ASC LIMIT 1`)
    .get() as { id: number; email: string } | undefined;
  const isClaimed = Boolean(claimedRow);
  const authorizedAdminEmail = claimedRow
    ? String(claimedRow.email).trim().toLowerCase()
    : PRIMARY_ADMIN_EMAIL;
  return {
    hasEnvAdmin,
    isClaimed,
    requiresSetup: !hasEnvAdmin && !isClaimed,
    authorizedAdminEmail,
    devBypassActive: false,
  };
}
