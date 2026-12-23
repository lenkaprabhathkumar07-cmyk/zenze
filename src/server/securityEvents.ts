import { db } from './db.ts';
import { hashClientIp, logger } from './logger.ts';
import { dispatchAlertWebhook } from './monitoring.ts';

export type SecurityEventSeverity = 'info' | 'warn' | 'critical';

export interface AdminSecurityEventRow {
  id: number;
  eventType: string;
  severity: SecurityEventSeverity;
  actorUserId: number | null;
  actorEmail: string;
  ipHash: string;
  userAgent: string;
  path: string;
  detail: string;
  createdAt: string;
}

const ADMIN_LOCKOUT_MAX_FAILURES = 5;
const ADMIN_LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_LOCKOUT_DURATION_MS = 15 * 60 * 1000;

interface LockoutState {
  failures: number[];
  lockedUntil: number;
}

const adminLoginAttempts = new Map<string, LockoutState>();
const customerFailureWindows = new Map<string, number[]>();

function normalizeKey(raw: string): string {
  return String(raw || 'unknown').trim().toLowerCase().slice(0, 120);
}

export function sanitizeUserAgent(raw: unknown): string {
  return String(raw || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 180);
}

export function recordSecurityEvent(params: {
  eventType: string;
  severity: SecurityEventSeverity;
  actorUserId?: number | null;
  actorEmail?: string;
  ip?: string;
  ipHash?: string;
  userAgent?: string;
  path?: string;
  detail: string;
  sendAlert?: boolean;
}): void {
  const ipHash = params.ipHash || (params.ip ? hashClientIp(params.ip) : '');
  const safeUa = sanitizeUserAgent(params.userAgent);
  const safeDetail = String(params.detail || '').slice(0, 500);
  const safePath = String(params.path || '').split('?')[0].slice(0, 180);

  try {
    db.prepare(
      `INSERT INTO admin_security_events (
        event_type, severity, actor_user_id, actor_email, ip_hash, user_agent, path, detail
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      String(params.eventType || 'security_event').slice(0, 80),
      params.severity,
      params.actorUserId ?? null,
      String(params.actorEmail || '').slice(0, 120),
      ipHash,
      safeUa,
      safePath,
      safeDetail
    );
  } catch {
    // avoid breaking request handling if DB is momentarily unavailable
  }

  logger.security(
    params.severity === 'critical' ? 'ERROR' : params.severity === 'warn' ? 'WARN' : 'INFO',
    params.eventType,
    safeDetail,
    {
      ipHash,
      path: safePath,
      userId: params.actorUserId ?? undefined,
    }
  );

  if (params.sendAlert || params.severity === 'critical') {
    void dispatchAlertWebhook({
      id: `sec_${params.eventType}`,
      severity: params.severity === 'critical' ? 'critical' : 'warn',
      title: `ZENZE Security Alert: ${params.eventType}`,
      detail: safeDetail,
      since: new Date().toISOString(),
    });
  }
}

export function listRecentSecurityEvents(limit = 80): AdminSecurityEventRow[] {
  const safeLimit = Math.max(1, Math.min(200, Math.round(limit)));
  const rows = db
    .prepare(
      `SELECT id, event_type, severity, actor_user_id, actor_email, ip_hash, user_agent, path, detail, created_at
       FROM admin_security_events
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(safeLimit) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    eventType: String(r.event_type || ''),
    severity: (String(r.severity || 'info') as SecurityEventSeverity),
    actorUserId: r.actor_user_id !== null && r.actor_user_id !== undefined ? Number(r.actor_user_id) : null,
    actorEmail: String(r.actor_email || ''),
    ipHash: String(r.ip_hash || ''),
    userAgent: String(r.user_agent || ''),
    path: String(r.path || ''),
    detail: String(r.detail || ''),
    createdAt: String(r.created_at || ''),
  }));
}

export function checkAdminLoginLockout(email: string, ip: string): { locked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const keys = [`email:${normalizeKey(email)}`, `ip:${hashClientIp(ip)}`];
  let maxRetry = 0;
  for (const k of keys) {
    const entry = adminLoginAttempts.get(k);
    if (!entry) continue;
    if (entry.lockedUntil > now) {
      maxRetry = Math.max(maxRetry, Math.ceil((entry.lockedUntil - now) / 1000));
    }
  }
  return { locked: maxRetry > 0, retryAfterSec: maxRetry };
}

export function recordAdminLoginFailure(email: string, ip: string, userAgent: string, reason: string): {
  lockedOut: boolean;
  retryAfterSec: number;
} {
  const now = Date.now();
  const ipHash = hashClientIp(ip);
  const keys = [`email:${normalizeKey(email)}`, `ip:${ipHash}`];
  let lockedOut = false;
  let retryAfterSec = 0;

  for (const k of keys) {
    const entry = adminLoginAttempts.get(k) || { failures: [], lockedUntil: 0 };
    entry.failures = entry.failures.filter((ts) => now - ts < ADMIN_LOCKOUT_WINDOW_MS);
    entry.failures.push(now);
    if (entry.failures.length >= ADMIN_LOCKOUT_MAX_FAILURES) {
      entry.lockedUntil = now + ADMIN_LOCKOUT_DURATION_MS;
      lockedOut = true;
      retryAfterSec = Math.max(retryAfterSec, Math.ceil(ADMIN_LOCKOUT_DURATION_MS / 1000));
    }
    adminLoginAttempts.set(k, entry);
  }

  recordSecurityEvent({
    eventType: lockedOut ? 'admin_login_lockout' : 'admin_login_failed',
    severity: lockedOut ? 'critical' : 'warn',
    actorEmail: email,
    ipHash,
    userAgent,
    path: '/api/auth/admin/login',
    detail: lockedOut
      ? `Admin login temporarily locked for 15 min after repeated failures (${reason}).`
      : `Failed admin login attempt (${reason}).`,
    sendAlert: lockedOut,
  });

  return { lockedOut, retryAfterSec };
}

export function clearAdminLoginFailures(email: string, ip: string): void {
  adminLoginAttempts.delete(`email:${normalizeKey(email)}`);
  adminLoginAttempts.delete(`ip:${hashClientIp(ip)}`);
}

export function recordCustomerLoginFailure(identifier: string, ip: string, userAgent: string): void {
  const now = Date.now();
  const ipHash = hashClientIp(ip);
  const key = `cust:${ipHash}`;
  const list = (customerFailureWindows.get(key) || []).filter((ts) => now - ts < 10 * 60 * 1000);
  list.push(now);
  customerFailureWindows.set(key, list);

  if (list.length === 5 || list.length === 10 || list.length % 15 === 0) {
    recordSecurityEvent({
      eventType: 'customer_login_failures_spike',
      severity: list.length >= 10 ? 'critical' : 'warn',
      actorEmail: identifier.includes('@') ? identifier.slice(0, 100) : '',
      ipHash,
      userAgent,
      path: '/api/auth/login',
      detail: `Repeated failed customer login attempts detected (${list.length} in 10 min from IP hash ${ipHash}).`,
      sendAlert: list.length >= 10,
    });
  }
}

export function checkUnusualOrderSpike(): { suspicious: boolean; ordersLastHour: number } {
  try {
    const row = db
      .prepare(
        `SELECT COUNT(*) AS c FROM orders WHERE created_at >= datetime('now', '-1 hour')`
      )
      .get() as { c: number };
    const ordersLastHour = Number(row?.c || 0);
    return { suspicious: ordersLastHour >= 25, ordersLastHour };
  } catch {
    return { suspicious: false, ordersLastHour: 0 };
  }
}

export function getSecurityPostureSummary() {
  const now = Date.now();
  let failedAdmin24h = 0;
  let unauthorizedAttempts24h = 0;
  let suspiciousRequests24h = 0;
  try {
    failedAdmin24h = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM admin_security_events
             WHERE event_type IN ('admin_login_failed', 'admin_login_lockout', 'admin_mfa_failed')
               AND created_at >= datetime('now', '-24 hours')`
          )
          .get() as { c: number }
      ).c
    );
    unauthorizedAttempts24h = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM admin_security_events
             WHERE event_type IN ('unauthorized_admin_access', 'csrf_blocked', 'cors_origin_blocked')
               AND created_at >= datetime('now', '-24 hours')`
          )
          .get() as { c: number }
      ).c
    );
    suspiciousRequests24h = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM admin_security_events
             WHERE event_type IN ('suspicious_request_pattern', 'invalid_upload_blocked')
               AND created_at >= datetime('now', '-24 hours')`
          )
          .get() as { c: number }
      ).c
    );
  } catch {
    // ignore if table not ready
  }

  let activeLockouts = 0;
  for (const state of adminLoginAttempts.values()) {
    if (state.lockedUntil > now) activeLockouts++;
  }

  return {
    failedAdmin24h,
    unauthorizedAttempts24h,
    suspiciousRequests24h,
    activeLockouts,
    orderSpike: checkUnusualOrderSpike(),
  };
}
