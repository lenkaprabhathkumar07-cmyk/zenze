/**
 * Frontend backend/Supabase configuration (DISCONNECTED).
 *
 * The frontend is intentionally running in frontend-only mode with all old
 * backend API and direct Supabase client connections disabled.
 * Backend infrastructure, database tables, and server code are untouched.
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

export function getApiBaseUrl(): string {
  return '';
}

export function getSupabasePublicConfig(): SupabasePublicConfig {
  return {
    url: '',
    anonKey: '',
    isConfigured: false,
    buckets: {
      products: 'product-media',
      tutorials: 'tutorial-videos',
      returns: 'return-evidence',
      reviews: 'review-photos',
    },
  };
}

export function isSupabaseConfigured(): boolean {
  return false;
}

export function getActiveDataProvider(): DataProviderMode {
  return 'api';
}
