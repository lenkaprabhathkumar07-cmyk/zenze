import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import type { SupportTicketCategory, SupportTicketRecord, UserProfile, UserRole } from '../shared/types';
import { getSupabaseConfigurationErrorMessage } from '../config/supabaseConfig';
import { getSupabaseClient } from './supabase';

export const SUPABASE_NOT_CONFIGURED_MESSAGE = getSupabaseConfigurationErrorMessage();

interface ProfileRow {
  id: string;
  email: string | null;
  name: string | null;
  phone: string | null;
  role: string | null;
  is_active: boolean | null;
  preferred_fashion_section: string | null;
  preferred_language?: string | null;
  created_at: string | null;
}

function stableNumericIdFromUuid(uuid: string): number {
  let hash = 0;
  for (let i = 0; i < uuid.length; i += 1) {
    hash = (hash * 31 + uuid.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(hash);
  return positive > 0 ? positive : 1;
}

function normalizeRole(raw: unknown): UserRole {
  if (raw === 'admin' || raw === 'staff' || raw === 'driver') {
    return raw;
  }
  return 'customer';
}

function normalizeDepartment(raw: unknown): '' | 'Mens' | 'Womens' {
  if (raw === 'Mens' || raw === 'Womens') {
    return raw;
  }
  return '';
}

function mapProfileToUser(profile: ProfileRow | null, authUser: User): UserProfile {
  const meta = (authUser.user_metadata || {}) as Record<string, unknown>;
  const name =
    String(profile?.name || '').trim() ||
    String(meta.name || meta.full_name || '').trim() ||
    String(authUser.email || '').split('@')[0] ||
    'ZENZE Member';
  const phone = String(profile?.phone || '').trim() || String(meta.phone || '').trim();
  return {
    id: stableNumericIdFromUuid(authUser.id),
    authUid: authUser.id,
    email: String(profile?.email || authUser.email || '').trim().toLowerCase(),
    name,
    phone,
    role: normalizeRole(profile?.role),
    isActive: profile?.is_active !== false,
    preferredFashionSection: normalizeDepartment(profile?.preferred_fashion_section),
    createdAt: String(profile?.created_at || authUser.created_at || new Date().toISOString()),
  };
}

function extractSupabaseErrorDetails(err: unknown): { message: string; code: string; status: number | null } {
  if (!err) return { message: '', code: '', status: null };
  if (typeof err === 'string') return { message: err.trim(), code: '', status: null };
  if (typeof err === 'object') {
    const record = err as {
      message?: unknown;
      error_description?: unknown;
      msg?: unknown;
      code?: unknown;
      status?: unknown;
    };
    const message = String(
      record.message || record.error_description || record.msg || (err instanceof Error ? err.message : '')
    ).trim();
    const code = typeof record.code === 'string' ? record.code.trim().toLowerCase() : '';
    const status = typeof record.status === 'number' ? record.status : null;
    return { message, code, status };
  }
  return { message: String(err).trim(), code: '', status: null };
}

function formatSupabaseAuthError(err: unknown, fallback: string): string {
  const { message, code } = extractSupabaseErrorDetails(err);
  const lower = message.toLowerCase();

  if (code === 'invalid_credentials' || lower.includes('invalid login credentials')) {
    return 'Invalid email address or password.';
  }
  if (code === 'email_not_confirmed' || lower.includes('email not confirmed')) {
    return 'This account cannot sign in yet because email confirmation is enabled in Supabase Auth.';
  }
  if (code === 'phone_provider_disabled' || lower.includes('phone logins are disabled') || lower.includes('unsupported phone provider')) {
    return 'Phone number sign-in is not enabled in Supabase. Please sign in with your email address.';
  }
  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    lower.includes('user already registered') ||
    lower.includes('already been registered')
  ) {
    return 'An account with this email address already exists.';
  }
  if (code === 'over_email_send_rate_limit' || lower.includes('email rate limit')) {
    return 'Request limit reached. Please wait a moment and try again.';
  }
  if (
    code === 'over_request_rate_limit' ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'signup_disabled' || lower.includes('signups not allowed')) {
    return 'New account registration is currently disabled.';
  }
  if (code === 'email_provider_disabled' || lower.includes('email logins are disabled')) {
    return 'Email sign-in is disabled in Supabase Auth settings.';
  }
  if (code === 'email_address_invalid' || lower.includes('invalid email')) {
    return message || 'Please enter a valid email address.';
  }
  if (code === 'weak_password') {
    return message || 'Please choose a stronger password.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('load failed')) {
    return 'Unable to reach the authentication service. Please try again.';
  }
  if (message && message !== '[object Object]') {
    return message;
  }
  return fallback;
}

async function fetchProfileRow(client: SupabaseClient, userId: string): Promise<{
  row: ProfileRow | null;
  error: string | null;
}> {
  const { data, error } = await client
    .from('profiles')
    .select('id, email, name, phone, role, is_active, preferred_fashion_section, preferred_language, created_at')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    return { row: null, error: error.message };
  }
  return { row: (data as ProfileRow | null) ?? null, error: null };
}

export async function signInCustomerWithSupabase(identifier: string, password: string): Promise<{
  user: UserProfile;
  token: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(SUPABASE_NOT_CONFIGURED_MESSAGE);
  }
  const cleanIdentifier = identifier.trim();
  const isEmail = cleanIdentifier.includes('@');
  const credentials = isEmail
    ? { email: cleanIdentifier.toLowerCase(), password }
    : { phone: cleanIdentifier.replace(/\s+/g, ''), password };

  const { data, error } = await client.auth.signInWithPassword(credentials);
  if (error) {
    throw new Error(formatSupabaseAuthError(error, 'Unable to sign in. Please try again.'));
  }
  if (!data.user || !data.session) {
    throw new Error('Unable to start a login session. Please try again.');
  }

  const { row } = await fetchProfileRow(client, data.user.id);
  if (row && row.is_active === false) {
    await client.auth.signOut();
    throw new Error('This account has been deactivated. Please contact support.');
  }

  return {
    user: mapProfileToUser(row, data.user),
    token: data.session.access_token,
  };
}

export async function signUpCustomerWithSupabase(payload: {
  fullName: string;
  phone: string;
  email: string;
  password: string;
}): Promise<{
  user: UserProfile | null;
  token: string | null;
  sessionCreated: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(SUPABASE_NOT_CONFIGURED_MESSAGE);
  }
  const cleanName = payload.fullName.trim();
  const cleanPhone = payload.phone.trim();
  const cleanEmail = payload.email.trim().toLowerCase();

  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password: payload.password,
    options: {
      data: {
        name: cleanName,
        full_name: cleanName,
        phone: cleanPhone,
      },
    },
  });

  if (error) {
    throw new Error(formatSupabaseAuthError(error, 'Unable to create your account.'));
  }

  if (!data.user) {
    throw new Error('Unable to create your account. Please try again.');
  }

  if (
    !data.session &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    throw new Error('An account with this email address already exists.');
  }

  if (!data.session) {
    return {
      user: null,
      token: null,
      sessionCreated: false,
    };
  }

  // Ensure full name and phone number are stored in profiles & customers immediately.
  const nowIso = new Date().toISOString();
  await Promise.allSettled([
    client.from('profiles').upsert(
      {
        id: data.user.id,
        email: cleanEmail,
        name: cleanName,
        phone: cleanPhone,
        updated_at: nowIso,
      },
      { onConflict: 'id' }
    ),
    client.from('customers').upsert(
      {
        user_id: data.user.id,
        full_name: cleanName,
        phone: cleanPhone,
        whatsapp_number: cleanPhone,
        updated_at: nowIso,
      },
      { onConflict: 'user_id' }
    ),
  ]);

  const { row } = await fetchProfileRow(client, data.user.id);
  return {
    user: mapProfileToUser(row, data.user),
    token: data.session.access_token,
    sessionCreated: true,
  };
}

export async function sendPasswordResetWithSupabase(
  email: string,
  redirectPath: '/login' | '/admin' = '/login'
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(SUPABASE_NOT_CONFIGURED_MESSAGE);
  }
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}${redirectPath}` : undefined;
  const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo,
  });
  if (error) {
    throw new Error(formatSupabaseAuthError(error, 'Unable to send password reset email.'));
  }
}

export async function updatePasswordWithSupabase(newPassword: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(SUPABASE_NOT_CONFIGURED_MESSAGE);
  }
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) {
    throw new Error(formatSupabaseAuthError(error, 'Unable to update your password.'));
  }
}

export async function signOutSupabase(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

export async function getVerifiedCustomerSession(): Promise<{
  user: UserProfile;
  token: string;
} | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.user) return null;

  const { row } = await fetchProfileRow(client, data.session.user.id);
  if (row && row.is_active === false) {
    await client.auth.signOut();
    return null;
  }

  return {
    user: mapProfileToUser(row, data.session.user),
    token: data.session.access_token,
  };
}

export async function resolveUserProfileFromSession(session: Session | null): Promise<{
  user: UserProfile;
  token: string;
} | null> {
  if (!session?.user) return null;
  const client = getSupabaseClient();
  if (!client) return null;
  const { row } = await fetchProfileRow(client, session.user.id);
  if (row && row.is_active === false) {
    await client.auth.signOut();
    return null;
  }
  return {
    user: mapProfileToUser(row, session.user),
    token: session.access_token,
  };
}

export async function signInAdminWithSupabase(email: string, password: string): Promise<{
  user: UserProfile;
  token: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(SUPABASE_NOT_CONFIGURED_MESSAGE);
  }
  const cleanEmail = email.trim().toLowerCase();
  const { data, error } = await client.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });
  if (error) {
    throw new Error(formatSupabaseAuthError(error, 'Unable to sign in. Please try again.'));
  }
  if (!data.user || !data.session) {
    throw new Error(
      'Sign-in did not return an active session. Please verify your email address and try again.'
    );
  }

  const { row, error: profileErr } = await fetchProfileRow(client, data.user.id);
  if (profileErr) {
    await client.auth.signOut();
    throw new Error('Unable to verify administrator role permissions.');
  }

  if (!row || row.role !== 'admin' || row.is_active === false) {
    await client.auth.signOut();
    throw new Error('Access denied. This account does not have administrator permissions.');
  }

  return {
    user: mapProfileToUser(row, data.user),
    token: data.session.access_token,
  };
}

export async function getVerifiedAdminSession(): Promise<{
  user: UserProfile;
  token: string;
} | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.user) return null;

  const { row, error: profileErr } = await fetchProfileRow(client, data.session.user.id);
  if (profileErr || !row || row.role !== 'admin' || row.is_active === false) {
    return null;
  }

  return {
    user: mapProfileToUser(row, data.session.user),
    token: data.session.access_token,
  };
}

export async function updateCustomerFashionPreferenceInSupabase(
  authUid: string,
  dept: '' | 'Mens' | 'Womens'
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !authUid) return;
  await client
    .from('profiles')
    .update({ preferred_fashion_section: dept })
    .eq('id', authUid);
}

export async function fetchCustomerPortalSummaryFromSupabase(authUid: string): Promise<{
  tickets: SupportTicketRecord[];
  ordersCount: number;
  activeOrderNumbers: string[];
}> {
  const client = getSupabaseClient();
  if (!client || !authUid) {
    return { tickets: [], ordersCount: 0, activeOrderNumbers: [] };
  }

  const [ticketsRes, ordersRes] = await Promise.all([
    client
      .from('customer_support_tickets')
      .select(
        'id, ticket_number, customer_name, customer_email, customer_phone, order_id, order_number, category, subject, message, status, staff_reply, escalated_to_admin, resolved_at, created_at, updated_at'
      )
      .eq('user_id', authUid)
      .order('created_at', { ascending: false }),
    client
      .from('orders')
      .select('order_number, order_status')
      .eq('user_id', authUid)
      .order('created_at', { ascending: false }),
  ]);

  const tickets: SupportTicketRecord[] = Array.isArray(ticketsRes.data)
    ? ticketsRes.data.map((t) => ({
        id: Number(t.id) || 0,
        ticketNumber: String(t.ticket_number || ''),
        userId: null,
        customerName: String(t.customer_name || ''),
        customerEmail: String(t.customer_email || ''),
        customerPhone: String(t.customer_phone || ''),
        orderId: t.order_id ? Number(t.order_id) : null,
        orderNumber: String(t.order_number || ''),
        returnRequestId: null,
        category: String(t.category || 'query') as SupportTicketCategory,
        subject: String(t.subject || ''),
        message: String(t.message || ''),
        status: String(t.status || 'Open') as SupportTicketRecord['status'],
        staffReply: String(t.staff_reply || ''),
        escalatedToAdmin: Boolean(t.escalated_to_admin),
        escalationReason: '',
        handledByStaffId: null,
        handledByName: '',
        resolvedAt: t.resolved_at ? String(t.resolved_at) : null,
        createdAt: String(t.created_at || ''),
        updatedAt: String(t.updated_at || t.created_at || ''),
      }))
    : [];

  const orders = Array.isArray(ordersRes.data) ? ordersRes.data : [];
  return {
    tickets,
    ordersCount: orders.length,
    activeOrderNumbers: orders.map((o) => String(o.order_number || '')).filter(Boolean),
  };
}

export async function createCustomerSupportTicketInSupabase(params: {
  user: UserProfile;
  orderNumber?: string;
  category: SupportTicketCategory;
  subject: string;
  message: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !params.user.authUid) {
    throw new Error(SUPABASE_NOT_CONFIGURED_MESSAGE);
  }
  const ticketNumber = `SUP-${Date.now().toString().slice(-6)}`;
  const { error } = await client.from('customer_support_tickets').insert({
    ticket_number: ticketNumber,
    user_id: params.user.authUid,
    customer_name: params.user.name,
    customer_email: params.user.email,
    customer_phone: params.user.phone,
    order_number: params.orderNumber || '',
    category: params.category,
    subject: params.subject,
    message: params.message,
    status: 'Open',
  });
  if (error) {
    throw new Error(error.message || 'Unable to submit support ticket.');
  }
}

export async function fetchAdminOverviewCountsFromSupabase(): Promise<{
  totalProducts: number;
  totalOrders: number;
  pendingOrders: number;
  returnRequests: number;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { totalProducts: 0, totalOrders: 0, pendingOrders: 0, returnRequests: 0 };
  }

  const [ordersTotalRes, ordersPendingRes, returnsRes] = await Promise.all([
    client.from('orders').select('id', { count: 'exact', head: true }),
    client
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .in('order_status', ['Order Received', 'Pending', 'Processing', 'Confirmed']),
    client.from('return_requests').select('id', { count: 'exact', head: true }),
  ]);

  return {
    totalProducts: 0,
    totalOrders: ordersTotalRes.count ?? 0,
    pendingOrders: ordersPendingRes.count ?? 0,
    returnRequests: returnsRes.count ?? 0,
  };
}
