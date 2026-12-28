import { db } from './db.ts';
import { extractPublicClientIp } from './ipUtils.ts';
import { hashClientIp } from './logger.ts';
import { recordSecurityEvent, sanitizeUserAgent } from './securityEvents.ts';
import type { Request } from 'express';

export type SecurityAlertStatus = 'new' | 'reviewed' | 'resolved';

export const FAILED_LOGIN_ALERT_THRESHOLD = 3;
const MAX_RECORDED_ATTEMPTS_PER_INCIDENT = 30;

export interface SecurityAlertAttemptEntry {
  at: string;
  ipAddress: string;
  deviceSummary: string;
  browser: string;
  os: string;
  deviceType: string;
  loginMethod: 'email_password' | 'phone_password';
}

export interface CustomerSecurityAlertRecord {
  id: number;
  userId: number | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  consecutiveFailures: number;
  firstAttemptAt: string;
  lastAttemptAt: string;
  ipAddress: string;
  ipHash: string;
  deviceSummary: string;
  browserName: string;
  osName: string;
  deviceType: string;
  userAgent: string;
  attempts: SecurityAlertAttemptEntry[];
  status: SecurityAlertStatus;
  adminNote: string;
  reviewedByAdminId: number | null;
  reviewedAt: string | null;
  resolvedByAdminId: number | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SecurityAlertCounts {
  newCount: number;
  reviewedCount: number;
  resolvedCount: number;
  totalCount: number;
}

export function parseDeviceAndBrowser(rawUserAgent: string): {
  summary: string;
  browser: string;
  os: string;
  deviceType: string;
  sanitizedUa: string;
} {
  const ua = sanitizeUserAgent(rawUserAgent);
  if (!ua) {
    return {
      summary: 'Unknown device / browser',
      browser: 'Unknown',
      os: 'Unknown',
      deviceType: 'Unknown',
      sanitizedUa: '',
    };
  }

  let browser = 'Unknown browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser\//i.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/CriOS\//i.test(ua)) browser = 'Chrome (iOS)';
  else if (/Chrome\//i.test(ua) && !/Chromium\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/curl\//i.test(ua)) browser = 'cURL / CLI Client';
  else if (/Postman/i.test(ua)) browser = 'Postman';

  let os = 'Unknown OS';
  if (/Windows NT 10\.0/i.test(ua)) os = 'Windows';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/iPhone/i.test(ua)) os = 'iOS (iPhone)';
  else if (/iPad/i.test(ua)) os = 'iPadOS (iPad)';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let deviceType = 'Desktop';
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    deviceType = 'Tablet';
  } else if (/Mobile|iPhone|Android/i.test(ua)) {
    deviceType = 'Mobile';
  } else if (/curl\/|Postman|node|python/i.test(ua)) {
    deviceType = 'Automated / CLI';
  }

  return {
    summary: `${browser} on ${os} (${deviceType})`,
    browser,
    os,
    deviceType,
    sanitizedUa: ua,
  };
}

function normalizeUtcIso(raw: unknown): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)
    ? `${s.replace(' ', 'T')}Z`
    : s;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function parseAttemptsJson(raw: unknown): SecurityAlertAttemptEntry[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        at: String(item.at || ''),
        ipAddress: String(item.ipAddress || ''),
        deviceSummary: String(item.deviceSummary || ''),
        browser: String(item.browser || ''),
        os: String(item.os || ''),
        deviceType: String(item.deviceType || ''),
        loginMethod: (item.loginMethod === 'phone_password'
          ? 'phone_password'
          : 'email_password') as 'email_password' | 'phone_password',
      }))
      .slice(-MAX_RECORDED_ATTEMPTS_PER_INCIDENT);
  } catch {
    return [];
  }
}

function mapAlertRow(row: Record<string, unknown>): CustomerSecurityAlertRecord {
  const statusRaw = String(row.status || 'new');
  const status: SecurityAlertStatus =
    statusRaw === 'reviewed' || statusRaw === 'resolved' ? statusRaw : 'new';

  return {
    id: Number(row.id),
    userId: row.user_id != null ? Number(row.user_id) : null,
    customerName: String(row.customer_name || ''),
    customerEmail: String(row.customer_email || ''),
    customerPhone: String(row.customer_phone || ''),
    consecutiveFailures: Number(row.consecutive_failures || 0),
    firstAttemptAt: normalizeUtcIso(row.first_attempt_at) || String(row.first_attempt_at || ''),
    lastAttemptAt: normalizeUtcIso(row.last_attempt_at) || String(row.last_attempt_at || ''),
    ipAddress: String(row.ip_address || ''),
    ipHash: String(row.ip_hash || ''),
    deviceSummary: String(row.device_summary || ''),
    browserName: String(row.browser_name || ''),
    osName: String(row.os_name || ''),
    deviceType: String(row.device_type || ''),
    userAgent: String(row.user_agent || ''),
    attempts: parseAttemptsJson(row.attempts_json),
    status,
    adminNote: String(row.admin_note || ''),
    reviewedByAdminId:
      row.reviewed_by_admin_id != null ? Number(row.reviewed_by_admin_id) : null,
    reviewedAt: normalizeUtcIso(row.reviewed_at),
    resolvedByAdminId:
      row.resolved_by_admin_id != null ? Number(row.resolved_by_admin_id) : null,
    resolvedAt: normalizeUtcIso(row.resolved_at),
    createdAt: normalizeUtcIso(row.created_at) || String(row.created_at || ''),
    updatedAt: normalizeUtcIso(row.updated_at) || String(row.updated_at || ''),
  };
}

/**
 * Tracks a single wrong-password attempt against a registered customer account.
 * NEVER accepts, logs, or persists any password text.
 * - Attempts 1 & 2: increment counter silently (no admin alert).
 * - Attempt 3: create a single new admin security alert incident.
 * - Attempts 4+ (before next successful login or resolution): group into that same incident.
 */
export function recordCustomerAccountPasswordFailure(params: {
  req: Request;
  userId: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  loginMethod: 'email_password' | 'phone_password';
}): { consecutiveFailures: number; alertCreated: boolean; alertId: number | null } {
  const nowIso = new Date().toISOString();
  const publicIp = extractPublicClientIp(params.req) || '';
  const rawIpFallback = String(params.req.ip || params.req.socket?.remoteAddress || 'unknown');
  const ipHash = hashClientIp(publicIp || rawIpFallback);
  const device = parseDeviceAndBrowser(String(params.req.headers['user-agent'] || ''));

  const attemptEntry: SecurityAlertAttemptEntry = {
    at: nowIso,
    ipAddress: publicIp,
    deviceSummary: device.summary,
    browser: device.browser,
    os: device.os,
    deviceType: device.deviceType,
    loginMethod: params.loginMethod,
  };

  let consecutiveFailures = 1;
  let alertCreated = false;
  let alertId: number | null = null;

  db.exec('BEGIN IMMEDIATE');
  try {
    const existingState = db
      .prepare(
        `SELECT user_id, consecutive_failures, first_failed_in_streak_at, active_alert_id, attempts_json
         FROM customer_login_attempt_state
         WHERE user_id = ?
         LIMIT 1`
      )
      .get(params.userId) as
      | {
          user_id: number;
          consecutive_failures: number;
          first_failed_in_streak_at: string | null;
          active_alert_id: number | null;
          attempts_json: string;
        }
      | undefined;

    const prevCount = existingState ? Number(existingState.consecutive_failures || 0) : 0;
    consecutiveFailures = prevCount + 1;
    const firstFailedAt =
      prevCount > 0 && existingState?.first_failed_in_streak_at
        ? existingState.first_failed_in_streak_at
        : nowIso;
    const prevAttempts = prevCount > 0 ? parseAttemptsJson(existingState?.attempts_json) : [];
    const nextAttempts = [...prevAttempts, attemptEntry].slice(-MAX_RECORDED_ATTEMPTS_PER_INCIDENT);
    const nextAttemptsJson = JSON.stringify(nextAttempts);

    let activeAlertId =
      prevCount > 0 && existingState?.active_alert_id != null
        ? Number(existingState.active_alert_id)
        : null;

    if (consecutiveFailures >= FAILED_LOGIN_ALERT_THRESHOLD) {
      let existingAlert: { id: number; status: string } | undefined;
      if (activeAlertId) {
        existingAlert = db
          .prepare(`SELECT id, status FROM customer_security_alerts WHERE id = ? LIMIT 1`)
          .get(activeAlertId) as { id: number; status: string } | undefined;
      }

      if (existingAlert && existingAlert.status !== 'resolved') {
        // Group repeated consecutive attempts into the existing open incident (prevents alert spam)
        db.prepare(
          `UPDATE customer_security_alerts
           SET customer_name = ?,
               customer_email = ?,
               customer_phone = ?,
               consecutive_failures = ?,
               last_attempt_at = ?,
               ip_address = ?,
               ip_hash = ?,
               device_summary = ?,
               browser_name = ?,
               os_name = ?,
               device_type = ?,
               user_agent = ?,
               attempts_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          String(params.customerName || '').trim().slice(0, 120),
          String(params.customerEmail || '').trim().toLowerCase().slice(0, 160),
          String(params.customerPhone || '').trim().slice(0, 40),
          consecutiveFailures,
          nowIso,
          publicIp.slice(0, 64),
          ipHash,
          device.summary.slice(0, 160),
          device.browser.slice(0, 80),
          device.os.slice(0, 80),
          device.deviceType.slice(0, 40),
          device.sanitizedUa,
          nextAttemptsJson,
          existingAlert.id
        );
        alertId = existingAlert.id;
        activeAlertId = existingAlert.id;
      } else {
        // Create a brand-new security alert incident on reaching threshold (3)
        const insertRes = db
          .prepare(
            `INSERT INTO customer_security_alerts (
              user_id, customer_name, customer_email, customer_phone,
              consecutive_failures, first_attempt_at, last_attempt_at,
              ip_address, ip_hash, device_summary, browser_name, os_name, device_type,
              user_agent, attempts_json, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new')`
          )
          .run(
            params.userId,
            String(params.customerName || '').trim().slice(0, 120),
            String(params.customerEmail || '').trim().toLowerCase().slice(0, 160),
            String(params.customerPhone || '').trim().slice(0, 40),
            consecutiveFailures,
            firstFailedAt,
            nowIso,
            publicIp.slice(0, 64),
            ipHash,
            device.summary.slice(0, 160),
            device.browser.slice(0, 80),
            device.os.slice(0, 80),
            device.deviceType.slice(0, 40),
            device.sanitizedUa,
            nextAttemptsJson
          );
        alertId = Number(insertRes.lastInsertRowid);
        activeAlertId = alertId;
        alertCreated = true;
      }
    }

    db.prepare(
      `INSERT INTO customer_login_attempt_state (
        user_id, consecutive_failures, last_failed_at, first_failed_in_streak_at,
        active_alert_id, attempts_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET
        consecutive_failures = excluded.consecutive_failures,
        last_failed_at = excluded.last_failed_at,
        first_failed_in_streak_at = excluded.first_failed_in_streak_at,
        active_alert_id = excluded.active_alert_id,
        attempts_json = excluded.attempts_json,
        updated_at = datetime('now')`
    ).run(params.userId, consecutiveFailures, nowIso, firstFailedAt, activeAlertId, nextAttemptsJson);

    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }

  if (alertCreated && alertId != null) {
    recordSecurityEvent({
      eventType: 'customer_failed_login_threshold',
      severity: 'warn',
      actorUserId: params.userId,
      actorEmail: String(params.customerEmail || '').trim().toLowerCase(),
      ipHash,
      userAgent: device.sanitizedUa,
      path: '/api/auth/login',
      detail: `Security alert #${alertId} created after ${consecutiveFailures} consecutive incorrect password attempts for customer account #${params.userId}.`,
    });
  }

  return { consecutiveFailures, alertCreated, alertId };
}

/**
 * Resets an account's consecutive failed-login counter after a successful login.
 * Preserves existing security alerts as historical audit records while clearing
 * the active incident link so future 3-failure streaks create a new incident.
 */
export function resetCustomerAccountFailureCounter(userId: number): void {
  if (!Number.isInteger(userId) || userId <= 0) return;
  try {
    db.prepare(
      `INSERT INTO customer_login_attempt_state (
        user_id, consecutive_failures, last_failed_at, first_failed_in_streak_at,
        active_alert_id, attempts_json, updated_at
      ) VALUES (?, 0, NULL, NULL, NULL, '[]', datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET
        consecutive_failures = 0,
        last_failed_at = NULL,
        first_failed_in_streak_at = NULL,
        active_alert_id = NULL,
        attempts_json = '[]',
        updated_at = datetime('now')`
    ).run(userId);
  } catch {
    // Non-blocking: never break customer sign-in
  }
}

export function getSecurityAlertCounts(): SecurityAlertCounts {
  try {
    const rows = db
      .prepare(
        `SELECT status, COUNT(*) AS cnt
         FROM customer_security_alerts
         GROUP BY status`
      )
      .all() as Array<{ status: string; cnt: number }>;

    let newCount = 0;
    let reviewedCount = 0;
    let resolvedCount = 0;
    for (const r of rows) {
      const cnt = Number(r.cnt || 0);
      if (r.status === 'new') newCount = cnt;
      else if (r.status === 'reviewed') reviewedCount = cnt;
      else if (r.status === 'resolved') resolvedCount = cnt;
    }
    return {
      newCount,
      reviewedCount,
      resolvedCount,
      totalCount: newCount + reviewedCount + resolvedCount,
    };
  } catch {
    return { newCount: 0, reviewedCount: 0, resolvedCount: 0, totalCount: 0 };
  }
}

export function listCustomerSecurityAlerts(filters: {
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  limit?: number;
}): { alerts: CustomerSecurityAlertRecord[]; counts: SecurityAlertCounts } {
  const where: string[] = [];
  const args: Array<string | number> = [];

  const status = String(filters.status || 'all').trim().toLowerCase();
  if (status === 'new' || status === 'reviewed' || status === 'resolved') {
    where.push(`status = ?`);
    args.push(status);
  }

  const dateFrom = String(filters.dateFrom || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
    where.push(`datetime(last_attempt_at) >= datetime(?)`);
    args.push(`${dateFrom}T00:00:00.000Z`);
  }

  const dateTo = String(filters.dateTo || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    where.push(`datetime(last_attempt_at) <= datetime(?)`);
    args.push(`${dateTo}T23:59:59.999Z`);
  }

  const search = String(filters.search || '').trim().toLowerCase();
  if (search) {
    const like = `%${search}%`;
    where.push(
      `(LOWER(customer_name) LIKE ? OR LOWER(customer_email) LIKE ? OR LOWER(customer_phone) LIKE ? OR CAST(user_id AS TEXT) LIKE ?)`
    );
    args.push(like, like, like, like);
  }

  const limit = Math.max(1, Math.min(250, Math.round(Number(filters.limit || 100))));
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT id, user_id, customer_name, customer_email, customer_phone,
              consecutive_failures, first_attempt_at, last_attempt_at,
              ip_address, ip_hash, device_summary, browser_name, os_name, device_type,
              user_agent, attempts_json, status, admin_note,
              reviewed_by_admin_id, reviewed_at, resolved_by_admin_id, resolved_at,
              created_at, updated_at
       FROM customer_security_alerts
       ${whereSql}
       ORDER BY last_attempt_at DESC, id DESC
       LIMIT ?`
    )
    .all(...args, limit) as Array<Record<string, unknown>>;

  return {
    alerts: rows.map(mapAlertRow),
    counts: getSecurityAlertCounts(),
  };
}

export function getCustomerSecurityAlertById(id: number): CustomerSecurityAlertRecord | null {
  if (!Number.isInteger(id) || id <= 0) return null;
  const row = db
    .prepare(
      `SELECT id, user_id, customer_name, customer_email, customer_phone,
              consecutive_failures, first_attempt_at, last_attempt_at,
              ip_address, ip_hash, device_summary, browser_name, os_name, device_type,
              user_agent, attempts_json, status, admin_note,
              reviewed_by_admin_id, reviewed_at, resolved_by_admin_id, resolved_at,
              created_at, updated_at
       FROM customer_security_alerts
       WHERE id = ?
       LIMIT 1`
    )
    .get(id) as Record<string, unknown> | undefined;

  return row ? mapAlertRow(row) : null;
}

export function updateCustomerSecurityAlertStatus(params: {
  id: number;
  status: SecurityAlertStatus;
  adminUserId: number;
  adminEmail: string;
  adminNote?: string;
  ip?: string;
  userAgent?: string;
}): CustomerSecurityAlertRecord | null {
  const existing = getCustomerSecurityAlertById(params.id);
  if (!existing) return null;

  const note =
    params.adminNote !== undefined
      ? String(params.adminNote).trim().slice(0, 500)
      : existing.adminNote;

  db.exec('BEGIN IMMEDIATE');
  try {
    if (params.status === 'reviewed') {
      db.prepare(
        `UPDATE customer_security_alerts
         SET status = 'reviewed',
             admin_note = ?,
             reviewed_by_admin_id = COALESCE(reviewed_by_admin_id, ?),
             reviewed_at = COALESCE(reviewed_at, datetime('now')),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(note, params.adminUserId, params.id);
    } else if (params.status === 'resolved') {
      db.prepare(
        `UPDATE customer_security_alerts
         SET status = 'resolved',
             admin_note = ?,
             reviewed_by_admin_id = COALESCE(reviewed_by_admin_id, ?),
             reviewed_at = COALESCE(reviewed_at, datetime('now')),
             resolved_by_admin_id = ?,
             resolved_at = datetime('now'),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(note, params.adminUserId, params.adminUserId, params.id);

      // Clear active_alert_id so any future streak starts a new incident rather than modifying a resolved alert
      if (existing.userId != null) {
        db.prepare(
          `UPDATE customer_login_attempt_state
           SET active_alert_id = NULL, updated_at = datetime('now')
           WHERE user_id = ? AND active_alert_id = ?`
        ).run(existing.userId, params.id);
      }
    } else {
      db.prepare(
        `UPDATE customer_security_alerts
         SET status = 'new',
             admin_note = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(note, params.id);
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }

  recordSecurityEvent({
    eventType: 'admin_security_alert_status_updated',
    severity: 'info',
    actorUserId: params.adminUserId,
    actorEmail: params.adminEmail,
    ip: params.ip,
    userAgent: params.userAgent,
    path: `/api/admin/security-alerts/${params.id}/status`,
    detail: `Admin marked login security alert #${params.id} as "${params.status}".`,
  });

  return getCustomerSecurityAlertById(params.id);
}
