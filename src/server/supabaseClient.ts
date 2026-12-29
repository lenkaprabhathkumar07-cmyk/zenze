import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type SupabaseServerKeyMode = 'service_role' | 'publishable' | 'unconfigured';

export interface SupabaseServerConfigInfo {
  configured: boolean;
  url: string;
  keyMode: SupabaseServerKeyMode;
  projectRef: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedSig = '';

function readEnv(key: string): string {
  const raw = process.env[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

function extractProjectRef(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.split('.')[0] || '';
  } catch {
    return '';
  }
}

export function getSupabaseServerConfigInfo(): SupabaseServerConfigInfo {
  const url =
    readEnv('SUPABASE_URL') ||
    readEnv('VITE_SUPABASE_URL') ||
    readEnv('NEXT_PUBLIC_SUPABASE_URL');
  const serviceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');
  const publishableKey =
    readEnv('SUPABASE_PUBLISHABLE_KEY') ||
    readEnv('SUPABASE_ANON_KEY') ||
    readEnv('VITE_SUPABASE_ANON_KEY') ||
    readEnv('VITE_SUPABASE_PUBLISHABLE_KEY') ||
    readEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY') ||
    readEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY');

  const key = serviceRoleKey || publishableKey;
  const keyMode: SupabaseServerKeyMode = serviceRoleKey
    ? 'service_role'
    : publishableKey
      ? 'publishable'
      : 'unconfigured';

  let validUrl = false;
  try {
    const parsed = new URL(url);
    validUrl = parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    validUrl = false;
  }

  return {
    configured: validUrl && key.length >= 20,
    url: validUrl ? url : '',
    keyMode,
    projectRef: validUrl ? extractProjectRef(url) : '',
  };
}

export function getSupabaseServerClient(): SupabaseClient | null {
  const info = getSupabaseServerConfigInfo();
  if (!info.configured) return null;
  const key =
    readEnv('SUPABASE_SERVICE_ROLE_KEY') ||
    readEnv('SUPABASE_PUBLISHABLE_KEY') ||
    readEnv('SUPABASE_ANON_KEY') ||
    readEnv('VITE_SUPABASE_ANON_KEY') ||
    readEnv('VITE_SUPABASE_PUBLISHABLE_KEY') ||
    readEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY') ||
    readEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const sig = `${info.url}|${info.keyMode}|${key.slice(0, 12)}`;
  if (cachedClient && cachedSig === sig) return cachedClient;

  cachedClient = createClient(info.url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedSig = sig;
  return cachedClient;
}

export async function checkSupabaseConnection(): Promise<{
  configured: boolean;
  reachable: boolean;
  keyMode: SupabaseServerKeyMode;
  projectRef: string;
  tablesReady: {
    appSettings: boolean;
    customerSupportTickets: boolean;
    profiles: boolean;
  };
  error?: string;
}> {
  const info = getSupabaseServerConfigInfo();
  if (!info.configured) {
    return {
      configured: false,
      reachable: false,
      keyMode: info.keyMode,
      projectRef: info.projectRef,
      tablesReady: {
        appSettings: false,
        customerSupportTickets: false,
        profiles: false,
      },
      error: 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_PUBLISHABLE_KEY) are not configured in server environment variables.',
    };
  }

  const client = getSupabaseServerClient();
  if (!client) {
    return {
      configured: false,
      reachable: false,
      keyMode: info.keyMode,
      projectRef: info.projectRef,
      tablesReady: {
        appSettings: false,
        customerSupportTickets: false,
        profiles: false,
      },
    };
  }

  const probe = async (table: string): Promise<{ ok: boolean; missingTable: boolean; err?: string }> => {
    try {
      const { error, status } = await client.from(table).select('*').limit(0);
      if (!error && status < 400) return { ok: true, missingTable: false };
      const msg = error?.message || `HTTP ${status}`;
      const missingTable =
        status === 404 ||
        error?.code === '42P01' ||
        error?.code === 'PGRST205' ||
        /could not find the table|does not exist/i.test(msg);
      return { ok: false, missingTable, err: msg };
    } catch (e) {
      return { ok: false, missingTable: false, err: e instanceof Error ? e.message : String(e) };
    }
  };

  const [settingsProbe, ticketsProbe, profilesProbe] = await Promise.all([
    probe('app_settings'),
    probe('customer_support_tickets'),
    probe('profiles'),
  ]);

  const reachable =
    settingsProbe.ok ||
    settingsProbe.missingTable ||
    ticketsProbe.ok ||
    ticketsProbe.missingTable ||
    profilesProbe.ok ||
    profilesProbe.missingTable;

  return {
    configured: true,
    reachable,
    keyMode: info.keyMode,
    projectRef: info.projectRef,
    tablesReady: {
      appSettings: settingsProbe.ok,
      customerSupportTickets: ticketsProbe.ok,
      profiles: profilesProbe.ok,
    },
    ...(reachable ? {} : { error: settingsProbe.err || ticketsProbe.err || 'Unable to reach Supabase project.' }),
  };
}

/**
 * Non-blocking server-side mirror for Admin settings (e.g. zenze_cart_unlock_settings).
 * Uses SUPABASE_SERVICE_ROLE_KEY when set (bypasses RLS safely on trusted admin routes).
 */
export async function mirrorAdminSettingsToSupabase(
  key: string,
  value: Record<string, unknown>
): Promise<{ synced: boolean; reason?: string }> {
  const client = getSupabaseServerClient();
  if (!client) return { synced: false, reason: 'unconfigured' };
  try {
    const { error } = await client
      .from('app_settings')
      .upsert(
        {
          key,
          value_json: value,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );
    if (error) {
      return { synced: false, reason: error.message };
    }
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Non-blocking server-side mirror for customer contact/support enquiry forms.
 */
export async function mirrorSupportEnquiryToSupabase(payload: {
  ticketNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  orderNumber: string;
  category: string;
  subject: string;
  message: string;
}): Promise<{ synced: boolean; reason?: string }> {
  const client = getSupabaseServerClient();
  if (!client) return { synced: false, reason: 'unconfigured' };
  try {
    const allowedCategories = new Set([
      'query',
      'complaint',
      'cancellation',
      'return_help',
      'refund_escalation',
    ]);
    const category = allowedCategories.has(payload.category) ? payload.category : 'query';
    const { error } = await client
      .from('customer_support_tickets')
      .upsert(
        {
          ticket_number: payload.ticketNumber,
          customer_name: payload.customerName,
          customer_email: payload.customerEmail,
          customer_phone: payload.customerPhone,
          order_number: payload.orderNumber || '',
          category,
          subject: payload.subject,
          message: payload.message,
          status: 'Open',
        },
        { onConflict: 'ticket_number' }
      );
    if (error) {
      return { synced: false, reason: error.message };
    }
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: err instanceof Error ? err.message : String(err) };
  }
}
