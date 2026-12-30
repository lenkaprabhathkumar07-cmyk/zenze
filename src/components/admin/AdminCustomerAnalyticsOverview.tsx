import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CalendarRange,
  Clock,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest } from '../../lib/api';
import { fetchAdminCustomerAnalyticsFromSupabase } from '../../lib/supabaseAdmin';

interface RecentMemberSummary {
  id: number | string;
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

interface CustomerActivityFeedItem {
  id: string;
  type: 'registration' | 'login' | 'failed_login' | 'order';
  customerName: string;
  customerEmail: string;
  summary: string;
  detail: string;
  createdAt: string;
}

interface AdminHomeCustomerAnalytics {
  dataSource: 'supabase' | 'local_db';
  supabaseNotice: string | null;
  totalRegisteredCustomers: number;
  customersLoggedInAtLeastOnce: number;
  customersLoggedInToday: number;
  customersLoggedInLast7Days: number;
  customersLoggedInLast30Days: number;
  currentlyActiveUsers: number | null;
  currentlyActiveSessions: number | null;
  activeSessionsNote: string;
  newAccountsToday: number;
  newAccountsThisMonth: number;
  trackingStartedAt: string | null;
  totalTrackedLoginEvents: number;
  totalTrackedFailedAttempts: number;
  computedAt: string;
  totalOrdersPlaced: number;
  uniqueCustomersWithOrders: number;
  recentlyRegisteredMembers: RecentMemberSummary[];
  recentlyLoggedInMembers: RecentMemberSummary[];
  latestCustomerActivity: CustomerActivityFeedItem[];
}

interface AdminCustomerAnalyticsOverviewProps {
  adminToken: string;
  onViewAllCustomers: () => void;
}

const AUTO_REFRESH_INTERVAL_MS = 30_000;

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Not recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not recorded';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatClockTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatCount(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return 'Unavailable';
  return value.toLocaleString('en-IN');
}

function formatActivityIcon(type: CustomerActivityFeedItem['type']) {
  switch (type) {
    case 'registration':
      return {
        icon: UserPlus,
        color: 'text-[#15803D] dark:text-[#86EFAC]',
        bg: 'bg-[#DCFCE7] dark:bg-[#14532D]/40',
      };
    case 'order':
      return {
        icon: ShoppingBag,
        color: 'text-[#8C1D2F] dark:text-[#E06D7E]',
        bg: 'bg-[#F9ECEE] dark:bg-[#2A1418]',
      };
    case 'failed_login':
      return {
        icon: AlertTriangle,
        color: 'text-[#B45309] dark:text-[#FCD34D]',
        bg: 'bg-[#FEF3C7] dark:bg-[#451A03]/40',
      };
    default:
      return {
        icon: UserCheck,
        color: 'text-[#1D4ED8] dark:text-[#93C5FD]',
        bg: 'bg-[#DBEAFE] dark:bg-[#1E3A5F]/40',
      };
  }
}

export function AdminCustomerAnalyticsOverview({
  adminToken,
  onViewAllCustomers,
}: AdminCustomerAnalyticsOverviewProps) {
  const [data, setData] = useState<AdminHomeCustomerAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(
    async (silent = false) => {
      if (!adminToken) return;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = isSupabaseConfigured()
          ? await fetchAdminCustomerAnalyticsFromSupabase()
          : await apiRequest<AdminHomeCustomerAnalytics>(
              '/api/admin/customers/analytics-overview',
              { token: adminToken }
            );
        setData(res);
        setError(null);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to load customer analytics.';
        setError(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [adminToken]
  );

  useEffect(() => {
    void loadAnalytics(false);
  }, [loadAnalytics]);

  useEffect(() => {
    if (!adminToken) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadAnalytics(true);
      }
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [adminToken, loadAnalytics]);

  return (
    <section
      aria-labelledby="zenze-customer-analytics-heading"
      className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8C1D2F] dark:text-[#E06D7E]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Live Admin Overview</span>
            </span>
            {data && (
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                  data.dataSource === 'supabase'
                    ? 'border-[#BBF7D0] bg-[#DCFCE7]/70 text-[#166534] dark:border-[#14532D] dark:bg-[#14532D]/30 dark:text-[#86EFAC]'
                    : 'border-[#E8E4DC] bg-[#FAF9F7] text-[#57544F] dark:border-[#27272C] dark:bg-[#0E0E10] dark:text-[#A39F97]'
                }`}
              >
                {data.dataSource === 'supabase' ? 'Supabase Live' : 'Local Database · Live'}
              </span>
            )}
          </div>
          <h2
            id="zenze-customer-analytics-heading"
            className="font-display text-xl sm:text-2xl font-semibold tracking-wide text-[#141413] dark:text-[#F5F3EE]"
          >
            ZENZE CUSTOMER ANALYTICS
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Verified unique member accounts, active sessions, and live website usage.
            {data?.computedAt ? ` Updated ${formatClockTime(data.computedAt)}.` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadAnalytics(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1B1B20] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#232329] text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={onViewAllCustomers}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-md bg-[#8C1D2F] hover:bg-[#731726] text-white text-xs font-medium cursor-pointer"
          >
            <span>View All Customers</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {data?.supabaseNotice && (
        <div className="px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[11px] text-[#57544F] dark:text-[#A39F97]">
          {data.supabaseNotice}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadAnalytics(false)}
            className="underline font-medium shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className={`h-28 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] animate-pulse ${
                i === 0 ? 'sm:col-span-2 lg:col-span-2' : ''
              }`}
            />
          ))}
        </div>
      ) : data ? (
        <>
          {/* 7 Required Dashboard Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* 1. Total Registered Members */}
            <div className="sm:col-span-2 lg:col-span-2 rounded-xl border border-[#8C1D2F]/25 dark:border-[#E06D7E]/25 bg-[#FAF7F5] dark:bg-[#1E1417] p-4 sm:p-5 flex flex-col justify-between gap-3 min-w-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8C1D2F] dark:text-[#E06D7E]">
                    Total Registered Members
                  </p>
                  <p className="text-3xl sm:text-4xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE] mt-1.5">
                    {formatCount(data.totalRegisteredCustomers)}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[#8C1D2F]/10 dark:bg-[#E06D7E]/15 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                Unique customer accounts created in the database. Repeated logins are never double-counted.
              </p>
            </div>

            {/* 2. Total Active Members */}
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-4 flex flex-col justify-between gap-2 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B6862] dark:text-[#A39F97]">
                  Total Active Members
                </p>
                <UserCheck className="w-4 h-4 text-[#15803D] dark:text-[#86EFAC] shrink-0" />
              </div>
              <p className="text-2xl sm:text-3xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                {formatCount(data.customersLoggedInAtLeastOnce)}
              </p>
              <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                Logged in at least once ·{' '}
                <strong className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                  {formatCount(data.customersLoggedInToday)} today
                </strong>
              </p>
            </div>

            {/* 3. Currently Active Users */}
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-4 flex flex-col justify-between gap-2 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B6862] dark:text-[#A39F97]">
                  Currently Active Users
                </p>
                <Activity className="w-4 h-4 text-[#1D4ED8] dark:text-[#93C5FD] shrink-0" />
              </div>
              <p className="text-2xl sm:text-3xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                {formatCount(data.currentlyActiveUsers)}
              </p>
              <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8] leading-snug">
                {data.currentlyActiveUsers == null
                  ? 'Verified live session tracking is not available yet.'
                  : data.currentlyActiveSessions != null &&
                      data.currentlyActiveSessions !== data.currentlyActiveUsers
                    ? `Verified active users (${data.currentlyActiveSessions} open sessions)`
                    : 'Verified non-revoked, unexpired sessions'}
              </p>
            </div>

            {/* 4. New Members Today */}
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-4 flex flex-col justify-between gap-2 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B6862] dark:text-[#A39F97]">
                  New Members Today
                </p>
                <UserPlus className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
              </div>
              <p className="text-2xl sm:text-3xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                {formatCount(data.newAccountsToday)}
              </p>
              <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                Accounts registered today (UTC)
              </p>
            </div>

            {/* 5. New Members This Month */}
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-4 flex flex-col justify-between gap-2 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B6862] dark:text-[#A39F97]">
                  New Members This Month
                </p>
                <CalendarRange className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
              </div>
              <p className="text-2xl sm:text-3xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                {formatCount(data.newAccountsThisMonth)}
              </p>
              <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                Accounts created this month
              </p>
            </div>

            {/* 6. Website Users – Last 7 Days */}
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-4 flex flex-col justify-between gap-2 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B6862] dark:text-[#A39F97]">
                  Website Users – Last 7 Days
                </p>
                <Clock className="w-4 h-4 text-[#15803D] dark:text-[#86EFAC] shrink-0" />
              </div>
              <p className="text-2xl sm:text-3xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                {formatCount(data.customersLoggedInLast7Days)}
              </p>
              <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                Unique customers signed in (7d)
              </p>
            </div>

            {/* 7. Website Users – Last 30 Days */}
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-4 flex flex-col justify-between gap-2 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B6862] dark:text-[#A39F97]">
                  Website Users – Last 30 Days
                </p>
                <CalendarDays className="w-4 h-4 text-[#1D4ED8] dark:text-[#93C5FD] shrink-0" />
              </div>
              <p className="text-2xl sm:text-3xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                {formatCount(data.customersLoggedInLast30Days)}
              </p>
              <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                Unique customers signed in (30d)
              </p>
            </div>
          </div>

          {/* Orders & Buying Customers Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#1B1B20] px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">Total Orders Placed</p>
                <p className="text-xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                  {formatCount(data.totalOrdersPlaced)}
                </p>
              </div>
              <ShoppingBag className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
            </div>
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#1B1B20] px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                  Customers Who Placed Orders
                </p>
                <p className="text-xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                  {formatCount(data.uniqueCustomersWithOrders)}
                </p>
              </div>
              <Users className="w-4 h-4 text-[#15803D] dark:text-[#86EFAC] shrink-0" />
            </div>
            <div className="sm:col-span-2 lg:col-span-1 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#1B1B20] px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">Login Event History</p>
                <p className="text-xs font-medium text-[#141413] dark:text-[#F5F3EE] truncate mt-0.5">
                  {data.trackingStartedAt
                    ? `${data.totalTrackedLoginEvents.toLocaleString('en-IN')} sign-ins tracked`
                    : 'Tracking active for future logins'}
                </p>
              </div>
              <button
                type="button"
                onClick={onViewAllCustomers}
                className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline shrink-0 cursor-pointer"
              >
                Full Report
              </button>
            </div>
          </div>

          {/* Customer Activity Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
            {/* Recently Registered Members */}
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-4 flex flex-col gap-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#141413] dark:text-[#F5F3EE]">
                  Recently Registered Members
                </h3>
                <UserPlus className="w-3.5 h-3.5 text-[#6B6862] shrink-0" />
              </div>
              {data.recentlyRegisteredMembers.length === 0 ? (
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97] py-4">
                  No registered customer accounts yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#E8E4DC]/70 dark:divide-[#27272C]/70">
                  {data.recentlyRegisteredMembers.map((member) => (
                    <li key={String(member.id)} className="py-2.5 first:pt-0 last:pb-0 min-w-0">
                      <p className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                        {member.name || 'Customer'}
                      </p>
                      <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] truncate">
                        {member.email || member.phone || `Account #${member.id}`}
                      </p>
                      <p className="text-[10px] text-[#8A857C] dark:text-[#8E8A82] mt-0.5 font-mono-tabular">
                        Joined {formatTimestamp(member.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Recently Logged-In Members */}
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-4 flex flex-col gap-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#141413] dark:text-[#F5F3EE]">
                  Recently Logged-In Members
                </h3>
                <UserCheck className="w-3.5 h-3.5 text-[#6B6862] shrink-0" />
              </div>
              {data.recentlyLoggedInMembers.length === 0 ? (
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97] py-4">
                  No customer logins recorded yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#E8E4DC]/70 dark:divide-[#27272C]/70">
                  {data.recentlyLoggedInMembers.map((member) => (
                    <li key={String(member.id)} className="py-2.5 first:pt-0 last:pb-0 min-w-0">
                      <p className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                        {member.name || 'Customer'}
                      </p>
                      <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] truncate">
                        {member.email || member.phone || `Account #${member.id}`}
                      </p>
                      <p className="text-[10px] text-[#8A857C] dark:text-[#8E8A82] mt-0.5 font-mono-tabular">
                        Last login {formatTimestamp(member.lastLoginAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Latest Customer Activity */}
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-4 flex flex-col gap-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#141413] dark:text-[#F5F3EE]">
                  Latest Customer Activity
                </h3>
                <Activity className="w-3.5 h-3.5 text-[#6B6862] shrink-0" />
              </div>
              {data.latestCustomerActivity.length === 0 ? (
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97] py-4">
                  No recent login or order activity recorded yet. New registrations, logins, and orders will appear here automatically.
                </p>
              ) : (
                <ul className="divide-y divide-[#E8E4DC]/70 dark:divide-[#27272C]/70">
                  {data.latestCustomerActivity.map((item) => {
                    const style = formatActivityIcon(item.type);
                    const Icon = style.icon;
                    return (
                      <li key={item.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-2.5 min-w-0">
                        <span className={`p-1.5 rounded-md shrink-0 mt-0.5 ${style.bg} ${style.color}`}>
                          <Icon className="w-3 h-3" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-[#141413] dark:text-[#F5F3EE] truncate">
                            {item.customerName || item.customerEmail || 'Customer'} — {item.summary}
                          </p>
                          <p className="text-[10px] text-[#6B6862] dark:text-[#A39F97] truncate mt-0.5">
                            {item.detail} · {formatTimestamp(item.createdAt)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Privacy & Tracking Footer */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            <span>{data.activeSessionsNote}</span>
            <button
              type="button"
              onClick={onViewAllCustomers}
              className="inline-flex items-center gap-1 font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline shrink-0 cursor-pointer"
            >
              <span>Manage All Customers</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
