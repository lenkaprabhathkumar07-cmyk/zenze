import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig } from '../config/supabaseConfig';

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

/**
 * Browser-safe Supabase client using only public VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
 * Returns null safely when Supabase env variables are not configured.
 * Never place service_role or secret keys in VITE_* variables.
 */
export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabasePublicConfig();
  if (!cfg.isConfigured) return null;
  const sig = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedSignature === sig) {
    return cachedClient;
  }
  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  cachedSignature = sig;
  return cachedClient;
}
