import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import type { SupportTicketCategory, SupportTicketRecord, UserProfile, UserRole } from '../shared/types';
import { getSupabaseClient } from './supabase';

export const SUPABASE_NOT_CONFIGURED_MESSAGE =
  'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (public publishable key) in your environment.';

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

function formatSupabaseAuthError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Invalid email address or password.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please verify your email address before signing in. Check your inbox for the confirmation link.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'An account with this email address already exists. Please sign in instead.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  return raw.trim() || fallback;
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

export async function signInCustomerWithSupabase(email: string, password: string): Promise<{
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
  if (error || !data.user || !data.session) {
    throw new Error(formatSupabaseAuthError(error, 'Invalid email address or password.'));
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
  needsEmailVerification: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(SUPABASE_NOT_CONFIGURED_MESSAGE);
  }
  const cleanEmail = payload.email.trim().toLowerCase();
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/customer/login` : undefined;

  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password: payload.password,
    options: {
      emailRedirectTo: redirectTo,
      data: {
        name: payload.fullName.trim(),
        full_name: payload.fullName.trim(),
        phone: payload.phone.trim(),
      },
    },
  });

  if (error) {
    throw new Error(formatSupabaseAuthError(error, 'Unable to create your account.'));
  }

  if (!data.user) {
    throw new Error('Unable to create your account. Please try again.');
  }

  if (!data.session) {
    return {
      user: null,
      token: null,
      needsEmailVerification: true,
    };
  }

  const { row } = await fetchProfileRow(client, data.user.id);
  return {
    user: mapProfileToUser(row, data.user),
    token: data.session.access_token,
    needsEmailVerification: false,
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
  if (error || !data.user || !data.session) {
    throw new Error(formatSupabaseAuthError(error, 'Invalid admin email or password.'));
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
