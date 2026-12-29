import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
export type LogChannel = 'app' | 'security';

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  channel: LogChannel;
  event: string;
  message: string;
  requestId?: string;
  method?: string;
  path?: string;
  status?: number;
  durationMs?: number;
  ipHash?: string;
  userId?: number;
  role?: string;
  meta?: Record<string, unknown>;
}

const LEVEL_RANK: Record<LogLevel, number> = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40,
};

const DATA_DIR = process.env.ZENZE_DATA_DIR
  ? path.resolve(process.env.ZENZE_DATA_DIR)
  : process.env.VERCEL
    ? path.join(os.tmpdir(), 'zenze-data')
    : path.resolve(process.cwd(), 'data');
export const LOG_DIR = path.resolve(DATA_DIR, 'logs');

const MAX_RING_BUFFER = 500;
const MAX_ROTATED_FILES = 5;
const SENSITIVE_KEY_PATTERN =
  /password|passcode|passwd|secret|token|otp|pin|authorization|cookie|set-cookie|api[-_]?key|credential|card|cvv|cvc|pan|bank|upi|email|phone|mobile|whatsapp|address|line1|line2|pincode|postal|signature/i;

const BEARER_PATTERN = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;

const ringBuffers: Record<LogChannel, StructuredLogEntry[]> = {
  app: [],
  security: [],
};

let lastPruneAt = 0;

function ensureLogDir(): void {
  fs.mkdirSync(LOG_DIR, { recursive: true, mode: 0o700 });
}

function getMinLevel(): LogLevel {
  const raw = String(process.env.LOG_LEVEL || 'INFO').trim().toUpperCase();
  if (raw === 'DEBUG' || raw === 'INFO' || raw === 'WARN' || raw === 'ERROR') {
    return raw;
  }
  return 'INFO';
}

function getMaxBytes(): number {
  const raw = Number(process.env.LOG_MAX_BYTES || 5 * 1024 * 1024);
  if (!Number.isFinite(raw)) return 5 * 1024 * 1024;
  return Math.max(256 * 1024, Math.min(50 * 1024 * 1024, Math.round(raw)));
}

function getRetentionDays(): number {
  const raw = Number(process.env.LOG_RETENTION_DAYS || 14);
  if (!Number.isFinite(raw)) return 14;
  return Math.max(1, Math.min(365, Math.round(raw)));
}

function redactString(input: string): string {
  return input
    .replace(BEARER_PATTERN, '$1 [REDACTED]')
    .replace(JWT_PATTERN, '[REDACTED_TOKEN]')
    .replace(EMAIL_PATTERN, '[REDACTED_EMAIL]')
    .slice(0, 500);
}

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message || 'Error'),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    let keys = 0;
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (keys >= 30) break;
      keys++;
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value).slice(0, 120);
}

export function hashClientIp(rawIp: string | undefined): string {
  const cleaned = String(rawIp || 'unknown').trim();
  return crypto.createHash('sha256').update(cleaned).digest('hex').slice(0, 12);
}

function logFilePath(channel: LogChannel): string {
  return path.resolve(LOG_DIR, `${channel}.log`);
}

function rotateIfNeeded(channel: LogChannel): void {
  const filePath = logFilePath(channel);
  const maxBytes = getMaxBytes();
  try {
    if (!fs.existsSync(filePath)) return;
    const stat = fs.statSync(filePath);
    if (stat.size < maxBytes) return;

    for (let i = MAX_ROTATED_FILES - 1; i >= 1; i--) {
      const older = `${filePath}.${i}`;
      const newer = `${filePath}.${i + 1}`;
      if (fs.existsSync(older)) {
        if (i + 1 > MAX_ROTATED_FILES) {
          fs.unlinkSync(older);
        } else {
          fs.renameSync(older, newer);
        }
      }
    }
    fs.renameSync(filePath, `${filePath}.1`);
  } catch {
    // avoid crashing the request pipeline on log rotation errors
  }
}

export function pruneOldLogs(): number {
  const now = Date.now();
  if (now - lastPruneAt < 60 * 60 * 1000) return 0;
  lastPruneAt = now;
  const maxAgeMs = getRetentionDays() * 24 * 60 * 60 * 1000;
  let deleted = 0;
  try {
    ensureLogDir();
    for (const file of fs.readdirSync(LOG_DIR)) {
      if (!/^(app|security)\.log(\.\d+)?$/.test(file)) continue;
      const fullPath = path.resolve(LOG_DIR, file);
      if (!fullPath.startsWith(LOG_DIR + path.sep)) continue;
      const st = fs.statSync(fullPath);
      if (now - st.mtimeMs > maxAgeMs) {
        fs.unlinkSync(fullPath);
        deleted++;
      }
    }
  } catch {
    // ignore cleanup failure
  }
  return deleted;
}

export function writeLog(
  channel: LogChannel,
  level: LogLevel,
  event: string,
  message: string,
  context: Omit<StructuredLogEntry, 'timestamp' | 'level' | 'channel' | 'event' | 'message'> = {}
): void {
  const minLevel = getMinLevel();
  if (channel === 'app' && LEVEL_RANK[level] < LEVEL_RANK[minLevel]) {
    return;
  }

  const entry: StructuredLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    channel,
    event: String(event || 'log').slice(0, 80),
    message: redactString(String(message || '')),
    ...(context.requestId ? { requestId: String(context.requestId).slice(0, 64) } : {}),
    ...(context.method ? { method: String(context.method).slice(0, 12) } : {}),
    ...(context.path ? { path: redactString(String(context.path)).split('?')[0].slice(0, 160) } : {}),
    ...(typeof context.status === 'number' ? { status: context.status } : {}),
    ...(typeof context.durationMs === 'number' ? { durationMs: Math.round(context.durationMs * 100) / 100 } : {}),
    ...(context.ipHash ? { ipHash: String(context.ipHash).slice(0, 24) } : {}),
    ...(typeof context.userId === 'number' ? { userId: context.userId } : {}),
    ...(context.role ? { role: String(context.role).slice(0, 24) } : {}),
    ...(context.meta ? { meta: redactValue(context.meta) as Record<string, unknown> } : {}),
  };

  const buf = ringBuffers[channel];
  buf.push(entry);
  if (buf.length > MAX_RING_BUFFER) {
    buf.splice(0, buf.length - MAX_RING_BUFFER);
  }

  try {
    ensureLogDir();
    rotateIfNeeded(channel);
    fs.appendFileSync(logFilePath(channel), `${JSON.stringify(entry)}\n`, { encoding: 'utf8', mode: 0o600 });
    pruneOldLogs();
  } catch {
    // never crash app if disk write fails
  }

  if (level === 'ERROR') {
    console.error(`[${channel.toUpperCase()}] ${entry.event}: ${entry.message}`);
  } else if (level === 'WARN' && channel === 'security') {
    console.warn(`[SECURITY] ${entry.event}: ${entry.message}`);
  }
}

export const logger = {
  debug: (event: string, message: string, ctx?: Omit<StructuredLogEntry, 'timestamp' | 'level' | 'channel' | 'event' | 'message'>) =>
    writeLog('app', 'DEBUG', event, message, ctx),
  info: (event: string, message: string, ctx?: Omit<StructuredLogEntry, 'timestamp' | 'level' | 'channel' | 'event' | 'message'>) =>
    writeLog('app', 'INFO', event, message, ctx),
  warn: (event: string, message: string, ctx?: Omit<StructuredLogEntry, 'timestamp' | 'level' | 'channel' | 'event' | 'message'>) =>
    writeLog('app', 'WARN', event, message, ctx),
  error: (event: string, message: string, ctx?: Omit<StructuredLogEntry, 'timestamp' | 'level' | 'channel' | 'event' | 'message'>) =>
    writeLog('app', 'ERROR', event, message, ctx),
  security: (level: LogLevel, event: string, message: string, ctx?: Omit<StructuredLogEntry, 'timestamp' | 'level' | 'channel' | 'event' | 'message'>) =>
    writeLog('security', level, event, message, ctx),
};

export interface RequestWithId extends Request {
  requestId?: string;
}

export function requestContextAndLoggingMiddleware(
  onMetric?: (sample: { path: string; status: number; durationMs: number }) => void
) {
  return (req: RequestWithId, res: Response, next: NextFunction): void => {
    const incomingId = String(req.headers['x-request-id'] || '').trim();
    const requestId =
      incomingId && /^[A-Za-z0-9_-]{8,64}$/.test(incomingId)
        ? incomingId
        : crypto.randomUUID();

    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    const startNs = process.hrtime.bigint();
    const reqPath = req.path || req.originalUrl || '/';
    const isApi = reqPath.startsWith('/api/');

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      if (isApi && !reqPath.startsWith('/api/health')) {
        onMetric?.({ path: reqPath, status: res.statusCode, durationMs });

        const status = res.statusCode;
        const level: LogLevel =
          status >= 500 ? 'ERROR' : status >= 400 ? 'WARN' : 'INFO';

        // Audit security-relevant HTTP events into the separate security channel
        if (
          reqPath.startsWith('/api/auth/') ||
          (status === 401 || status === 403 || status === 429)
        ) {
          const authEvent =
            status === 429
              ? 'rate_limit_exceeded'
              : reqPath.includes('/admin/login')
                ? status < 400
                  ? 'admin_login_success'
                  : 'admin_login_failed'
                : reqPath.includes('/login')
                  ? status < 400
                    ? 'auth_login_success'
                    : 'auth_login_failed'
                  : status === 401 || status === 403
                    ? 'auth_access_denied'
                    : 'auth_event';

          logger.security(level, authEvent, `${req.method} ${reqPath} -> ${status}`, {
            requestId,
            method: req.method,
            path: reqPath,
            status,
            durationMs,
            ipHash: hashClientIp(req.ip || req.socket.remoteAddress),
          });
        }

        // Write app log for all API calls (skip noisy 200 polling on system logs/health)
        if (!reqPath.startsWith('/api/admin/system/logs')) {
          writeLog('app', level, 'http_request', `${req.method} ${reqPath} -> ${status}`, {
            requestId,
            method: req.method,
            path: reqPath,
            status,
            durationMs,
            ipHash: hashClientIp(req.ip || req.socket.remoteAddress),
          });
        }
      }
    });

    next();
  };
}

export interface LogQueryFilters {
  channel?: LogChannel | 'all';
  level?: LogLevel | 'all';
  event?: string;
  q?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export function searchLogs(filters: LogQueryFilters = {}): StructuredLogEntry[] {
  const limit = Math.min(300, Math.max(1, Math.round(Number(filters.limit || 100))));
  const channels: LogChannel[] =
    filters.channel === 'app' || filters.channel === 'security'
      ? [filters.channel]
      : ['security', 'app'];

  const eventFilter = String(filters.event || '').trim().toLowerCase();
  const qFilter = String(filters.q || '').trim().toLowerCase();
  const fromMs = filters.from ? Date.parse(filters.from) : NaN;
  const toMs = filters.to ? Date.parse(filters.to) : NaN;

  const collected: StructuredLogEntry[] = [];

  for (const ch of channels) {
    // Prefer reading latest lines from disk if available, fallback to memory buffer
    let source: StructuredLogEntry[] = [];
    const filePath = logFilePath(ch);
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const lines = raw.trim().split('\n').slice(-1000);
        for (const line of lines) {
          if (!line) continue;
          try {
            source.push(JSON.parse(line) as StructuredLogEntry);
          } catch {
            // skip malformed line
          }
        }
      }
    } catch {
      source = [];
    }
    if (source.length === 0) {
      source = [...ringBuffers[ch]];
    }

    for (const entry of source) {
      if (filters.level && filters.level !== 'all' && entry.level !== filters.level) continue;
      if (eventFilter && !entry.event.toLowerCase().includes(eventFilter)) continue;
      if (!Number.isNaN(fromMs) && Date.parse(entry.timestamp) < fromMs) continue;
      if (!Number.isNaN(toMs) && Date.parse(entry.timestamp) > toMs) continue;
      if (qFilter) {
        const hay = `${entry.event} ${entry.message} ${entry.path || ''} ${entry.requestId || ''} ${JSON.stringify(entry.meta || {})}`.toLowerCase();
        if (!hay.includes(qFilter)) continue;
      }
      collected.push(entry);
    }
  }

  collected.sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));
  return collected.slice(0, limit);
}

export function getLogStorageStats(): { dirBytes: number; appLogBytes: number; securityLogBytes: number; retentionDays: number } {
  let dirBytes = 0;
  let appLogBytes = 0;
  let securityLogBytes = 0;
  try {
    ensureLogDir();
    for (const f of fs.readdirSync(LOG_DIR)) {
      const p = path.resolve(LOG_DIR, f);
      if (!p.startsWith(LOG_DIR + path.sep)) continue;
      const st = fs.statSync(p);
      if (!st.isFile()) continue;
      dirBytes += st.size;
      if (f === 'app.log') appLogBytes = st.size;
      if (f === 'security.log') securityLogBytes = st.size;
    }
  } catch {
    // ignore
  }
  return { dirBytes, appLogBytes, securityLogBytes, retentionDays: getRetentionDays() };
}
