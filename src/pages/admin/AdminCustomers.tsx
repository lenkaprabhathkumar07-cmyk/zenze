import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Clock,
  Download,
  FileImage,
  Globe,
  Heart,
  History,
  KeyRound,
  MapPin,
  MessageSquare,
  Package,
  RefreshCw,
  RotateCcw,
  Save,
  Scissors,
  Search,
  ShieldCheck,
  ShoppingCart,
  Star,
  User,
  Users,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { getApiBaseUrl, isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest, BACKEND_CONNECTED, BACKEND_DISCONNECTED_MESSAGE } from '../../lib/api';
import {
  fetchAdminCustomerDossierFromSupabase,
  fetchAdminCustomersFromSupabase,
  fetchAdminCustomerStatsFromSupabase,
  updateAdminCustomerNotesInSupabase,
} from '../../lib/supabaseAdmin';
import { sendPasswordResetWithSupabase } from '../../lib/supabaseAuth';
import { formatDate, formatINR } from '../../lib/format';
import { formatUploadFileSize as formatFileSize } from '../../shared/mediaUpload';

interface CustomerSummary {
  id: number;
  email: string;
  name: string;
  phone: string;
  whatsappNumber: string;
  defaultCity: string;
  notes: string;
  isActive: boolean;
  emailVerified: boolean;
  lastLoginAt: string | null;
  trackedLoginCount?: number | null;
  activeSessionsCount?: number;
  createdAt: string;
  updatedAt: string;
  latestIpAddress: string;
  postalCodes: string;
  primaryAddress?: string;
  ordersCount: number;
  totalSpent: number;
  totalOrderValue: number;
  addressesCount: number;
  wishlistCount: number;
  cartCount: number;
  measurementsCount: number;
  customizationsCount: number;
  customDesignsCount: number;
  tailorBookingsCount: number;
  preRequestsCount: number;
  reviewsCount: number;
  returnsCount: number;
  supportTicketsCount: number;
  attachmentsCount: number;
}

interface AttachmentRow {
  id: number | string;
  userId?: number | null;
  uploaderName?: string;
  uploaderEmail?: string;
  uploaderRole?: string;
  category: string;
  storageProvider?: string;
  storageBucket: string;
  storagePath?: string;
  url: string;
  originalName: string;
  mimeType: string;
  mediaType: string;
  fileSize: number;
  createdAt: string;
}

interface CustomerDossier {
  customer: {
    id: number;
    email: string;
    name: string;
    phone: string;
    whatsappNumber: string;
    defaultCity: string;
    notes: string;
    isActive: boolean;
    emailVerified: boolean;
    lastLoginAt: string | null;
    trackedLoginCount?: number | null;
    activeSessionsCount?: number;
    createdAt: string;
    updatedAt: string;
  };
  loginHistory?: LoginHistoryItem[];
  addresses: Array<{
    id: number;
    label: string;
    fullName: string;
    phone: string;
    line1: string;
    line2: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
    isDefault: boolean;
  }>;
  ipAddresses: Array<{
    ipAddress: string;
    source: string;
    orderNumber: string;
    recordedAt: string;
  }>;
  orders: Array<{
    id: number;
    orderNumber: string;
    orderStatus: string;
    paymentMethod: string;
    paymentStatus: string;
    totalAmount: number;
    amountPaid: number;
    remainingBalance: number;
    deliveryMode: string;
    deliveryAddress: Record<string, unknown>;
    deliveryIpAddress: string;
    customerIpAddress: string;
    deliveredAt: string | null;
    createdAt: string;
    items: Array<Record<string, unknown>>;
  }>;
  cart: Array<{
    id: number;
    productName: string;
    productCode: string;
    colorName: string;
    imageUrl: string;
    sizeCode: string;
    quantity: number;
    fabricSelected: string;
    urgentStitching: boolean;
    premiumPackaging: boolean;
    customizationNotes: string;
    updatedAt: string;
  }>;
  wishlist: Array<{
    id: number;
    productId: number;
    name: string;
    productCode: string;
    imageUrl: string;
    savedAt: string;
  }>;
  measurements: Array<{
    id: number;
    orderNumber: string;
    productName: string;
    sizeMode: string;
    standardSize: string;
    chest: string;
    waist: string;
    hips: string;
    shoulder: string;
    sleeveLength: string;
    dressLength: string;
    neckDepth: string;
    armhole: string;
    otherMeasurements: string;
    customNotes: string;
    status: string;
    createdAt: string;
  }>;
  customizations: Array<{
    id: number;
    orderNumber: string;
    productName: string;
    neckChange: string;
    sleeveChange: string;
    lengthChange: string;
    fabricPreference: string;
    specialInstructions: string;
    extraCharge: number;
    status: string;
    updatedAt: string;
  }>;
  customDesignRequests: Array<{
    id: number;
    requestNumber: string;
    dressType: string;
    fabricPreference: string;
    colorPreference: string;
    description: string;
    referenceImages: string[];
    measurements: Record<string, unknown>;
    specialInstructions: string;
    quotedPrice: number | null;
    status: string;
    createdAt: string;
  }>;
  tailorDesignBookings: Array<{
    id: number;
    bookingNumber: string;
    designTitle: string;
    tailorName: string;
    selectedSize: string;
    colorPreference: string;
    fabricPreference: string;
    measurements: Record<string, unknown>;
    deliveryAddress: Record<string, unknown>;
    specialInstructions: string;
    requiredDate: string;
    totalPrice: number;
    status: string;
    createdAt: string;
  }>;
  preRequests: Array<{
    id: number;
    requestCode: string;
    gender: string;
    requestType: string;
    dressName: string;
    message: string;
    referenceImages: string[];
    status: string;
    createdAt: string;
  }>;
  reviews: Array<{
    id: number;
    productName: string;
    orderNumber: string;
    rating: number;
    title: string;
    comment: string;
    photos: string[];
    moderationStatus: string;
    createdAt: string;
  }>;
  returns: Array<{
    id: number;
    returnNumber: string;
    orderNumber: string;
    requestType: string;
    reasonLabel: string;
    customerExplanation: string;
    customerComment: string;
    status: string;
    rejectionReason: string;
    createdAt: string;
    images: Array<{ id: number; imageUrl: string; caption: string; createdAt: string }>;
  }>;
  supportTickets: Array<{
    id: number;
    ticketNumber: string;
    orderNumber: string;
    category: string;
    subject: string;
    message: string;
    status: string;
    staffReply: string;
    createdAt: string;
  }>;
  attachments: AttachmentRow[];
}

type DossierTab =
  | 'profile'
  | 'orders'
  | 'cart_wishlist'
  | 'stitching'
  | 'reviews_returns'
  | 'support'
  | 'attachments';

interface CustomerDashboardStats {
  dataSource: 'supabase' | 'local_db';
  supabaseNotice: string | null;
  totalRegisteredCustomers: number;
  customersLoggedInAtLeastOnce: number;
  customersLoggedInToday: number;
  customersLoggedInLast7Days: number;
  customersLoggedInLast30Days: number;
  currentlyActiveSessions: number | null;
  activeSessionsNote: string;
  newAccountsToday: number;
  newAccountsThisMonth: number;
  trackingStartedAt: string | null;
  totalTrackedLoginEvents: number;
  totalTrackedFailedAttempts: number;
  computedAt: string;
}

interface LoginHistoryItem {
  id: number | string;
  userId: number | string | null;
  customerName: string;
  customerEmail: string;
  loginMethod: string;
  status: 'success' | 'failed';
  failureReason: string;
  sessionStatus: 'active' | 'revoked' | 'expired' | 'unknown';
  ipHash: string;
  userAgent: string;
  createdAt: string;
}

function formatLoginMethodLabel(method: string): string {
  switch (method) {
    case 'email_password':
      return 'Email & Password';
    case 'phone_password':
      return 'Phone & Password';
    case 'registration':
      return 'Account Registration';
    case 'supabase_auth':
      return 'Supabase Auth';
    case 'otp':
      return 'OTP Verification';
    default:
      return method || 'Other';
  }
}

export function AdminCustomers({
  token,
  onOpenSupportTickets,
}: {
  token: string;
  onOpenSupportTickets?: () => void;
}) {
  const [viewMode, setViewMode] = useState<'customers' | 'login_history' | 'attachments'>('customers');
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [stats, setStats] = useState<CustomerDashboardStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [guestTicketsCount, setGuestTicketsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [lastLoginFilter, setLastLoginFilter] = useState('all');
  const [registeredFrom, setRegisteredFrom] = useState('');
  const [registeredTo, setRegisteredTo] = useState('');
  const [exportingCsv, setExportingCsv] = useState(false);

  const [loginEvents, setLoginEvents] = useState<LoginHistoryItem[]>([]);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginSource, setLoginSource] = useState<'supabase' | 'local_db'>('local_db');
  const [loginTrackingStart, setLoginTrackingStart] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [loginSearch, setLoginSearch] = useState('');
  const [loginStatusFilter, setLoginStatusFilter] = useState('all');
  const [loginMethodFilter, setLoginMethodFilter] = useState('all');
  const [loginDateFrom, setLoginDateFrom] = useState('');
  const [loginDateTo, setLoginDateTo] = useState('');

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dossier, setDossier] = useState<CustomerDossier | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossierTab, setDossierTab] = useState<DossierTab>('profile');
  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesMessage, setNotesMessage] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const [allAttachments, setAllAttachments] = useState<AttachmentRow[]>([]);
  const [attLoading, setAttLoading] = useState(false);
  const [attSearch, setAttSearch] = useState('');
  const [attCategory, setAttCategory] = useState('all');
  const [attMediaType, setAttMediaType] = useState('all');

  const buildCustomerQueryParams = useCallback(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (filter !== 'all') params.set('filter', filter);
    if (lastLoginFilter !== 'all') params.set('lastLogin', lastLoginFilter);
    if (registeredFrom) params.set('registeredFrom', registeredFrom);
    if (registeredTo) params.set('registeredTo', registeredTo);
    return params;
  }, [search, filter, lastLoginFilter, registeredFrom, registeredTo]);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const res = isSupabaseConfigured()
        ? await fetchAdminCustomerStatsFromSupabase()
        : await apiRequest<CustomerDashboardStats>('/api/admin/customers/stats', { token });
      setStats(res);
    } catch {
      // keep existing error UI focused on primary list errors
    } finally {
      setStatsLoading(false);
    }
  }, [token]);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        const res = await fetchAdminCustomersFromSupabase({
          search: search.trim(),
          filter,
        });
        setCustomers(res.customers);
        setGuestTicketsCount(res.guestSupportTicketsCount);
        return;
      }
      const params = buildCustomerQueryParams();
      const res = await apiRequest<{
        customers: CustomerSummary[];
        guestSupportTicketsCount?: number;
      }>(`/api/admin/customers${params.toString() ? `?${params.toString()}` : ''}`, { token });
      setCustomers(Array.isArray(res.customers) ? res.customers : []);
      setGuestTicketsCount(Number(res.guestSupportTicketsCount || 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }, [token, buildCustomerQueryParams, search, filter]);

  const loadLoginHistory = useCallback(async () => {
    setLoginLoading(true);
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        setLoginEvents([]);
        setLoginSource('supabase');
        setLoginTrackingStart(null);
        setLoginNotice(
          'Detailed per-attempt login audit events are managed inside Supabase Dashboard → Authentication → Logs.'
        );
        return;
      }
      const params = new URLSearchParams();
      if (loginSearch.trim()) params.set('search', loginSearch.trim());
      if (loginStatusFilter !== 'all') params.set('status', loginStatusFilter);
      if (loginMethodFilter !== 'all') params.set('method', loginMethodFilter);
      if (loginDateFrom) params.set('dateFrom', loginDateFrom);
      if (loginDateTo) params.set('dateTo', loginDateTo);
      const res = await apiRequest<{
        dataSource: 'supabase' | 'local_db';
        supabaseNotice: string | null;
        events: LoginHistoryItem[];
        trackingStartedAt: string | null;
      }>(`/api/admin/customers/login-history${params.toString() ? `?${params.toString()}` : ''}`, { token });
      setLoginEvents(Array.isArray(res.events) ? res.events : []);
      setLoginSource(res.dataSource || 'local_db');
      setLoginTrackingStart(res.trackingStartedAt || null);
      setLoginNotice(res.supabaseNotice || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customer login history.');
    } finally {
      setLoginLoading(false);
    }
  }, [token, loginSearch, loginStatusFilter, loginMethodFilter, loginDateFrom, loginDateTo]);

  const exportCsv = useCallback(async () => {
    setExportingCsv(true);
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
        const headers = [
          'Name',
          'Email',
          'Phone',
          'City',
          'Orders',
          'Total Spent (INR)',
          'Addresses',
          'Reviews',
          'Returns',
          'Support Tickets',
          'Registered At',
        ];
        const rows = customers.map((c) =>
          [
            c.name,
            c.email,
            c.phone,
            c.defaultCity,
            c.ordersCount,
            c.totalSpent,
            c.addressesCount,
            c.reviewsCount,
            c.returnsCount,
            c.supportTicketsCount,
            c.createdAt,
          ]
            .map(escapeCsv)
            .join(',')
        );
        const csvContent = [headers.map(escapeCsv).join(','), ...rows].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `zenze-customers-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      if (!BACKEND_CONNECTED) {
        throw new Error(BACKEND_DISCONNECTED_MESSAGE);
      }
      const params = buildCustomerQueryParams();
      const baseUrl = getApiBaseUrl();
      const resp = await fetch(
        `${baseUrl}/api/admin/customers/export${params.toString() ? `?${params.toString()}` : ''}`,
        {
          method: 'GET',
          credentials: 'same-origin',
          headers: {
            'X-Requested-With': 'fetch',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );
      if (!resp.ok) {
        throw new Error(`CSV export failed (HTTP ${resp.status}).`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `zenze-customers-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export customer CSV.');
    } finally {
      setExportingCsv(false);
    }
  }, [buildCustomerQueryParams, customers, token]);

  const loadAttachments = useCallback(async () => {
    setAttLoading(true);
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        setAllAttachments([]);
        return;
      }
      const params = new URLSearchParams();
      if (attSearch.trim()) params.set('search', attSearch.trim());
      if (attCategory !== 'all') params.set('category', attCategory);
      if (attMediaType !== 'all') params.set('mediaType', attMediaType);
      const res = await apiRequest<{ attachments: AttachmentRow[] }>(
        `/api/admin/attachments${params.toString() ? `?${params.toString()}` : ''}`,
        { token }
      );
      setAllAttachments(Array.isArray(res.attachments) ? res.attachments : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load uploaded attachments.');
    } finally {
      setAttLoading(false);
    }
  }, [token, attSearch, attCategory, attMediaType]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (viewMode === 'customers') {
      const timer = setTimeout(() => {
        void loadCustomers();
      }, 150);
      return () => clearTimeout(timer);
    }
    if (viewMode === 'login_history') {
      const timer = setTimeout(() => {
        void loadLoginHistory();
      }, 150);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      void loadAttachments();
    }, 150);
    return () => clearTimeout(timer);
  }, [viewMode, loadCustomers, loadLoginHistory, loadAttachments]);

  const openCustomer = useCallback(
    async (id: number) => {
      setSelectedId(id);
      setDossierTab('profile');
      setDossierLoading(true);
      setNotesMessage(null);
      setResetFeedback(null);
      setConfirmResetOpen(false);
      setError(null);
      try {
        const res = isSupabaseConfigured()
          ? ((await fetchAdminCustomerDossierFromSupabase(id)) as unknown as CustomerDossier)
          : await apiRequest<CustomerDossier>(`/api/admin/customers/${id}`, { token });
        setDossier(res);
        setNotesDraft(res.customer.notes || '');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load customer profile.');
        setSelectedId(null);
      } finally {
        setDossierLoading(false);
      }
    },
    [token]
  );

  const handleAdminPasswordReset = async () => {
    if (!dossier) return;
    setResettingPassword(true);
    setResetFeedback(null);
    try {
      if (isSupabaseConfigured()) {
        await sendPasswordResetWithSupabase(dossier.customer.email, '/login');
        setResetFeedback({
          ok: true,
          message: `Password reset email sent to ${dossier.customer.email} via Supabase Auth.`,
        });
        setConfirmResetOpen(false);
        return;
      }
      const res = await apiRequest<{ ok: boolean; deliveryStatus: string; message: string }>(
        `/api/admin/customers/${dossier.customer.id}/reset-password`,
        { method: 'POST', token }
      );
      setResetFeedback({ ok: Boolean(res.ok), message: res.message });
      setConfirmResetOpen(false);
    } catch (err) {
      setResetFeedback({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to initiate password reset.',
      });
    } finally {
      setResettingPassword(false);
    }
  };

  const saveNotes = async () => {
    if (!dossier) return;
    setSavingNotes(true);
    setNotesMessage(null);
    try {
      if (isSupabaseConfigured()) {
        await updateAdminCustomerNotesInSupabase(dossier.customer.id, notesDraft);
      } else {
        await apiRequest(`/api/admin/customers/${dossier.customer.id}/notes`, {
          method: 'PUT',
          token,
          body: { notes: notesDraft },
        });
      }
      setNotesMessage('Internal notes saved.');
      setDossier((prev) =>
        prev ? { ...prev, customer: { ...prev.customer, notes: notesDraft } } : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save notes.');
    } finally {
      setSavingNotes(false);
    }
  };

  if (selectedId !== null) {
    return (
      <div className="space-y-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setDossier(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] text-[#141413] dark:text-[#FAF9F7] font-medium cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Customers
          </button>
          {dossier && (
            <button
              type="button"
              onClick={() => void openCustomer(dossier.customer.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] text-[#141413] dark:text-[#FAF9F7] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh Record
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3 text-red-800 dark:text-red-200">
            {error}
          </div>
        )}

        {dossierLoading || !dossier ? (
          <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-8 text-center text-[#6B6862]">
            Loading full customer record...
          </div>
        ) : (
          <>
            {/* Customer Header Summary */}
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl text-[#141413] dark:text-[#FAF9F7]">
                    {dossier.customer.name || 'Unnamed Customer'}
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                      dossier.customer.isActive
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                    }`}
                  >
                    {dossier.customer.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <p className="text-[#6B6862] dark:text-[#A39F97]">
                  ID #{dossier.customer.id} · {dossier.customer.email} · {dossier.customer.phone || 'No phone'}
                </p>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] inline-flex flex-wrap items-center gap-1.5">
                  <Clock className="w-3 h-3" /> Registered: {formatDate(dossier.customer.createdAt)}
                  {dossier.customer.lastLoginAt
                    ? ` · Last login: ${formatDate(dossier.customer.lastLoginAt)}`
                    : ' · Last login: Never recorded'}
                  {typeof dossier.customer.trackedLoginCount === 'number'
                    ? ` · Tracked logins: ${dossier.customer.trackedLoginCount}`
                    : ' · Tracked logins: Not yet recorded'}
                </p>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
                {[
                  { label: 'Orders', value: dossier.orders.length },
                  { label: 'Sessions', value: dossier.customer.activeSessionsCount ?? 0 },
                  { label: 'Cart', value: dossier.cart.reduce((s, i) => s + i.quantity, 0) },
                  { label: 'Wishlist', value: dossier.wishlist.length },
                  { label: 'Returns', value: dossier.returns.length },
                  { label: 'Tickets', value: dossier.supportTickets.length },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] px-3 py-2"
                  >
                    <p className="font-mono-tabular text-sm font-semibold text-[#141413] dark:text-[#FAF9F7]">
                      {stat.value}
                    </p>
                    <p className="text-[10px] uppercase tracking-wider text-[#6B6862]">{stat.label}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Section Tabs */}
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'profile', label: 'Profile, Addresses & IPs', icon: User },
                  { id: 'orders', label: `Orders (${dossier.orders.length})`, icon: Package },
                  {
                    id: 'cart_wishlist',
                    label: `Cart (${dossier.cart.length}) & Wishlist (${dossier.wishlist.length})`,
                    icon: ShoppingCart,
                  },
                  {
                    id: 'stitching',
                    label: `Measurements & Custom (${
                      dossier.measurements.length +
                      dossier.customizations.length +
                      dossier.customDesignRequests.length +
                      dossier.tailorDesignBookings.length +
                      dossier.preRequests.length
                    })`,
                    icon: Scissors,
                  },
                  {
                    id: 'reviews_returns',
                    label: `Reviews (${dossier.reviews.length}) & Returns (${dossier.returns.length})`,
                    icon: RotateCcw,
                  },
                  { id: 'support', label: `Support (${dossier.supportTickets.length})`, icon: MessageSquare },
                  { id: 'attachments', label: `Attachments (${dossier.attachments.length})`, icon: FileImage },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = dossierTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDossierTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#141413] text-[#FAF9F7] border-[#141413] dark:bg-[#D4B475] dark:text-[#0B0B0D] dark:border-[#D4B475] font-medium'
                        : 'bg-[#FFFFFF] dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] text-[#141413] dark:text-[#FAF9F7] hover:border-[#8C1D2F]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            {dossierTab === 'profile' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-4">
                  <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7] flex items-center gap-1.5">
                    <User className="w-4 h-4 text-[#8C1D2F] dark:text-[#D4B475]" /> Registration &amp; Contact Profile
                  </h3>
                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-[#6B6862]">Full Name</dt>
                      <dd className="font-medium text-[#141413] dark:text-[#FAF9F7]">{dossier.customer.name || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6B6862]">Email</dt>
                      <dd className="font-medium break-all text-[#141413] dark:text-[#FAF9F7]">{dossier.customer.email}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6B6862]">Phone</dt>
                      <dd className="font-mono-tabular font-medium text-[#141413] dark:text-[#FAF9F7]">{dossier.customer.phone || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6B6862]">WhatsApp</dt>
                      <dd className="font-mono-tabular font-medium text-[#141413] dark:text-[#FAF9F7]">
                        {dossier.customer.whatsappNumber || dossier.customer.phone || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#6B6862]">Registered At</dt>
                      <dd className="font-medium text-[#141413] dark:text-[#FAF9F7]">{formatDate(dossier.customer.createdAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6B6862]">Last Updated</dt>
                      <dd className="font-medium text-[#141413] dark:text-[#FAF9F7]">{formatDate(dossier.customer.updatedAt)}</dd>
                    </div>
                  </dl>
                  <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B6862]">
                      Admin Internal Notes
                    </label>
                    <textarea
                      rows={3}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Add internal customer notes (visible only to authorized Admin users)..."
                      className="w-full rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] px-3 py-2 text-[#141413] dark:text-[#FAF9F7]"
                    />
                    <div className="flex items-center justify-between gap-2">
                      {notesMessage ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">{notesMessage}</span>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        disabled={savingNotes}
                        onClick={() => void saveNotes()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141413] text-[#FAF9F7] dark:bg-[#D4B475] dark:text-[#0B0B0D] font-medium cursor-pointer disabled:opacity-60"
                      >
                        <Save className="w-3.5 h-3.5" /> {savingNotes ? 'Saving...' : 'Save Notes'}
                      </button>
                    </div>
                  </div>

                  {/* Password Security & Reset Workflow (Never shows passwords or hashes) */}
                  <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B6862]">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> Password Security
                    </div>
                    <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      Customer passwords and hashes are never stored in plaintext or accessible from the admin panel. Initiate a secure, single-use reset link instead.
                    </p>
                    {resetFeedback && (
                      <div
                        className={`rounded-lg border p-2.5 text-[11px] ${
                          resetFeedback.ok
                            ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                            : 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-800 dark:text-red-200'
                        }`}
                      >
                        {resetFeedback.message}
                      </div>
                    )}
                    {!confirmResetOpen ? (
                      <button
                        type="button"
                        onClick={() => setConfirmResetOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] hover:border-[#8C1D2F] text-[#141413] dark:text-[#FAF9F7] font-medium cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#8C1D2F] dark:text-[#D4B475]" /> Initiate Password Reset
                      </button>
                    ) : (
                      <div className="rounded-lg border border-[#D4B475]/50 bg-[#FAF7F0] dark:bg-[#1C1A15] p-3 space-y-2">
                        <p className="text-[11px] text-[#141413] dark:text-[#FAF9F7]">
                          Send a single-use password reset link to <span className="font-semibold break-all">{dossier.customer.email}</span>?
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={resettingPassword}
                            onClick={() => void handleAdminPasswordReset()}
                            className="px-3 py-1.5 rounded-lg bg-[#8C1D2F] text-white font-medium cursor-pointer disabled:opacity-60"
                          >
                            {resettingPassword ? 'Sending...' : 'Confirm & Send Reset'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmResetOpen(false)}
                            className="px-3 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-4">
                  {/* Delivery Addresses */}
                  <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                    <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7] flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#8C1D2F] dark:text-[#D4B475]" /> Saved Delivery Addresses &amp; PIN Codes ({dossier.addresses.length})
                    </h3>
                    {dossier.addresses.length === 0 ? (
                      <p className="text-[#6B6862]">No saved addresses yet.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {dossier.addresses.map((addr) => (
                          <div
                            key={addr.id}
                            className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-3 space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#141413] dark:text-[#FAF9F7]">
                                {addr.label} · {addr.fullName}
                              </span>
                              {addr.isDefault && (
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#D4B475]">
                                  Default
                                </span>
                              )}
                            </div>
                            <p className="text-[#57544F] dark:text-[#C9C3B8]">
                              {addr.line1}
                              {addr.line2 ? `, ${addr.line2}` : ''}
                            </p>
                            <p className="text-[#57544F] dark:text-[#C9C3B8]">
                              {addr.city}, {addr.state} — <span className="font-mono-tabular font-semibold">{addr.postalCode}</span>
                            </p>
                            <p className="font-mono-tabular text-[#6B6862]">{addr.phone}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Submitted / Captured IP Addresses */}
                  <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                    <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7] flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-[#8C1D2F] dark:text-[#D4B475]" /> IP Addresses ({dossier.ipAddresses.length})
                    </h3>
                    {dossier.ipAddresses.length === 0 ? (
                      <p className="text-[#6B6862]">No IP addresses recorded yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {dossier.ipAddresses.map((ip, idx) => (
                          <div
                            key={`${ip.ipAddress}-${ip.orderNumber}-${idx}`}
                            className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-3 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div>
                              <p className="font-mono-tabular font-semibold text-[#141413] dark:text-[#FAF9F7]">
                                {ip.ipAddress}
                              </p>
                              <p className="text-[11px] text-[#6B6862]">
                                {ip.source} · Order #{ip.orderNumber}
                              </p>
                            </div>
                            <span className="text-[11px] text-[#6B6862]">{formatDate(ip.recordedAt)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Customer Login Activity */}
                  <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                    <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7] flex items-center gap-1.5">
                      <History className="w-4 h-4 text-[#8C1D2F] dark:text-[#D4B475]" /> Login Activity ({dossier.loginHistory?.length || 0})
                    </h3>
                    {!dossier.loginHistory || dossier.loginHistory.length === 0 ? (
                      <p className="text-[#6B6862]">
                        No tracked login events recorded yet for this account. Historical logins before tracking began are not fabricated.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                        {dossier.loginHistory.map((ev) => (
                          <div
                            key={ev.id}
                            className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-2.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    ev.status === 'success'
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                      : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                                  }`}
                                >
                                  {ev.status === 'success' ? 'Success' : 'Failed'}
                                </span>
                                <span className="font-medium text-[#141413] dark:text-[#FAF9F7]">
                                  {formatLoginMethodLabel(ev.loginMethod)}
                                </span>
                                {ev.sessionStatus !== 'unknown' && (
                                  <span className="text-[10px] text-[#6B6862] capitalize">
                                    · Session: {ev.sessionStatus}
                                  </span>
                                )}
                              </div>
                              {ev.failureReason && (
                                <p className="text-[10px] text-[#6B6862]">Reason: {ev.failureReason.replace(/_/g, ' ')}</p>
                              )}
                            </div>
                            <span className="text-[11px] text-[#6B6862] whitespace-nowrap">{formatDate(ev.createdAt)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {dossierTab === 'orders' && (
              <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7]">Order History</h3>
                {dossier.orders.length === 0 ? (
                  <p className="text-[#6B6862]">No orders placed yet.</p>
                ) : (
                  <div className="space-y-3">
                    {dossier.orders.map((ord) => (
                      <div
                        key={ord.id}
                        className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-[#141413] dark:text-[#FAF9F7]">
                            Order #{ord.orderNumber} · {ord.orderStatus}
                          </div>
                          <div className="font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#D4B475]">
                            {formatINR(ord.totalAmount)} ({ord.paymentMethod} / {ord.paymentStatus})
                          </div>
                        </div>
                        <p className="text-[11px] text-[#6B6862]">
                          Placed: {formatDate(ord.createdAt)}
                          {ord.deliveredAt ? ` · Delivered: ${formatDate(ord.deliveredAt)}` : ''}
                        </p>
                        <p className="text-[#57544F] dark:text-[#C9C3B8]">
                          Delivery: {String(ord.deliveryAddress.line1 || '')}, {String(ord.deliveryAddress.city || '')}{' '}
                          {String(ord.deliveryAddress.postalCode || '')}
                        </p>
                        <ul className="space-y-1 pt-1 border-t border-[#E8E4DC] dark:border-[#27272C]">
                          {ord.items.map((item, i) => (
                            <li key={i} className="flex justify-between gap-2">
                              <span>
                                {String(item.product_name || 'Item')} · {String(item.color_name || '')} · Size{' '}
                                {String(item.size_code || '')} × {Number(item.quantity || 1)}
                              </span>
                              <span className="font-mono-tabular">{formatINR(Number(item.line_total || 0))}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {dossierTab === 'cart_wishlist' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                  <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7] flex items-center gap-1.5">
                    <ShoppingCart className="w-4 h-4 text-[#8C1D2F] dark:text-[#D4B475]" /> Saved Cart ({dossier.cart.length})
                  </h3>
                  {dossier.cart.length === 0 ? (
                    <p className="text-[#6B6862]">Customer cart is currently empty.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {dossier.cart.map((ci) => (
                        <div
                          key={ci.id}
                          className="flex gap-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-3"
                        >
                          <SmartImage src={ci.imageUrl} alt={ci.productName} className="w-12 h-14 rounded object-cover shrink-0" />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="font-semibold text-[#141413] dark:text-[#FAF9F7] truncate">{ci.productName}</p>
                            <p className="text-[#6B6862]">
                              {ci.colorName} · Size {ci.sizeCode} · Qty {ci.quantity}
                            </p>
                            {ci.customizationNotes && <p className="text-[#57544F] dark:text-[#C9C3B8]">Notes: {ci.customizationNotes}</p>}
                            <p className="text-[10px] text-[#6B6862]">Updated: {formatDate(ci.updatedAt)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                  <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7] flex items-center gap-1.5">
                    <Heart className="w-4 h-4 text-[#8C1D2F] dark:text-[#D4B475]" /> Saved Wishlist ({dossier.wishlist.length})
                  </h3>
                  {dossier.wishlist.length === 0 ? (
                    <p className="text-[#6B6862]">Customer wishlist is empty.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {dossier.wishlist.map((w) => (
                        <div
                          key={w.id}
                          className="flex gap-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-3"
                        >
                          <SmartImage src={w.imageUrl} alt={w.name} className="w-12 h-14 rounded object-cover shrink-0" />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="font-semibold text-[#141413] dark:text-[#FAF9F7] truncate">{w.name}</p>
                            <p className="font-mono-tabular text-[#6B6862]">{w.productCode}</p>
                            <p className="text-[10px] text-[#6B6862]">Saved: {formatDate(w.savedAt)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {dossierTab === 'stitching' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                  <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7]">
                    Order Measurements ({dossier.measurements.length})
                  </h3>
                  {dossier.measurements.length === 0 ? (
                    <p className="text-[#6B6862]">No order measurements submitted.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {dossier.measurements.map((m) => (
                        <div key={m.id} className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-3 space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold">
                              Order #{m.orderNumber} · {m.productName} ({m.sizeMode})
                            </span>
                            <span className="text-[11px] text-[#6B6862]">{formatDate(m.createdAt)}</span>
                          </div>
                          <p className="text-[#57544F] dark:text-[#C9C3B8]">
                            Chest: {m.chest || '—'} · Waist: {m.waist || '—'} · Hips: {m.hips || '—'} · Shoulder:{' '}
                            {m.shoulder || '—'} · Sleeve: {m.sleeveLength || '—'} · Length: {m.dressLength || '—'} · Neck:{' '}
                            {m.neckDepth || '—'} · Armhole: {m.armhole || '—'}
                          </p>
                          {(m.otherMeasurements || m.customNotes) && (
                            <p className="text-[#6B6862]">
                              Notes: {[m.otherMeasurements, m.customNotes].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                  <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7]">
                    Order Customizations ({dossier.customizations.length}) &amp; Custom Design Requests ({dossier.customDesignRequests.length})
                  </h3>
                  {dossier.customizations.length === 0 && dossier.customDesignRequests.length === 0 ? (
                    <p className="text-[#6B6862]">No customization or custom design requests.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {dossier.customizations.map((cr) => (
                        <div key={`cr-${cr.id}`} className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-3 space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold">Order #{cr.orderNumber} · {cr.productName} ({cr.status})</span>
                            <span className="text-[11px] text-[#6B6862]">{formatDate(cr.updatedAt)}</span>
                          </div>
                          <p className="text-[#57544F] dark:text-[#C9C3B8]">
                            Neck: {cr.neckChange || '—'} · Sleeve: {cr.sleeveChange || '—'} · Length: {cr.lengthChange || '—'} · Fabric: {cr.fabricPreference || '—'}
                          </p>
                          {cr.specialInstructions && <p className="text-[#6B6862]">{cr.specialInstructions}</p>}
                        </div>
                      ))}
                      {dossier.customDesignRequests.map((cd) => (
                        <div key={`cd-${cd.id}`} className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-3 space-y-2">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold">#{cd.requestNumber} · {cd.dressType} ({cd.status})</span>
                            <span className="text-[11px] text-[#6B6862]">{formatDate(cd.createdAt)}</span>
                          </div>
                          <p className="text-[#57544F] dark:text-[#C9C3B8]">
                            Fabric: {cd.fabricPreference || '—'} · Colour: {cd.colorPreference || '—'} · {cd.description}
                          </p>
                          {cd.referenceImages.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {cd.referenceImages.map((url, idx) => (
                                <a key={idx} href={url} target="_blank" rel="noreferrer">
                                  <SmartImage src={url} alt={`Ref ${idx + 1}`} className="w-16 h-16 rounded object-cover border border-[#E8E4DC] dark:border-[#27272C]" />
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                  <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7]">
                    Stitching Bookings ({dossier.tailorDesignBookings.length}) &amp; Get My Dress Requests ({dossier.preRequests.length})
                  </h3>
                  {dossier.tailorDesignBookings.length === 0 && dossier.preRequests.length === 0 ? (
                    <p className="text-[#6B6862]">No stitching bookings or pre-requests.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {dossier.tailorDesignBookings.map((tb) => (
                        <div key={`tb-${tb.id}`} className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-3 space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold">#{tb.bookingNumber} · {tb.designTitle} ({tb.status})</span>
                            <span className="text-[11px] text-[#6B6862]">{formatDate(tb.createdAt)}</span>
                          </div>
                          <p className="text-[#57544F] dark:text-[#C9C3B8]">
                            Size: {tb.selectedSize || '—'} · Fabric: {tb.fabricPreference || '—'} · Colour: {tb.colorPreference || '—'} · Total: {formatINR(tb.totalPrice)}
                          </p>
                          {tb.specialInstructions && <p className="text-[#6B6862]">{tb.specialInstructions}</p>}
                        </div>
                      ))}
                      {dossier.preRequests.map((pr) => (
                        <div key={`pr-${pr.id}`} className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-3 space-y-2">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold">#{pr.requestCode} · {pr.dressName} ({pr.status})</span>
                            <span className="text-[11px] text-[#6B6862]">{formatDate(pr.createdAt)}</span>
                          </div>
                          {pr.message && <p className="text-[#57544F] dark:text-[#C9C3B8]">{pr.message}</p>}
                          {pr.referenceImages.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {pr.referenceImages.map((url, idx) => (
                                <a key={idx} href={url} target="_blank" rel="noreferrer">
                                  <SmartImage src={url} alt={`Pre-request ${idx + 1}`} className="w-16 h-16 rounded object-cover border border-[#E8E4DC] dark:border-[#27272C]" />
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {dossierTab === 'reviews_returns' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                  <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7] flex items-center gap-1.5">
                    <Star className="w-4 h-4 text-[#8C1D2F] dark:text-[#D4B475]" /> Reviews &amp; Ratings ({dossier.reviews.length})
                  </h3>
                  {dossier.reviews.length === 0 ? (
                    <p className="text-[#6B6862]">No reviews submitted.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {dossier.reviews.map((rev) => (
                        <div key={rev.id} className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-3 space-y-1.5">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold">{rev.productName} · {rev.rating}/5 ★</span>
                            <span className="text-[11px] text-[#6B6862]">{formatDate(rev.createdAt)}</span>
                          </div>
                          {rev.title && <p className="font-medium">{rev.title}</p>}
                          <p className="text-[#57544F] dark:text-[#C9C3B8]">{rev.comment}</p>
                          {rev.photos.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {rev.photos.map((url, idx) => (
                                <a key={idx} href={url} target="_blank" rel="noreferrer">
                                  <SmartImage src={url} alt={`Review ${idx + 1}`} className="w-14 h-14 rounded object-cover" />
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                  <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7] flex items-center gap-1.5">
                    <RotateCcw className="w-4 h-4 text-[#8C1D2F] dark:text-[#D4B475]" /> Return Requests ({dossier.returns.length})
                  </h3>
                  {dossier.returns.length === 0 ? (
                    <p className="text-[#6B6862]">No return requests submitted.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {dossier.returns.map((rr) => (
                        <div key={rr.id} className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-3 space-y-1.5">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold">
                              #{rr.returnNumber} · Order #{rr.orderNumber} ({rr.status})
                            </span>
                            <span className="text-[11px] text-[#6B6862]">{formatDate(rr.createdAt)}</span>
                          </div>
                          <p className="font-medium text-[#8C1D2F] dark:text-[#D4B475]">{rr.reasonLabel}</p>
                          <p className="text-[#57544F] dark:text-[#C9C3B8]">{rr.customerExplanation || rr.customerComment}</p>
                          {rr.images.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {rr.images.map((img) => (
                                <a key={img.id} href={img.imageUrl} target="_blank" rel="noreferrer">
                                  <SmartImage src={img.imageUrl} alt={img.caption || 'Return evidence'} className="w-14 h-14 rounded object-cover" />
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {dossierTab === 'support' && (
              <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7]">
                  Support Messages &amp; Enquiries ({dossier.supportTickets.length})
                </h3>
                {dossier.supportTickets.length === 0 ? (
                  <p className="text-[#6B6862]">No support tickets or enquiries recorded for this customer.</p>
                ) : (
                  <div className="space-y-3">
                    {dossier.supportTickets.map((t) => (
                      <div key={t.id} className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] p-4 space-y-1.5">
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="font-semibold">
                            #{t.ticketNumber} · {t.subject} ({t.status})
                          </span>
                          <span className="text-[11px] text-[#6B6862]">{formatDate(t.createdAt)}</span>
                        </div>
                        <p className="text-[11px] uppercase tracking-wider text-[#6B6862]">
                          Category: {t.category}
                          {t.orderNumber ? ` · Order #${t.orderNumber}` : ''}
                        </p>
                        <p className="text-[#141413] dark:text-[#FAF9F7] whitespace-pre-wrap">{t.message}</p>
                        {t.staffReply && (
                          <div className="mt-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#C9C3B8]">
                            <span className="font-semibold">Staff Reply:</span> {t.staffReply}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {dossierTab === 'attachments' && (
              <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-3">
                <h3 className="font-semibold text-sm text-[#141413] dark:text-[#FAF9F7]">
                  Uploaded Photos, Videos &amp; Attachments ({dossier.attachments.length})
                </h3>
                {dossier.attachments.length === 0 ? (
                  <p className="text-[#6B6862]">No uploaded attachments found for this customer.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {dossier.attachments.map((att) => (
                      <a
                        key={att.id}
                        href={att.url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] overflow-hidden hover:border-[#8C1D2F] transition-colors flex flex-col"
                      >
                        <div className="aspect-square bg-[#EDE7DC]/40 dark:bg-[#111114]">
                          <SmartImage src={att.url} alt={att.originalName || att.category} className="w-full h-full object-cover" />
                        </div>
                        <div className="p-2.5 space-y-0.5 text-[11px]">
                          <p className="font-semibold text-[#141413] dark:text-[#FAF9F7] truncate">
                            {att.originalName || att.category}
                          </p>
                          <p className="text-[#6B6862] truncate">
                            {att.category} · {att.fileSize > 0 ? formatFileSize(att.fileSize) : att.mediaType}
                          </p>
                          <p className="text-[10px] text-[#6B6862]">{formatDate(att.createdAt)}</p>
                        </div>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl text-[#141413] dark:text-[#FAF9F7]">
              Customer Management &amp; Login Analytics
            </h1>
            {stats && (
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider ${
                  stats.dataSource === 'supabase'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'bg-[#FAF7F0] text-[#8C1D2F] border border-[#D4B475]/50 dark:bg-[#1C1A15] dark:text-[#D4B475]'
                }`}
              >
                {stats.dataSource === 'supabase' ? 'Supabase Live' : 'Local Database'}
              </span>
            )}
          </div>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Live customer statistics, account profiles, login activity, order history, and uploaded attachments. Passwords and tokens are never exposed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setViewMode('customers')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border cursor-pointer ${
              viewMode === 'customers'
                ? 'bg-[#141413] text-[#FAF9F7] border-[#141413] dark:bg-[#D4B475] dark:text-[#0B0B0D] font-medium'
                : 'bg-[#FFFFFF] dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] text-[#141413] dark:text-[#FAF9F7]'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Customers
          </button>
          <button
            type="button"
            onClick={() => setViewMode('login_history')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border cursor-pointer ${
              viewMode === 'login_history'
                ? 'bg-[#141413] text-[#FAF9F7] border-[#141413] dark:bg-[#D4B475] dark:text-[#0B0B0D] font-medium'
                : 'bg-[#FFFFFF] dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] text-[#141413] dark:text-[#FAF9F7]'
            }`}
          >
            <History className="w-3.5 h-3.5" /> Login History
          </button>
          <button
            type="button"
            onClick={() => setViewMode('attachments')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border cursor-pointer ${
              viewMode === 'attachments'
                ? 'bg-[#141413] text-[#FAF9F7] border-[#141413] dark:bg-[#D4B475] dark:text-[#0B0B0D] font-medium'
                : 'bg-[#FFFFFF] dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] text-[#141413] dark:text-[#FAF9F7]'
            }`}
          >
            <FileImage className="w-3.5 h-3.5" /> All Uploads
          </button>
        </div>
      </div>

      {/* Live Customer Dashboard Statistics */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Total Registered', value: stats ? stats.totalRegisteredCustomers : '—', sub: 'Customer accounts' },
            { label: 'Logged In (Ever)', value: stats ? stats.customersLoggedInAtLeastOnce : '—', sub: 'At least once' },
            { label: 'Logged In Today', value: stats ? stats.customersLoggedInToday : '—', sub: 'UTC day' },
            { label: 'Last 7 Days', value: stats ? stats.customersLoggedInLast7Days : '—', sub: 'Unique logins' },
            { label: 'Last 30 Days', value: stats ? stats.customersLoggedInLast30Days : '—', sub: 'Unique logins' },
            {
              label: 'Active Sessions',
              value: stats ? (stats.currentlyActiveSessions !== null ? stats.currentlyActiveSessions : 'N/A') : '—',
              sub: stats?.currentlyActiveSessions === null ? 'Not exposed by provider' : 'Unexpired & active',
            },
            { label: 'New Today', value: stats ? stats.newAccountsToday : '—', sub: 'Accounts created' },
            { label: 'New This Month', value: stats ? stats.newAccountsThisMonth : '—', sub: 'Accounts created' },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 space-y-1"
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                {card.label}
              </p>
              <p className="font-mono-tabular text-2xl font-semibold text-[#141413] dark:text-[#FAF9F7]">
                {statsLoading && !stats ? '…' : card.value}
              </p>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">{card.sub}</p>
            </div>
          ))}
        </div>
        {stats?.supabaseNotice && (
          <div className="rounded-lg border border-[#D4B475]/40 bg-[#FAF7F0] dark:bg-[#1C1A15] px-3.5 py-2 text-[11px] text-[#57544F] dark:text-[#D4B475] flex flex-wrap items-center justify-between gap-2">
            <span>{stats.supabaseNotice}</span>
            {stats.trackingStartedAt ? (
              <span className="text-[#6B6862] dark:text-[#A39F97]">
                Login events tracked from {formatDate(stats.trackingStartedAt)}
              </span>
            ) : (
              <span className="text-[#6B6862] dark:text-[#A39F97]">
                Future logins are recorded automatically; historical counts are not fabricated.
              </span>
            )}
          </div>
        )}
      </div>

      {guestTicketsCount > 0 && onOpenSupportTickets && viewMode === 'customers' && (
        <div className="rounded-xl border border-[#D4B475]/40 bg-[#FAF7F0] dark:bg-[#1C1A15] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[#141413] dark:text-[#FAF9F7]">
            <span className="font-semibold">{guestTicketsCount}</span> guest enquiry message{guestTicketsCount === 1 ? '' : 's'} submitted without signing in.
          </span>
          <button
            type="button"
            onClick={onOpenSupportTickets}
            className="text-[#8C1D2F] dark:text-[#D4B475] font-semibold underline cursor-pointer"
          >
            Open Support Tickets →
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3 text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {viewMode === 'customers' ? (
        <>
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, email, phone, PIN code, city, IP, or account ID..."
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
                />
              </div>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="min-h-[40px] px-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
              >
                <option value="all">All Customers</option>
                <option value="with_orders">With Orders</option>
                <option value="with_cart">With Cart Items</option>
                <option value="with_wishlist">With Wishlist</option>
                <option value="with_measurements">With Measurements / Custom</option>
                <option value="with_returns">With Return Requests</option>
                <option value="with_tickets">With Support Tickets</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
              <button
                type="button"
                disabled={exportingCsv}
                onClick={() => void exportCsv()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-lg bg-[#141413] text-[#FAF9F7] dark:bg-[#D4B475] dark:text-[#0B0B0D] font-medium cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" /> {exportingCsv ? 'Exporting...' : 'Export CSV'}
              </button>
              <button
                type="button"
                onClick={() => {
                  void loadStats();
                  void loadCustomers();
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={lastLoginFilter}
                onChange={(e) => setLastLoginFilter(e.target.value)}
                aria-label="Filter by last login"
                className="min-h-[36px] px-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
              >
                <option value="all">Last Login: Any</option>
                <option value="today">Logged in Today</option>
                <option value="7d">Logged in Last 7 Days</option>
                <option value="30d">Logged in Last 30 Days</option>
                <option value="logged_in">Has Logged In</option>
                <option value="never">Never Logged In</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#6B6862]">
                <span>Registered from</span>
                <input
                  type="date"
                  value={registeredFrom}
                  onChange={(e) => setRegisteredFrom(e.target.value)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#6B6862]">
                <span>to</span>
                <input
                  type="date"
                  value={registeredTo}
                  onChange={(e) => setRegisteredTo(e.target.value)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
                />
              </label>
              {(search || filter !== 'all' || lastLoginFilter !== 'all' || registeredFrom || registeredTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setFilter('all');
                    setLastLoginFilter('all');
                    setRegisteredFrom('');
                    setRegisteredTo('');
                  }}
                  className="text-[11px] text-[#8C1D2F] dark:text-[#D4B475] font-medium underline cursor-pointer px-1"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
            {loading ? (
              <div className="p-8 text-center text-[#6B6862]">Loading customer records...</div>
            ) : customers.length === 0 ? (
              <div className="p-8 text-center text-[#6B6862]">No matching customer records found.</div>
            ) : (
              <table className="w-full text-left border-collapse min-w-[1040px]">
                <thead>
                  <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] text-[11px] uppercase tracking-wider text-[#6B6862]">
                    <th className="py-3 px-4 font-semibold">Customer &amp; ID</th>
                    <th className="py-3 px-4 font-semibold">Phone &amp; Address</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Created</th>
                    <th className="py-3 px-4 font-semibold">Last Login</th>
                    <th className="py-3 px-4 font-semibold">Logins</th>
                    <th className="py-3 px-4 font-semibold">Orders &amp; Spent</th>
                    <th className="py-3 px-4 font-semibold text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                  {customers.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => void openCustomer(c.id)}
                      className="hover:bg-[#FAF9F7] dark:hover:bg-[#1C1C22] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#141413] dark:text-[#FAF9F7]">
                          {c.name || 'Unnamed'} <span className="font-mono-tabular font-normal text-[#6B6862]">#{c.id}</span>
                        </p>
                        <p className="text-[#6B6862] break-all">{c.email}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-mono-tabular text-[#141413] dark:text-[#FAF9F7]">{c.phone || '—'}</p>
                        <p className="text-[11px] text-[#6B6862] truncate max-w-[210px]" title={c.primaryAddress || ''}>
                          {c.primaryAddress || (c.postalCodes ? `PIN: ${c.postalCodes}` : c.defaultCity || 'No address saved')}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                            c.isActive
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                          }`}
                        >
                          {c.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-[#6B6862] whitespace-nowrap">
                        {formatDate(c.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-[#6B6862] whitespace-nowrap">
                        {c.lastLoginAt ? formatDate(c.lastLoginAt) : 'Never'}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[11px] text-[#57544F] dark:text-[#C9C3B8] whitespace-nowrap">
                        {typeof c.trackedLoginCount === 'number' ? c.trackedLoginCount : 'Not tracked'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-[#141413] dark:text-[#FAF9F7] font-mono-tabular">
                          {c.ordersCount} · {formatINR(c.totalSpent)}
                        </p>
                        <p className="text-[10px] text-[#6B6862]">
                          Value {formatINR(c.totalOrderValue)}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span className="text-[#8C1D2F] dark:text-[#D4B475] font-semibold">View →</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            CSV exports include permitted customer profile fields only — passwords, password hashes, and session tokens are never included or accessible.
          </p>
        </>
      ) : viewMode === 'login_history' ? (
        <>
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={loginSearch}
                  onChange={(e) => setLoginSearch(e.target.value)}
                  placeholder="Search login history by customer name, email, method, or device..."
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
                />
              </div>
              <select
                value={loginStatusFilter}
                onChange={(e) => setLoginStatusFilter(e.target.value)}
                className="min-h-[40px] px-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
              >
                <option value="all">All Results</option>
                <option value="success">Successful Only</option>
                <option value="failed">Failed Attempts</option>
              </select>
              <select
                value={loginMethodFilter}
                onChange={(e) => setLoginMethodFilter(e.target.value)}
                className="min-h-[40px] px-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
              >
                <option value="all">All Methods</option>
                <option value="email_password">Email &amp; Password</option>
                <option value="phone_password">Phone &amp; Password</option>
                <option value="registration">Registration</option>
                <option value="supabase_auth">Supabase Auth</option>
                <option value="otp">OTP</option>
              </select>
              <button
                type="button"
                onClick={() => void loadLoginHistory()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B6862]">
              <label className="inline-flex items-center gap-1.5">
                <span>From</span>
                <input
                  type="date"
                  value={loginDateFrom}
                  onChange={(e) => setLoginDateFrom(e.target.value)}
                  className="min-h-[34px] px-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
                />
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span>to</span>
                <input
                  type="date"
                  value={loginDateTo}
                  onChange={(e) => setLoginDateTo(e.target.value)}
                  className="min-h-[34px] px-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
                />
              </label>
              <span className="inline-flex items-center gap-1">
                <Activity className="w-3.5 h-3.5" />
                Source: {loginSource === 'supabase' ? 'Supabase' : 'Local Database'}
                {loginTrackingStart ? ` · Recorded since ${formatDate(loginTrackingStart)}` : ' · Recording new events forward only'}
              </span>
            </div>
          </div>

          {loginNotice && (
            <div className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] px-3.5 py-2 text-[11px] text-[#6B6862]">
              {loginNotice}
            </div>
          )}

          <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
            {loginLoading ? (
              <div className="p-8 text-center text-[#6B6862]">Loading login activity...</div>
            ) : loginEvents.length === 0 ? (
              <div className="p-8 text-center text-[#6B6862] space-y-1">
                <p>No tracked login events match the current filter.</p>
                <p className="text-[11px]">Future customer logins, registrations, and failed attempts are recorded here automatically. Historical logins before tracking began are not fabricated.</p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead>
                  <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] text-[11px] uppercase tracking-wider text-[#6B6862]">
                    <th className="py-3 px-4 font-semibold">Date &amp; Time</th>
                    <th className="py-3 px-4 font-semibold">Customer</th>
                    <th className="py-3 px-4 font-semibold">Method</th>
                    <th className="py-3 px-4 font-semibold">Result</th>
                    <th className="py-3 px-4 font-semibold">Session</th>
                    <th className="py-3 px-4 font-semibold">Client</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                  {loginEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-[#FAF9F7] dark:hover:bg-[#1C1C22]">
                      <td className="py-3 px-4 text-[11px] text-[#6B6862] whitespace-nowrap">
                        {formatDate(ev.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#141413] dark:text-[#FAF9F7]">
                          {ev.customerName || '—'}
                        </p>
                        <p className="text-[11px] text-[#6B6862] break-all">{ev.customerEmail || '—'}</p>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-[#141413] dark:text-[#FAF9F7] whitespace-nowrap">
                        {formatLoginMethodLabel(ev.loginMethod)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                            ev.status === 'success'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                          }`}
                        >
                          {ev.status === 'success' ? 'Success' : 'Failed'}
                        </span>
                        {ev.failureReason && (
                          <p className="text-[10px] text-[#6B6862] mt-0.5">
                            {ev.failureReason.replace(/_/g, ' ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-[#6B6862] capitalize whitespace-nowrap">
                        {ev.sessionStatus === 'unknown' ? '—' : ev.sessionStatus}
                      </td>
                      <td className="py-3 px-4 text-[10px] text-[#6B6862] max-w-[200px] truncate" title={ev.userAgent || ''}>
                        {ev.ipHash ? `IP #${ev.ipHash}` : '—'}
                        {ev.userAgent ? ` · ${ev.userAgent}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={attSearch}
                onChange={(e) => setAttSearch(e.target.value)}
                placeholder="Search attachments by filename, uploader, bucket, or category..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
              />
            </div>
            <select
              value={attCategory}
              onChange={(e) => setAttCategory(e.target.value)}
              className="min-h-[40px] px-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
            >
              <option value="all">All Categories</option>
              <option value="product_media">Product Media</option>
              <option value="tailor_design_media">Stitching Design Media</option>
              <option value="ip_tutorial_video">IP Tutorial Video</option>
              <option value="pickup_tutorial_video">Pickup Tutorial Video</option>
              <option value="advertisement">Advertisements</option>
              <option value="review_photo">Review Photos</option>
              <option value="return_evidence">Return Evidence</option>
              <option value="custom_design_reference">Custom Design Refs</option>
              <option value="pre_request_reference">Pre-Request Refs</option>
              <option value="pre_request_admin">Pre-Request Admin</option>
            </select>
            <select
              value={attMediaType}
              onChange={(e) => setAttMediaType(e.target.value)}
              className="min-h-[40px] px-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
            >
              <option value="all">All Types</option>
              <option value="image">Images</option>
              <option value="video">Videos</option>
            </select>
          </div>

          <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5">
            {attLoading ? (
              <div className="p-6 text-center text-[#6B6862]">Loading uploaded attachments...</div>
            ) : allAttachments.length === 0 ? (
              <div className="p-6 text-center text-[#6B6862]">
                No attachments recorded yet. New uploads (images, videos, customer proofs, and tutorial videos) will automatically appear here with full metadata.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {allAttachments.map((att) => (
                  <a
                    key={att.id}
                    href={att.url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#19191F] overflow-hidden hover:border-[#8C1D2F] transition-colors flex flex-col"
                  >
                    <div className="aspect-square bg-[#EDE7DC]/40 dark:bg-[#111114]">
                      <SmartImage src={att.url} alt={att.originalName || att.category} className="w-full h-full object-cover" />
                    </div>
                    <div className="p-2.5 space-y-0.5 text-[11px]">
                      <p className="font-semibold text-[#141413] dark:text-[#FAF9F7] truncate">
                        {att.originalName || att.storagePath || att.category}
                      </p>
                      <p className="text-[#6B6862] truncate">
                        {att.category} · {att.fileSize > 0 ? formatFileSize(att.fileSize) : att.mediaType}
                      </p>
                      <p className="text-[#6B6862] truncate">
                        {att.uploaderName || att.uploaderEmail || att.uploaderRole || 'Unknown'} · {att.storageBucket}
                      </p>
                      <p className="text-[10px] text-[#6B6862]">{formatDate(att.createdAt)}</p>
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
