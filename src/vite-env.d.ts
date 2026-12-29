/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DATA_PROVIDER?: 'api' | 'supabase' | '';
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly NEXT_PUBLIC_SUPABASE_URL?: string;
  readonly NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
  readonly VITE_SUPABASE_STORAGE_BUCKET_PRODUCTS?: string;
  readonly VITE_SUPABASE_STORAGE_BUCKET_TUTORIALS?: string;
  readonly VITE_SUPABASE_STORAGE_BUCKET_RETURNS?: string;
  readonly VITE_SUPABASE_STORAGE_BUCKET_REVIEWS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
