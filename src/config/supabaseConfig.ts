/**
 * Public frontend configuration for Supabase integration.
 *
 * SECURITY:
 * - Only public VITE_* values (project URL and anon/publishable key) belong here.
 * - Never place SUPABASE_SERVICE_ROLE_KEY, sb_secret_* keys, or database passwords
 *   in any VITE_* variable or frontend file.
 */

export type DataProviderMode = 'api' | 'supabase';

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
  return typeof value === 'string' ? value.trim() : '';
}

function isRealHttpsUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && !value.includes('<');
  } catch {
    return false;
  }
}

function looksLikeSecretKey(value: string): boolean {
  const lower = value.toLowerCase();
  return lower.includes('service_role') || lower.startsWith('sb_secret_');
}

export function getApiBaseUrl(): string {
  return cleanEnv(import.meta.env.VITE_API_BASE_URL).replace(/\/+$/, '');
}

export function getSupabasePublicConfig(): SupabasePublicConfig {
  const url =
    cleanEnv(import.meta.env.VITE_SUPABASE_URL) ||
    cleanEnv(import.meta.env.NEXT_PUBLIC_SUPABASE_URL);
  const rawKey =
    cleanEnv(import.meta.env.VITE_SUPABASE_ANON_KEY) ||
    cleanEnv(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnv(import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnv(import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const safeAnonKey = looksLikeSecretKey(rawKey) ? '' : rawKey;
  const isConfigured =
    isRealHttpsUrl(url) &&
    safeAnonKey.length >= 20 &&
    !safeAnonKey.includes('<');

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
