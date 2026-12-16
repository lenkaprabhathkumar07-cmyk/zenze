import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Clock, ExternalLink, Loader2, MapPin, ShieldCheck, Truck } from 'lucide-react';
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
import { AdminReturnManagement } from './AdminReturnManagement';

interface Props {
  token: string;
  onRefresh: () => Promise<void> | void;
}

interface SimpleOrderItem {
  id: number;
  product_name: string;
  size_code: string;
  color_name: string;
  color_hex?: string;
  color_image_url?: string;
  quantity: number;
  unit_price: number;
  pricing_mode?: string;
}

interface SimpleOrderRecord {
  id: number;
  order_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  total_amount: number;
  amount_paid: number;
  payment_status: 'pending' | 'advance_paid' | 'paid' | 'partially_refunded' | 'refunded' | 'failed';
  paymentMethod?: string;
  order_status: string;
  orderPricingType: string;
  created_at: string;
  order_confirmed_at?: string | null;
  promised_delivery_deadline?: string | null;
  delivery_charge?: number;
  original_delivery_charge?: number;
  deliveryGuarantee?: DeliveryGuaranteeSummary | null;
  customerIpAddress?: string;
  pickupLocationCoordinates?: string;
  deliveryAddress?: {
    fullName?: string;
    phone?: string;
    email?: string;
    houseFlatNumber?: string;
    streetArea?: string;
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    pickupLocationCoordinates?: string;
  };
  items: SimpleOrderItem[];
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

export function AdminSimpleOrders({ token, onRefresh }: Props) {
  const [subTab, setSubTab] = useState<'orders' | 'returns' | 'policy'>('orders');
  const [orders, setOrders] = useState<SimpleOrderRecord[]>([]);
  const [policy, setPolicy] = useState<ReturnPolicyConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [draftStatusById, setDraftStatusById] = useState<Record<number, string>>({});
  const [draftPaymentById, setDraftPaymentById] = useState<Record<number, string>>({});
  const [draftNoteById, setDraftNoteById] = useState<Record<number, string>>({});

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ orders: SimpleOrderRecord[]; returnPolicy: ReturnPolicyConfig }>(
        '/api/admin/simple-orders',
        { token }
      );
      setOrders(res.orders);
      setPolicy(res.returnPolicy);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadOrders().catch(() => {});
  }, [loadOrders]);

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
      setToast(`Order updated manually (${orderStatus} · ${paymentStatus}).`);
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold">Orders & Return Refunds</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Manual order authorization, Normal vs Task-Completion pricing visibility, and return deduction controls.
          </p>
        </div>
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
      ) : loading ? (
        <div className="p-8 text-center text-xs text-[#6B6862] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading orders...</span>
        </div>
      ) : orders.length === 0 ? (
        <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-center text-xs text-[#6B6862]">
          No customer orders found yet.
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((ord) => (
              <div
                key={ord.id}
                className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-semibold text-sm">{ord.order_number}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                          ord.orderPricingType === 'task_completion'
                            ? 'bg-[#8C1D2F]/15 text-[#8C1D2F] dark:text-[#FCA5A5]'
                            : 'bg-[#FAF9F7] dark:bg-[#23232A] text-[#6B6862]'
                        }`}
                      >
                        {ord.orderPricingType === 'task_completion'
                          ? 'ZENZE UNLOCK Price'
                          : 'Normal Dress Price'}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#FAF9F7] dark:bg-[#23232A] text-[#141413] dark:text-[#F5F3EE] border border-[#E8E4DC] dark:border-[#27272C]">
                        {String(ord.paymentMethod || 'COD').toUpperCase()} ·{' '}
                        {ord.payment_status === 'paid'
                          ? 'Paid'
                          : ord.payment_status === 'pending'
                            ? 'Pending Collection'
                            : ord.payment_status}
                      </span>
                      <span className="text-[11px] text-[#6B6862]">{formatDate(ord.created_at)}</span>
                    </div>
                    <div className="text-xs text-[#4B4843] dark:text-[#C5C1B9]">
                      <strong>{ord.customer_name}</strong> · {ord.customer_phone} · {ord.customer_email}
                    </div>
                    {ord.deliveryAddress && (
                      <div className="p-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[11px] text-[#4B4843] dark:text-[#C5C1B9] space-y-0.5">
                        <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                          Delivery Address
                        </div>
                        <div>
                          {[
                            ord.deliveryAddress.houseFlatNumber || ord.deliveryAddress.line1,
                            ord.deliveryAddress.streetArea || ord.deliveryAddress.line2,
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </div>
                        <div>
                          {[
                            ord.deliveryAddress.city,
                            ord.deliveryAddress.state,
                            ord.deliveryAddress.postalCode,
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </div>
                        {(ord.pickupLocationCoordinates || ord.deliveryAddress.pickupLocationCoordinates) && (() => {
                          const coords = String(
                            ord.pickupLocationCoordinates || ord.deliveryAddress?.pickupLocationCoordinates || ''
                          ).trim();
                          const mapsUrl = getGoogleMapsOpenUrl(coords);
                          return (
                            <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                              <MapPin className="w-3 h-3 text-[#8C1D2F] shrink-0" />
                              <span className="font-medium text-[#141413] dark:text-[#F5F3EE]">
                                Pickup Location Coordinates:
                              </span>
                              <span className="font-mono-tabular break-all">{coords}</span>
                              {mapsUrl && (
                                <a
                                  href={mapsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[#8C1D2F] dark:text-[#E06D7E] hover:underline font-medium"
                                >
                                  <span>Open in Google Maps</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          );
                        })()}
                        {ord.customerIpAddress && (
                          <div className="pt-0.5 text-[10px] text-[#6B6862] dark:text-[#A39F97] font-mono-tabular">
                            Order Security IP: {ord.customerIpAddress}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1.5">
                      {ord.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs"
                        >
                          {item.color_image_url && (
                            <div className="w-8 h-10 rounded overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                              <SmartImage
                                src={item.color_image_url}
                                alt={`${item.product_name} (${item.color_name})`}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-medium text-[#141413] dark:text-[#F5F3EE] truncate max-w-[220px]">
                              {item.product_name}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                              {item.color_name && item.color_name.trim() !== '' && (
                                <>
                                  {item.color_hex && (
                                    <span
                                      className="w-2.5 h-2.5 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                                      style={{ backgroundColor: item.color_hex }}
                                    />
                                  )}
                                  <span>
                                    {item.color_name}
                                    {item.color_hex ? ` (${item.color_hex})` : ''}
                                  </span>
                                  <span>·</span>
                                </>
                              )}
                              <span>Size {item.size_code}</span>
                              <span>· Qty {item.quantity}</span>
                              <span className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                                · {formatINR(item.unit_price * item.quantity)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-xs text-[#6B6862]">Final Order Price (COD)</div>
                    <div className="font-mono-tabular font-semibold text-base">{formatINR(ord.total_amount)}</div>
                    <div className="text-[11px] text-[#6B6862] font-mono-tabular">
                      Collected: {formatINR(ord.amount_paid)}
                    </div>
                  </div>
                </div>

                {(() => {
                  const dg = ord.deliveryGuarantee;
                  const confirmedAt = dg?.orderConfirmedAt || ord.order_confirmed_at || ord.created_at;
                  const deadline = dg?.promisedDeliveryDeadline || ord.promised_delivery_deadline;
                  const isEligible = dg ? dg.eligible : true;
                  const isDelayed = Boolean(isEligible && dg?.isDelayed);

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
                      className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                        isDelayed
                          ? 'bg-[#FEF2F2] dark:bg-[#2A1519] border-[#DC2626]/30'
                          : 'bg-[#FAF9F7] dark:bg-[#111115] border-[#E8E4DC] dark:border-[#27272C]'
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
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-[#6B6862]">Confirmation Date</span>
                          <strong className="text-[#141413] dark:text-[#F5F3EE]">
                            {formatGuaranteeDateTime(confirmedAt)}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-[#6B6862]">Expected Delivery Date</span>
                          <strong className="text-[#141413] dark:text-[#F5F3EE]">
                            {isEligible && deadline ? formatGuaranteeDate(deadline) : 'Not guaranteed'}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-[#6B6862]">Current Delivery Status</span>
                          <strong className="text-[#141413] dark:text-[#F5F3EE]">{ord.order_status}</strong>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-[#6B6862]">Free Delivery / Refund Status</span>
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
                  );
                })()}

                {ord.returnSummary && (
                  <div className="p-3 rounded-lg bg-[#FFF8F8] dark:bg-[#231518] border border-[#8C1D2F]/30 text-xs flex flex-wrap items-center justify-between gap-2">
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

                {ord.statusHistory && ord.statusHistory.length > 0 && (
                  <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#111115] border border-[#E8E4DC]/80 dark:border-[#27272C] space-y-1.5 text-[11px]">
                    <div className="font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97] flex items-center gap-1.5">
                      <Clock className="w-3 h-3" />
                      <span>Manual Order Status History</span>
                    </div>
                    <ul className="space-y-1">
                      {ord.statusHistory.map((h) => (
                        <li key={h.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong className="text-[#141413] dark:text-[#F5F3EE]">{h.status}</strong>
                            {h.note ? <span className="text-[#6B6862]"> — {h.note}</span> : null}
                          </span>
                          <span className="font-mono-tabular text-[#6B6862]">
                            {formatDate(h.createdAt)} · {h.updatedBy}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="pt-2 border-t border-[#E8E4DC]/60 dark:border-[#27272C]/60 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] text-[#6B6862]">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#8C1D2F]" />
                      <span>Manual Admin Control Only · Latest: <strong>{ord.order_status}</strong></span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Order status for ${ord.order_number}`}
                      value={draftStatusById[ord.id] ?? ord.order_status}
                      disabled={savingId === ord.id}
                      onChange={(e) =>
                        setDraftStatusById((prev) => ({ ...prev, [ord.id]: e.target.value }))
                      }
                      className="px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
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
                      className="px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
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
                      className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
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
                        className="px-3 py-1.5 rounded bg-[#15803D] hover:bg-[#166534] text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Mark Cash Paid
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
                      className="px-3.5 py-1.5 rounded bg-[#8C1D2F] hover:bg-[#701625] text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {savingId === ord.id ? 'Updating...' : 'Update Status'}
                    </button>
                  </div>
                </div>
              </div>
          ))}
        </div>
      )}
    </div>
  );
}
