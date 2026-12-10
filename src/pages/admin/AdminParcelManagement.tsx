import React, { useCallback, useEffect, useState } from 'react';
import { Check, Clock, Search, Truck, UserPlus, X } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/format';
import type {
  DeliveryAssignmentRecord,
  ParcelRecord,
  ParcelStatus,
  StaffMember,
} from '../../shared/types';

const PARCEL_STATUSES: ParcelStatus[] = [
  'Order Confirmed',
  'Preparing',
  'Packed',
  'Dispatched',
  'Out for Delivery',
  'Delivered',
  'Delivery Failed',
  'Return Requested',
  'Returned',
];

function statusBadgeClass(st: ParcelStatus): string {
  switch (st) {
    case 'Delivered':
      return 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]';
    case 'Delivery Failed':
    case 'Returned':
      return 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]';
    case 'Return Requested':
      return 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03] dark:text-[#FDE68A]';
    case 'Dispatched':
    case 'Out for Delivery':
      return 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]';
    default:
      return 'bg-[#F3F4F6] text-[#374151] dark:bg-[#27272C] dark:text-[#D1D5DB]';
  }
}

export function AdminParcelManagement({
  adminToken,
  mode,
}: {
  adminToken: string;
  mode: 'parcels' | 'assignments';
}) {
  const [parcels, setParcels] = useState<ParcelRecord[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [assignments, setAssignments] = useState<DeliveryAssignmentRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedParcel, setSelectedParcel] = useState<ParcelRecord | null>(null);
  const [staffSelectMap, setStaffSelectMap] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const pParams = new URLSearchParams();
      if (search.trim()) pParams.set('q', search.trim());
      if (statusFilter) pParams.set('status', statusFilter);
      const [pRes, sRes, aRes] = await Promise.all([
        apiRequest<{ parcels: ParcelRecord[] }>(
          `/api/admin/parcels${pParams.toString() ? `?${pParams.toString()}` : ''}`,
          { token: adminToken }
        ),
        apiRequest<{ staff: StaffMember[] }>('/api/admin/staff?activeOnly=true', { token: adminToken }),
        apiRequest<{ assignments: DeliveryAssignmentRecord[] }>('/api/admin/delivery-assignments?limit=50', {
          token: adminToken,
        }),
      ]);
      setParcels(pRes.parcels);
      setStaff(sRes.staff);
      setAssignments(aRes.assignments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load parcel records.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, search, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAssignStaff = async (parcelId: number, staffCodeOrId?: string) => {
    const val = staffCodeOrId ?? staffSelectMap[parcelId] ?? '';
    if (!val) {
      setError('Select a delivery staff member first.');
      return;
    }
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ parcel: ParcelRecord }>(`/api/admin/parcels/${parcelId}/assign`, {
        method: 'POST',
        token: adminToken,
        body: val.startsWith('ZKS-') ? { staffCode: val } : { staffId: Number(val) },
      });
      setMessage(
        `Assigned ${res.parcel.parcelCode} to ${res.parcel.assignedStaffName} (${res.parcel.assignedStaffCode}).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign delivery staff.');
    }
  };

  const handleStatusChange = async (parcelId: number, status: ParcelStatus) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ parcel: ParcelRecord }>(`/api/admin/parcels/${parcelId}/status`, {
        method: 'PUT',
        token: adminToken,
        body: { status },
      });
      setMessage(`Parcel ${res.parcel.parcelCode} updated to ${res.parcel.parcelStatus}.`);
      await loadData();
      if (selectedParcel && selectedParcel.id === parcelId) {
        setSelectedParcel(res.parcel);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update parcel status.');
    }
  };

  const openHistory = async (parcelId: number) => {
    try {
      const res = await apiRequest<{ parcel: ParcelRecord }>(`/api/admin/parcels/${parcelId}`, {
        token: adminToken,
      });
      setSelectedParcel(res.parcel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load parcel history.');
    }
  };

  const unassignedParcels = parcels.filter((p) => !p.assignedStaffId && p.orderStatus !== 'Cancelled');
  const displayParcels =
    mode === 'assignments' ? parcels.filter((p) => p.orderStatus !== 'Cancelled') : parcels;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">
            {mode === 'assignments' ? 'Delivery Assignments' : 'Parcel Management'}
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            {mode === 'assignments'
              ? 'Assign parcels by Staff ID, dispatch deliveries, and monitor assignment history.'
              : 'Auto-generated Parcel IDs per customer order, full 9-stage status workflow, and delivery history.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={async () => {
              setError(null);
              try {
                const res = await apiRequest<{ syncedCount: number }>('/api/admin/parcels/sync', {
                  method: 'POST',
                  token: adminToken,
                  body: {},
                });
                setMessage(`Synced ${res.syncedCount} new parcel(s) from confirmed customer orders.`);
                await loadData();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Unable to sync parcels.');
              }
            }}
            className="w-full min-[420px]:w-auto px-3 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] rounded-lg cursor-pointer"
          >
            Sync Order Parcels
          </button>
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Parcel ID, Order, Customer, Staff ID..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full min-[420px]:w-auto px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          >
            <option value="">All Parcel Statuses</option>
            {PARCEL_STATUSES.map((st) => (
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

      {/* Unassigned Queue Highlight on Delivery Assignments tab */}
      {mode === 'assignments' && (
        <div className="p-4 sm:p-5 rounded-xl border border-[#8C1D2F]/25 bg-[#FFFFFF] dark:bg-[#16161A] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#8C1D2F]" />
              <span>Unassigned Parcels Queue ({unassignedParcels.length})</span>
            </h3>
            <span className="text-[11px] text-[#6B6862]">
              Active Delivery Staff Available: {staff.filter((s) => s.jobRole === 'delivery_person').length}
            </span>
          </div>
          {unassignedParcels.length === 0 ? (
            <p className="text-xs text-[#6B6862]">All active parcels are currently assigned to delivery staff.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {unassignedParcels.map((p) => (
                <div
                  key={p.id}
                  className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                      {p.parcelCode} · {p.orderNumber}
                    </div>
                    <div className="font-medium mt-0.5">
                      {p.customerName} ({p.customerPhone})
                    </div>
                    <div className="text-[11px] text-[#6B6862]">
                      {String(p.deliveryAddress.city || '')}, {String(p.deliveryAddress.postalCode || '')} ·{' '}
                      {formatINR(p.orderAmount)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <select
                      value={staffSelectMap[p.id] || ''}
                      onChange={(e) => setStaffSelectMap((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      className="w-full min-[380px]:w-auto max-w-full px-2.5 py-1.5 text-xs rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                    >
                      <option value="">Select Staff ID...</option>
                      {staff.map((s) => (
                        <option key={s.id} value={s.staffCode}>
                          {s.staffCode} — {s.fullName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleAssignStaff(p.id)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded cursor-pointer"
                    >
                      Assign
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Parcels Table */}
      <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
        {loading ? (
          <p className="text-xs text-[#6B6862]">Loading parcels...</p>
        ) : displayParcels.length === 0 ? (
          <p className="text-xs text-[#6B6862]">No parcels found matching your search.</p>
        ) : (
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                <th className="py-2 pr-3">Parcel / Order ID</th>
                <th className="py-2 pr-3">Customer & Delivery Address</th>
                <th className="py-2 pr-3">Products / Qty / Amount</th>
                <th className="py-2 pr-3">Assigned Staff</th>
                <th className="py-2 pr-3">Dates</th>
                <th className="py-2 pr-3">Parcel Status</th>
                <th className="py-2 text-right">History</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
              {displayParcels.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 pr-3">
                    <div className="font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                      {p.parcelCode}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-[#6B6862]">{p.orderNumber}</div>
                  </td>
                  <td className="py-3 pr-3 max-w-[230px]">
                    <div className="font-medium">{p.customerName}</div>
                    <div className="text-[11px] text-[#6B6862]">{p.customerPhone}</div>
                    <div className="text-[10px] text-[#6B6862] truncate">
                      {[p.deliveryAddress.line1, p.deliveryAddress.city, p.deliveryAddress.state, p.deliveryAddress.postalCode]
                        .filter(Boolean)
                        .join(', ')}
                    </div>
                  </td>
                  <td className="py-3 pr-3 max-w-[220px]">
                    <div className="truncate font-medium">{p.productNames}</div>
                    <div className="text-[11px] font-mono-tabular text-[#6B6862]">
                      Qty: {p.totalQuantity} · {formatINR(p.orderAmount)}
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-1.5">
                      <select
                        value={staffSelectMap[p.id] ?? p.assignedStaffCode ?? ''}
                        onChange={(e) => {
                          const code = e.target.value;
                          setStaffSelectMap((prev) => ({ ...prev, [p.id]: code }));
                          if (code) handleAssignStaff(p.id, code);
                        }}
                        className="px-2 py-1 text-[11px] rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      >
                        <option value="">Unassigned</option>
                        {staff.map((s) => (
                          <option key={s.id} value={s.staffCode}>
                            {s.staffCode} · {s.fullName}
                          </option>
                        ))}
                      </select>
                    </div>
                    {p.assignedStaffCode && (
                      <div className="text-[10px] text-[#6B6862] mt-0.5">
                        {p.assignedStaffName} ({p.assignedStaffPhone})
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-[10px] text-[#6B6862] space-y-0.5 whitespace-nowrap">
                    <div>Assigned: {p.assignedAt ? formatDate(p.assignedAt) : '—'}</div>
                    <div>Dispatched: {p.dispatchedAt ? formatDate(p.dispatchedAt) : '—'}</div>
                    <div>Delivered: {p.deliveredAt ? formatDate(p.deliveredAt) : '—'}</div>
                  </td>
                  <td className="py-3 pr-3">
                    <select
                      value={p.parcelStatus}
                      onChange={(e) => handleStatusChange(p.id, e.target.value as ParcelStatus)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border border-transparent cursor-pointer ${statusBadgeClass(
                        p.parcelStatus
                      )}`}
                    >
                      {PARCEL_STATUSES.map((st) => (
                        <option key={st} value={st} className="bg-white text-black dark:bg-[#16161A] dark:text-white">
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openHistory(p.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer"
                    >
                      <Clock className="w-3 h-3" />
                      <span>Log</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Assignment Audit Log (shown in Delivery Assignments view) */}
      {mode === 'assignments' && assignments.length > 0 && (
        <div className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#8C1D2F]" />
            <span>Recent Delivery Assignment Log</span>
          </h3>
          <div className="space-y-2 text-xs max-h-60 overflow-y-auto">
            {assignments.map((a) => (
              <div
                key={a.id}
                className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC]/60 dark:border-[#27272C] flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <strong className="font-mono-tabular">{a.parcelCode}</strong> ({a.orderNumber}) →{' '}
                  <span className="font-semibold">
                    {a.staffName} ({a.staffCode})
                  </span>
                  {a.isCurrent ? (
                    <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-[#DCFCE7] text-[#166534]">
                      Active
                    </span>
                  ) : (
                    <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-[#F3F4F6] text-[#4B5563]">
                      Reassigned
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-[#6B6862]">
                  Assigned {formatDate(a.assignedAt)} by {a.assignedBy}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Parcel History Modal */}
      {selectedParcel && (
        <div className="fixed inset-0 z-50 bg-black/50 overflow-y-auto flex items-center justify-center p-3 sm:p-4">
          <div className="my-auto w-full max-w-lg rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-semibold">
                  Parcel History · {selectedParcel.parcelCode}
                </h3>
                <p className="text-xs text-[#6B6862]">
                  Order {selectedParcel.orderNumber} · {selectedParcel.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedParcel(null)}
                className="p-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              {(selectedParcel.history || []).map((h) => (
                <div
                  key={h.id}
                  className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]"
                >
                  <div className="flex items-center justify-between font-medium">
                    <span>{h.status}</span>
                    <span className="text-[10px] text-[#6B6862]">{formatDate(h.createdAt)}</span>
                  </div>
                  {h.note && <p className="text-[11px] text-[#6B6862] mt-1">{h.note}</p>}
                  <div className="text-[10px] text-[#6B6862] mt-1">
                    {h.staffCode ? `Staff: ${h.staffCode} · ` : ''}By: {h.actorEmail}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
