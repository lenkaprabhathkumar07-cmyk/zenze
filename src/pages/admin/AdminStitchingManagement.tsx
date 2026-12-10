import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, Ruler, Scissors } from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/format';
import type { StaffMember, StitchingTaskRecord, StitchingTaskStatus } from '../../shared/types';

const STITCHING_STATUSES: StitchingTaskStatus[] = [
  'Pending',
  'Assigned to Tailor',
  'Measurements Verified',
  'In Stitching',
  'Completed',
  'Problem Reported',
];

export function AdminStitchingManagement({
  token,
  canAssignTailor = true,
  canUpdateCharges = true,
  canUpdateProgress = true,
  canReportProblem = true,
}: {
  token: string;
  canAssignTailor?: boolean;
  canUpdateCharges?: boolean;
  canUpdateProgress?: boolean;
  canReportProblem?: boolean;
}) {
  const [tasks, setTasks] = useState<StitchingTaskRecord[]>([]);
  const [tailors, setTailors] = useState<StaffMember[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<
    Record<
      number,
      {
        assignedTailorStaffId: string;
        stitchingCharges: string;
        stitchingStatus: StitchingTaskStatus;
        problemReport: string;
        notes: string;
      }
    >
  >({});
  const [savingId, setSavingId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (search.trim()) params.set('q', search.trim());
      const [tasksRes, staffRes] = await Promise.all([
        apiRequest<{ tasks: StitchingTaskRecord[] }>(
          `/api/admin/stitching-tasks${params.toString() ? `?${params.toString()}` : ''}`,
          { token }
        ),
        canAssignTailor
          ? apiRequest<{ staff: StaffMember[] }>('/api/admin/staff?activeOnly=true', { token }).catch(() => ({
              staff: [] as StaffMember[],
            }))
          : Promise.resolve({ staff: [] as StaffMember[] }),
      ]);
      setTasks(tasksRes.tasks);
      setTailors(
        staffRes.staff.filter((s) => s.jobRole === 'tailor' || s.jobRole === 'stitching_manager' || s.jobRole === 'other')
      );
      const nextDrafts: typeof drafts = {};
      for (const t of tasksRes.tasks) {
        nextDrafts[t.id] = {
          assignedTailorStaffId: t.assignedTailorStaffId ? String(t.assignedTailorStaffId) : '',
          stitchingCharges: String(t.stitchingCharges || 0),
          stitchingStatus: t.stitchingStatus,
          problemReport: t.problemReport || '',
          notes: t.notes || '',
        };
      }
      setDrafts(nextDrafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stitching tasks.');
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, search, canAssignTailor]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveTask = async (taskId: number) => {
    const d = drafts[taskId];
    if (!d) return;
    setSavingId(taskId);
    setError(null);
    setMessage(null);
    try {
      const body: Record<string, unknown> = {};
      if (canAssignTailor) {
        body.assignedTailorStaffId = d.assignedTailorStaffId ? Number(d.assignedTailorStaffId) : null;
      }
      if (canUpdateCharges) {
        body.stitchingCharges = Math.max(0, Number(d.stitchingCharges) || 0);
      }
      if (canUpdateProgress) {
        body.stitchingStatus = d.stitchingStatus;
        body.notes = d.notes;
      }
      if (canReportProblem) {
        body.problemReport = d.problemReport;
      }
      const res = await apiRequest<{ task: StitchingTaskRecord }>(`/api/admin/stitching-tasks/${taskId}`, {
        method: 'PUT',
        token,
        body,
      });
      setMessage(
        `Saved stitching order ${res.task.orderNumber} (${res.task.stitchingStatus})${
          res.task.stitchingStatus === 'Completed' && res.task.stitchingCharges > 0
            ? ' · Tailor expense recorded'
            : ''
        }.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stitching task.');
    } finally {
      setSavingId(null);
    }
  };

  const formatMeasurements = (raw: string) => {
    if (!raw || raw === '{}') return [];
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return Object.entries(parsed).filter(([, val]) => val !== '' && val !== null && val !== undefined);
    } catch {
      return [];
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Custom Stitching & Tailor Workflow</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Inspect customer measurements, assign tailors, record stitching charges, track progress, and report production issues.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Order #, Customer, Dress..."
            className="w-full sm:w-56 px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full min-[400px]:w-auto px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          >
            <option value="">All Stitching Statuses</option>
            {STITCHING_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D]/40 text-[#166534] dark:text-[#BBF7D0] text-xs flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-[#6B6862]">Loading stitching orders...</p>
      ) : tasks.length === 0 ? (
        <div className="p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
          No custom-stitching orders match the selected filters.
        </div>
      ) : (
        <div className="space-y-4">
          {tasks.map((t) => {
            const d = drafts[t.id] || {
              assignedTailorStaffId: '',
              stitchingCharges: '0',
              stitchingStatus: t.stitchingStatus,
              problemReport: '',
              notes: '',
            };
            const measPairs = formatMeasurements(t.measurementsJson);
            return (
              <article
                key={t.id}
                className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-14 h-16 rounded overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0">
                      <SmartImage src={t.productImage} alt={t.productName} className="w-full h-full object-cover" />
                    </div>
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-tabular font-semibold text-[#8C1D2F]">{t.orderNumber}</span>
                        <span className="text-[#6B6862]">·</span>
                        <span className="font-medium">{t.productName}</span>
                        <span className="text-[#6B6862]">
                          ({t.colorName} · Size {t.sizeCode} · Qty {t.quantity})
                        </span>
                      </div>
                      <div className="text-xs text-[#6B6862]">
                        Customer: <strong className="text-[#141413] dark:text-[#F5F3EE]">{t.customerName}</strong> ({t.customerPhone}) · Order Status: {t.orderStatus}
                      </div>
                      {t.customizationNotes && (
                        <div className="text-xs text-[#57544F] dark:text-[#B5B0A8]">
                          Customization: {t.customizationNotes}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-left sm:text-right text-xs">
                    <div
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-medium ${
                        t.stitchingStatus === 'Completed'
                          ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                          : t.stitchingStatus === 'Problem Reported'
                            ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                            : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03] dark:text-[#FCD34D]'
                      }`}
                    >
                      <Scissors className="w-3 h-3" />
                      <span>{t.stitchingStatus}</span>
                    </div>
                    <div className="text-[11px] text-[#6B6862] mt-1">
                      Created {formatDate(t.createdAt)}
                    </div>
                  </div>
                </div>

                {/* Measurements Snapshot */}
                <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC]/80 dark:border-[#27272C] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-[#6B6862]">
                    <span className="inline-flex items-center gap-1">
                      <Ruler className="w-3.5 h-3.5" />
                      Measurements Status: <strong className="text-[#141413] dark:text-[#F5F3EE]">{t.measurementStatus}</strong>
                    </span>
                    <span>Charge: {formatINR(Number(d.stitchingCharges) || 0)}</span>
                  </div>
                  {measPairs.length > 0 ? (
                    <div className="flex flex-wrap gap-2 text-xs">
                      {measPairs.map(([k, v]) => (
                        <span
                          key={k}
                          className="px-2 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] font-mono-tabular text-[11px]"
                        >
                          {k}: <strong>{String(v)}</strong>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#6B6862]">Customer measurements not yet submitted.</p>
                  )}
                  {t.measurementNotes && (
                    <p className="text-[11px] text-[#6B6862]">Measurement Notes: {t.measurementNotes}</p>
                  )}
                </div>

                {/* Action Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Assign Tailor</label>
                    <select
                      disabled={!canAssignTailor}
                      value={d.assignedTailorStaffId}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [t.id]: { ...d, assignedTailorStaffId: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] disabled:opacity-60"
                    >
                      <option value="">Unassigned</option>
                      {tailors.map((tl) => (
                        <option key={tl.id} value={tl.id}>
                          {tl.fullName} ({tl.staffCode})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium mb-1">Tailor Stitching Charge (₹)</label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canUpdateCharges}
                      value={d.stitchingCharges}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [t.id]: { ...d, stitchingCharges: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium mb-1">Stitching Progress</label>
                    <select
                      disabled={!canUpdateProgress}
                      value={d.stitchingStatus}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [t.id]: { ...d, stitchingStatus: e.target.value as StitchingTaskStatus },
                        }))
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] disabled:opacity-60"
                    >
                      {STITCHING_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium mb-1">Work Notes</label>
                    <input
                      type="text"
                      disabled={!canUpdateProgress}
                      value={d.notes}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [t.id]: { ...d, notes: e.target.value },
                        }))
                      }
                      placeholder="Cutting / fitting instructions..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                </div>

                {canReportProblem && (
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="w-full sm:flex-1 sm:min-w-[240px]">
                      <label className="flex items-center gap-1 text-[11px] font-medium mb-1 text-[#991B1B] dark:text-[#FCA5A5]">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Report Stitching / Fabric Problem (Escalates to Main Admin)</span>
                      </label>
                      <input
                        type="text"
                        value={d.problemReport}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [t.id]: { ...d, problemReport: e.target.value },
                          }))
                        }
                        placeholder="Leave blank if none, or describe missing fabric / measurement conflict..."
                        className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingId === t.id}
                      onClick={() => handleSaveTask(t.id)}
                      className="px-4 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {savingId === t.id ? 'Saving...' : 'Save Stitching Update'}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
