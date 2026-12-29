import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type SupabaseServerKeyMode = 'service_role' | 'publishable' | 'unconfigured';

export interface SupabaseServerConfigInfo {
  configured: boolean;
  url: string;
  keyMode: SupabaseServerKeyMode;
  projectRef: string;
}

export interface SupabaseServerConfigDiagnostic {
  isConfigured: boolean;
  hasUrl: boolean;
  urlValid: boolean;
  urlSource: 'SUPABASE_URL' | 'VITE_SUPABASE_URL' | 'NEXT_PUBLIC_SUPABASE_URL' | 'none';
  hasKey: boolean;
  keyValid: boolean;
  keyMode: SupabaseServerKeyMode;
  keySource:
    | 'SUPABASE_SERVICE_ROLE_KEY'
    | 'SUPABASE_PUBLISHABLE_KEY'
    | 'SUPABASE_ANON_KEY'
    | 'VITE_SUPABASE_ANON_KEY'
    | 'VITE_SUPABASE_PUBLISHABLE_KEY'
    | 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
    | 'NEXT_PUBLIC_SUPABASE_ANON_KEY'
    | 'none';
}

let cachedClient: SupabaseClient | null = null;
let cachedSig = '';

function readEnv(key: string): string {
  const raw = process.env[key];
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function extractProjectRef(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.split('.')[0] || '';
  } catch {
    return '';
  }
}

function resolveServerEnv(): {
  url: string;
  urlSource: SupabaseServerConfigDiagnostic['urlSource'];
  key: string;
  keyMode: SupabaseServerKeyMode;
  keySource: SupabaseServerConfigDiagnostic['keySource'];
} {
  const urlCandidates: Array<[SupabaseServerConfigDiagnostic['urlSource'], string]> = [
    ['SUPABASE_URL', readEnv('SUPABASE_URL')],
    ['VITE_SUPABASE_URL', readEnv('VITE_SUPABASE_URL')],
    ['NEXT_PUBLIC_SUPABASE_URL', readEnv('NEXT_PUBLIC_SUPABASE_URL')],
  ];
  const matchedUrl = urlCandidates.find(([, val]) => val.length > 0);
  const url = matchedUrl ? matchedUrl[1] : '';
  const urlSource = matchedUrl ? matchedUrl[0] : 'none';

  const serviceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (serviceRoleKey) {
    return {
      url,
      urlSource,
      key: serviceRoleKey,
      keyMode: 'service_role',
      keySource: 'SUPABASE_SERVICE_ROLE_KEY',
    };
  }

  const publicKeyCandidates: Array<[SupabaseServerConfigDiagnostic['keySource'], string]> = [
    ['SUPABASE_PUBLISHABLE_KEY', readEnv('SUPABASE_PUBLISHABLE_KEY')],
    ['SUPABASE_ANON_KEY', readEnv('SUPABASE_ANON_KEY')],
    ['VITE_SUPABASE_ANON_KEY', readEnv('VITE_SUPABASE_ANON_KEY')],
    ['VITE_SUPABASE_PUBLISHABLE_KEY', readEnv('VITE_SUPABASE_PUBLISHABLE_KEY')],
    ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', readEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')],
    ['NEXT_PUBLIC_SUPABASE_ANON_KEY', readEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY')],
  ];
  const matchedPublic = publicKeyCandidates.find(([, val]) => val.length > 0);
  return {
    url,
    urlSource,
    key: matchedPublic ? matchedPublic[1] : '',
    keyMode: matchedPublic ? 'publishable' : 'unconfigured',
    keySource: matchedPublic ? matchedPublic[0] : 'none',
  };
}

function isValidHttpsUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Safe server diagnostic reporting whether Supabase URL and key are present
 * and valid WITHOUT exposing any values.
 */
export function getSupabaseServerConfigDiagnostic(): SupabaseServerConfigDiagnostic {
  const resolved = resolveServerEnv();
  const hasUrl = resolved.url.length > 0;
  const urlValid = isValidHttpsUrl(resolved.url);
  const hasKey = resolved.key.length > 0;
  const keyValid = resolved.key.length >= 20;
  return {
    isConfigured: urlValid && keyValid,
    hasUrl,
    urlValid,
    urlSource: resolved.urlSource,
    hasKey,
    keyValid,
    keyMode: resolved.keyMode,
    keySource: resolved.keySource,
  };
}

export function getSupabaseServerConfigInfo(): SupabaseServerConfigInfo {
  const resolved = resolveServerEnv();
  const validUrl = isValidHttpsUrl(resolved.url);

  return {
    configured: validUrl && resolved.key.length >= 20,
    url: validUrl ? resolved.url : '',
    keyMode: resolved.keyMode,
    projectRef: validUrl ? extractProjectRef(resolved.url) : '',
  };
}

export function getSupabaseServerClient(): SupabaseClient | null {
  const resolved = resolveServerEnv();
  if (!isValidHttpsUrl(resolved.url) || resolved.key.length < 20) return null;
  const sig = `${resolved.url}|${resolved.keyMode}|${resolved.key.length}`;
  if (cachedClient && cachedSig === sig) return cachedClient;

  cachedClient = createClient(resolved.url, resolved.key, {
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
