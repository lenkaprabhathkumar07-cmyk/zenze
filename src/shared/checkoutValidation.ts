import { validateRequiredIpAddress } from './ipAddress.ts';

export const ALLOWED_DELIVERY_STATE = 'Telangana' as const;
export const ALLOWED_DELIVERY_CITY = 'Hyderabad' as const;
export const UNSUPPORTED_DELIVERY_AREA_MESSAGE =
  'Sorry! ZENZE currently delivers only in selected Hyderabad areas.' as const;

export interface ServiceablePinCodeOption {
  pincode: string;
  areaName: string;
}

export interface CheckoutAddressInput {
  fullName: string;
  phone: string;
  email: string;
  houseFlatNumber: string;
  street?: string;
  area?: string;
  landmark?: string;
  streetArea?: string;
  city: string;
  postalCode?: string;
  state: string;
  pickupLocationCoordinates?: string;
  ipAddress?: string;
}

export interface ValidatedCheckoutAddress {
  fullName: string;
  phone: string;
  email: string;
  houseFlatNumber: string;
  street?: string;
  area?: string;
  landmark?: string;
  streetArea: string;
  line1: string;
  line2: string;
  city: typeof ALLOWED_DELIVERY_CITY;
  state: typeof ALLOWED_DELIVERY_STATE;
  postalCode: string;
  country: 'India';
  pickupLocationCoordinates: string;
  ipAddress?: string;
}

const IPV4_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?$/;
const IPV6_LIKE_REGEX = /^[0-9a-fA-F:]+$/;

function isIpLikeString(value: string): boolean {
  const clean = value.trim();
  if (!clean) return false;
  if (IPV4_REGEX.test(clean)) {
    const host = clean.split(':')[0];
    const parts = host.split('.').map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
      return true;
    }
  }
  if (clean.includes(':') && IPV6_LIKE_REGEX.test(clean)) {
    return true;
  }
  return false;
}

function parseDecimalCoordinates(raw: string): { lat: number; lng: number } | null {
  const decimalMatch = raw.match(
    /^\s*([+-]?\d{1,2}(?:\.\d+)?)\s*(?:°\s*([NSns]))?\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)\s*(?:°\s*([EWew]))?\s*$/
  );
  if (decimalMatch) {
    let lat = Number(decimalMatch[1]);
    const ns = decimalMatch[2]?.toUpperCase();
    let lng = Number(decimalMatch[3]);
    const ew = decimalMatch[4]?.toUpperCase();

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const hasDecimal = decimalMatch[1].includes('.') || decimalMatch[3].includes('.');
    if (!hasDecimal && !ns && !ew) return null;

    if (ns === 'S') lat = -Math.abs(lat);
    if (ns === 'N') lat = Math.abs(lat);
    if (ew === 'W') lng = -Math.abs(lng);
    if (ew === 'E') lng = Math.abs(lng);

    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    if (lat === 0 && lng === 0) return null;
    return { lat, lng };
  }

  const dmsMatch = raw.match(
    /^\s*(\d{1,2})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]\s*([NSns])\s*,?\s*(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]\s*([EWew])\s*$/
  );
  if (dmsMatch) {
    const latDeg = Number(dmsMatch[1]);
    const latMin = Number(dmsMatch[2]);
    const latSec = Number(dmsMatch[3]);
    const ns = dmsMatch[4].toUpperCase();
    const lngDeg = Number(dmsMatch[5]);
    const lngMin = Number(dmsMatch[6]);
    const lngSec = Number(dmsMatch[7]);
    const ew = dmsMatch[8].toUpperCase();

    if (latMin >= 60 || latSec >= 60 || lngMin >= 60 || lngSec >= 60) return null;
    let lat = latDeg + latMin / 60 + latSec / 3600;
    let lng = lngDeg + lngMin / 60 + lngSec / 3600;
    if (ns === 'S') lat = -lat;
    if (ew === 'W') lng = -lng;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return { lat, lng };
  }

  return null;
}

function isSupportedGoogleMapsUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || isIpLikeString(host)) {
    return false;
  }
  const path = parsed.pathname.toLowerCase();

  if (host === 'maps.app.goo.gl') {
    return path.length > 1;
  }
  if (host === 'goo.gl') {
    return path.startsWith('/maps/') && path.length > '/maps/'.length;
  }
  if (host === 'g.co') {
    return path.startsWith('/maps') || path.startsWith('/kgs');
  }
  if (host === 'maps.google.com' || host === 'maps.google.co.in') {
    return true;
  }
  if (
    host === 'google.com' ||
    host === 'www.google.com' ||
    host === 'google.co.in' ||
    host === 'www.google.co.in'
  ) {
    return path === '/maps' || path.startsWith('/maps/');
  }
  return false;
}

export function validatePickupLocationCoordinates(raw: unknown): {
  value?: string;
  googleMapsUrl?: string;
  error?: string;
} {
  const clean = String(raw ?? '').trim();
  if (!clean) {
    return { error: 'Please paste your Google Maps pickup location coordinates or location link.' };
  }
  if (clean.length > 500) {
    return { error: 'Pickup location coordinates input is too long.' };
  }
  if (isIpLikeString(clean)) {
    return {
      error:
        'An IP address cannot be used as a delivery location. Please paste valid Google Maps coordinates (e.g. 17.3850, 78.4867) or a Google Maps link.',
    };
  }

  const coords = parseDecimalCoordinates(clean);
  if (coords) {
    return {
      value: clean,
      googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${coords.lat},${coords.lng}`
      )}`,
    };
  }

  if (isSupportedGoogleMapsUrl(clean)) {
    return {
      value: clean,
      googleMapsUrl: clean,
    };
  }

  return {
    error:
      'Please enter valid Google Maps coordinates (e.g. 17.3850, 78.4867) or a supported Google Maps location link.',
  };
}

export function getGoogleMapsOpenUrl(raw: unknown): string | null {
  const result = validatePickupLocationCoordinates(raw);
  return result.googleMapsUrl || null;
}

export function normalizeIndianPhone(raw: unknown): string | null {
  const compact = String(raw ?? '').replace(/[\s()-]/g, '');
  let digits = compact;
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return null;
  }
  return `+91 ${digits}`;
}

export function normalizeIndianPinCode(raw: unknown): string | null {
  const cleaned = String(raw ?? '').trim();
  if (!/^[1-9]\d{5}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function isAllowedHyderabadLocation(cityRaw: unknown, stateRaw: unknown): boolean {
  const city = String(cityRaw ?? '').trim().toLowerCase();
  const state = String(stateRaw ?? '').trim().toLowerCase();
  return (
    city === ALLOWED_DELIVERY_CITY.toLowerCase() &&
    state === ALLOWED_DELIVERY_STATE.toLowerCase()
  );
}

export function isValidEmailAddress(raw: unknown): boolean {
  const email = String(raw ?? '').trim();
  if (!email || email.length > 160) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function validateCheckoutAddress(
  raw: Record<string, unknown> | undefined | null
): { address?: ValidatedCheckoutAddress; error?: string } {
  if (!raw || typeof raw !== 'object') {
    return { error: 'Complete delivery address is required.' };
  }

  const fullName = String(raw.fullName ?? '').trim();
  if (fullName.length < 2 || fullName.length > 120) {
    return { error: 'Please enter a valid full name (at least 2 characters).' };
  }

  const normalizedPhone = normalizeIndianPhone(raw.phone);
  if (!normalizedPhone) {
    return { error: 'Please enter a valid 10-digit Indian phone number.' };
  }

  const email = String(raw.email ?? '').trim();
  if (!isValidEmailAddress(email)) {
    return { error: 'Please enter a valid email address.' };
  }

  const houseFlatNumber = String(raw.houseFlatNumber ?? raw.line1 ?? '').trim();
  if (!houseFlatNumber || houseFlatNumber.length > 160) {
    return { error: 'Please enter your House / Flat Number.' };
  }

  const street = String(raw.street ?? '').trim();
  const area = String(raw.area ?? '').trim();
  const landmark = String(raw.landmark ?? '').trim();
  const combinedStreetArea = String(
    raw.streetArea ??
      ([street, area, landmark ? `Landmark: ${landmark}` : ''].filter(Boolean).join(', ') ||
        raw.line2 ||
        '')
  ).trim();

  if (street.length > 160) {
    return { error: 'Street name is too long (maximum 160 characters).' };
  }
  if (area.length > 160) {
    return { error: 'Area name is too long (maximum 160 characters).' };
  }
  if (landmark.length > 160) {
    return { error: 'Landmark is too long (maximum 160 characters).' };
  }
  if (combinedStreetArea.length < 2 || combinedStreetArea.length > 260) {
    return { error: 'Please enter your Street and Area.' };
  }

  const state = String(raw.state ?? '').trim();
  const city = String(raw.city ?? '').trim();
  if (!isAllowedHyderabadLocation(city, state)) {
    return { error: UNSUPPORTED_DELIVERY_AREA_MESSAGE };
  }

  const rawPostalCode = String(raw.postalCode ?? '').trim();
  const postalCode = rawPostalCode ? normalizeIndianPinCode(rawPostalCode) : '';
  if (rawPostalCode && !postalCode) {
    return { error: 'Please enter a valid 6-digit Hyderabad PIN code.' };
  }

  const rawPickupCoords = String(raw.pickupLocationCoordinates ?? '').trim();
  let pickupCoordsValue = '';
  if (rawPickupCoords) {
    const pickupValidation = validatePickupLocationCoordinates(rawPickupCoords);
    if (!pickupValidation.value) {
      return {
        error:
          pickupValidation.error ||
          'Please paste valid Google Maps pickup location coordinates.',
      };
    }
    pickupCoordsValue = pickupValidation.value;
  }

  const ipValidation = validateRequiredIpAddress(raw.ipAddress);
  if (ipValidation.error || !ipValidation.value) {
    return { error: ipValidation.error || 'IP Address is required.' };
  }

  return {
    address: {
      fullName,
      phone: normalizedPhone,
      email,
      houseFlatNumber,
      ...(street ? { street } : {}),
      ...(area ? { area } : {}),
      ...(landmark ? { landmark } : {}),
      streetArea: combinedStreetArea,
      line1: houseFlatNumber,
      line2: combinedStreetArea,
      city: ALLOWED_DELIVERY_CITY,
      state: ALLOWED_DELIVERY_STATE,
      postalCode: postalCode || '',
      country: 'India',
      pickupLocationCoordinates: pickupCoordsValue,
      ...(ipValidation.value ? { ipAddress: ipValidation.value } : {}),
    },
  };
}
