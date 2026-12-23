/**
 * Public frontend configuration for backend/Supabase integration.
 *
 * SECURITY:
 * - Only public VITE_* values belong in the browser bundle.
 * - Never place Supabase service_role keys, DB passwords, or private secrets here.
 * - Do NOT invent project URLs or keys; Supabase stays inactive until real values
 *   are provided via environment variables and backend/RLS policies are wired.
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

function readPublicEnv(key: keyof ImportMetaEnv): string {
  const value = import.meta.env?.[key];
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
  return readPublicEnv('VITE_API_BASE_URL').replace(/\/+$/, '');
}

export function getSupabasePublicConfig(): SupabasePublicConfig {
  const url = readPublicEnv('VITE_SUPABASE_URL');
  const anonKey = readPublicEnv('VITE_SUPABASE_ANON_KEY');
  const safeAnonKey = looksLikeSecretKey(anonKey) ? '' : anonKey;
  const isConfigured =
    isRealHttpsUrl(url) &&
    safeAnonKey.length >= 20 &&
    !safeAnonKey.includes('<');

  return {
    url: isConfigured ? url : '',
    anonKey: isConfigured ? safeAnonKey : '',
    isConfigured,
    buckets: {
      products: readPublicEnv('VITE_SUPABASE_STORAGE_BUCKET_PRODUCTS') || 'product-media',
      tutorials: readPublicEnv('VITE_SUPABASE_STORAGE_BUCKET_TUTORIALS') || 'tutorial-videos',
      returns: readPublicEnv('VITE_SUPABASE_STORAGE_BUCKET_RETURNS') || 'return-evidence',
      reviews: readPublicEnv('VITE_SUPABASE_STORAGE_BUCKET_REVIEWS') || 'review-photos',
    },
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabasePublicConfig().isConfigured;
}

/**
 * Returns the active frontend data provider.
 * Always defaults safely to 'api' (current backend) until real Supabase
 * credentials and VITE_DATA_PROVIDER=supabase are explicitly configured.
 */
export function getActiveDataProvider(): DataProviderMode {
  const requested = readPublicEnv('VITE_DATA_PROVIDER').toLowerCase();
  if (requested === 'supabase' && isSupabaseConfigured()) {
    return 'supabase';
  }
  return 'api';
}
