import crypto from 'node:crypto';
import { db } from './db.ts';
import { sendCustomerPasswordResetEmail } from './email.ts';
import { hashClientIp } from './logger.ts';
import { recordSecurityEvent, sanitizeUserAgent } from './securityEvents.ts';
import { getSupabaseServerClient, getSupabaseServerConfigInfo } from './supabaseClient.ts';

export type CustomerDataSource = 'supabase' | 'local_db';
export type CustomerLoginMethod =
  | 'email_password'
  | 'phone_password'
  | 'registration'
  | 'supabase_auth'
  | 'otp'
  | 'other';

export interface CustomerDashboardStats {
  dataSource: CustomerDataSource;
  supabaseNotice: string | null;
  totalRegisteredCustomers: number;
  customersLoggedInAtLeastOnce: number;
  customersLoggedInToday: number;
  customersLoggedInLast7Days: number;
  customersLoggedInLast30Days: number;
  currentlyActiveUsers: number | null;
  currentlyActiveSessions: number | null;
  activeSessionsNote: string;
  newAccountsToday: number;
  newAccountsThisMonth: number;
  trackingStartedAt: string | null;
  totalTrackedLoginEvents: number;
  totalTrackedFailedAttempts: number;
  computedAt: string;
}

export interface RecentMemberSummary {
  id: number | string;
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface CustomerActivityFeedItem {
  id: string;
  type: 'registration' | 'login' | 'failed_login' | 'order';
  customerName: string;
  customerEmail: string;
  summary: string;
  detail: string;
  createdAt: string;
}

export interface AdminHomeCustomerAnalytics extends CustomerDashboardStats {
  totalOrdersPlaced: number;
  uniqueCustomersWithOrders: number;
  recentlyRegisteredMembers: RecentMemberSummary[];
  recentlyLoggedInMembers: RecentMemberSummary[];
  latestCustomerActivity: CustomerActivityFeedItem[];
}

export interface CustomerLoginEventItem {
  id: number | string;
  userId: number | string | null;
  customerName: string;
  customerEmail: string;
  loginMethod: string;
  status: 'success' | 'failed';
  failureReason: string;
  sessionStatus: 'active' | 'revoked' | 'expired' | 'unknown';
  ipHash: string;
  userAgent: string;
  createdAt: string;
}

export interface CustomerAnalyticsFilterParams {
  search?: string;
  filter?: string;
  registeredFrom?: string;
  registeredTo?: string;
  lastLogin?: string;
  lastLoginFrom?: string;
  lastLoginTo?: string;
}

export interface CustomerRowForCsv {
  id: number | string;
  name: string;
  email: string;
  phone: string;
  whatsappNumber?: string;
  isActive: boolean;
  emailVerified?: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  trackedLoginCount: number | null;
  ordersCount: number;
  totalSpent: number;
  totalOrderValue: number;
  primaryAddress?: string;
  defaultCity?: string;
  postalCodes?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

function getDateBoundaries() {
  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  return {
    nowIso: now.toISOString(),
    todayIso: startOfToday.toISOString(),
    monthIso: startOfMonth.toISOString(),
    sevenDaysIso: sevenDaysAgo.toISOString(),
    thirtyDaysIso: thirtyDaysAgo.toISOString(),
  };
}

function maskIdentifierForLog(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.includes('@')) {
    return s.toLowerCase().slice(0, 120);
  }
  // Mask phone digits in failed attempts so typos/secrets aren't exposed raw
  const digits = s.replace(/\D/g, '');
  if (digits.length >= 4) {
    return `***${digits.slice(-4)}`;
  }
  return 'masked';
}

function toShortSessionRef(jti: string | null | undefined): string {
  if (!jti) return '';
  // Store a one-way truncated hash — never expose raw session token or full jti
  return crypto.createHash('sha256').update(String(jti)).digest('hex').slice(0, 16);
}

function getServiceRoleClient() {
  const info = getSupabaseServerConfigInfo();
  if (!info.configured || info.keyMode !== 'service_role') {
    return {
      client: null,
      notice: !info.configured
        ? 'Supabase is not configured yet. Showing live local database records.'
        : 'SUPABASE_SERVICE_ROLE_KEY is required on the server to read protected Supabase Auth/profiles. Showing live local database records.',
    };
  }
  const client = getSupabaseServerClient();
  if (!client) {
    return {
      client: null,
      notice: 'Unable to initialize Supabase server client. Showing live local database records.',
    };
  }
  return { client, notice: null };
}

/**
 * Records a future customer login/registration/failure event securely.
 * Never accepts or stores passwords, password hashes, or raw auth tokens.
 * Writes to local SQLite and non-blockingly mirrors to Supabase when configured.
 */
export function recordCustomerLoginEvent(params: {
  userId?: number | null;
  customerName?: string;
  customerEmail?: string;
  identifier?: string;
  loginMethod: CustomerLoginMethod;
  status: 'success' | 'failed';
  failureReason?: string;
  sessionJti?: string | null;
  ip?: string;
  userAgent?: string;
}): void {
  const safeEmail =
    params.status === 'failed'
      ? maskIdentifierForLog(params.customerEmail || params.identifier || '')
      : String(params.customerEmail || '').trim().toLowerCase().slice(0, 160);
  const safeName = String(params.customerName || '').trim().slice(0, 120);
  const safeReason = String(params.failureReason || '').trim().slice(0, 120);
  const ipHash = params.ip ? hashClientIp(params.ip) : '';
  const safeUa = sanitizeUserAgent(params.userAgent);
  const sessionRef = toShortSessionRef(params.sessionJti);

  try {
    db.prepare(
      `INSERT INTO customer_login_events (
        user_id, customer_name, customer_email, login_method,
        status, failure_reason, session_ref, ip_hash, user_agent
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      params.userId ?? null,
      safeName,
      safeEmail,
      params.loginMethod,
      params.status,
      safeReason,
      sessionRef,
      ipHash,
      safeUa
    );
  } catch {
    // Non-blocking: never break customer sign-in if audit insert fails
  }

  // Non-blocking mirror to Supabase when configured
  const { client } = getServiceRoleClient();
  if (client) {
    void (async () => {
      try {
        let supabaseUuid: string | null = null;
        if (params.status === 'success' && safeEmail && safeEmail.includes('@')) {
          const { data: prof } = await client
            .from('profiles')
            .select('id')
            .ilike('email', safeEmail)
            .maybeSingle();
          if (prof?.id && UUID_RE.test(String(prof.id))) {
            supabaseUuid = String(prof.id);
          }
        }
        await client.from('customer_login_events').insert({
          user_id: supabaseUuid,
          external_user_id: params.userId != null ? String(params.userId) : '',
          customer_name: safeName,
          customer_email: safeEmail,
          login_method: params.loginMethod,
          status: params.status,
          failure_reason: safeReason,
          session_ref: sessionRef,
          session_status: params.status === 'success' && sessionRef ? 'active' : 'unknown',
          ip_hash: ipHash,
          user_agent: safeUa,
        });
        if (supabaseUuid && params.status === 'success' && params.loginMethod !== 'registration') {
          await client
            .from('profiles')
            .update({ last_login_at: new Date().toISOString() })
            .eq('id', supabaseUuid);
        }
      } catch {
        // Non-blocking: ignore mirror failures (e.g. if migration hasn't run yet)
      }
    })();
  }
}

/**
 * Updates mirrored session_status in Supabase when a customer logs out or resets password.
 */
export function markCustomerSessionEnded(sessionJti: string | null | undefined, status: 'revoked' | 'expired'): void {
  const sessionRef = toShortSessionRef(sessionJti);
  if (!sessionRef) return;
  const { client } = getServiceRoleClient();
  if (!client) return;
  void (async () => {
    try {
      await client
        .from('customer_login_events')
        .update({ session_status: status })
        .eq('session_ref', sessionRef);
    } catch {
      // non-blocking
    }
  })();
}

/**
 * Calculates live customer dashboard statistics strictly from real database records.
 * Uses Supabase Auth/PostgreSQL as primary source when configured and reachable.
 */
export async function getCustomerDashboardStats(): Promise<CustomerDashboardStats> {
  const bounds = getDateBoundaries();
  const { client, notice } = getServiceRoleClient();

  if (client) {
    try {
      const { data: profiles, error: profErr } = await client
        .from('profiles')
        .select('id, created_at, last_login_at, role')
        .eq('role', 'customer');

      if (!profErr && Array.isArray(profiles)) {
        const totalRegisteredCustomers = profiles.length;
        let customersLoggedInAtLeastOnce = 0;
        let customersLoggedInToday = 0;
        let customersLoggedInLast7Days = 0;
        let customersLoggedInLast30Days = 0;
        let newAccountsToday = 0;
        let newAccountsThisMonth = 0;

        for (const p of profiles) {
          const createdIso = normalizeUtcIso(p.created_at);
          if (createdIso) {
            if (createdIso >= bounds.todayIso) newAccountsToday += 1;
            if (createdIso >= bounds.monthIso) newAccountsThisMonth += 1;
          }
          const loginIso = normalizeUtcIso(p.last_login_at);
          if (loginIso) {
            customersLoggedInAtLeastOnce += 1;
            if (loginIso >= bounds.todayIso) customersLoggedInToday += 1;
            if (loginIso >= bounds.sevenDaysIso) customersLoggedInLast7Days += 1;
            if (loginIso >= bounds.thirtyDaysIso) customersLoggedInLast30Days += 1;
          }
        }

        let trackingStartedAt: string | null = null;
        let totalTrackedLoginEvents = 0;
        let totalTrackedFailedAttempts = 0;
        let currentlyActiveUsers: number | null = null;
        let currentlyActiveSessions: number | null = null;
        let activeSessionsNote = 'Supabase Auth does not expose live browser session expiry directly via Admin API.';

        const eventsProbe = await client
          .from('customer_login_events')
          .select('id, user_id, external_user_id, customer_email, status, session_status, created_at')
          .order('created_at', { ascending: true });

        if (!eventsProbe.error && Array.isArray(eventsProbe.data)) {
          const evs = eventsProbe.data;
          trackingStartedAt = evs.length > 0 ? normalizeUtcIso(evs[0].created_at) : null;
          totalTrackedLoginEvents = evs.filter((e) => e.status === 'success').length;
          totalTrackedFailedAttempts = evs.filter((e) => e.status === 'failed').length;
          const activeRows = evs.filter((e) => e.session_status === 'active');
          const hasLifecycle = evs.some(
            (e) => e.session_status === 'active' || e.session_status === 'revoked' || e.session_status === 'expired'
          );
          if (hasLifecycle) {
            const activeUserIds = new Set<string>();
            for (const row of activeRows) {
              const uid = row.user_id
                ? `sb:${String(row.user_id)}`
                : row.external_user_id
                  ? `ext:${String(row.external_user_id)}`
                  : row.customer_email
                    ? `em:${String(row.customer_email).trim().toLowerCase()}`
                    : '';
              if (uid) activeUserIds.add(uid);
            }
            currentlyActiveUsers = activeUserIds.size;
            currentlyActiveSessions = activeRows.length;
            activeSessionsNote =
              'Unique customers with server-tracked active sessions. Unrevoked expired browser JWTs are not directly exposed by Supabase Auth.';
          }
        }

        return {
          dataSource: 'supabase',
          supabaseNotice: null,
          totalRegisteredCustomers,
          customersLoggedInAtLeastOnce,
          customersLoggedInToday,
          customersLoggedInLast7Days,
          customersLoggedInLast30Days,
          currentlyActiveUsers,
          currentlyActiveSessions,
          activeSessionsNote,
          newAccountsToday,
          newAccountsThisMonth,
          trackingStartedAt,
          totalTrackedLoginEvents,
          totalTrackedFailedAttempts,
          computedAt: bounds.nowIso,
        };
      }
    } catch {
      // Fall back to real local DB records below
    }
  }

  // Real live local SQLite records (zero estimates / zero fake values)
  const usersRows = db
    .prepare(`SELECT id, created_at, last_login_at FROM users WHERE role = 'customer'`)
    .all() as Array<{ id: number; created_at: string; last_login_at: string | null }>;

  let customersLoggedInAtLeastOnce = 0;
  let customersLoggedInToday = 0;
  let customersLoggedInLast7Days = 0;
  let customersLoggedInLast30Days = 0;
  let newAccountsToday = 0;
  let newAccountsThisMonth = 0;

  for (const u of usersRows) {
    const createdIso = normalizeUtcIso(u.created_at);
    if (createdIso) {
      if (createdIso >= bounds.todayIso) newAccountsToday += 1;
      if (createdIso >= bounds.monthIso) newAccountsThisMonth += 1;
    }
    const loginIso = normalizeUtcIso(u.last_login_at);
    if (loginIso) {
      customersLoggedInAtLeastOnce += 1;
      if (loginIso >= bounds.todayIso) customersLoggedInToday += 1;
      if (loginIso >= bounds.sevenDaysIso) customersLoggedInLast7Days += 1;
      if (loginIso >= bounds.thirtyDaysIso) customersLoggedInLast30Days += 1;
    }
  }

  const activeSessionRow = db
    .prepare(
      `SELECT COUNT(*) AS sessions_count, COUNT(DISTINCT s.user_id) AS users_count
       FROM user_sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.role = 'customer'
         AND u.role = 'customer'
         AND u.is_active = 1
         AND s.revoked_at IS NULL
         AND s.expires_at > ?`
    )
    .get(bounds.nowIso) as { sessions_count: number; users_count: number } | undefined;

  let trackingStartedAt: string | null = null;
  let totalTrackedLoginEvents = 0;
  let totalTrackedFailedAttempts = 0;

  try {
    const summaryRow = db
      .prepare(
        `SELECT
           MIN(created_at) AS first_at,
           SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) AS ok_count,
           SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS fail_count
         FROM customer_login_events`
      )
      .get() as { first_at: string | null; ok_count: number | null; fail_count: number | null } | undefined;
    trackingStartedAt = normalizeUtcIso(summaryRow?.first_at);
    totalTrackedLoginEvents = Number(summaryRow?.ok_count || 0);
    totalTrackedFailedAttempts = Number(summaryRow?.fail_count || 0);
  } catch {
    // table may not exist during first boot
  }

  return {
    dataSource: 'local_db',
    supabaseNotice: notice,
    totalRegisteredCustomers: usersRows.length,
    customersLoggedInAtLeastOnce,
    customersLoggedInToday,
    customersLoggedInLast7Days,
    customersLoggedInLast30Days,
    currentlyActiveUsers: Number(activeSessionRow?.users_count || 0),
    currentlyActiveSessions: Number(activeSessionRow?.sessions_count || 0),
    activeSessionsNote: 'Unique active customers with non-revoked, unexpired sessions in user_sessions.',
    newAccountsToday,
    newAccountsThisMonth,
    trackingStartedAt,
    totalTrackedLoginEvents,
    totalTrackedFailedAttempts,
    computedAt: bounds.nowIso,
  };
}

/**
 * Returns tracked login count map (userId -> count) ONLY from real logged events.
 * Customers with zero recorded events are omitted so the UI shows "Not tracked" instead of fabricating history.
 */
export function getTrackedLoginCountsMap(): Map<number, number> {
  const map = new Map<number, number>();
  try {
    const rows = db
      .prepare(
        `SELECT user_id, COUNT(*) AS c
         FROM customer_login_events
         WHERE status = 'success' AND user_id IS NOT NULL AND login_method != 'registration'
         GROUP BY user_id`
      )
      .all() as Array<{ user_id: number; c: number }>;
    for (const r of rows) {
      map.set(Number(r.user_id), Number(r.c || 0));
    }
  } catch {
    // ignore if table not ready
  }
  return map;
}

/**
 * Returns active session counts per customer user_id from user_sessions.
 */
export function getActiveCustomerSessionCountsMap(): Map<number, number> {
  const map = new Map<number, number>();
  try {
    const rows = db
      .prepare(
        `SELECT user_id, COUNT(*) AS c
         FROM user_sessions
         WHERE role = 'customer' AND revoked_at IS NULL AND expires_at > ?
         GROUP BY user_id`
      )
      .all(new Date().toISOString()) as Array<{ user_id: number; c: number }>;
    for (const r of rows) {
      map.set(Number(r.user_id), Number(r.c || 0));
    }
  } catch {
    // ignore
  }
  return map;
}

function resolveLocalSessionStatus(sessionRef: string): 'active' | 'revoked' | 'expired' | 'unknown' {
  if (!sessionRef) return 'unknown';
  try {
    const nowIso = new Date().toISOString();
    const sessions = db
      .prepare(`SELECT jti, revoked_at, expires_at FROM user_sessions WHERE role = 'customer' ORDER BY created_at DESC LIMIT 500`)
      .all() as Array<{ jti: string; revoked_at: string | null; expires_at: string }>;
    for (const s of sessions) {
      if (toShortSessionRef(s.jti) === sessionRef) {
        if (s.revoked_at) return 'revoked';
        if (String(s.expires_at) <= nowIso) return 'expired';
        return 'active';
      }
    }
  } catch {
    // ignore
  }
  return 'unknown';
}

export async function listCustomerLoginHistory(params: {
  search?: string;
  status?: string;
  method?: string;
  userId?: number;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}): Promise<{
  dataSource: CustomerDataSource;
  supabaseNotice: string | null;
  events: CustomerLoginEventItem[];
  trackingStartedAt: string | null;
}> {
  const safeLimit = Math.max(1, Math.min(300, Math.round(Number(params.limit || 120))));
  const search = String(params.search || '').trim().toLowerCase();
  const statusFilter = String(params.status || 'all').trim().toLowerCase();
  const methodFilter = String(params.method || 'all').trim().toLowerCase();
  const fromIso = params.dateFrom ? normalizeUtcIso(`${params.dateFrom}T00:00:00Z`) : null;
  const toIso = params.dateTo ? normalizeUtcIso(`${params.dateTo}T23:59:59Z`) : null;

  const { client, notice } = getServiceRoleClient();
  if (client && !params.userId) {
    try {
      let query = client
        .from('customer_login_events')
        .select('id, user_id, external_user_id, customer_name, customer_email, login_method, status, failure_reason, session_status, ip_hash, user_agent, created_at')
        .order('created_at', { ascending: false })
        .limit(safeLimit);

      if (statusFilter === 'success' || statusFilter === 'failed') {
        query = query.eq('status', statusFilter);
      }
      if (methodFilter && methodFilter !== 'all') {
        query = query.eq('login_method', methodFilter);
      }
      if (fromIso) query = query.gte('created_at', fromIso);
      if (toIso) query = query.lte('created_at', toIso);

      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        let events: CustomerLoginEventItem[] = data.map((r) => ({
          id: r.id,
          userId: r.external_user_id || r.user_id || null,
          customerName: String(r.customer_name || ''),
          customerEmail: String(r.customer_email || ''),
          loginMethod: String(r.login_method || 'other'),
          status: r.status === 'failed' ? 'failed' : 'success',
          failureReason: String(r.failure_reason || ''),
          sessionStatus: (['active', 'revoked', 'expired'].includes(String(r.session_status))
            ? String(r.session_status)
            : 'unknown') as CustomerLoginEventItem['sessionStatus'],
          ipHash: String(r.ip_hash || ''),
          userAgent: String(r.user_agent || ''),
          createdAt: normalizeUtcIso(r.created_at) || String(r.created_at || ''),
        }));
        if (search) {
          events = events.filter((e) =>
            `${e.customerName} ${e.customerEmail} ${e.loginMethod} ${e.userAgent}`.toLowerCase().includes(search)
          );
        }
        const firstRes = await client
          .from('customer_login_events')
          .select('created_at')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        return {
          dataSource: 'supabase',
          supabaseNotice: null,
          events,
          trackingStartedAt: normalizeUtcIso(firstRes.data?.created_at),
        };
      }
    } catch {
      // Fallback to local SQLite
    }
  }

  const where: string[] = [];
  const bind: unknown[] = [];

  if (statusFilter === 'success' || statusFilter === 'failed') {
    where.push(`e.status = ?`);
    bind.push(statusFilter);
  }
  if (methodFilter && methodFilter !== 'all') {
    where.push(`e.login_method = ?`);
    bind.push(methodFilter);
  }
  if (params.userId && Number.isInteger(params.userId) && params.userId > 0) {
    where.push(`e.user_id = ?`);
    bind.push(params.userId);
  }
  if (fromIso) {
    where.push(`e.created_at >= ?`);
    bind.push(fromIso.slice(0, 19).replace('T', ' '));
  }
  if (toIso) {
    where.push(`e.created_at <= ?`);
    bind.push(toIso.slice(0, 19).replace('T', ' '));
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT e.id, e.user_id, e.customer_name, e.customer_email, e.login_method,
              e.status, e.failure_reason, e.session_ref, e.ip_hash, e.user_agent, e.created_at,
              u.name AS current_name, u.email AS current_email
       FROM customer_login_events e
       LEFT JOIN users u ON u.id = e.user_id
       ${whereSql}
       ORDER BY e.id DESC
       LIMIT ?`
    )
    .all(...bind, safeLimit) as Array<Record<string, unknown>>;

  let events: CustomerLoginEventItem[] = rows.map((r) => ({
    id: Number(r.id),
    userId: r.user_id != null ? Number(r.user_id) : null,
    customerName: String(r.current_name || r.customer_name || ''),
    customerEmail: String(r.current_email || r.customer_email || ''),
    loginMethod: String(r.login_method || 'other'),
    status: r.status === 'failed' ? 'failed' : 'success',
    failureReason: String(r.failure_reason || ''),
    sessionStatus: resolveLocalSessionStatus(String(r.session_ref || '')),
    ipHash: String(r.ip_hash || ''),
    userAgent: String(r.user_agent || ''),
    createdAt: normalizeUtcIso(r.created_at) || String(r.created_at || ''),
  }));

  if (search) {
    events = events.filter((e) =>
      `${e.customerName} ${e.customerEmail} ${e.loginMethod} ${e.userAgent}`.toLowerCase().includes(search)
    );
  }

  const firstRow = db
    .prepare(`SELECT MIN(created_at) AS first_at FROM customer_login_events`)
    .get() as { first_at: string | null } | undefined;

  return {
    dataSource: 'local_db',
    supabaseNotice: notice,
    events,
    trackingStartedAt: normalizeUtcIso(firstRow?.first_at),
  };
}

/**
 * Applies registration date and last login filters consistently across list & CSV export.
 */
export function applyCustomerDateFilters<T extends { createdAt: string; lastLoginAt: string | null }>(
  list: T[],
  params: CustomerAnalyticsFilterParams
): T[] {
  const bounds = getDateBoundaries();
  const regFromIso = params.registeredFrom ? normalizeUtcIso(`${params.registeredFrom}T00:00:00Z`) : null;
  const regToIso = params.registeredTo ? normalizeUtcIso(`${params.registeredTo}T23:59:59Z`) : null;
  const llFromIso = params.lastLoginFrom ? normalizeUtcIso(`${params.lastLoginFrom}T00:00:00Z`) : null;
  const llToIso = params.lastLoginTo ? normalizeUtcIso(`${params.lastLoginTo}T23:59:59Z`) : null;
  const llPreset = String(params.lastLogin || 'all').trim().toLowerCase();

  return list.filter((c) => {
    const createdIso = normalizeUtcIso(c.createdAt);
    if (regFromIso && (!createdIso || createdIso < regFromIso)) return false;
    if (regToIso && (!createdIso || createdIso > regToIso)) return false;

    const loginIso = normalizeUtcIso(c.lastLoginAt);
    if (llPreset === 'today' && (!loginIso || loginIso < bounds.todayIso)) return false;
    if (llPreset === '7d' && (!loginIso || loginIso < bounds.sevenDaysIso)) return false;
    if (llPreset === '30d' && (!loginIso || loginIso < bounds.thirtyDaysIso)) return false;
    if (llPreset === 'logged_in' && !loginIso) return false;
    if (llPreset === 'never' && loginIso) return false;

    if (llFromIso && (!loginIso || loginIso < llFromIso)) return false;
    if (llToIso && (!loginIso || loginIso > llToIso)) return false;
    return true;
  });
}

function escapeCsvCell(raw: unknown): string {
  let s = String(raw ?? '').replace(/\r\n|\r|\n/g, ' ').trim();
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (s.includes('"') || s.includes(',') || s.includes(';')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Generates CSV of permitted customer profile fields only.
 * STRICTLY NEVER includes passwords, password hashes, auth tokens, or session secrets.
 */
export function buildCustomersCsv(rows: CustomerRowForCsv[]): string {
  const headers = [
    'Account ID',
    'Full Name',
    'Email',
    'Phone',
    'WhatsApp',
    'Account Status',
    'Email Verified',
    'Account Created (UTC)',
    'Last Successful Login (UTC)',
    'Tracked Login Count',
    'Total Orders',
    'Total Amount Paid (INR)',
    'Total Order Value (INR)',
    'Primary Delivery Address',
    'City',
    'Postal Codes',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.id,
        r.name,
        r.email,
        r.phone,
        r.whatsappNumber || '',
        r.isActive ? 'Active' : 'Inactive',
        r.emailVerified ? 'Yes' : 'No',
        normalizeUtcIso(r.createdAt) || r.createdAt,
        normalizeUtcIso(r.lastLoginAt) || '',
        r.trackedLoginCount !== null ? r.trackedLoginCount : 'Not tracked',
        r.ordersCount,
        Number(r.totalSpent || 0).toFixed(2),
        Number(r.totalOrderValue || 0).toFixed(2),
        r.primaryAddress || '',
        r.defaultCity || '',
        r.postalCodes || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\r\n');
}

/**
 * Admin-initiated secure customer password reset workflow.
 * Never returns or logs plaintext passwords, password hashes, or recovery tokens.
 */
export async function initiateCustomerPasswordReset(params: {
  customerId: number;
  adminUserId: number;
  adminEmail: string;
  appBaseUrl: string;
  ip: string;
  userAgent: string;
}): Promise<{
  ok: boolean;
  status: number;
  deliveryStatus: 'sent' | 'email_not_configured' | 'failed';
  message: string;
}> {
  const user = db
    .prepare(`SELECT id, email, name, is_active FROM users WHERE id = ? AND role = 'customer'`)
    .get(params.customerId) as { id: number; email: string; name: string; is_active: number } | undefined;

  if (!user) {
    return {
      ok: false,
      status: 404,
      deliveryStatus: 'failed',
      message: 'Customer account not found.',
    };
  }
  if (!user.email) {
    return {
      ok: false,
      status: 400,
      deliveryStatus: 'failed',
      message: 'This customer account does not have an email address on file.',
    };
  }

  // Prefer Supabase Auth recovery email if Supabase service role is configured
  const { client } = getServiceRoleClient();
  if (client) {
    try {
      const { error: resetErr } = await client.auth.resetPasswordForEmail(user.email, {
        redirectTo: `${params.appBaseUrl.replace(/\/+$/, '')}/login?reset=1`,
      });
      if (!resetErr) {
        recordSecurityEvent({
          eventType: 'admin_customer_password_reset_initiated',
          severity: 'info',
          actorUserId: params.adminUserId,
          actorEmail: params.adminEmail,
          ip: params.ip,
          userAgent: params.userAgent,
          path: `/api/admin/customers/${user.id}/reset-password`,
          detail: `Admin initiated Supabase Auth password recovery email for customer #${user.id}.`,
        });
        return {
          ok: true,
          status: 200,
          deliveryStatus: 'sent',
          message: `Password reset email sent to ${user.email} via Supabase Auth.`,
        };
      }
    } catch {
      // Fall through to Resend single-use reset flow
    }
  }

  // Local single-use hashed recovery token (expires in 30 minutes)
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  db.prepare(`DELETE FROM customer_password_resets WHERE user_id = ? AND used_at IS NULL`).run(user.id);
  db.prepare(
    `INSERT INTO customer_password_resets (user_id, token_hash, requested_by_admin_id, expires_at)
     VALUES (?, ?, ?, ?)`
  ).run(user.id, tokenHash, params.adminUserId, expiresAt);

  const resetUrl = `${params.appBaseUrl.replace(/\/+$/, '')}/login?customerResetToken=${encodeURIComponent(rawToken)}`;
  const emailResult = await sendCustomerPasswordResetEmail(user.email, user.name, resetUrl);

  recordSecurityEvent({
    eventType: 'admin_customer_password_reset_initiated',
    severity: 'info',
    actorUserId: params.adminUserId,
    actorEmail: params.adminEmail,
    ip: params.ip,
    userAgent: params.userAgent,
    path: `/api/admin/customers/${user.id}/reset-password`,
    detail: emailResult.sent
      ? `Admin sent single-use password reset link to customer #${user.id}.`
      : `Admin initiated password reset for customer #${user.id}, but email delivery status was ${emailResult.configured ? 'failed' : 'not_configured'}.`,
  });

  if (emailResult.sent) {
    return {
      ok: true,
      status: 200,
      deliveryStatus: 'sent',
      message: `Single-use password reset link emailed to ${user.email}. It expires in 30 minutes.`,
    };
  }

  if (!emailResult.configured) {
    return {
      ok: true,
      status: 200,
      deliveryStatus: 'email_not_configured',
      message:
        'A single-use reset token was recorded safely on the server, but email delivery is not configured yet. Set RESEND_API_KEY and RESEND_FROM_EMAIL (or connect Supabase Auth) to email reset links to customers. No password or token is shown here.',
    };
  }

  return {
    ok: false,
    status: 502,
    deliveryStatus: 'failed',
    message: emailResult.error || 'Failed to deliver the password reset email.',
  };
}

/**
 * Self-service customer password recovery flow (Forgot Password?).
 * Always returns a neutral message regardless of whether the email exists.
 * Never logs, stores, or returns plaintext passwords or recovery tokens.
 */
export async function requestCustomerSelfPasswordReset(params: {
  email: string;
  appBaseUrl: string;
  ip: string;
  userAgent: string;
}): Promise<{
  ok: true;
  emailConfigured: boolean;
  message: string;
}> {
  const cleanEmail = String(params.email || '').trim().toLowerCase();
  const neutralMessage =
    'If an account exists with that email address, a secure time-limited password reset link has been sent. Please check your inbox and spam folder.';

  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.RESEND_FROM_EMAIL || '').trim();
  const resendConfigured = apiKey.length > 0 && fromEmail.length > 0;
  const { client } = getServiceRoleClient();
  const emailConfigured = Boolean(client) || resendConfigured;

  // Lookup registered active customer (never reveal result to caller)
  const user = db
    .prepare(
      `SELECT id, email, name, is_active FROM users WHERE LOWER(email) = ? AND role = 'customer' LIMIT 1`
    )
    .get(cleanEmail) as { id: number; email: string; name: string; is_active: number } | undefined;

  if (!user || !user.is_active) {
    recordSecurityEvent({
      eventType: 'customer_password_reset_requested',
      severity: 'info',
      actorEmail: cleanEmail.slice(0, 120),
      ip: params.ip,
      userAgent: params.userAgent,
      path: '/api/auth/customer/forgot-password',
      detail: 'Self-service password reset requested (no active matching account; neutral response returned).',
    });
    return { ok: true, emailConfigured, message: neutralMessage };
  }

  // Prefer Supabase Auth recovery email when service role client is configured
  if (client) {
    try {
      const { error: resetErr } = await client.auth.resetPasswordForEmail(user.email, {
        redirectTo: `${params.appBaseUrl.replace(/\/+$/, '')}/login?reset=1`,
      });
      if (!resetErr) {
        recordSecurityEvent({
          eventType: 'customer_password_reset_requested',
          severity: 'info',
          actorUserId: user.id,
          actorEmail: user.email,
          ip: params.ip,
          userAgent: params.userAgent,
          path: '/api/auth/customer/forgot-password',
          detail: `Customer #${user.id} requested self-service password reset via Supabase Auth.`,
        });
        return { ok: true, emailConfigured: true, message: neutralMessage };
      }
    } catch {
      // Fall through to local single-use hashed token flow
    }
  }

  // Always issue a hashed, time-limited (30 min), single-use reset token only if email can be sent
  if (!resendConfigured) {
    recordSecurityEvent({
      eventType: 'customer_password_reset_requested',
      severity: 'warn',
      actorUserId: user.id,
      actorEmail: user.email,
      ip: params.ip,
      userAgent: params.userAgent,
      path: '/api/auth/customer/forgot-password',
      detail: `Customer #${user.id} requested password reset, but outbound email delivery is not configured on this server.`,
    });
    return {
      ok: true,
      emailConfigured: false,
      message: neutralMessage,
    };
  }

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  db.prepare(`DELETE FROM customer_password_resets WHERE user_id = ? AND used_at IS NULL`).run(user.id);
  db.prepare(
    `INSERT INTO customer_password_resets (user_id, token_hash, requested_by_admin_id, expires_at)
     VALUES (?, ?, NULL, ?)`
  ).run(user.id, tokenHash, expiresAt);

  const resetUrl = `${params.appBaseUrl.replace(/\/+$/, '')}/login?customerResetToken=${encodeURIComponent(rawToken)}`;
  const emailResult = await sendCustomerPasswordResetEmail(user.email, user.name, resetUrl);

  recordSecurityEvent({
    eventType: 'customer_password_reset_requested',
    severity: emailResult.sent ? 'info' : 'warn',
    actorUserId: user.id,
    actorEmail: user.email,
    ip: params.ip,
    userAgent: params.userAgent,
    path: '/api/auth/customer/forgot-password',
    detail: emailResult.sent
      ? `Single-use password reset link emailed to customer #${user.id}.`
      : `Customer #${user.id} password reset email failed to send.`,
  });

  return { ok: true, emailConfigured: true, message: neutralMessage };
}

function formatLoginMethodLabel(method: string): string {
  switch (method) {
    case 'email_password':
      return 'Email & Password';
    case 'phone_password':
      return 'Phone & Password';
    case 'registration':
      return 'New Registration';
    case 'supabase_auth':
      return 'Supabase Auth';
    case 'otp':
      return 'OTP';
    default:
      return method ? method.replace(/_/g, ' ') : 'Account Sign-in';
  }
}

/**
 * Returns live customer analytics overview for the /admin homepage first screen.
 * Reuses getCustomerDashboardStats() so counts stay identical across /admin and /admin/customers.
 * Never returns passwords, password hashes, auth tokens, session secrets, or raw IP addresses.
 */
export async function getAdminHomeUserAnalyticsOverview(): Promise<AdminHomeCustomerAnalytics> {
  const stats = await getCustomerDashboardStats();

  if (stats.dataSource === 'supabase') {
    const { client } = getServiceRoleClient();
    if (client) {
      try {
        const [recentRegRes, recentLoginRes, ordersRes, eventsRes] = await Promise.all([
          client
            .from('profiles')
            .select('id, name, email, phone, is_active, created_at, last_login_at')
            .eq('role', 'customer')
            .order('created_at', { ascending: false })
            .limit(6),
          client
            .from('profiles')
            .select('id, name, email, phone, is_active, created_at, last_login_at')
            .eq('role', 'customer')
            .not('last_login_at', 'is', null)
            .order('last_login_at', { ascending: false })
            .limit(6),
          client
            .from('orders')
            .select('id, order_number, user_id, customer_name, customer_email, total_amount, order_status, created_at')
            .order('created_at', { ascending: false }),
          client
            .from('customer_login_events')
            .select('id, customer_name, customer_email, login_method, status, session_status, created_at')
            .order('created_at', { ascending: false })
            .limit(8),
        ]);

        const recentlyRegisteredMembers: RecentMemberSummary[] = (recentRegRes.data || []).map((r) => ({
          id: String(r.id),
          name: String(r.name || ''),
          email: String(r.email || ''),
          phone: String(r.phone || ''),
          isActive: r.is_active !== false,
          createdAt: normalizeUtcIso(r.created_at) || String(r.created_at || ''),
          lastLoginAt: normalizeUtcIso(r.last_login_at),
        }));

        const recentlyLoggedInMembers: RecentMemberSummary[] = (recentLoginRes.data || []).map((r) => ({
          id: String(r.id),
          name: String(r.name || ''),
          email: String(r.email || ''),
          phone: String(r.phone || ''),
          isActive: r.is_active !== false,
          createdAt: normalizeUtcIso(r.created_at) || String(r.created_at || ''),
          lastLoginAt: normalizeUtcIso(r.last_login_at),
        }));

        const orderRows = Array.isArray(ordersRes.data) ? ordersRes.data : [];
        const orderingCustomerKeys = new Set<string>();
        for (const o of orderRows) {
          const key = o.user_id
            ? `u:${String(o.user_id)}`
            : o.customer_email
              ? `e:${String(o.customer_email).trim().toLowerCase()}`
              : '';
          if (key) orderingCustomerKeys.add(key);
        }

        const activity: CustomerActivityFeedItem[] = [];
        for (const ev of Array.isArray(eventsRes.data) ? eventsRes.data : []) {
          const isReg = ev.login_method === 'registration' && ev.status === 'success';
          const isFailed = ev.status === 'failed';
          activity.push({
            id: `ev-${String(ev.id)}`,
            type: isFailed ? 'failed_login' : isReg ? 'registration' : 'login',
            customerName: String(ev.customer_name || ''),
            customerEmail: String(ev.customer_email || ''),
            summary: isFailed
              ? 'Failed login attempt'
              : isReg
                ? 'Registered new account'
                : 'Logged in',
            detail: formatLoginMethodLabel(String(ev.login_method || '')),
            createdAt: normalizeUtcIso(ev.created_at) || String(ev.created_at || ''),
          });
        }
        for (const o of orderRows.slice(0, 6)) {
          activity.push({
            id: `ord-${String(o.id)}`,
            type: 'order',
            customerName: String(o.customer_name || ''),
            customerEmail: String(o.customer_email || ''),
            summary: `Placed order #${String(o.order_number || o.id)}`,
            detail: `${String(o.order_status || 'Order Received')} · ₹${Math.round(Number(o.total_amount || 0))}`,
            createdAt: normalizeUtcIso(o.created_at) || String(o.created_at || ''),
          });
        }
        activity.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));

        return {
          ...stats,
          totalOrdersPlaced: orderRows.length,
          uniqueCustomersWithOrders: orderingCustomerKeys.size,
          recentlyRegisteredMembers,
          recentlyLoggedInMembers,
          latestCustomerActivity: activity.slice(0, 8),
        };
      } catch {
        // Fall through to local SQLite records below if Supabase query fails
      }
    }
  }

  // Real live local SQLite records (safe columns only — zero passwords/hashes/tokens/session refs)
  const regRows = db
    .prepare(
      `SELECT id, name, email, phone, is_active, created_at, last_login_at
       FROM users
       WHERE role = 'customer'
       ORDER BY created_at DESC, id DESC
       LIMIT 6`
    )
    .all() as Array<{
    id: number;
    name: string;
    email: string;
    phone: string;
    is_active: number;
    created_at: string;
    last_login_at: string | null;
  }>;

  const loginRows = db
    .prepare(
      `SELECT id, name, email, phone, is_active, created_at, last_login_at
       FROM users
       WHERE role = 'customer' AND last_login_at IS NOT NULL AND TRIM(last_login_at) != ''
       ORDER BY last_login_at DESC, id DESC
       LIMIT 6`
    )
    .all() as Array<{
    id: number;
    name: string;
    email: string;
    phone: string;
    is_active: number;
    created_at: string;
    last_login_at: string | null;
  }>;

  const orderTotalsRow = db
    .prepare(`SELECT COUNT(*) AS total_orders FROM orders`)
    .get() as { total_orders: number } | undefined;

  const orderCustomerRows = db
    .prepare(`SELECT user_id, customer_email FROM orders`)
    .all() as Array<{ user_id: number | null; customer_email: string }>;

  const orderingKeys = new Set<string>();
  for (const o of orderCustomerRows) {
    const key =
      o.user_id != null
        ? `u:${o.user_id}`
        : o.customer_email
          ? `e:${String(o.customer_email).trim().toLowerCase()}`
          : '';
    if (key) orderingKeys.add(key);
  }

  const activity: CustomerActivityFeedItem[] = [];

  try {
    const recentEvents = db
      .prepare(
        `SELECT id, customer_name, customer_email, login_method, status, created_at
         FROM customer_login_events
         ORDER BY created_at DESC, id DESC
         LIMIT 8`
      )
      .all() as Array<{
      id: number;
      customer_name: string;
      customer_email: string;
      login_method: string;
      status: string;
      created_at: string;
    }>;

    for (const ev of recentEvents) {
      const isReg = ev.login_method === 'registration' && ev.status === 'success';
      const isFailed = ev.status === 'failed';
      activity.push({
        id: `ev-${ev.id}`,
        type: isFailed ? 'failed_login' : isReg ? 'registration' : 'login',
        customerName: String(ev.customer_name || ''),
        customerEmail: String(ev.customer_email || ''),
        summary: isFailed
          ? 'Failed login attempt'
          : isReg
            ? 'Registered new account'
            : 'Logged in',
        detail: formatLoginMethodLabel(String(ev.login_method || '')),
        createdAt: normalizeUtcIso(ev.created_at) || String(ev.created_at || ''),
      });
    }
  } catch {
    // ignore if table not ready
  }

  const recentOrders = db
    .prepare(
      `SELECT id, order_number, customer_name, customer_email, total_amount, order_status, created_at
       FROM orders
       ORDER BY created_at DESC, id DESC
       LIMIT 6`
    )
    .all() as Array<{
    id: number;
    order_number: string;
    customer_name: string;
    customer_email: string;
    total_amount: number;
    order_status: string;
    created_at: string;
  }>;

  for (const o of recentOrders) {
    activity.push({
      id: `ord-${o.id}`,
      type: 'order',
      customerName: String(o.customer_name || ''),
      customerEmail: String(o.customer_email || ''),
      summary: `Placed order #${String(o.order_number || o.id)}`,
      detail: `${String(o.order_status || 'Order Received')} · ₹${Math.round(Number(o.total_amount || 0))}`,
      createdAt: normalizeUtcIso(o.created_at) || String(o.created_at || ''),
    });
  }

  activity.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));

  return {
    ...stats,
    totalOrdersPlaced: Number(orderTotalsRow?.total_orders || 0),
    uniqueCustomersWithOrders: orderingKeys.size,
    recentlyRegisteredMembers: regRows.map((r) => ({
      id: r.id,
      name: String(r.name || ''),
      email: String(r.email || ''),
      phone: String(r.phone || ''),
      isActive: Boolean(r.is_active),
      createdAt: normalizeUtcIso(r.created_at) || String(r.created_at || ''),
      lastLoginAt: normalizeUtcIso(r.last_login_at),
    })),
    recentlyLoggedInMembers: loginRows.map((r) => ({
      id: r.id,
      name: String(r.name || ''),
      email: String(r.email || ''),
      phone: String(r.phone || ''),
      isActive: Boolean(r.is_active),
      createdAt: normalizeUtcIso(r.created_at) || String(r.created_at || ''),
      lastLoginAt: normalizeUtcIso(r.last_login_at),
    })),
    latestCustomerActivity: activity.slice(0, 8),
  };
}
