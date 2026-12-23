import net from 'node:net';
import type { Request } from 'express';
import {
  INVALID_IP_ADDRESS_ERROR,
  normalizeIpAddressInput,
  REQUIRED_IP_ADDRESS_EMPTY_ERROR,
  REQUIRED_IP_ADDRESS_INVALID_ERROR,
} from '../shared/ipAddress.ts';

function stripIpFormatting(raw: string): string {
  let candidate = raw.trim();
  if (!candidate) return '';

  // Handle RFC 7239 Forwarded value quotes/brackets if passed
  if (candidate.startsWith('"') && candidate.endsWith('"')) {
    candidate = candidate.slice(1, -1).trim();
  }

  if (candidate.startsWith('[')) {
    const endBracket = candidate.indexOf(']');
    if (endBracket > 1) {
      candidate = candidate.slice(1, endBracket);
    }
  } else {
    // Strip :port from IPv4:port (e.g., 203.0.113.10:54321)
    const firstColon = candidate.indexOf(':');
    const lastColon = candidate.lastIndexOf(':');
    if (firstColon > 0 && firstColon === lastColon) {
      candidate = candidate.slice(0, firstColon);
    }
  }

  // Normalize IPv4-mapped IPv6 addresses (e.g., ::ffff:127.0.0.1)
  if (candidate.toLowerCase().startsWith('::ffff:')) {
    const mapped = candidate.slice(7);
    if (net.isIPv4(mapped)) {
      candidate = mapped;
    }
  }

  // Strip IPv6 zone index if present (e.g., fe80::1%eth0)
  const zoneIdx = candidate.indexOf('%');
  if (zoneIdx > 0) {
    candidate = candidate.slice(0, zoneIdx);
  }

  return candidate;
}

function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // Multicast & reserved (224.0.0.0/4, 240.0.0.0/4)
  return false;
}

function isPrivateOrReservedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // fc00::/7 ULA
  if (
    lower.startsWith('fe8') ||
    lower.startsWith('fe9') ||
    lower.startsWith('fea') ||
    lower.startsWith('feb')
  ) {
    return true; // fe80::/10 link-local
  }
  if (lower.startsWith('ff')) return true; // ff00::/8 multicast
  if (lower.startsWith('2001:db8:')) return true; // Documentation prefix
  return false;
}

export function isPublicIpAddress(raw: unknown): boolean {
  const cleaned = stripIpFormatting(String(raw ?? ''));
  if (!cleaned) return false;
  const version = net.isIP(cleaned);
  if (version === 4) {
    return !isPrivateOrReservedIPv4(cleaned);
  }
  if (version === 6) {
    return !isPrivateOrReservedIPv6(cleaned);
  }
  return false;
}

export function normalizePublicIp(raw: unknown): string | null {
  const cleaned = stripIpFormatting(String(raw ?? ''));
  if (!cleaned || !isPublicIpAddress(cleaned)) return null;
  return cleaned;
}

function collectHeaderCandidates(val: string | string[] | undefined): string[] {
  if (!val) return [];
  const rawList = Array.isArray(val) ? val : [val];
  const out: string[] = [];
  for (const item of rawList) {
    for (const part of String(item).split(',')) {
      const trimmed = part.trim();
      if (trimmed) out.push(trimmed);
    }
  }
  return out;
}

/**
 * Extracts the customer's public IP address from proxy/socket metadata.
 * Never returns loopback, private, link-local, or internal server IPs.
 */
export function extractPublicClientIp(req: Request): string | null {
  const candidates: string[] = [
    ...collectHeaderCandidates(req.headers['cf-connecting-ip']),
    ...collectHeaderCandidates(req.headers['true-client-ip']),
    ...collectHeaderCandidates(req.headers['x-client-ip']),
    ...collectHeaderCandidates(req.headers['x-real-ip']),
    ...collectHeaderCandidates(req.headers['x-forwarded-for']),
  ];

  // Parse RFC 7239 Forwarded header if present (for=<ip>)
  for (const entry of collectHeaderCandidates(req.headers['forwarded'])) {
    for (const segment of entry.split(';')) {
      const trimmed = segment.trim();
      if (trimmed.toLowerCase().startsWith('for=')) {
        candidates.push(trimmed.slice(4).trim());
      }
    }
  }

  if (req.ip) candidates.push(req.ip);
  if (req.socket?.remoteAddress) candidates.push(req.socket.remoteAddress);

  for (const candidate of candidates) {
    const publicIp = normalizePublicIp(candidate);
    if (publicIp) {
      return publicIp;
    }
  }

  return null;
}

/**
 * Validates an optional customer- or admin-entered IP address (IPv4 or IPv6).
 * Uses Node's authoritative net.isIP parser and allows any valid IPv4/IPv6 literal.
 * Empty/whitespace-only input is accepted because the field is optional.
 */
export function validateOptionalUserIpAddress(raw: unknown): {
  value: string;
  version?: 4 | 6;
  error?: string;
} {
  const cleaned = normalizeIpAddressInput(raw);
  if (!cleaned) {
    return { value: '' };
  }
  if (cleaned.length > 64 || cleaned.includes('%')) {
    return { value: '', error: INVALID_IP_ADDRESS_ERROR };
  }
  const version = net.isIP(cleaned);
  if (version !== 4 && version !== 6) {
    return { value: '', error: INVALID_IP_ADDRESS_ERROR };
  }
  return { value: cleaned, version };
}

/**
 * Validates a mandatory customer-entered IP address (IPv4 or IPv6).
 * Uses Node's authoritative net.isIP parser and rejects empty/blank values and zone IDs.
 */
export function validateRequiredUserIpAddress(raw: unknown): {
  value: string;
  version?: 4 | 6;
  error?: string;
} {
  const cleaned = normalizeIpAddressInput(raw);
  if (!cleaned) {
    return { value: '', error: REQUIRED_IP_ADDRESS_EMPTY_ERROR };
  }
  if (cleaned.length > 64 || cleaned.includes('%')) {
    return { value: '', error: REQUIRED_IP_ADDRESS_INVALID_ERROR };
  }
  const version = net.isIP(cleaned);
  if (version !== 4 && version !== 6) {
    return { value: '', error: REQUIRED_IP_ADDRESS_INVALID_ERROR };
  }
  return { value: cleaned, version };
}
