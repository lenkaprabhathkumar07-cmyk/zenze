import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Eye, Search, X } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { EmployeeMonitoringSummary, StaffActivityLog, StaffJobRole } from '../../shared/types';
import { JOB_ROLE_LABELS } from './AdminStaffManagement';

export function AdminEmployeeMonitoring({ adminToken }: { adminToken: string }) {
  const now = new Date();
  const [summaries, setSummaries] = useState<EmployeeMonitoringSummary[]>([]);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [month, setMonth] = useState(now.getUTCMonth() + 1);
  const [year, setYear] = useState(now.getUTCFullYear());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedSummary, setSelectedSummary] = useState<EmployeeMonitoringSummary | null>(null);
  const [detailLogs, setDetailLogs] = useState<StaffActivityLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const loadMonitoring = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('month', String(month));
      params.set('year', String(year));
      if (query.trim()) params.set('q', query.trim());
      if (roleFilter) params.set('role', roleFilter);
      const res = await apiRequest<{ summaries: EmployeeMonitoringSummary[] }>(
        `/api/admin/staff/monitoring?${params.toString()}`,
        { token: adminToken }
      );
      setSummaries(res.summaries);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load monitoring reports.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, month, year, query, roleFilter]);

  useEffect(() => {
    loadMonitoring();
  }, [loadMonitoring]);

  const openActivityDrawer = async (row: EmployeeMonitoringSummary) => {
    setSelectedSummary(row);
    setLoadingLogs(true);
    try {
      const res = await apiRequest<{ logs: StaffActivityLog[] }>(
        `/api/admin/staff/activity-logs?staffId=${row.staff.id}&limit=100`,
        { token: adminToken }
      );
      setDetailLogs(res.logs);
    } catch {
      setDetailLogs(row.recentActivities || []);
    } finally {
      setLoadingLogs(false);
    }
  };

  const totalCompleted = summaries.reduce((s, x) => s + x.tasksCompleted, 0);
  const totalPending = summaries.reduce((s, x) => s + x.pendingTasks, 0);
  const activeCount = summaries.filter((x) => x.staff.isActive).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Employee Monitoring & Work Reports</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Search employees by name or Staff ID (ZKS-XXXX) to audit assigned vs completed tasks, parcel/pickup output, login timestamps, and full work logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Name or ZKS-ID..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full min-[420px]:w-auto px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          >
            <option value="">All Roles</option>
            {(Object.keys(JOB_ROLE_LABELS) as StaffJobRole[]).map((rk) => (
              <option key={rk} value={rk}>
                {JOB_ROLE_LABELS[rk]}
              </option>
            ))}
          </select>
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="px-2.5 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          >
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
              <option key={m} value={m}>
                Month {String(m).padStart(2, '0')}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={2024}
            max={2035}
            value={year}
            onChange={(e) => setYear(Number(e.target.value) || now.getUTCFullYear())}
            className="w-20 px-2.5 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <p className="text-[11px] text-[#6B6862]">Employees Matched</p>
          <p className="text-lg font-semibold font-mono-tabular">{summaries.length}</p>
        </div>
        <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <p className="text-[11px] text-[#6B6862]">Active Accounts</p>
          <p className="text-lg font-semibold font-mono-tabular text-[#16A34A]">{activeCount}</p>
        </div>
        <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <p className="text-[11px] text-[#6B6862]">Tasks Completed</p>
          <p className="text-lg font-semibold font-mono-tabular">{totalCompleted}</p>
        </div>
        <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <p className="text-[11px] text-[#6B6862]">Pending / In-Queue</p>
          <p className="text-lg font-semibold font-mono-tabular text-[#D97706]">{totalPending}</p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
          {error}
        </div>
      )}

      <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
        {loading ? (
          <p className="text-xs text-[#6B6862]">Loading monitoring metrics...</p>
        ) : summaries.length === 0 ? (
          <p className="text-xs text-[#6B6862]">No employee activity matches the selected filters.</p>
        ) : (
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                <th className="py-2 pr-3">Staff ID</th>
                <th className="py-2 pr-3">Employee & Role</th>
                <th className="py-2 pr-3">Status / Last Login</th>
                <th className="py-2 pr-3">Assigned</th>
                <th className="py-2 pr-3">Completed</th>
                <th className="py-2 pr-3">Pending</th>
                <th className="py-2 pr-3">Monthly Parcels / Pickups</th>
                <th className="py-2 pr-3">Last Activity</th>
                <th className="py-2 text-right">Audit Log</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
              {summaries.map((row) => (
                <tr key={row.staff.id}>
                  <td className="py-3 pr-3 font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                    {row.staff.staffCode}
                  </td>
                  <td className="py-3 pr-3">
                    <div className="font-medium">{row.staff.fullName}</div>
                    <div className="text-[11px] text-[#6B6862]">
                      {row.roleDisplayName || JOB_ROLE_LABELS[row.staff.jobRole] || row.staff.jobRole}
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <div className={row.staff.isActive ? 'text-[#16A34A] font-medium' : 'text-[#6B6862]'}>
                      {row.staff.isActive ? 'Active' : 'Inactive'}
                    </div>
                    <div className="text-[10px] text-[#6B6862]">
                      {row.staff.lastLoginAt ? formatDate(row.staff.lastLoginAt) : 'No login yet'}
                    </div>
                  </td>
                  <td className="py-3 pr-3 font-mono-tabular">{row.tasksAssigned}</td>
                  <td className="py-3 pr-3 font-mono-tabular font-semibold text-[#16A34A]">
                    {row.tasksCompleted}
                  </td>
                  <td className="py-3 pr-3 font-mono-tabular text-[#D97706]">{row.pendingTasks}</td>
                  <td className="py-3 pr-3 font-mono-tabular">
                    {row.monthlyDeliveryParcels} parcels · {row.monthlyReturnPickups} pickups
                  </td>
                  <td className="py-3 pr-3 text-[#6B6862]">
                    {row.lastCompletionDate ? formatDate(row.lastCompletionDate) : '—'}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openActivityDrawer(row)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24]"
                    >
                      <Eye className="w-3 h-3" />
                      <span>Activity Log</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Activity Log Modal */}
      {selectedSummary && (
        <div className="fixed inset-0 z-50 bg-black/50 overflow-y-auto flex items-center justify-center p-4">
          <div className="my-auto w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[#8C1D2F]">
                  <Activity className="w-4 h-4 shrink-0" />
                  <span className="font-mono-tabular font-semibold">{selectedSummary.staff.staffCode}</span>
                </div>
                <h3 className="font-display text-lg font-semibold truncate">
                  {selectedSummary.staff.fullName} · Work & Login History
                </h3>
              </div>
              <button type="button" onClick={() => setSelectedSummary(null)} className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center cursor-pointer shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3">
              {loadingLogs ? (
                <p className="text-xs text-[#6B6862]">Loading activity history...</p>
              ) : detailLogs.length === 0 ? (
                <p className="text-xs text-[#6B6862]">No recorded portal activity for this employee yet.</p>
              ) : (
                detailLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#141413] dark:text-[#F5F3EE]">{log.summary}</span>
                      <span className="text-[10px] font-mono-tabular text-[#6B6862] shrink-0">
                        {formatDate(log.createdAt)}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#6B6862] uppercase tracking-wider">
                      Event: {log.eventType} · Role: {log.roleKey}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
