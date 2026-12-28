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

function isOriginAllowedForRequest(originHeader: string, req: Request): boolean {
  let parsedOrigin = '';
  try {
    parsedOrigin = new URL(originHeader).origin.toLowerCase();
  } catch {
    return false;
  }

  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

  if (host) {
    try {
      if (new URL(parsedOrigin).host.toLowerCase() === host) return true;
    } catch {
      return false;
    }
  }

  return getApprovedOrigins().has(parsedOrigin);
}

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  const isProd = process.env.NODE_ENV === 'production';

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-DNS-Prefetch-Control', 'off');

  // Content Security Policy:
  // Keeps AI Studio preview iframe working (no X-Frame-Options: DENY; explicit frame-ancestors).
  // Tightens object-src, base-uri, form-action, and script-src in production.
  const scriptSrc = isProd
    ? "script-src 'self'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
  const csp = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "connect-src 'self' https: wss: ws:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com",
  ].join('; ');
  res.setHeader('Content-Security-Policy', csp);

  if (isProd && isHttpsRequest(req)) {
    const maxAge = Math.max(300, Number(process.env.HSTS_MAX_AGE_SECONDS || 15552000));
    res.setHeader('Strict-Transport-Security', `max-age=${maxAge}; includeSubDomains`);
  }

  // Prevent caching of API responses that might contain user/admin data
  if (req.path.startsWith('/api/') && !res.getHeader('Cache-Control')) {
    if (
      req.path.startsWith('/api/auth/') ||
      req.path.startsWith('/api/admin/') ||
      req.path.startsWith('/api/orders') ||
      req.path.startsWith('/api/account')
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

  if (isOriginAllowedForRequest(originHeader, req)) {
    res.setHeader('Access-Control-Allow-Origin', originHeader);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, X-Idempotency-Key, X-Request-Id, X-Zenze-Task-Session, X-File-Name'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
    return;
  }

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

// CSRF protection for cookie-authenticated state-changing API requests.
// Requests authenticated via Authorization: Bearer are inherently immune to cookie CSRF.
export function csrfProtectionMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  const isMutation =
    req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE';
  if (!isMutation) {
    next();
    return;
  }
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const cookieHeader = String(req.headers.cookie || '');
  const hasSessionCookie =
    cookieHeader.includes('zenze_customer_session=') || cookieHeader.includes('zenze_admin_session=');
  if (!hasSessionCookie) {
    next();
    return;
  }

  const originHeader = String(req.headers.origin || '').trim();
  if (originHeader && isOriginAllowedForRequest(originHeader, req)) {
    next();
    return;
  }

  const refererHeader = String(req.headers.referer || '').trim();
  if (!originHeader && refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin;
      if (isOriginAllowedForRequest(refOrigin, req)) {
        next();
        return;
      }
    } catch {
      // fall through to reject
    }
  }

  const xrw = String(req.headers['x-requested-with'] || '').trim().toLowerCase();
  if (!originHeader && (xrw === 'fetch' || xrw === 'xmlhttprequest')) {
    next();
    return;
  }

  logger.security('WARN', 'csrf_blocked', `Blocked potential CSRF mutation on ${req.method} ${req.path}`, {
    method: req.method,
    path: req.path,
    ipHash: hashClientIp(req.ip || req.socket.remoteAddress),
  });
  res.status(403).json({ error: 'Cross-site request rejected for security reasons.' });
}

const SUSPICIOUS_PATH_OR_QUERY_RE =
  /(\.\.[\\/]|%2e%2e|<script\b|javascript:|union\s+select|information_schema|sleep\s*\(|benchmark\s*\(|\/etc\/passwd|cmd\.exe|wp-login\.php|\.env\b)/i;

export function suspiciousRequestMonitorMiddleware(
  onSuspicious?: (info: { method: string; path: string; ip: string; userAgent: string }) => void
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const rawTarget = String(req.originalUrl || req.path || '');
    if (SUSPICIOUS_PATH_OR_QUERY_RE.test(rawTarget)) {
      const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
      const ua = String(req.headers['user-agent'] || '');
      onSuspicious?.({ method: req.method, path: req.path, ip, userAgent: ua });
      // Reject obvious dotfile / traversal probes immediately
      if (/(\/\.(env|git|htaccess)\b|\.\.[\\/]|%2e%2e)/i.test(rawTarget)) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
    }
    next();
  };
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
  if (buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4d) return true; // BMP
  if (
    buf.length >= 4 &&
    ((buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
      (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a))
  ) {
    return true; // TIFF
  }
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1' || brand === 'msf1') {
      return true; // AVIF
    }
  }
  return false;
}

export function matchesImageMagicBytesForMime(buf: Buffer, rawMime: string): boolean {
  const mime = String(rawMime || '').toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mime === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mime === 'image/gif') {
    if (buf.length < 6) return false;
    const hdr = buf.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (mime === 'image/avif') {
    if (buf.length < 12 || buf.subarray(4, 8).toString('ascii') !== 'ftyp') return false;
    const brand = buf.subarray(8, 12).toString('ascii');
    return brand === 'avif' || brand === 'avis' || brand === 'mif1' || brand === 'msf1';
  }
  if (mime === 'image/bmp' || mime === 'image/x-ms-bmp') {
    return buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4d;
  }
  if (mime === 'image/tiff') {
    return (
      buf.length >= 4 &&
      ((buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
        (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a))
    );
  }
  return false;
}
