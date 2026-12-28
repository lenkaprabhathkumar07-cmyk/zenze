import type { NextFunction, Request, Response } from 'express';
import { hashClientIp, logger } from './logger.ts';
import { incrementCounter } from './monitoring.ts';

interface RateRule {
  name: string;
  max: number;
  windowMs: number;
  match: (req: Request) => boolean;
}

interface BucketEntry {
  hits: number[];
}

function readLimitEnv(name: string, fallback: number, min = 1, max = 10000): number {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

const buckets = new Map<string, BucketEntry>();
let lastPruneAt = Date.now();
const PRUNE_INTERVAL_MS = 2 * 60 * 1000;

function getRules(): RateRule[] {
  return [
    {
      name: 'auth_login',
      max: readLimitEnv('RATE_LIMIT_LOGIN_MAX', 12, 3, 200),
      windowMs: readLimitEnv('RATE_LIMIT_LOGIN_WINDOW_MS', 15 * 60 * 1000, 10_000, 3_600_000),
      match: (req) =>
        req.method === 'POST' &&
        /^\/api\/auth\/(login|register|admin\/login|admin\/claim|staff\/login|driver\/login)$/.test(req.path),
    },
    {
      name: 'otp',
      max: readLimitEnv('RATE_LIMIT_OTP_MAX', 8, 2, 100),
      windowMs: readLimitEnv('RATE_LIMIT_OTP_WINDOW_MS', 10 * 60 * 1000, 10_000, 3_600_000),
      match: (req) => req.method === 'POST' && /otp/i.test(req.path),
    },
    {
      name: 'password_reset',
      max: readLimitEnv('RATE_LIMIT_PASSWORD_RESET_MAX', 6, 2, 60),
      windowMs: readLimitEnv('RATE_LIMIT_PASSWORD_RESET_WINDOW_MS', 15 * 60 * 1000, 10_000, 3_600_000),
      match: (req) =>
        (req.method === 'POST' && /password/i.test(req.path)) ||
        (req.method === 'GET' && req.path === '/api/auth/customer/reset-password/verify'),
    },
    {
      name: 'orders',
      max: readLimitEnv('RATE_LIMIT_ORDERS_MAX', 20, 3, 200),
      windowMs: readLimitEnv('RATE_LIMIT_ORDERS_WINDOW_MS', 5 * 60 * 1000, 10_000, 3_600_000),
      match: (req) =>
        req.method === 'POST' &&
        (req.path === '/api/orders/checkout' || req.path === '/api/orders/ready-made-direct'),
    },
    {
      name: 'multipart_chunks',
      max: readLimitEnv('RATE_LIMIT_UPLOAD_CHUNKS_MAX', 1200, 100, 10000),
      windowMs: readLimitEnv('RATE_LIMIT_UPLOAD_CHUNKS_WINDOW_MS', 60 * 1000, 10_000, 600_000),
      match: (req) =>
        (req.method === 'PUT' && /^\/api\/uploads\/multipart\/[^/]+\/chunk$/.test(req.path)) ||
        (req.method === 'GET' && /^\/api\/uploads\/multipart\/[^/]+\/status$/.test(req.path)),
    },
    {
      name: 'uploads',
      max: readLimitEnv('RATE_LIMIT_UPLOADS_MAX', 120, 5, 1000),
      windowMs: readLimitEnv('RATE_LIMIT_UPLOADS_WINDOW_MS', 10 * 60 * 1000, 10_000, 3_600_000),
      match: (req) =>
        req.method === 'POST' && /upload/i.test(req.path),
    },
    {
      name: 'search',
      max: readLimitEnv('RATE_LIMIT_SEARCH_MAX', 90, 10, 1000),
      windowMs: readLimitEnv('RATE_LIMIT_SEARCH_WINDOW_MS', 60 * 1000, 10_000, 600_000),
      match: (req) =>
        req.method === 'GET' &&
        req.path === '/api/products' &&
        Boolean(String(req.query.q || req.query.search || '').trim()),
    },
    {
      name: 'product_detail',
      max: readLimitEnv('RATE_LIMIT_PRODUCT_DETAIL_MAX', 180, 20, 2000),
      windowMs: readLimitEnv('RATE_LIMIT_PRODUCT_DETAIL_WINDOW_MS', 60 * 1000, 10_000, 600_000),
      match: (req) => req.method === 'GET' && req.path.startsWith('/api/products/'),
    },
    {
      name: 'general_api',
      max: readLimitEnv('RATE_LIMIT_GENERAL_MAX', 300, 30, 5000),
      windowMs: readLimitEnv('RATE_LIMIT_GENERAL_WINDOW_MS', 60 * 1000, 10_000, 600_000),
      match: (req) => req.path.startsWith('/api/') && !req.path.startsWith('/api/health'),
    },
  ];
}

function pruneStaleBuckets(now: number): void {
  if (now - lastPruneAt < PRUNE_INTERVAL_MS) return;
  lastPruneAt = now;
  const maxKeepMs = 60 * 60 * 1000;
  for (const [key, entry] of buckets.entries()) {
    entry.hits = entry.hits.filter((ts) => now - ts < maxKeepMs);
    if (entry.hits.length === 0) buckets.delete(key);
  }
}

export function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api/') || req.path.startsWith('/api/health')) {
    next();
    return;
  }

  const rules = getRules();
  const rule = rules.find((r) => r.match(req));
  if (!rule) {
    next();
    return;
  }

  const now = Date.now();
  pruneStaleBuckets(now);

  const ipRaw = String(req.ip || req.socket.remoteAddress || 'unknown').trim();
  const ipHash = hashClientIp(ipRaw);
  const bucketKey = `${rule.name}:${ipHash}`;
  let entry = buckets.get(bucketKey);
  if (!entry) {
    entry = { hits: [] };
    buckets.set(bucketKey, entry);
  }

  const windowStart = now - rule.windowMs;
  entry.hits = entry.hits.filter((ts) => ts > windowStart);

  if (entry.hits.length >= rule.max) {
    const oldest = entry.hits[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + rule.windowMs - now) / 1000));
    incrementCounter('rateLimitViolations');

    logger.security('WARN', 'rate_limit_exceeded', `Rate limit exceeded on tier "${rule.name}" for ${req.method} ${req.path}`, {
      method: req.method,
      path: req.path,
      status: 429,
      ipHash,
      meta: { tier: rule.name, limit: rule.max, retryAfterSec },
    });

    res.setHeader('Retry-After', String(retryAfterSec));
    res.setHeader('RateLimit-Limit', String(rule.max));
    res.setHeader('RateLimit-Remaining', '0');
    res.setHeader('RateLimit-Reset', String(retryAfterSec));
    res.status(429).json({
      error: `Too many requests. Please wait ${retryAfterSec} seconds before trying again.`,
      retryAfterSeconds: retryAfterSec,
      tier: rule.name,
    });
    return;
  }

  entry.hits.push(now);
  const remaining = Math.max(0, rule.max - entry.hits.length);
  res.setHeader('RateLimit-Limit', String(rule.max));
  res.setHeader('RateLimit-Remaining', String(remaining));
  next();
}
