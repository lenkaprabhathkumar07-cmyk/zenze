/**
 * Shared IPv4 and IPv6 normalization and validation helpers for checkout and order management.
 * Note: An IP address is stored strictly as optional order reference metadata and must never
 * be treated as a physical delivery address or geographic coordinate.
 */

export function normalizeIpAddressInput(raw: unknown): string {
  let value = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();

  if (!value) return '';

  // Strip surrounding quotes if pasted from logs/JSON
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }

  // Strip bracket notation around bare IPv6 addresses, e.g. [2001:db8::1]
  if (value.startsWith('[') && value.endsWith(']')) {
    value = value.slice(1, -1).trim();
  }

  return value;
}

export function isValidIPv4(value: string): boolean {
  const parts = value.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    // Match Node's net.isIPv4 behavior: reject leading zeros like "01"
    if (part.length > 1 && part.startsWith('0')) return false;
    const num = Number(part);
    if (!Number.isInteger(num) || num < 0 || num > 255) return false;
  }
  return true;
}

function isValidHexGroup(group: string): boolean {
  return /^[0-9a-fA-F]{1,4}$/.test(group);
}

export function isValidIPv6(value: string): boolean {
  if (!value || value.length > 45 || !value.includes(':')) return false;
  // Disallow zone indices, whitespace, or triple colons
  if (/[^0-9a-fA-F:.]/.test(value) || value.includes(':::')) return false;

  const doubleColonParts = value.split('::');
  if (doubleColonParts.length > 2) return false;

  const hasCompression = doubleColonParts.length === 2;
  const leftGroups = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
  const rightGroups = hasCompression && doubleColonParts[1] ? doubleColonParts[1].split(':') : [];

  let ipv4TailUsed = false;
  const validateSide = (groups: string[], allowTrailingIpv4: boolean): boolean => {
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (!g) return false;
      if (g.includes('.')) {
        if (!allowTrailingIpv4 || i !== groups.length - 1) return false;
        if (!isValidIPv4(g)) return false;
        ipv4TailUsed = true;
      } else if (!isValidHexGroup(g)) {
        return false;
      }
    }
    return true;
  };

  if (hasCompression) {
    if (!validateSide(leftGroups, rightGroups.length === 0)) return false;
    if (!validateSide(rightGroups, true)) return false;
  } else {
    if (!validateSide(leftGroups, true)) return false;
  }

  const groupCount = leftGroups.length + rightGroups.length + (ipv4TailUsed ? 1 : 0);
  if (hasCompression) {
    // "::" replaces at least one 16-bit group, so explicit groups must be strictly fewer than 8
    return groupCount < 8;
  }
  return groupCount === 8;
}

export function getIpAddressVersion(raw: unknown): 4 | 6 | 0 {
  const cleaned = normalizeIpAddressInput(raw);
  if (!cleaned) return 0;
  if (isValidIPv4(cleaned)) return 4;
  if (isValidIPv6(cleaned)) return 6;
  return 0;
}

export function isValidIpAddress(raw: unknown): boolean {
  return getIpAddressVersion(raw) !== 0;
}

export interface OptionalIpValidationResult {
  value: string;
  version?: 4 | 6;
  error?: string;
}

export const INVALID_IP_ADDRESS_ERROR =
  'Please enter a valid IPv4 (e.g. 192.168.1.10) or IPv6 (e.g. 2001:db8::1) address, or leave it blank.';

export const REQUIRED_IP_ADDRESS_EMPTY_ERROR =
  'IP Address is required. Please enter or paste a valid IPv4 or IPv6 address.';

export const REQUIRED_IP_ADDRESS_INVALID_ERROR =
  'Please enter a valid IPv4 (e.g. 192.168.1.10) or IPv6 (e.g. 2001:db8::1) IP address.';

export function validateOptionalIpAddress(raw: unknown): OptionalIpValidationResult {
  const cleaned = normalizeIpAddressInput(raw);
  if (!cleaned) {
    return { value: '' };
  }
  if (cleaned.length > 64) {
    return { value: '', error: INVALID_IP_ADDRESS_ERROR };
  }
  const version = getIpAddressVersion(cleaned);
  if (version === 0) {
    return { value: '', error: INVALID_IP_ADDRESS_ERROR };
  }
  return { value: cleaned, version };
}

export function validateRequiredIpAddress(raw: unknown): OptionalIpValidationResult {
  const cleaned = normalizeIpAddressInput(raw);
  if (!cleaned) {
    return { value: '', error: REQUIRED_IP_ADDRESS_EMPTY_ERROR };
  }
  if (cleaned.length > 64) {
    return { value: '', error: REQUIRED_IP_ADDRESS_INVALID_ERROR };
  }
  const version = getIpAddressVersion(cleaned);
  if (version === 0) {
    return { value: '', error: REQUIRED_IP_ADDRESS_INVALID_ERROR };
  }
  return { value: cleaned, version };
}
