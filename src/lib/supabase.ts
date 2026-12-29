import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig } from '../config/supabaseConfig';

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

export interface SupabaseLiveConnectionStatus {
  configured: boolean;
  connected: boolean;
  projectRef: string;
  tables: {
    appSettings: boolean;
    profiles: boolean;
    orders: boolean;
    returnRequests: boolean;
    customerSupportTickets: boolean;
  };
  error?: string;
}

function extractProjectRef(url: string): string {
  try {
    return new URL(url).hostname.split('.')[0] || '';
  } catch {
    return '';
  }
}

/**
 * Browser-safe Supabase client using public VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY (with publishable/NEXT_PUBLIC fallbacks via supabaseConfig).
 * Returns null safely when Supabase env variables are not configured.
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
      detectSessionInUrl: true,
    },
  });
  cachedSignature = sig;
  return cachedClient;
}

/**
 * Shared singleton browser client initialized from environment variables.
 * Evaluates to null when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are missing.
 */
export const supabase: SupabaseClient | null = getSupabaseClient();

/**
 * Lightweight live database connectivity probe against existing RLS-protected tables.
 */
export async function checkSupabaseLiveConnection(): Promise<SupabaseLiveConnectionStatus> {
  const cfg = getSupabasePublicConfig();
  const projectRef = cfg.url ? extractProjectRef(cfg.url) : '';
  if (!cfg.isConfigured) {
    return {
      configured: false,
      connected: false,
      projectRef,
      tables: {
        appSettings: false,
        profiles: false,
        orders: false,
        returnRequests: false,
        customerSupportTickets: false,
      },
      error:
        'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.',
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      configured: false,
      connected: false,
      projectRef,
      tables: {
        appSettings: false,
        profiles: false,
        orders: false,
        returnRequests: false,
        customerSupportTickets: false,
      },
    };
  }

  const probe = async (table: string): Promise<{ ok: boolean; err?: string }> => {
    try {
      const { error, status } = await client.from(table).select('*', { head: true }).limit(1);
      if (!error && status < 400) return { ok: true };
      return { ok: false, err: error?.message || `HTTP ${status}` };
    } catch (err) {
      return { ok: false, err: err instanceof Error ? err.message : String(err) };
    }
  };

  const [settingsRes, profilesRes, ordersRes, returnsRes, ticketsRes] = await Promise.all([
    probe('app_settings'),
    probe('profiles'),
    probe('orders'),
    probe('return_requests'),
    probe('customer_support_tickets'),
  ]);

  const connected =
    settingsRes.ok ||
    profilesRes.ok ||
    ordersRes.ok ||
    returnsRes.ok ||
    ticketsRes.ok;

  return {
    configured: true,
    connected,
    projectRef,
    tables: {
      appSettings: settingsRes.ok,
      profiles: profilesRes.ok,
      orders: ordersRes.ok,
      returnRequests: returnsRes.ok,
      customerSupportTickets: ticketsRes.ok,
    },
    ...(connected
      ? {}
      : {
          error:
            settingsRes.err ||
            profilesRes.err ||
            ordersRes.err ||
            'Unable to reach the configured Supabase database.',
        }),
  };
}
