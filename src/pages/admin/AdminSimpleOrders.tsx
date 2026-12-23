import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Loader2,
  MapPin,
  RefreshCw,
  Ruler,
  Search,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/format';
import { getGoogleMapsOpenUrl } from '../../shared/checkoutValidation';
import {
  formatGuaranteeDate,
  formatGuaranteeDateTime,
  type DeliveryGuaranteeSummary,
} from '../../shared/deliveryGuarantee';
import {
  MANUAL_ORDER_STATUSES,
  type OrderStatusHistoryItem,
  type ReturnPolicyConfig,
} from '../../shared/types';
import { SmartImage } from '../../components/SmartImage';
import { IpAddressInput } from '../../components/IpAddressInput';
import { validateOptionalIpAddress } from '../../shared/ipAddress';
import { AdminReturnManagement } from './AdminReturnManagement';

interface Props {
  token: string;
  onRefresh: () => Promise<void> | void;
}

interface SimpleOrderItem {
  id: number;
  product_name: string;
  product_type?: string;
  size_code: string;
  color_name: string;
  color_hex?: string;
  color_image_url?: string;
  fabric_selected?: string;
  tailor_name?: string;
  quantity: number;
  unit_price: number;
  dress_cost_unit?: number;
  delivery_charge_unit?: number;
  customization_notes?: string;
  pricing_mode?: string;
}

interface SimpleOrderMeasurement {
  id: number;
  order_item_id: number;
  size_mode?: string;
  standard_size?: string;
  chest?: string;
  waist?: string;
  hips?: string;
  shoulder?: string;
  sleeve_length?: string;
  dress_length?: string;
  neck_depth?: string;
  armhole?: string;
  other_measurements?: string;
  custom_notes?: string;
  status?: string;
}

interface SimpleOrderCustomization {
  id: number;
  order_item_id: number;
  neck_change?: string;
  sleeve_change?: string;
  length_change?: string;
  fabric_preference?: string;
  special_instructions?: string;
  extra_charge?: number;
  status?: string;
}

interface SimpleOrderRecord {
  id: number;
  order_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  subtotal?: number;
  dressPrice?: number;
  discount_total?: number;
  tax_total?: number;
  packaging_charge?: number;
  total_amount: number;
  amount_paid: number;
  remaining_balance?: number;
  payment_status: 'pending' | 'advance_paid' | 'paid' | 'partially_refunded' | 'refunded' | 'failed';
  paymentMethod?: string;
  order_status: string;
  delivered_at?: string | null;
  orderPricingType: string;
  created_at: string;
  order_confirmed_at?: string | null;
  promised_delivery_deadline?: string | null;
  delivery_charge?: number;
  original_delivery_charge?: number;
  deliveryGuarantee?: DeliveryGuaranteeSummary | null;
  customerIpAddress?: string;
  deliveryIpAddress?: string;
  pickupLocationCoordinates?: string;
  customerNotes?: string[];
  deliveryAddress?: {
    fullName?: string;
    phone?: string;
    email?: string;
    fullDeliveryAddress?: string;
    houseFlatNumber?: string;
    streetArea?: string;
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
    pickupLocationCoordinates?: string;
    ipAddress?: string;
    notes?: string;
  };
  items: SimpleOrderItem[];
  measurements?: SimpleOrderMeasurement[];
  customizations?: SimpleOrderCustomization[];
  statusHistory?: OrderStatusHistoryItem[];
  returnSummary: {
    returnId: number;
    returnNumber: string;
    requestType: string;
    reasonCode: string;
    reasonLabel: string;
    status: string;
    refundStatus: string;
    refundCalculation: {
      customerPaidAmount: number;
      applicableDeductions: number;
      finalRefundAmount: number;
      deductionReason: string;
      policyNotice: string;
    } | null;
  } | null;
}

const ORDER_STATUS_OPTIONS: readonly string[] = MANUAL_ORDER_STATUSES;
const PAYMENT_STATUS_OPTIONS = ['pending', 'paid', 'partially_refunded', 'refunded', 'failed'];

function getOrderStatusBadgeClass(status: string): string {
  const s = status.toLowerCase();
  if (s === 'delivered') {
    return 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]';
  }
  if (s === 'cancelled' || s === 'returned' || s === 'refunded') {
    return 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]';
  }
  if (s === 'shipped' || s === 'out for delivery' || s === 'ready for dispatch') {
    return 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A5F] dark:text-[#BFDBFE]';
  }
  if (s === 'preparing' || s === 'packing' || s === 'stitching' || s === 'order confirmed') {
    return 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#452F0C] dark:text-[#FDE68A]';
  }
  return 'bg-[#EFECE6] text-[#141413] dark:bg-[#23232A] dark:text-[#F5F3EE]';
}

function formatDeliveryAddressLines(addr?: SimpleOrderRecord['deliveryAddress']): string[] {
  if (!addr) return [];
  const line1 = [addr.houseFlatNumber || addr.line1, addr.streetArea || addr.line2]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(', ');
  const fullOnly = String(addr.fullDeliveryAddress || '').trim();
  const line2 = [addr.city, addr.state, addr.postalCode]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(', ');
  const lines: string[] = [];
  if (line1) {
    lines.push(line1);
  } else if (fullOnly) {
    lines.push(fullOnly);
  }
  if (line2) lines.push(line2);
  if (addr.country && lines.length > 0 && !lines.join(' ').toLowerCase().includes(addr.country.toLowerCase())) {
    lines.push(String(addr.country));
  }
  return lines;
}

function extractMeasurementEntries(m?: SimpleOrderMeasurement): Array<{ label: string; value: string }> {
  if (!m) return [];
  const pairs: Array<[string, string | undefined]> = [
    ['Mode', m.size_mode === 'standard' ? `Standard${m.standard_size ? ` (${m.standard_size})` : ''}` : m.size_mode === 'custom' ? 'Custom' : m.size_mode],
    ['Chest', m.chest],
    ['Waist', m.waist],
    ['Hips', m.hips],
    ['Shoulder', m.shoulder],
    ['Sleeve', m.sleeve_length],
    ['Length', m.dress_length],
    ['Neck Depth', m.neck_depth],
    ['Armhole', m.armhole],
    ['Other', m.other_measurements],
  ];
  return pairs
    .filter(([, val]) => Boolean(val && String(val).trim()))
    .map(([label, val]) => ({ label, value: String(val).trim() }));
}

function getOrderNotesList(ord: SimpleOrderRecord): string[] {
  if (Array.isArray(ord.customerNotes) && ord.customerNotes.length > 0) {
    return ord.customerNotes;
  }
  const set = new Set<string>();
  for (const addrNote of [ord.deliveryAddress?.notes]) {
    if (addrNote && String(addrNote).trim()) set.add(String(addrNote).trim());
  }
  for (const item of ord.items || []) {
    if (item.customization_notes && item.customization_notes.trim()) {
      set.add(item.customization_notes.trim());
    }
  }
  for (const m of ord.measurements || []) {
    if (m.custom_notes && m.custom_notes.trim()) {
      set.add(m.custom_notes.trim());
    }
  }
  for (const c of ord.customizations || []) {
    if (c.special_instructions && c.special_instructions.trim()) {
      set.add(c.special_instructions.trim());
    }
  }
  return Array.from(set);
}

export function AdminSimpleOrders({ token, onRefresh }: Props) {
  const [subTab, setSubTab] = useState<'orders' | 'returns' | 'policy'>('orders');
  const [orders, setOrders] = useState<SimpleOrderRecord[]>([]);
  const [policy, setPolicy] = useState<ReturnPolicyConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<SimpleOrderRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [savingId, setSavingId] = useState<number | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedOrderNo, setCopiedOrderNo] = useState<string | null>(null);
  const [copiedOrderIpId, setCopiedOrderIpId] = useState<number | null>(null);
  const [editingIpOrderId, setEditingIpOrderId] = useState<number | null>(null);
  const [draftIpAddress, setDraftIpAddress] = useState('');
  const [savingIpOrderId, setSavingIpOrderId] = useState<number | null>(null);
  const [ipSaveError, setIpSaveError] = useState<string | null>(null);
  const [draftStatusById, setDraftStatusById] = useState<Record<number, string>>({});
  const [draftPaymentById, setDraftPaymentById] = useState<Record<number, string>>({});
  const [draftNoteById, setDraftNoteById] = useState<Record<number, string>>({});

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ orders: SimpleOrderRecord[]; returnPolicy: ReturnPolicyConfig }>(
        '/api/admin/simple-orders',
        { token }
      );
      setOrders(res.orders);
      setPolicy(res.returnPolicy);
      if (selectedOrderId !== null) {
        const refreshed = res.orders.find((o) => o.id === selectedOrderId) || null;
        if (refreshed) setSelectedOrderDetail(refreshed);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load orders from server.');
    } finally {
      setLoading(false);
    }
  }, [token, selectedOrderId]);

  useEffect(() => {
    loadOrders().catch(() => {});
  }, [loadOrders]);

  useEffect(() => {
    if (selectedOrderId === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedOrderId(null);
        setSelectedOrderDetail(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrderId]);

  const openOrderDetails = async (ord: SimpleOrderRecord) => {
    setSelectedOrderId(ord.id);
    setSelectedOrderDetail(ord);
    setLoadingDetail(true);
    try {
      const res = await apiRequest<{ order: SimpleOrderRecord }>(`/api/admin/simple-orders/${ord.id}`, {
        token,
      });
      if (res.order) {
        setSelectedOrderDetail(res.order);
        setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)));
      }
    } catch {
      // Keep the already-loaded list record visible if the refresh call fails temporarily.
    } finally {
      setLoadingDetail(false);
    }
  };

  const closeOrderDetails = () => {
    setSelectedOrderId(null);
    setSelectedOrderDetail(null);
    setEditingIpOrderId(null);
    setDraftIpAddress('');
    setIpSaveError(null);
  };

  const handleCopyOrderNumber = async (orderNo: string) => {
    try {
      await navigator.clipboard.writeText(orderNo);
      setCopiedOrderNo(orderNo);
      window.setTimeout(() => setCopiedOrderNo((prev) => (prev === orderNo ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failures in restricted iframes.
    }
  };

  const handleCopyOrderIp = async (orderId: number, ipValue: string) => {
    try {
      await navigator.clipboard.writeText(ipValue);
      setCopiedOrderIpId(orderId);
      window.setTimeout(() => setCopiedOrderIpId((prev) => (prev === orderId ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failures in restricted iframes.
    }
  };

  const handleSaveOrderIp = async (orderId: number) => {
    const validation = validateOptionalIpAddress(draftIpAddress);
    if (validation.error) {
      setIpSaveError(validation.error);
      return;
    }
    setSavingIpOrderId(orderId);
    setIpSaveError(null);
    setToast(null);
    try {
      const res = await apiRequest<{ updated: boolean; deliveryIpAddress: string; order?: SimpleOrderRecord }>(
        `/api/admin/orders/${orderId}/ip-address`,
        {
          method: 'PUT',
          token,
          body: { ipAddress: validation.value },
        }
      );
      if (res.order) {
        setSelectedOrderDetail(res.order);
        setOrders((prev) => prev.map((o) => (o.id === res.order!.id ? res.order! : o)));
      }
      setEditingIpOrderId(null);
      setDraftIpAddress('');
      setToast(res.deliveryIpAddress ? 'Order IP address saved.' : 'Order IP address cleared.');
      await onRefresh();
    } catch (err) {
      setIpSaveError(err instanceof Error ? err.message : 'Unable to save IP address.');
    } finally {
      setSavingIpOrderId(null);
    }
  };

  const handleManualUpdate = async (orderId: number, orderStatus: string, paymentStatus: string) => {
    setSavingId(orderId);
    setToast(null);
    try {
      const statusNote = (draftNoteById[orderId] || '').trim();
      await apiRequest(`/api/admin/orders/${orderId}/simple-update`, {
        method: 'PUT',
        token,
        body: { orderStatus, paymentStatus, statusNote: statusNote || undefined },
      });
      setDraftNoteById((prev) => ({ ...prev, [orderId]: '' }));
      setToast(`Order updated (${orderStatus} · ${paymentStatus}).`);
      await Promise.all([loadOrders(), onRefresh()]);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to update order status.');
    } finally {
      setSavingId(null);
    }
  };

  const handleMarkDeliveryRefunded = async (orderId: number) => {
    setSavingId(orderId);
    setToast(null);
    try {
      await apiRequest(`/api/admin/orders/${orderId}/mark-delivery-refunded`, {
        method: 'POST',
        token,
      });
      setToast('Delayed parcel delivery fee refund marked as Refunded.');
      await Promise.all([loadOrders(), onRefresh()]);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to mark delivery fee refund.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policy) return;
    setSavingPolicy(true);
    setToast(null);
    try {
      const res = await apiRequest<{ policy: ReturnPolicyConfig }>('/api/admin/return-policy', {
        method: 'PUT',
        token,
        body: policy,
      });
      setPolicy(res.policy);
      setToast('Return policy & refund adjustment rules saved.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const statusFilterOptions = useMemo(() => {
    const set = new Set<string>(ORDER_STATUS_OPTIONS);
    for (const o of orders) {
      if (o.order_status && o.order_status.trim()) set.add(o.order_status.trim());
    }
    return Array.from(set);
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((ord) => {
      if (statusFilter !== 'all' && ord.order_status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        String(ord.order_number || '').toLowerCase().includes(q) ||
        String(ord.customer_name || '').toLowerCase().includes(q) ||
        String(ord.customer_phone || '').toLowerCase().includes(q) ||
        String(ord.customer_email || '').toLowerCase().includes(q)
      );
    });
  }, [orders, searchQuery, statusFilter]);

  const hasActiveFilter = searchQuery.trim().length > 0 || statusFilter !== 'all';
  const activeOrder = selectedOrderDetail;

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-2xl font-semibold">Orders List & Return Refunds</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Real-time customer orders with unique 7-digit order numbers. Click any order to view full details and update status.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadOrders().catch(() => {})}
          disabled={loading}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs font-medium hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24] cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
        <button
          type="button"
          onClick={() => setSubTab('orders')}
          className={`px-3.5 py-2 rounded-md text-xs font-medium cursor-pointer ${
            subTab === 'orders'
              ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
              : 'bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]'
          }`}
        >
          All Orders ({orders.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('returns')}
          className={`px-3.5 py-2 rounded-md text-xs font-medium cursor-pointer ${
            subTab === 'returns'
              ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
              : 'bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]'
          }`}
        >
          Return & Refund Workflow
        </button>
        <button
          type="button"
          onClick={() => setSubTab('policy')}
          className={`px-3.5 py-2 rounded-md text-xs font-medium cursor-pointer ${
            subTab === 'policy'
              ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
              : 'bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]'
          }`}
        >
          Return Deduction Policy (-₹{policy?.normalOrderDeductionAmount ?? 50})
        </button>
      </div>

      {toast && (
        <div className="p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#BBF7D0] text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
          {errorMsg}
        </div>
      )}

      {subTab === 'returns' ? (
        <AdminReturnManagement adminToken={token} onDataUpdated={onRefresh} />
      ) : subTab === 'policy' && policy ? (
        <form
          onSubmit={handleSavePolicy}
          className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] max-w-2xl space-y-4 text-xs"
        >
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-[#8C1D2F]" />
            <h3 className="font-display text-lg font-semibold">Return Refund Calculation Policy</h3>
          </div>

          <div className="p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24] space-y-3">
            <label className="flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={policy.normalOrderDeductionEnabled}
                onChange={(e) =>
                  setPolicy({ ...policy, normalOrderDeductionEnabled: e.target.checked })
                }
              />
              <span>Enable ₹50 handling deduction on eligible voluntary returns (where legally permitted)</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[#6B6862] mb-1">Voluntary Return Handling Deduction (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={policy.normalOrderDeductionAmount}
                  onChange={(e) =>
                    setPolicy({ ...policy, normalOrderDeductionAmount: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[#6B6862] mb-1">Normal Policy Disclosure Text</label>
                <input
                  type="text"
                  value={policy.normalOrderPolicyText}
                  onChange={(e) => setPolicy({ ...policy, normalOrderPolicyText: e.target.value })}
                  className="w-full px-3 py-2 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24] space-y-3">
            <label className="flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={policy.taskOrderDeductionEnabled}
                onChange={(e) =>
                  setPolicy({ ...policy, taskOrderDeductionEnabled: e.target.checked })
                }
              />
              <span>Apply return deduction on Special Task-Completion Price orders</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[#6B6862] mb-1">Task Order Return Deduction (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={policy.taskOrderDeductionAmount}
                  onChange={(e) =>
                    setPolicy({ ...policy, taskOrderDeductionAmount: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[#6B6862] mb-1">Task Order Policy Text</label>
                <input
                  type="text"
                  value={policy.taskOrderPolicyText}
                  onChange={(e) => setPolicy({ ...policy, taskOrderPolicyText: e.target.value })}
                  className="w-full px-3 py-2 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={policy.exemptStatutoryDefects}
              onChange={(e) => setPolicy({ ...policy, exemptStatutoryDefects: e.target.checked })}
            />
            <span>
              Guarantee ₹0 deduction for damaged, wrong, or defective items (Statutory Consumer Protection)
            </span>
          </label>

          <button
            type="submit"
            disabled={savingPolicy}
            className="px-4 py-2.5 rounded-md bg-[#8C1D2F] text-white font-medium cursor-pointer disabled:opacity-50"
          >
            {savingPolicy ? 'Saving...' : 'Save Return Policy'}
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          {/* Search & Status Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#8E8980] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by 7-digit order number, customer name, or phone..."
                aria-label="Search orders by order number, customer name, or phone"
                className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter orders by status"
              className="min-h-[40px] px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs sm:w-52 max-w-full"
            >
              <option value="all">All Statuses</option>
              {statusFilterOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
                className="min-h-[40px] px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24] cursor-pointer shrink-0"
              >
                Reset
              </button>
            )}

            <span className="text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97] shrink-0">
              {filteredOrders.length} / {orders.length} orders
            </span>
          </div>

          {loading ? (
            <div className="p-10 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-center text-xs text-[#6B6862] flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading real customer orders...</span>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="p-10 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-center space-y-2">
              <p className="text-sm font-medium text-[#141413] dark:text-[#F5F3EE]">
                {hasActiveFilter ? 'No orders match your search or status filter.' : 'No customer orders found yet.'}
              </p>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                {hasActiveFilter
                  ? 'Try another 7-digit order number, name, phone number, or select All Statuses.'
                  : 'New customer orders placed through checkout will automatically appear here with unique 7-digit order numbers.'}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop & Tablet Table View */}
              <div className="hidden md:block rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-x-auto">
                <table className="w-full min-w-[920px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] text-[11px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                      <th className="py-3 px-4 font-semibold">Order Number</th>
                      <th className="py-3 px-3 font-semibold">Customer Name</th>
                      <th className="py-3 px-3 font-semibold">Phone Number</th>
                      <th className="py-3 px-3 font-semibold">Email Address</th>
                      <th className="py-3 px-3 font-semibold">Product Details</th>
                      <th className="py-3 px-3 font-semibold">Order Date</th>
                      <th className="py-3 px-3 font-semibold">Order Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                    {filteredOrders.map((ord) => {
                      const firstItem = ord.items[0];
                      const firstMeasurement = ord.measurements?.find((m) => m.order_item_id === firstItem?.id) || ord.measurements?.[0];
                      const extraCount = Math.max(0, ord.items.length - 1);
                      const isDelayed = Boolean(ord.deliveryGuarantee?.isDelayed);
                      return (
                        <tr
                          key={ord.id}
                          onClick={() => openOrderDetails(ord)}
                          className="hover:bg-[#FAF9F7] dark:hover:bg-[#1B1B21] transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-4 align-top whitespace-nowrap">
                            <div className="font-mono-tabular font-bold text-sm text-[#141413] dark:text-[#F5F3EE]">
                              {ord.order_number}
                            </div>
                            <div className="text-[10px] text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                              {String(ord.paymentMethod || 'COD').toUpperCase()} · {ord.payment_status.replace(/_/g, ' ')}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 align-top">
                            <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                              {ord.customer_name}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 align-top font-mono-tabular whitespace-nowrap text-[#3F3C37] dark:text-[#D5D1C8]">
                            {ord.customer_phone}
                          </td>
                          <td className="py-3.5 px-3 align-top text-[#57544F] dark:text-[#B5B0A8] break-all max-w-[200px]">
                            {ord.customer_email}
                          </td>
                          <td className="py-3.5 px-3 align-top">
                            {firstItem ? (
                              <div className="flex items-start gap-2.5 min-w-[220px]">
                                {firstItem.color_image_url ? (
                                  <div className="w-10 h-12 rounded overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#27272C]">
                                    <SmartImage
                                      src={firstItem.color_image_url}
                                      alt={firstItem.product_name}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                ) : (
                                  <div className="w-10 h-12 rounded bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0" />
                                )}
                                <div className="min-w-0 space-y-0.5">
                                  <div className="font-medium text-[#141413] dark:text-[#F5F3EE] line-clamp-1">
                                    {firstItem.product_name}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                                    {firstItem.color_name && (
                                      <span className="inline-flex items-center gap-1">
                                        {firstItem.color_hex && (
                                          <span
                                            className="w-2.5 h-2.5 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                                            style={{ backgroundColor: firstItem.color_hex }}
                                          />
                                        )}
                                        <span>{firstItem.color_name}</span>
                                      </span>
                                    )}
                                    <span>
                                      ·{' '}
                                      {firstMeasurement && firstMeasurement.size_mode === 'custom'
                                        ? 'Custom Measurements'
                                        : `Size ${firstItem.size_code}`}
                                    </span>
                                    <span>· Qty {firstItem.quantity}</span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[11px]">
                                    <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                      {formatINR(firstItem.unit_price * firstItem.quantity)}
                                    </span>
                                    {extraCount > 0 && (
                                      <span className="text-[#8C1D2F] dark:text-[#E06D7E] font-medium">
                                        +{extraCount} more item{extraCount > 1 ? 's' : ''}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <span className="text-[#6B6862]">No items recorded</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 align-top whitespace-nowrap text-[#57544F] dark:text-[#B5B0A8]">
                            <div>{formatDate(ord.order_confirmed_at || ord.created_at)}</div>
                            <div className="font-mono-tabular text-[11px] font-semibold text-[#141413] dark:text-[#F5F3EE] mt-0.5">
                              Total: {formatINR(ord.total_amount)}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 align-top whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${getOrderStatusBadgeClass(
                                ord.order_status
                              )}`}
                            >
                              {ord.order_status}
                            </span>
                            {isDelayed && (
                              <div className="mt-1 text-[10px] font-semibold text-[#DC2626] dark:text-[#FCA5A5]">
                                4-Day Guarantee Delayed
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openOrderDetails(ord);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#1E1E24] hover:border-[#8C1D2F] hover:text-[#8C1D2F] text-[11px] font-medium cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List View (zero horizontal overflow) */}
              <div className="md:hidden space-y-3">
                {filteredOrders.map((ord) => {
                  const firstItem = ord.items[0];
                  const firstMeasurement = ord.measurements?.find((m) => m.order_item_id === firstItem?.id) || ord.measurements?.[0];
                  const extraCount = Math.max(0, ord.items.length - 1);
                  return (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => openOrderDetails(ord)}
                      className="w-full text-left p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3 cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono-tabular font-bold text-sm text-[#141413] dark:text-[#F5F3EE]">
                          #{ord.order_number}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${getOrderStatusBadgeClass(
                            ord.order_status
                          )}`}
                        >
                          {ord.order_status}
                        </span>
                      </div>

                      <div className="space-y-0.5 text-xs min-w-0">
                        <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] break-words">
                          {ord.customer_name}
                        </div>
                        <div className="font-mono-tabular text-[#57544F] dark:text-[#B5B0A8]">
                          {ord.customer_phone}
                        </div>
                        <div className="text-[#6B6862] dark:text-[#A39F97] break-all">
                          {ord.customer_email}
                        </div>
                      </div>

                      {firstItem && (
                        <div className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]">
                          {firstItem.color_image_url && (
                            <div className="w-11 h-14 rounded overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                              <SmartImage
                                src={firstItem.color_image_url}
                                alt={firstItem.product_name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}
                          <div className="min-w-0 flex-1 text-xs space-y-0.5">
                            <div className="font-medium text-[#141413] dark:text-[#F5F3EE] break-words">
                              {firstItem.product_name}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                              {firstItem.color_name && <span>{firstItem.color_name} ·</span>}
                              <span>
                                {firstMeasurement && firstMeasurement.size_mode === 'custom'
                                  ? 'Custom Measurements'
                                  : `Size ${firstItem.size_code}`}
                              </span>
                              <span>· Qty {firstItem.quantity}</span>
                            </div>
                            <div className="font-mono-tabular font-semibold text-[#141413] dark:text-[#F5F3EE]">
                              {formatINR(firstItem.unit_price * firstItem.quantity)}
                              {extraCount > 0 ? ` (+${extraCount} more)` : ''}
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8E4DC]/70 dark:border-[#27272C]/70 text-xs">
                        <span className="text-[#6B6862] dark:text-[#A39F97]">
                          {formatDate(ord.order_confirmed_at || ord.created_at)}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                          <span>Total {formatINR(ord.total_amount)}</span>
                          <Eye className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Complete Order Details Modal */}
      {activeOrder && (() => {
        const ord = activeOrder;
        const addressLines = formatDeliveryAddressLines(ord.deliveryAddress);
        const coords = String(
          ord.pickupLocationCoordinates || ord.deliveryAddress?.pickupLocationCoordinates || ''
        ).trim();
        const mapsUrl = coords ? getGoogleMapsOpenUrl(coords) : null;
        const notesList = getOrderNotesList(ord);
        const dg = ord.deliveryGuarantee;
        const confirmedAt = dg?.orderConfirmedAt || ord.order_confirmed_at || ord.created_at;
        const deadline = dg?.promisedDeliveryDeadline || ord.promised_delivery_deadline;
        const isEligible = dg ? dg.eligible : true;
        const isDelayed = Boolean(isEligible && dg?.isDelayed);
        const itemsTotal = ord.items.reduce(
          (s, it) => s + Number(it.unit_price || 0) * Math.max(1, Number(it.quantity || 1)),
          0
        );
        const deliveryFee = Number(ord.delivery_charge || 0);
        const dressPrice =
          typeof ord.dressPrice === 'number' && ord.dressPrice > 0
            ? ord.dressPrice
            : Number(ord.subtotal || 0) > 0
              ? Number(ord.subtotal)
              : Math.max(0, itemsTotal - deliveryFee);

        let benefitLabel = 'On schedule';
        if (!isEligible) {
          benefitLabel = 'Not covered (Product unavailable for 4-day guarantee)';
        } else if (dg?.deliveryRefundStatus === 'waived_cod') {
          benefitLabel = `Free Delivery Applied — ${formatINR(dg.waivedDeliveryAmount)} waived on COD (₹0 Delivery)`;
        } else if (dg?.deliveryRefundStatus === 'eligible_for_refund') {
          benefitLabel = `Eligible for Delivery Refund (${formatINR(dg.deliveryRefundEligibleAmount)})`;
        } else if (dg?.deliveryRefundStatus === 'refunded') {
          benefitLabel = `Delivery Fee Refunded (${formatINR(dg.deliveryRefundEligibleAmount)})`;
        } else if (isDelayed) {
          benefitLabel = 'Free Parcel Benefit Applied (₹0 Delivery)';
        }

        return (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-5"
            onClick={closeOrderDetails}
            role="dialog"
            aria-modal="true"
            aria-label={`Order details for ${ord.order_number}`}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl max-h-[92dvh] rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#141418] text-[#141413] dark:text-[#F5F3EE] shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Modal Header */}
              <div className="px-4 sm:px-6 py-4 border-b border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-start justify-between gap-3 shrink-0 bg-[#FAF9F7] dark:bg-[#101014]">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-mono-tabular text-lg sm:text-xl font-bold tracking-wide">
                      Order #{ord.order_number}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleCopyOrderNumber(ord.order_number)}
                      aria-label="Copy order number"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#1B1B21] text-[10px] font-medium cursor-pointer"
                    >
                      {copiedOrderNo === ord.order_number ? (
                        <>
                          <Check className="w-3 h-3 text-[#15803D]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${getOrderStatusBadgeClass(
                        ord.order_status
                      )}`}
                    >
                      {ord.order_status}
                    </span>
                    {loadingDetail && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6B6862]" />}
                  </div>
                  <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                    Order Date: <strong className="text-[#141413] dark:text-[#F5F3EE]">{formatGuaranteeDateTime(confirmedAt)}</strong> ·{' '}
                    {String(ord.paymentMethod || 'COD').toUpperCase()} ({ord.payment_status.replace(/_/g, ' ')})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeOrderDetails}
                  aria-label="Close order details"
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5 text-xs">
                {/* Customer Information & Delivery Address */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                      Customer Information
                    </div>
                    <div className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] break-words">
                      {ord.customer_name}
                    </div>
                    <div className="font-mono-tabular text-[#3F3C37] dark:text-[#D5D1C8]">
                      Phone: {ord.customer_phone}
                    </div>
                    <div className="text-[#57544F] dark:text-[#B5B0A8] break-all">
                      Email: {ord.customer_email}
                    </div>
                    {ord.customerIpAddress && (
                      <div className="pt-1 text-[10px] text-[#6B6862] font-mono-tabular">
                        Order Security IP: {ord.customerIpAddress}
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                      Delivery Address
                    </div>
                    {addressLines.length > 0 ? (
                      <div className="space-y-0.5 text-[#3F3C37] dark:text-[#D5D1C8] break-words">
                        {addressLines.map((line, i) => (
                          <div key={i}>{line}</div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[#6B6862]">No delivery address recorded.</div>
                    )}
                    {coords && (
                      <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <MapPin className="w-3 h-3 text-[#8C1D2F] shrink-0" />
                        <span className="font-mono-tabular break-all">{coords}</span>
                        {mapsUrl && (
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#8C1D2F] dark:text-[#E06D7E] hover:underline font-medium"
                          >
                            <span>Open in Maps</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}
                    {(() => {
                      const savedIp = String(
                        ord.deliveryIpAddress || ord.deliveryAddress?.ipAddress || ''
                      ).trim();
                      const isEditingIp = editingIpOrderId === ord.id;
                      return (
                        <div className="pt-2 mt-2 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                              IP Address
                            </span>
                            {!isEditingIp && (
                              <div className="flex items-center gap-1.5">
                                {savedIp && (
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyOrderIp(ord.id, savedIp)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#1B1B21] text-[10px] font-medium cursor-pointer"
                                  >
                                    {copiedOrderIpId === ord.id ? (
                                      <>
                                        <Check className="w-3 h-3 text-[#15803D]" />
                                        <span>Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" />
                                        <span>Copy</span>
                                      </>
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingIpOrderId(ord.id);
                                    setDraftIpAddress(savedIp);
                                    setIpSaveError(null);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#1B1B21] text-[10px] font-medium text-[#8C1D2F] dark:text-[#E06D7E] cursor-pointer"
                                >
                                  <span>{savedIp ? 'Edit' : 'Add'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                          {!isEditingIp ? (
                            <div className="text-[11px] font-mono-tabular text-[#3F3C37] dark:text-[#D5D1C8] break-all">
                              {savedIp || <span className="font-sans text-[#6B6862]">Not provided</span>}
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <IpAddressInput
                                id={`admin-order-ip-${ord.id}`}
                                label=""
                                value={draftIpAddress}
                                onChange={(next) => {
                                  setDraftIpAddress(next);
                                  setIpSaveError(null);
                                }}
                                helperText="Reference only — not treated as a physical delivery location."
                                inputClassName="w-full px-2.5 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#1B1B21] text-[#141413] dark:text-[#F5F3EE]"
                                compact
                                onNotify={(msg) => setToast(msg)}
                              />
                              {ipSaveError && (
                                <p className="text-[11px] text-[#DC2626] dark:text-[#FCA5A5]">{ipSaveError}</p>
                              )}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={savingIpOrderId === ord.id}
                                  onClick={() => void handleSaveOrderIp(ord.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                                >
                                  {savingIpOrderId === ord.id ? 'Saving…' : 'Save IP'}
                                </button>
                                <button
                                  type="button"
                                  disabled={savingIpOrderId === ord.id}
                                  onClick={() => {
                                    setEditingIpOrderId(null);
                                    setDraftIpAddress('');
                                    setIpSaveError(null);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] text-[11px] font-medium cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Ordered Products & Measurements */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                      Product Details ({ord.items.length})
                    </h4>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        ord.orderPricingType === 'task_completion'
                          ? 'bg-[#8C1D2F]/15 text-[#8C1D2F] dark:text-[#FCA5A5]'
                          : 'bg-[#EFECE6] dark:bg-[#23232A] text-[#57544F] dark:text-[#B5B0A8]'
                      }`}
                    >
                      {ord.orderPricingType === 'task_completion'
                        ? 'ZENZE UNLOCK Price'
                        : 'Normal Dress Price'}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {ord.items.map((item) => {
                      const itemMeas = ord.measurements?.find((m) => m.order_item_id === item.id);
                      const measEntries = extractMeasurementEntries(itemMeas);
                      const itemCustom = ord.customizations?.find((c) => c.order_item_id === item.id);
                      return (
                        <div
                          key={item.id}
                          className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5"
                        >
                          <div className="flex items-start gap-3">
                            {item.color_image_url ? (
                              <div className="w-16 h-20 rounded-lg overflow-hidden shrink-0 border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6] dark:bg-[#1E1E24]">
                                <SmartImage
                                  src={item.color_image_url}
                                  alt={`${item.product_name}${item.color_name ? ` (${item.color_name})` : ''}`}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            ) : (
                              <div className="w-16 h-20 rounded-lg bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0" />
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="font-semibold text-sm text-[#141413] dark:text-[#F5F3EE] break-words">
                                {item.product_name}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                                {item.color_name && (
                                  <span className="inline-flex items-center gap-1.5">
                                    {item.color_hex && (
                                      <span
                                        className="w-2.5 h-2.5 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                                        style={{ backgroundColor: item.color_hex }}
                                      />
                                    )}
                                    <span>
                                      Colour: <strong className="text-[#141413] dark:text-[#F5F3EE]">{item.color_name}</strong>
                                    </span>
                                  </span>
                                )}
                                <span>
                                  Size: <strong className="text-[#141413] dark:text-[#F5F3EE]">{item.size_code}</strong>
                                </span>
                                <span>
                                  Quantity: <strong className="text-[#141413] dark:text-[#F5F3EE]">{item.quantity}</strong>
                                </span>
                                {item.fabric_selected && (
                                  <span>
                                    Fabric: <strong className="text-[#141413] dark:text-[#F5F3EE]">{item.fabric_selected}</strong>
                                  </span>
                                )}
                                {item.tailor_name && (
                                  <span>
                                    Tailor: <strong className="text-[#141413] dark:text-[#F5F3EE]">{item.tailor_name}</strong>
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-[11px] pt-0.5">
                                <span>Unit: {formatINR(item.unit_price)}</span>
                                <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                  Item Total: {formatINR(item.unit_price * item.quantity)}
                                </span>
                              </div>
                            </div>
                          </div>

                          {measEntries.length > 0 && (
                            <div className="p-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1.5">
                              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                                <Ruler className="w-3 h-3 shrink-0" />
                                <span>Stitching Measurements</span>
                                {itemMeas?.status && (
                                  <span className="ml-auto text-[#6B6862] capitalize">{itemMeas.status}</span>
                                )}
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 text-[11px] font-mono-tabular">
                                {measEntries.map((entry) => (
                                  <div key={entry.label}>
                                    <span className="text-[#6B6862]">{entry.label}: </span>
                                    <strong className="text-[#141413] dark:text-[#F5F3EE]">{entry.value}</strong>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {itemCustom && (
                            <div className="p-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1 text-[11px]">
                              <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">Customization Request</div>
                              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[#57544F] dark:text-[#B5B0A8]">
                                {itemCustom.neck_change && <span>Neck: {itemCustom.neck_change}</span>}
                                {itemCustom.sleeve_change && <span>Sleeve: {itemCustom.sleeve_change}</span>}
                                {itemCustom.length_change && <span>Length: {itemCustom.length_change}</span>}
                                {itemCustom.fabric_preference && <span>Fabric: {itemCustom.fabric_preference}</span>}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Price Breakdown */}
                <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2">
                  <h4 className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                    Price Summary
                  </h4>
                  <div className="space-y-1.5 font-mono-tabular text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#57544F] dark:text-[#B5B0A8]">Dress Price</span>
                      <span>{formatINR(dressPrice)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#57544F] dark:text-[#B5B0A8]">Delivery Charges</span>
                      <span className={isDelayed && deliveryFee === 0 ? 'text-[#15803D] dark:text-[#86EFAC] font-semibold' : ''}>
                        {deliveryFee === 0 ? 'FREE (₹0)' : formatINR(deliveryFee)}
                      </span>
                    </div>
                    {Number(ord.packaging_charge || 0) > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#57544F] dark:text-[#B5B0A8]">Packaging</span>
                        <span>{formatINR(Number(ord.packaging_charge || 0))}</span>
                      </div>
                    )}
                    {Number(ord.tax_total || 0) > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#57544F] dark:text-[#B5B0A8]">Taxes</span>
                        <span>{formatINR(Number(ord.tax_total || 0))}</span>
                      </div>
                    )}
                    {Number(ord.discount_total || 0) > 0 && (
                      <div className="flex items-center justify-between gap-2 text-[#15803D] dark:text-[#86EFAC]">
                        <span>Discount</span>
                        <span>-{formatINR(Number(ord.discount_total || 0))}</span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between gap-2 text-sm font-bold">
                      <span>Total Amount</span>
                      <span>{formatINR(ord.total_amount)}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      <span>Collected: {formatINR(ord.amount_paid)}</span>
                      <span>Payable on Delivery: {formatINR(ord.remaining_balance ?? Math.max(0, ord.total_amount - ord.amount_paid))}</span>
                    </div>
                  </div>
                </div>

                {/* Customer Notes */}
                <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                    Customer Notes
                  </div>
                  {notesList.length > 0 ? (
                    <ul className="space-y-1 text-[#3F3C37] dark:text-[#D5D1C8] break-words">
                      {notesList.map((note, idx) => (
                        <li key={idx}>• {note}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[#6B6862] dark:text-[#A39F97]">No customer notes provided.</p>
                  )}
                </div>

                {/* 4-Day Delivery Guarantee (Read-Only) */}
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                    isDelayed
                      ? 'bg-[#FEF2F2] dark:bg-[#2A1519] border-[#DC2626]/30'
                      : 'bg-[#FAF9F7] dark:bg-[#0E0E10] border-[#E8E4DC] dark:border-[#27272C]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      <Truck className={`w-3.5 h-3.5 shrink-0 ${isDelayed ? 'text-[#DC2626]' : 'text-[#8C1D2F]'}`} />
                      <span>4-Day Delivery Guarantee (Read-Only)</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        !isEligible
                          ? 'bg-[#E5E7EB] text-[#374151] dark:bg-[#27272C] dark:text-[#D1D5DB]'
                          : isDelayed
                            ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                            : 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                      }`}
                    >
                      {dg?.statusLabel || 'On Time'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-[#6B6862]">Expected Delivery</span>
                      <strong className="text-[#141413] dark:text-[#F5F3EE]">
                        {isEligible && deadline ? formatGuaranteeDate(deadline) : 'Not guaranteed'}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-[#6B6862]">Current Status</span>
                      <strong className="text-[#141413] dark:text-[#F5F3EE]">{ord.order_status}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-[#6B6862]">Benefit Status</span>
                      <strong className={isDelayed ? 'text-[#15803D] dark:text-[#86EFAC]' : 'text-[#141413] dark:text-[#F5F3EE]'}>
                        {benefitLabel}
                      </strong>
                    </div>
                  </div>
                  {dg?.deliveryRefundStatus === 'eligible_for_refund' && (
                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={savingId === ord.id}
                        onClick={() => handleMarkDeliveryRefunded(ord.id)}
                        className="px-2.5 py-1 rounded bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Mark Delivery Refunded ({formatINR(dg.deliveryRefundEligibleAmount)})
                      </button>
                    </div>
                  )}
                </div>

                {/* Return Summary */}
                {ord.returnSummary && (
                  <div className="p-3 rounded-xl bg-[#FFF8F8] dark:bg-[#231518] border border-[#8C1D2F]/30 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[#8C1D2F] dark:text-[#FCA5A5]">
                        Return {ord.returnSummary.returnNumber}:
                      </span>{' '}
                      {ord.returnSummary.reasonLabel} · Status: <strong>{ord.returnSummary.status}</strong> · Refund:{' '}
                      <strong>{ord.returnSummary.refundStatus}</strong>
                    </div>
                    {ord.returnSummary.refundCalculation && (
                      <div className="font-mono-tabular">
                        Paid {formatINR(ord.returnSummary.refundCalculation.customerPaidAmount)} − Deduction{' '}
                        {formatINR(ord.returnSummary.refundCalculation.applicableDeductions)} ={' '}
                        <strong>
                          Final Refund {formatINR(ord.returnSummary.refundCalculation.finalRefundAmount)}
                        </strong>
                      </div>
                    )}
                  </div>
                )}

                {/* Order Status History */}
                {ord.statusHistory && ord.statusHistory.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1.5 text-[11px]">
                    <div className="font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97] flex items-center gap-1.5">
                      <Clock className="w-3 h-3" />
                      <span>Order Status History</span>
                    </div>
                    <ul className="space-y-1">
                      {ord.statusHistory.map((h) => (
                        <li key={h.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span className="break-words min-w-0">
                            <strong className="text-[#141413] dark:text-[#F5F3EE]">{h.status}</strong>
                            {h.note ? <span className="text-[#6B6862]"> — {h.note}</span> : null}
                          </span>
                          <span className="font-mono-tabular text-[#6B6862] shrink-0">
                            {formatDate(h.createdAt)} · {h.updatedBy}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Update Order Status Controls (existing manual admin flow) */}
                <div className="p-4 rounded-xl border border-[#8C1D2F]/25 bg-[#FAF9F7] dark:bg-[#101014] space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#8C1D2F]" />
                    <span>Update Order Status (Order #{ord.order_number} never changes)</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Order status for ${ord.order_number}`}
                      value={draftStatusById[ord.id] ?? ord.order_status}
                      disabled={savingId === ord.id}
                      onChange={(e) =>
                        setDraftStatusById((prev) => ({ ...prev, [ord.id]: e.target.value }))
                      }
                      className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                    >
                      {!ORDER_STATUS_OPTIONS.includes(draftStatusById[ord.id] ?? ord.order_status) && (
                        <option value={draftStatusById[ord.id] ?? ord.order_status}>
                          {draftStatusById[ord.id] ?? ord.order_status}
                        </option>
                      )}
                      {ORDER_STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label={`Payment status for ${ord.order_number}`}
                      value={draftPaymentById[ord.id] ?? ord.payment_status}
                      disabled={savingId === ord.id}
                      onChange={(e) =>
                        setDraftPaymentById((prev) => ({ ...prev, [ord.id]: e.target.value }))
                      }
                      className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                    >
                      {!PAYMENT_STATUS_OPTIONS.includes(draftPaymentById[ord.id] ?? ord.payment_status) && (
                        <option value={draftPaymentById[ord.id] ?? ord.payment_status}>
                          Payment: {draftPaymentById[ord.id] ?? ord.payment_status}
                        </option>
                      )}
                      {PAYMENT_STATUS_OPTIONS.map((ps) => (
                        <option key={ps} value={ps}>
                          Payment: {ps}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={draftNoteById[ord.id] ?? ''}
                      onChange={(e) =>
                        setDraftNoteById((prev) => ({ ...prev, [ord.id]: e.target.value }))
                      }
                      placeholder="Optional status note (e.g. Packed & checked)"
                      className="flex-1 min-w-[160px] min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                    />

                    {ord.payment_status === 'pending' && (
                      <button
                        type="button"
                        disabled={savingId === ord.id}
                        onClick={() => {
                          setDraftPaymentById((prev) => ({ ...prev, [ord.id]: 'paid' }));
                          handleManualUpdate(
                            ord.id,
                            draftStatusById[ord.id] ?? ord.order_status,
                            'paid'
                          );
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Mark Cash Paid
                      </button>
                    )}

                    {ord.order_status !== 'Delivered' && (
                      <button
                        type="button"
                        disabled={savingId === ord.id}
                        onClick={() => {
                          setDraftStatusById((prev) => ({ ...prev, [ord.id]: 'Delivered' }));
                          handleManualUpdate(
                            ord.id,
                            'Delivered',
                            draftPaymentById[ord.id] ?? ord.payment_status
                          );
                        }}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {savingId === ord.id ? 'Updating...' : 'Mark as Delivered'}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={savingId === ord.id}
                      onClick={() =>
                        handleManualUpdate(
                          ord.id,
                          draftStatusById[ord.id] ?? ord.order_status,
                          draftPaymentById[ord.id] ?? ord.payment_status
                        )
                      }
                      className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {savingId === ord.id ? 'Updating...' : 'Update Status'}
                    </button>
                  </div>
                  {ord.order_status === 'Delivered' && ord.delivered_at && (
                    <div className="text-[11px] font-medium text-[#15803D] dark:text-[#86EFAC]">
                      Delivered on {formatDate(ord.delivered_at)} · Customer can now rate &amp; review and has 3 days from delivery to request a return.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
