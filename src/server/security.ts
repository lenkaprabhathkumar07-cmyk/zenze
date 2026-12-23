import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { hashClientIp, logger } from './logger.ts';

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

function getApprovedOrigins(): Set<string> {
  const set = new Set<string>();
  const addOrigin = (raw: string | undefined) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return;
    try {
      set.add(new URL(trimmed).origin.toLowerCase());
    } catch {
      // ignore invalid origin string
    }
  };
  addOrigin(process.env.APP_URL);
  const extras = String(process.env.ALLOWED_ORIGINS || '').split(',');
  for (const item of extras) {
    addOrigin(item);
  }
  return set;
}

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-DNS-Prefetch-Control', 'off');

  // Note: Do NOT set X-Frame-Options: DENY so the AI Studio preview iframe works seamlessly.
  if (process.env.NODE_ENV === 'production' && isHttpsRequest(req)) {
    const maxAge = Math.max(300, Number(process.env.HSTS_MAX_AGE_SECONDS || 15552000));
    res.setHeader('Strict-Transport-Security', `max-age=${maxAge}; includeSubDomains`);
  }

  // Prevent caching of API responses that might contain user/admin data
  if (req.path.startsWith('/api/') && !res.getHeader('Cache-Control')) {
    if (
      req.path.startsWith('/api/auth/') ||
      req.path.startsWith('/api/admin/') ||
      req.path.startsWith('/api/orders')
    ) {
      res.setHeader('Cache-Control', 'private, no-store');
    }
  }

  next();
}

export function corsAllowlistMiddleware(req: Request, res: Response, next: NextFunction): void {
  const originHeader = String(req.headers.origin || '').trim();
  if (!originHeader || !req.path.startsWith('/api/')) {
    next();
    return;
  }

  let parsedOrigin = '';
  try {
    parsedOrigin = new URL(originHeader).origin.toLowerCase();
  } catch {
    res.status(403).json({ error: 'Invalid Origin header.' });
    return;
  }

  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

  let sameOrigin = false;
  if (host) {
    try {
      sameOrigin = new URL(parsedOrigin).host.toLowerCase() === host;
    } catch {
      sameOrigin = false;
    }
  }

  const approved = getApprovedOrigins();
  const isAllowed = sameOrigin || approved.has(parsedOrigin);

  if (isAllowed) {
    res.setHeader('Access-Control-Allow-Origin', originHeader);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, X-Idempotency-Key, X-Request-Id, X-Zenze-Task-Session'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
    return;
  }

  // Disallow cross-origin browser requests from unapproved origins
  logger.security('WARN', 'cors_origin_blocked', `Blocked disallowed CORS origin on ${req.method} ${req.path}`, {
    method: req.method,
    path: req.path,
    ipHash: hashClientIp(req.ip || req.socket.remoteAddress),
  });
  if (req.method === 'OPTIONS') {
    res.status(403).end();
    return;
  }
  res.status(403).json({ error: 'Cross-origin request denied.' });
}

export function safePathWithinDir(baseDir: string, relativeOrName: string): string | null {
  const baseResolved = path.resolve(baseDir);
  if (!relativeOrName || relativeOrName.includes('\0')) return null;
  const resolved = path.resolve(baseResolved, relativeOrName);
  if (!resolved.startsWith(baseResolved + path.sep)) return null;
  return resolved;
}

export function isValidImageMagicBytes(buf: Buffer): boolean {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // JPEG
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return true; // PNG
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true; // WebP
  }
  if (buf.length >= 6) {
    const hdr = buf.subarray(0, 6).toString('ascii');
    if (hdr === 'GIF87a' || hdr === 'GIF89a') return true; // GIF
  }
  return false;
}
