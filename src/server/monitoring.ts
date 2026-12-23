import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { db, DB_PATH, UPLOAD_ROOT } from './db.ts';
import { getLogStorageStats, logger } from './logger.ts';

interface RequestSample {
  at: number;
  path: string;
  status: number;
  durationMs: number;
}

export interface MonitoringAlert {
  id: string;
  severity: 'warn' | 'critical';
  title: string;
  detail: string;
  since: string;
}

const MAX_SAMPLES = 2000;
const FIVE_MIN_MS = 5 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;
const ALERT_WEBHOOK_COOLDOWN_MS = 10 * 60 * 1000;

const startedAt = new Date().toISOString();
const samples: RequestSample[] = [];
const lastAlertSent = new Map<string, number>();

const counters = {
  totalRequests: 0,
  status2xx: 0,
  status3xx: 0,
  status4xx: 0,
  status5xx: 0,
  rateLimitViolations: 0,
  authFailures: 0,
  adminLoginFailures: 0,
  orderCreationFailures: 0,
  dbErrors: 0,
  serverExceptions: 0,
  backupFailures: 0,
  backgroundJobFailures: 0,
};

let backupStatusHook: (() => { lastSuccessAt: string | null; lastFailureAt: string | null; lastFailureError: string | null; backupDirBytes: number; count: number }) | null = null;

export function registerBackupStatusHook(
  fn: () => { lastSuccessAt: string | null; lastFailureAt: string | null; lastFailureError: string | null; backupDirBytes: number; count: number }
): void {
  backupStatusHook = fn;
}

export function recordRequestSample(sample: { path: string; status: number; durationMs: number }): void {
  const now = Date.now();
  samples.push({ at: now, ...sample });
  if (samples.length > MAX_SAMPLES) {
    samples.splice(0, samples.length - MAX_SAMPLES);
  }
  counters.totalRequests++;
  if (sample.status >= 500) counters.status5xx++;
  else if (sample.status >= 400) counters.status4xx++;
  else if (sample.status >= 300) counters.status3xx++;
  else counters.status2xx++;

  if (sample.path.startsWith('/api/orders/') && sample.status >= 500) {
    counters.orderCreationFailures++;
  }
  if (sample.path.includes('/admin/login') && (sample.status === 401 || sample.status === 403)) {
    counters.adminLoginFailures++;
    counters.authFailures++;
  } else if (sample.path.startsWith('/api/auth/') && (sample.status === 401 || sample.status === 403)) {
    counters.authFailures++;
  }
}

export function incrementCounter(key: keyof typeof counters): void {
  counters[key]++;
}

function summarizeWindow(windowMs: number) {
  const cutoff = Date.now() - windowMs;
  const slice = samples.filter((s) => s.at >= cutoff);
  const count = slice.length;
  if (count === 0) {
    return { requests: 0, errors5xx: 0, errors4xx: 0, errorRatePct: 0, avgMs: 0, p95Ms: 0 };
  }
  let sum = 0;
  let errors5xx = 0;
  let errors4xx = 0;
  const durations = slice.map((s) => {
    sum += s.durationMs;
    if (s.status >= 500) errors5xx++;
    else if (s.status >= 400) errors4xx++;
    return s.durationMs;
  });
  durations.sort((a, b) => a - b);
  const p95Idx = Math.min(durations.length - 1, Math.floor(durations.length * 0.95));
  return {
    requests: count,
    errors5xx,
    errors4xx,
    errorRatePct: Math.round((errors5xx / count) * 10000) / 100,
    avgMs: Math.round((sum / count) * 100) / 100,
    p95Ms: Math.round(durations[p95Idx] * 100) / 100,
  };
}

function getDirSizeBytes(dirPath: string): number {
  let total = 0;
  try {
    if (!fs.existsSync(dirPath)) return 0;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        total += getDirSizeBytes(full);
      } else if (entry.isFile()) {
        total += fs.statSync(full).size;
      }
    }
  } catch {
    // ignore permission or race errors
  }
  return total;
}

export function checkDatabaseHealth(): {
  ok: boolean;
  latencyMs: number;
  dbSizeBytes: number;
  walSizeBytes: number;
  counts?: { products: number; orders: number; users: number; returns: number };
  error?: string;
} {
  const t0 = process.hrtime.bigint();
  try {
    db.prepare('SELECT 1 AS ok').get();
    const latencyMs = Math.round((Number(process.hrtime.bigint() - t0) / 1_000_000) * 100) / 100;
    const dbSizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
    const walPath = `${DB_PATH}-wal`;
    const walSizeBytes = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;
    const products = Number((db.prepare('SELECT COUNT(*) AS c FROM products').get() as { c: number }).c);
    const orders = Number((db.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c);
    const users = Number((db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c);
    const returns = Number((db.prepare('SELECT COUNT(*) AS c FROM return_requests').get() as { c: number }).c);
    return { ok: true, latencyMs, dbSizeBytes, walSizeBytes, counts: { products, orders, users, returns } };
  } catch (err) {
    counters.dbErrors++;
    const msg = err instanceof Error ? err.message : 'Database ping failed';
    logger.error('db_health_failed', msg);
    return { ok: false, latencyMs: -1, dbSizeBytes: 0, walSizeBytes: 0, error: msg };
  }
}

function isBlockedAlertHost(ip: string): boolean {
  const norm = ip.toLowerCase().replace(/^::ffff:/, '');
  if (net.isIPv4(norm)) {
    const [a, b] = norm.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return false;
  }
  return norm === '::1' || norm === '::' || norm.startsWith('fc') || norm.startsWith('fd') || norm.startsWith('fe8');
}

export async function dispatchAlertWebhook(alert: MonitoringAlert): Promise<boolean> {
  const webhookUrl = String(process.env.ALERT_WEBHOOK_URL || '').trim();
  if (!webhookUrl) return false;
  const now = Date.now();
  const prev = lastAlertSent.get(alert.id) || 0;
  if (now - prev < ALERT_WEBHOOK_COOLDOWN_MS) return false;

  try {
    const parsed = new URL(webhookUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local')) return false;
    const resolved = await dns.lookup(host, { all: true });
    if (resolved.length === 0 || resolved.some((r) => isBlockedAlertHost(r.address))) {
      return false;
    }

    lastAlertSent.set(alert.id, now);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(parsed.toString(), {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service: 'zenze-storefront',
          severity: alert.severity,
          alertId: alert.id,
          title: alert.title,
          detail: alert.detail,
          timestamp: new Date().toISOString(),
        }),
        signal: controller.signal,
      });
      return resp.ok;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

export function getFullSystemHealth() {
  const dbHealth = checkDatabaseHealth();
  const last5m = summarizeWindow(FIVE_MIN_MS);
  const last60m = summarizeWindow(ONE_HOUR_MS);
  const mem = process.memoryUsage();
  const totalMemBytes = os.totalmem();
  const freeMemBytes = os.freemem();
  const usedHeapPct = mem.heapTotal > 0 ? Math.round((mem.heapUsed / mem.heapTotal) * 1000) / 10 : 0;
  const logStats = getLogStorageStats();
  const backupStats = backupStatusHook
    ? backupStatusHook()
    : { lastSuccessAt: null, lastFailureAt: null, lastFailureError: null, backupDirBytes: 0, count: 0 };
  const uploadsBytes = getDirSizeBytes(UPLOAD_ROOT);

  const alerts: MonitoringAlert[] = [];
  const nowIso = new Date().toISOString();

  if (!dbHealth.ok) {
    alerts.push({
      id: 'db_down',
      severity: 'critical',
      title: 'Database Connection Failed',
      detail: dbHealth.error || 'SQLite readiness query failed.',
      since: nowIso,
    });
  }
  if (last5m.requests >= 10 && last5m.errorRatePct >= 5) {
    alerts.push({
      id: 'high_error_rate',
      severity: last5m.errorRatePct >= 15 ? 'critical' : 'warn',
      title: 'Elevated API Error Rate',
      detail: `${last5m.errorRatePct}% server errors across ${last5m.requests} requests in the last 5 minutes.`,
      since: nowIso,
    });
  }
  if (counters.rateLimitViolations >= 25) {
    alerts.push({
      id: 'rate_limit_spike',
      severity: 'warn',
      title: 'Elevated Rate-Limit Activity',
      detail: `${counters.rateLimitViolations} rate-limit blocks recorded since server start.`,
      since: nowIso,
    });
  }
  if (backupStats.lastFailureAt && (!backupStats.lastSuccessAt || backupStats.lastFailureAt > backupStats.lastSuccessAt)) {
    alerts.push({
      id: 'backup_failed',
      severity: 'critical',
      title: 'Latest Backup Failed',
      detail: backupStats.lastFailureError || 'Check backup logs for details.',
      since: backupStats.lastFailureAt,
    });
  }
  if (!backupStats.lastSuccessAt) {
    alerts.push({
      id: 'backup_missing',
      severity: 'warn',
      title: 'No Verified Backup Yet',
      detail: 'Run a backup and verify restoration to protect business data.',
      since: nowIso,
    });
  }
  if (totalMemBytes > 0 && (totalMemBytes - freeMemBytes) / totalMemBytes > 0.92) {
    alerts.push({
      id: 'high_memory',
      severity: 'warn',
      title: 'High Host Memory Usage',
      detail: 'Host memory utilization has exceeded 92%.',
      since: nowIso,
    });
  }

  for (const alert of alerts) {
    if (alert.severity === 'critical') {
      void dispatchAlertWebhook(alert);
    }
  }

  const overallStatus: 'healthy' | 'degraded' | 'down' = !dbHealth.ok
    ? 'down'
    : alerts.some((a) => a.severity === 'critical') || last5m.errorRatePct >= 10
      ? 'degraded'
      : 'healthy';

  return {
    status: overallStatus,
    startedAt,
    uptimeSeconds: Math.round(process.uptime()),
    checkedAt: nowIso,
    runtime: {
      nodeVersion: process.version,
      platform: process.platform,
      cpuCount: os.cpus().length,
      loadAvg: os.loadavg().map((n) => Math.round(n * 100) / 100),
      memory: {
        rssBytes: mem.rss,
        heapUsedBytes: mem.heapUsed,
        heapTotalBytes: mem.heapTotal,
        heapUsedPct: usedHeapPct,
        hostTotalBytes: totalMemBytes,
        hostFreeBytes: freeMemBytes,
      },
    },
    database: dbHealth,
    storage: {
      uploadsBytes,
      logsBytes: logStats.dirBytes,
      backupsBytes: backupStats.backupDirBytes,
      logRetentionDays: logStats.retentionDays,
    },
    traffic: {
      last5m,
      last60m,
      totals: { ...counters },
    },
    backups: backupStats,
    alertWebhookConfigured: Boolean(String(process.env.ALERT_WEBHOOK_URL || '').trim()),
    alerts,
  };
}
