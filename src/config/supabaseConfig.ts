/**
 * Public frontend configuration for Supabase integration.
 *
 * SECURITY:
 * - Only public VITE_* values (project URL and anon/publishable key) belong here.
 * - Never place SUPABASE_SERVICE_ROLE_KEY, sb_secret_* keys, or database passwords
 *   in any VITE_* variable or frontend file.
 */

export type DataProviderMode = 'api' | 'supabase';

export type SupabasePublicKeyKind =
  | 'publishable'
  | 'jwt_anon'
  | 'other_public'
  | 'rejected_secret'
  | 'missing';

export type SupabaseUrlSource = 'VITE_SUPABASE_URL' | 'NEXT_PUBLIC_SUPABASE_URL' | 'none';

export type SupabasePublicKeySource =
  | 'VITE_SUPABASE_ANON_KEY'
  | 'VITE_SUPABASE_PUBLISHABLE_KEY'
  | 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
  | 'NEXT_PUBLIC_SUPABASE_ANON_KEY'
  | 'none';

export interface SupabaseConfigDiagnostic {
  isConfigured: boolean;
  hasUrl: boolean;
  urlValid: boolean;
  urlSource: SupabaseUrlSource;
  hasPublicKey: boolean;
  publicKeyValid: boolean;
  publicKeyKind: SupabasePublicKeyKind;
  publicKeySource: SupabasePublicKeySource;
  keyRejectedAsSecret: boolean;
}

export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
  isConfigured: boolean;
  buckets: {
    products: string;
    tutorials: string;
    returns: string;
    reviews: string;
  };
}

function cleanEnv(value: unknown): string {
  if (typeof value !== 'string') return '';
  let trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isRealHttpsUrl(value: string): boolean {
  if (!value || value.includes('<')) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function readJwtRole(token: string): string {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return '';
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : typeof Buffer !== 'undefined'
          ? Buffer.from(padded, 'base64').toString('utf8')
          : '';
    if (!decoded) return '';
    const parsed = JSON.parse(decoded) as { role?: unknown };
    return typeof parsed?.role === 'string' ? parsed.role.trim().toLowerCase() : '';
  } catch {
    return '';
  }
}

function looksLikeSecretKey(value: string): boolean {
  const lower = value.toLowerCase();
  if (lower.includes('service_role') || lower.startsWith('sb_secret_')) {
    return true;
  }
  if (value.startsWith('eyJ') && readJwtRole(value) === 'service_role') {
    return true;
  }
  return false;
}

function classifyPublicKey(value: string): SupabasePublicKeyKind {
  if (!value || value.includes('<')) return 'missing';
  if (looksLikeSecretKey(value)) return 'rejected_secret';
  if (value.startsWith('sb_publishable_')) return 'publishable';
  if (value.startsWith('eyJ') && value.split('.').length === 3) return 'jwt_anon';
  return 'other_public';
}

function resolveRawPublicEnv(): {
  url: string;
  urlSource: SupabaseUrlSource;
  rawKey: string;
  keySource: SupabasePublicKeySource;
} {
  // Static import.meta.env accesses are required so Vite inlines values at build time.
  const viteUrl = cleanEnv(import.meta.env.VITE_SUPABASE_URL);
  const nextUrl = cleanEnv(import.meta.env.NEXT_PUBLIC_SUPABASE_URL);
  const url = viteUrl || nextUrl;
  const urlSource: SupabaseUrlSource = viteUrl
    ? 'VITE_SUPABASE_URL'
    : nextUrl
      ? 'NEXT_PUBLIC_SUPABASE_URL'
      : 'none';

  const viteAnon = cleanEnv(import.meta.env.VITE_SUPABASE_ANON_KEY);
  const vitePublishable = cleanEnv(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
  const nextPublishable = cleanEnv(import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const nextAnon = cleanEnv(import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  const rawKey = viteAnon || vitePublishable || nextPublishable || nextAnon;
  const keySource: SupabasePublicKeySource = viteAnon
    ? 'VITE_SUPABASE_ANON_KEY'
    : vitePublishable
      ? 'VITE_SUPABASE_PUBLISHABLE_KEY'
      : nextPublishable
        ? 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
        : nextAnon
          ? 'NEXT_PUBLIC_SUPABASE_ANON_KEY'
          : 'none';

  return { url, urlSource, rawKey, keySource };
}

export function getApiBaseUrl(): string {
  return cleanEnv(import.meta.env.VITE_API_BASE_URL).replace(/\/+$/, '');
}

/**
 * Safe runtime diagnostic describing whether Supabase public URL and key are
 * present and valid WITHOUT exposing any URL, key, or prefix values.
 */
export function getSupabaseConfigDiagnostic(): SupabaseConfigDiagnostic {
  const { url, urlSource, rawKey, keySource } = resolveRawPublicEnv();
  const hasUrl = url.length > 0;
  const urlValid = isRealHttpsUrl(url);
  const hasPublicKey = rawKey.length > 0;
  const publicKeyKind = classifyPublicKey(rawKey);
  const keyRejectedAsSecret = publicKeyKind === 'rejected_secret';
  const publicKeyValid =
    hasPublicKey &&
    !keyRejectedAsSecret &&
    rawKey.length >= 20 &&
    !rawKey.includes('<');

  return {
    isConfigured: urlValid && publicKeyValid,
    hasUrl,
    urlValid,
    urlSource,
    hasPublicKey,
    publicKeyValid,
    publicKeyKind,
    publicKeySource: keySource,
    keyRejectedAsSecret,
  };
}

export function getSupabaseConfigurationErrorMessage(
  diagnostic: SupabaseConfigDiagnostic = getSupabaseConfigDiagnostic()
): string {
  if (diagnostic.keyRejectedAsSecret) {
    return 'A private Supabase secret/service_role key was detected in a browser environment variable and blocked for security. Replace VITE_SUPABASE_ANON_KEY with your public publishable (sb_publishable_...) or anon key and redeploy.';
  }
  const issues: string[] = [];
  if (!diagnostic.hasUrl) {
    issues.push('VITE_SUPABASE_URL is missing');
  } else if (!diagnostic.urlValid) {
    issues.push('VITE_SUPABASE_URL must be a valid https:// URL');
  }
  if (!diagnostic.hasPublicKey) {
    issues.push('VITE_SUPABASE_ANON_KEY (or publishable key) is missing');
  } else if (!diagnostic.publicKeyValid) {
    issues.push('VITE_SUPABASE_ANON_KEY is incomplete or invalid');
  }
  if (issues.length === 0) {
    return 'Supabase authentication is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.';
  }
  return `Supabase authentication is not configured yet (${issues.join('; ')}). Set these in your environment and redeploy.`;
}

export function getSupabasePublicConfig(): SupabasePublicConfig {
  const { url, rawKey } = resolveRawPublicEnv();
  const urlValid = isRealHttpsUrl(url);
  const safeAnonKey = looksLikeSecretKey(rawKey) ? '' : rawKey;
  const keyValid = safeAnonKey.length >= 20 && !safeAnonKey.includes('<');
  const isConfigured = urlValid && keyValid;

  return {
    url: isConfigured ? url : '',
    anonKey: isConfigured ? safeAnonKey : '',
    isConfigured,
    buckets: {
      products: cleanEnv(import.meta.env.VITE_SUPABASE_STORAGE_BUCKET_PRODUCTS) || 'product-media',
      tutorials: cleanEnv(import.meta.env.VITE_SUPABASE_STORAGE_BUCKET_TUTORIALS) || 'tutorial-videos',
      returns: cleanEnv(import.meta.env.VITE_SUPABASE_STORAGE_BUCKET_RETURNS) || 'return-evidence',
      reviews: cleanEnv(import.meta.env.VITE_SUPABASE_STORAGE_BUCKET_REVIEWS) || 'review-photos',
    },
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabasePublicConfig().isConfigured;
}

export function getActiveDataProvider(): DataProviderMode {
  const requested = cleanEnv(import.meta.env.VITE_DATA_PROVIDER).toLowerCase();
  if (requested === 'api') {
    return 'api';
  }
  return isSupabaseConfigured() ? 'supabase' : 'api';
}
