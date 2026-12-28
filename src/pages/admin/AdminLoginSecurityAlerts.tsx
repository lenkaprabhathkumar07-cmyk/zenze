import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  Globe,
  Monitor,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  User,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatDate } from '../../lib/format';

export type SecurityAlertStatus = 'new' | 'reviewed' | 'resolved';

interface SecurityAlertAttemptEntry {
  at: string;
  ipAddress: string;
  deviceSummary: string;
  browser: string;
  os: string;
  deviceType: string;
  loginMethod: 'email_password' | 'phone_password';
}

interface SecurityAlertRecord {
  id: number;
  userId: number | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  consecutiveFailures: number;
  firstAttemptAt: string;
  lastAttemptAt: string;
  ipAddress: string;
  ipHash: string;
  deviceSummary: string;
  browserName: string;
  osName: string;
  deviceType: string;
  userAgent: string;
  attempts: SecurityAlertAttemptEntry[];
  status: SecurityAlertStatus;
  adminNote: string;
  reviewedByAdminId: number | null;
  reviewedAt: string | null;
  resolvedByAdminId: number | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface SecurityAlertCounts {
  newCount: number;
  reviewedCount: number;
  resolvedCount: number;
  totalCount: number;
}

function StatusBadge({ status }: { status: SecurityAlertStatus }) {
  if (status === 'new') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]">
        New
      </span>
    );
  }
  if (status === 'reviewed') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03] dark:text-[#FCD34D]">
        Reviewed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]">
      Resolved
    </span>
  );
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return String(iso);
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function AdminLoginSecurityAlerts({
  token,
  onNewCountChange,
}: {
  token: string;
  onNewCountChange?: (newCount: number) => void;
}) {
  const [alerts, setAlerts] = useState<SecurityAlertRecord[]>([]);
  const [counts, setCounts] = useState<SecurityAlertCounts>({
    newCount: 0,
    reviewedCount: 0,
    resolvedCount: 0,
    totalCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | SecurityAlertStatus>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');

  const [selectedAlert, setSelectedAlert] = useState<SecurityAlertRecord | null>(null);
  const [adminNoteDraft, setAdminNoteDraft] = useState('');
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiRequest<{
        alerts: SecurityAlertRecord[];
        counts: SecurityAlertCounts;
      }>(`/api/admin/security-alerts${params.toString() ? `?${params.toString()}` : ''}`, {
        token,
      });
      setAlerts(res.alerts || []);
      const nextCounts = res.counts || {
        newCount: 0,
        reviewedCount: 0,
        resolvedCount: 0,
        totalCount: 0,
      };
      setCounts(nextCounts);
      onNewCountChange?.(nextCounts.newCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load login security alerts.');
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, dateFrom, dateTo, search, onNewCountChange]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const openDetails = (alert: SecurityAlertRecord) => {
    setSelectedAlert(alert);
    setAdminNoteDraft(alert.adminNote || '');
    setNotice(null);
  };

  const handleStatusUpdate = async (
    alertId: number,
    nextStatus: SecurityAlertStatus,
    noteToSave?: string
  ) => {
    setUpdatingId(alertId);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ alert: SecurityAlertRecord }>(
        `/api/admin/security-alerts/${alertId}/status`,
        {
          method: 'PATCH',
          token,
          body: {
            status: nextStatus,
            ...(noteToSave !== undefined ? { adminNote: noteToSave } : {}),
          },
        }
      );
      const updated = res.alert;
      setAlerts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      if (selectedAlert?.id === updated.id) {
        setSelectedAlert(updated);
        setAdminNoteDraft(updated.adminNote || '');
      }
      setNotice(`Alert #${updated.id} marked as ${nextStatus.charAt(0).toUpperCase() + nextStatus.slice(1)}.`);
      await loadAlerts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update alert status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const clearFilters = () => {
    setStatusFilter('all');
    setDateFrom('');
    setDateTo('');
    setSearch('');
  };

  const hasActiveFilters = statusFilter !== 'all' || Boolean(dateFrom) || Boolean(dateTo) || Boolean(search.trim());

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Admin Security Monitor</span>
          </div>
          <h2 className="font-display text-2xl font-semibold">Login Security Alerts</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Automatically triggered when a customer enters an incorrect password 3 consecutive times. Repeated attempts are grouped into one incident, and passwords are never recorded or displayed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAlerts()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Summary Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('new')}
          className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
            statusFilter === 'new'
              ? 'border-[#991B1B] bg-[#FEF2F2] dark:bg-[#2A1215]'
              : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
          }`}
        >
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">New Alerts</p>
          <p className="text-xl font-semibold font-mono-tabular text-[#991B1B] dark:text-[#FCA5A5]">
            {counts.newCount}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('reviewed')}
          className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
            statusFilter === 'reviewed'
              ? 'border-[#B45309] bg-[#FFFBEB] dark:bg-[#2A1C0A]'
              : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
          }`}
        >
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">Reviewed</p>
          <p className="text-xl font-semibold font-mono-tabular text-[#92400E] dark:text-[#FCD34D]">
            {counts.reviewedCount}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('resolved')}
          className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
            statusFilter === 'resolved'
              ? 'border-[#166534] bg-[#F0FDF4] dark:bg-[#0D2318]'
              : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
          }`}
        >
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">Resolved</p>
          <p className="text-xl font-semibold font-mono-tabular text-[#166534] dark:text-[#86EFAC]">
            {counts.resolvedCount}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
            statusFilter === 'all'
              ? 'border-[#141413] dark:border-[#F5F3EE] bg-[#FAF9F7] dark:bg-[#1B1B20]'
              : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
          }`}
        >
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">Total Incidents</p>
          <p className="text-xl font-semibold font-mono-tabular">{counts.totalCount}</p>
        </button>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <div className="lg:col-span-2 relative">
          <Search className="w-3.5 h-3.5 text-[#8E8980] absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, phone, or account ID..."
            className="w-full min-h-[38px] pl-9 pr-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | SecurityAlertStatus)}
          aria-label="Filter alerts by status"
          className="min-h-[38px] px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
        >
          <option value="all">All Statuses</option>
          <option value="new">New</option>
          <option value="reviewed">Reviewed</option>
          <option value="resolved">Resolved</option>
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="Filter from date"
          className="min-h-[38px] px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
        />
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Filter to date"
            className="flex-1 min-w-0 min-h-[38px] px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
          />
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="shrink-0 min-h-[38px] px-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
              title="Clear filters"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] border border-[#FECACA] dark:border-[#7F1D1D] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-lg bg-[#ECFDF5] dark:bg-[#052E16] border border-[#A7F3D0] dark:border-[#14532D] text-[#065F46] dark:text-[#86EFAC] text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Alerts List */}
      <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-[#6B6862]">
            Loading login security alerts...
          </div>
        ) : alerts.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 mx-auto text-[#15803D] dark:text-[#86EFAC]" />
            <p className="text-sm font-medium">No login security alerts match the current filter.</p>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              Alerts appear automatically only after 3 consecutive incorrect password attempts on a customer account.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="bg-[#FAF9F7] dark:bg-[#1B1B20] border-b border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Customer &amp; Account</th>
                  <th className="py-3 px-4 font-semibold">Attempts</th>
                  <th className="py-3 px-4 font-semibold">Latest Attempt</th>
                  <th className="py-3 px-4 font-semibold">IP / Device</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                {alerts.map((alert) => {
                  const isBusy = updatingId === alert.id;
                  return (
                    <tr
                      key={alert.id}
                      className="hover:bg-[#FAF9F7]/70 dark:hover:bg-[#1B1B20]/60 transition-colors"
                    >
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-semibold text-[#141413] dark:text-[#FAF9F7]">
                          {alert.customerName || 'Unnamed Account'}
                        </div>
                        <div className="text-[#57544F] dark:text-[#B5B0A8] break-all">
                          {alert.customerEmail || '—'}
                        </div>
                        <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] font-mono-tabular">
                          {alert.customerPhone ? `${alert.customerPhone} · ` : ''}
                          {alert.userId != null ? `Account #${alert.userId}` : 'Deleted account'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] font-mono-tabular font-semibold">
                          {alert.consecutiveFailures} consecutive
                        </span>
                        <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1">
                          Incident #{alert.id}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <div className="font-medium">{formatDateTime(alert.lastAttemptAt)}</div>
                        <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                          Started {formatDate(alert.firstAttemptAt)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top max-w-[210px]">
                        <div className="font-mono-tabular text-[11px] truncate">
                          {alert.ipAddress || 'IP not reliably available'}
                        </div>
                        <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] truncate">
                          {alert.deviceSummary || 'Unknown device'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <StatusBadge status={alert.status} />
                      </td>
                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetails(alert)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Details</span>
                          </button>
                          {alert.status === 'new' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleStatusUpdate(alert.id, 'reviewed')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#FCD34D] text-[#92400E] dark:text-[#FCD34D] hover:bg-[#FEF3C7] dark:hover:bg-[#451A03]/50 cursor-pointer disabled:opacity-50"
                            >
                              <span>Mark Reviewed</span>
                            </button>
                          )}
                          {alert.status !== 'resolved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleStatusUpdate(alert.id, 'resolved')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#86EFAC] text-[#166534] dark:text-[#86EFAC] hover:bg-[#DCFCE7] dark:hover:bg-[#14532D]/50 cursor-pointer disabled:opacity-50"
                            >
                              <span>Resolve</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Details Modal */}
      {selectedAlert && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[88dvh] overflow-y-auto rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 sm:p-6 space-y-5 text-xs">
            <div className="flex items-start justify-between gap-4 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-[11px] font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                    Security Incident #{selectedAlert.id}
                  </span>
                  <StatusBadge status={selectedAlert.status} />
                </div>
                <h3 className="font-display text-xl font-semibold">
                  {selectedAlert.customerName || selectedAlert.customerEmail || 'Customer Account'}
                </h3>
                <p className="text-[#6B6862] dark:text-[#A39F97]">
                  {selectedAlert.consecutiveFailures} consecutive incorrect password attempts recorded. No passwords were stored or exposed.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAlert(null)}
                aria-label="Close alert details"
                className="p-1.5 rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Metadata Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-[#3F3D39] dark:text-[#C9C2B6]">
                  <User className="w-3.5 h-3.5" />
                  <span>Registered Account</span>
                </div>
                <div>
                  <span className="text-[#6B6862]">Name: </span>
                  <strong>{selectedAlert.customerName || 'Not provided'}</strong>
                </div>
                <div className="break-all">
                  <span className="text-[#6B6862]">Email: </span>
                  <strong>{selectedAlert.customerEmail || 'Not provided'}</strong>
                </div>
                <div>
                  <span className="text-[#6B6862]">Phone: </span>
                  <strong className="font-mono-tabular">
                    {selectedAlert.customerPhone || 'Not provided'}
                  </strong>
                </div>
                <div>
                  <span className="text-[#6B6862]">Account ID: </span>
                  <strong className="font-mono-tabular">
                    {selectedAlert.userId != null ? `#${selectedAlert.userId}` : 'N/A'}
                  </strong>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-[#3F3D39] dark:text-[#C9C2B6]">
                  {selectedAlert.deviceType === 'Mobile' ? (
                    <Smartphone className="w-3.5 h-3.5" />
                  ) : (
                    <Monitor className="w-3.5 h-3.5" />
                  )}
                  <span>Network &amp; Device (Latest)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Globe className="w-3 h-3 text-[#6B6862] shrink-0" />
                  <span className="font-mono-tabular break-all">
                    {selectedAlert.ipAddress || 'Not reliably available (private/proxy)'}
                  </span>
                </div>
                <div>
                  <span className="text-[#6B6862]">Device / Browser: </span>
                  <strong>{selectedAlert.deviceSummary || 'Unknown'}</strong>
                </div>
                <div>
                  <span className="text-[#6B6862]">First Attempt: </span>
                  <span>{formatDateTime(selectedAlert.firstAttemptAt)}</span>
                </div>
                <div>
                  <span className="text-[#6B6862]">Latest Attempt: </span>
                  <span>{formatDateTime(selectedAlert.lastAttemptAt)}</span>
                </div>
              </div>
            </div>

            {/* Attempt Timeline */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#3F3D39] dark:text-[#C9C2B6]">
                <Clock className="w-3.5 h-3.5" />
                <span>Grouped Attempt Timeline ({selectedAlert.attempts.length})</span>
              </div>
              {selectedAlert.attempts.length === 0 ? (
                <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  No per-attempt timestamps available.
                </div>
              ) : (
                <div className="max-h-52 overflow-y-auto divide-y divide-[#E8E4DC] dark:divide-[#27272C] rounded-lg border border-[#E8E4DC] dark:border-[#27272C]">
                  {selectedAlert.attempts.map((entry, idx) => (
                    <div key={`${entry.at}-${idx}`} className="p-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#FAF9F7]/50 dark:bg-[#0E0E10]/50">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-medium">
                          Attempt #{idx + 1} · {formatDateTime(entry.at)}
                        </div>
                        <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                          {entry.deviceSummary || 'Unknown device'} ·{' '}
                          {entry.loginMethod === 'phone_password' ? 'Phone + Password' : 'Email + Password'}
                        </div>
                      </div>
                      <span className="font-mono-tabular text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                        {entry.ipAddress || 'IP unavailable'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Admin Note & Status Actions */}
            <div className="space-y-3 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <div>
                <label
                  htmlFor="sec-alert-admin-note"
                  className="block font-semibold text-[#3F3D39] dark:text-[#C9C2B6] mb-1"
                >
                  Admin Review Note (Internal)
                </label>
                <textarea
                  id="sec-alert-admin-note"
                  rows={2}
                  maxLength={500}
                  value={adminNoteDraft}
                  onChange={(e) => setAdminNoteDraft(e.target.value)}
                  placeholder="Optional investigation notes (never paste passwords here)..."
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              {(selectedAlert.reviewedAt || selectedAlert.resolvedAt) && (
                <div className="flex flex-wrap gap-4 text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                  {selectedAlert.reviewedAt && (
                    <span>Reviewed: {formatDateTime(selectedAlert.reviewedAt)}</span>
                  )}
                  {selectedAlert.resolvedAt && (
                    <span>Resolved: {formatDateTime(selectedAlert.resolvedAt)}</span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedAlert(null)}
                  className="px-3.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={updatingId === selectedAlert.id}
                  onClick={() =>
                    void handleStatusUpdate(selectedAlert.id, 'reviewed', adminNoteDraft)
                  }
                  className="px-3.5 py-2 rounded-lg border border-[#FCD34D] bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Mark as Reviewed
                </button>
                <button
                  type="button"
                  disabled={updatingId === selectedAlert.id}
                  onClick={() =>
                    void handleStatusUpdate(selectedAlert.id, 'resolved', adminNoteDraft)
                  }
                  className="px-3.5 py-2 rounded-lg bg-[#166534] text-white hover:bg-[#15803D] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Mark as Resolved
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
