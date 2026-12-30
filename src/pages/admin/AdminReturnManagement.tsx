import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  IndianRupee,
  PhoneCall,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Timer,
  Truck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest } from '../../lib/api';
import {
  fetchAdminReturnsFromSupabase,
  updateAdminReturnInSupabase,
} from '../../lib/supabaseAdmin';
import { formatDate, formatINR } from '../../lib/format';
import {
  POLICY_RETURN_STATUSES,
  type AdminReturnsSummary,
  type ExchangeStockOption,
  type ReturnReasonCode,
  type ReturnRequestDetail,
  type StaffMember,
} from '../../shared/types';

interface LookupOrderItem {
  id: number;
  productId: number;
  productName: string;
  productType: string;
  colorName: string;
  colorImageUrl: string;
  sizeCode: string;
  quantity: number;
  unitPrice: number;
  activeReturnNumber: string | null;
  activeReturnStatus: string | null;
}

interface LookupOrderRecord {
  id: number;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  totalAmount: number;
  amountPaid: number;
  paymentStatus: string;
  orderStatus: string;
  createdAt: string;
  deliveredAt: string | null;
  items: LookupOrderItem[];
}

const CUSTOMER_CARE_REASONS: Array<{ code: ReturnReasonCode; label: string; isStatutory: boolean }> = [
  { code: 'changed_mind', label: 'Customer changed mind (Voluntary)', isStatutory: false },
  { code: 'size_fit', label: 'Size / Fit issue (Voluntary)', isStatutory: false },
  { code: 'damaged_product', label: 'Damaged product received (Full refund)', isStatutory: true },
  { code: 'wrong_product', label: 'Wrong product delivered (Full refund)', isStatutory: true },
  { code: 'not_as_described', label: 'Different from product description (Full refund)', isStatutory: true },
  { code: 'quality_issue', label: 'Quality issue (Full refund)', isStatutory: true },
  { code: 'defective_stitching', label: 'Defective stitching (Full refund)', isStatutory: true },
  { code: 'incorrect_measurements', label: 'Incorrect measurements (Full refund)', isStatutory: true },
  { code: 'other', label: 'Other', isStatutory: false },
];

const ITEM_CONDITION_PRESETS = [
  'Unworn / Original Tags Intact',
  'Minor Packaging Wear / Resalable',
  'Defective / Damaged Upon Receipt (Confirmed)',
  'Worn / Washed / Missing Tags',
  'Damaged by Customer',
];

type ReturnFilterKey =
  | 'all'
  | 'pending'
  | 'approved'
  | 'pickup_pending'
  | 'collected'
  | 'inspection_pending'
  | 'refund_processing'
  | 'completed'
  | 'rejected';

const FILTER_TABS: Array<{ key: ReturnFilterKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending Review' },
  { key: 'approved', label: 'Approved' },
  { key: 'pickup_pending', label: 'Pickup Pending' },
  { key: 'collected', label: 'Collected' },
  { key: 'inspection_pending', label: 'Inspection' },
  { key: 'refund_processing', label: 'Refund Pending' },
  { key: 'completed', label: 'Return Completed' },
  { key: 'rejected', label: 'Rejected' },
];

function getStatusBadgeClass(status: string): string {
  if (status === 'Rejected' || status === 'Return Rejected') {
    return 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]';
  }
  if (
    status === 'Refunded' ||
    status === 'Refund Completed' ||
    status === 'Exchange Delivered' ||
    status === 'Approved' ||
    status === 'Return Approved' ||
    status === 'Verified'
  ) {
    return 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]';
  }
  if (
    status === 'Refund Processing' ||
    status === 'Return In Transit' ||
    status === 'Received' ||
    status === 'Exchange Processing' ||
    status === 'Exchange Shipped' ||
    status === 'Quality Inspection' ||
    status === 'Dress Collected' ||
    status === 'Received at Inspection Location'
  ) {
    return 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]';
  }
  return 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D]';
}

function parseSqliteOrIsoDate(value?: string | null): number {
  if (!value) return NaN;
  const iso = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  return Date.parse(iso);
}

function formatSlaCountdown(deadlineIso: string | null | undefined, nowMs: number): {
  text: string;
  overdue: boolean;
} | null {
  const ts = parseSqliteOrIsoDate(deadlineIso);
  if (!Number.isFinite(ts)) return null;
  const diff = ts - nowMs;
  if (diff <= 0) {
    const overdueHrs = Math.max(1, Math.floor(Math.abs(diff) / 3600000));
    return { text: `SLA overdue by ${overdueHrs}h`, overdue: true };
  }
  const totalMins = Math.floor(diff / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return { text: `${hours}h ${mins}m left in 12h SLA`, overdue: false };
}

export function AdminReturnManagement({
  adminToken,
  onDataUpdated,
  canReview = true,
  canManagePickup = true,
  canInspect = true,
  canAuthorizeRefund = true,
  canEscalateRefund = false,
}: {
  adminToken: string;
  onDataUpdated: () => void;
  canReview?: boolean;
  canManagePickup?: boolean;
  canInspect?: boolean;
  canAuthorizeRefund?: boolean;
  canEscalateRefund?: boolean;
}) {
  const [filter, setFilter] = useState<ReturnFilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [refundStatusFilter, setRefundStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [escalateReason, setEscalateReason] = useState('');

  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<AdminReturnsSummary>({
    totalRequests: 0,
    pendingRequests: 0,
    approvedReturns: 0,
    pickupPending: 0,
    dressesCollected: 0,
    inspectionPending: 0,
    refundsPending: 0,
    completedReturns: 0,
    rejectedRequests: 0,
    refundsRejected: 0,
    exchangeRequests: 0,
  });
  const [requests, setRequests] = useState<ReturnRequestDetail[]>([]);
  const [drivers, setDrivers] = useState<StaffMember[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Review form state
  const [customerComment, setCustomerComment] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [reviewInternalNote, setReviewInternalNote] = useState('');

  // Driver assign & Pickup form state
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [pickupDate, setPickupDate] = useState('');
  const [pickupSlot, setPickupSlot] = useState('10:00 AM - 02:00 PM');
  const [courierPartner, setCourierPartner] = useState('');
  const [pickupTracking, setPickupTracking] = useState('');
  const [pickupStatus, setPickupStatus] = useState<
    | 'not_scheduled'
    | 'assigned'
    | 'accepted'
    | 'scheduled'
    | 'on_the_way'
    | 'collected'
    | 'picked_up'
    | 'in_transit'
    | 'received'
    | 'failed'
  >('scheduled');
  const [pickupNotes, setPickupNotes] = useState('');

  // Inspection form state
  const [inspectionStatus, setInspectionStatus] = useState<'pending' | 'passed' | 'failed'>('passed');
  const [inspectionNotes, setInspectionNotes] = useState('');
  const [rejectOnFail, setRejectOnFail] = useState(false);

  // Refund form state
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMode, setRefundMode] = useState<
    | 'original_payment_method'
    | 'manual_confirmation'
    | 'razorpay_manual'
    | 'bank_transfer'
    | 'upi_refund'
  >('manual_confirmation');
  const [refundTxRef, setRefundTxRef] = useState('');
  const [refundNotes, setRefundNotes] = useState('');
  const [paymentConfirmed, setPaymentConfirmed] = useState(true);
  const [refundRejectReason, setRefundRejectReason] = useState('');

  // Exchange form state
  const [exchangeOptions, setExchangeOptions] = useState<ExchangeStockOption[]>([]);
  const [repVariantId, setRepVariantId] = useState<number>(0);
  const [repSizeCode, setRepSizeCode] = useState<string>('');
  const [exCourier, setExCourier] = useState('');
  const [exTracking, setExTracking] = useState('');
  const [exNotes, setExNotes] = useState('');

  // Notes form state
  const [newNote, setNewNote] = useState('');
  const [noteInternalOnly, setNoteInternalOnly] = useState(true);

  // Customer Care Order Lookup & Create Return Request state
  const [showCreatePanel, setShowCreatePanel] = useState(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupOrders, setLookupOrders] = useState<LookupOrderRecord[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState<number>(0);
  const [selectedOrderItemId, setSelectedOrderItemId] = useState<number>(0);
  const [careReasonCode, setCareReasonCode] = useState<ReturnReasonCode>('changed_mind');
  const [careCategory, setCareCategory] = useState<'voluntary' | 'statutory'>('voluntary');
  const [careExplanation, setCareExplanation] = useState('');
  const [carePhoneNote, setCarePhoneNote] = useState('');

  // Streamlined 8-state Workflow, Item Condition & Voluntary/Statutory Deduction state
  const [wfNextStatus, setWfNextStatus] = useState<string>('Return Requested');
  const [wfItemCondition, setWfItemCondition] = useState<string>('');
  const [wfConditionNotes, setWfConditionNotes] = useState<string>('');
  const [wfClassification, setWfClassification] = useState<'voluntary' | 'statutory'>('voluntary');
  const [wfDeduction, setWfDeduction] = useState<string>('50');
  const [wfRejectionReason, setWfRejectionReason] = useState<string>('');
  const [wfRefundMode, setWfRefundMode] = useState<
    'original_payment_method' | 'manual_confirmation' | 'razorpay_manual' | 'bank_transfer' | 'upi_refund'
  >('manual_confirmation');
  const [wfTxRef, setWfTxRef] = useState<string>('');
  const [wfNotes, setWfNotes] = useState<string>('');

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const loadDrivers = useCallback(async () => {
    if (!canManagePickup || isSupabaseConfigured()) {
      setDrivers([]);
      return;
    }
    try {
      const res = await apiRequest<{ staff: StaffMember[] }>('/api/admin/staff?activeOnly=true', {
        token: adminToken,
      });
      setDrivers(res.staff || []);
    } catch {
      setDrivers([]);
    }
  }, [adminToken, canManagePickup]);

  const loadReturns = useCallback(async () => {
    setLoading(true);
    try {
      let data: { summary: AdminReturnsSummary; requests: ReturnRequestDetail[] };
      if (isSupabaseConfigured()) {
        data = await fetchAdminReturnsFromSupabase({
          filter,
          q: searchQuery.trim() || undefined,
        });
      } else {
        const params = new URLSearchParams({ filter });
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        if (refundStatusFilter) params.set('refundStatus', refundStatusFilter);
        if (dateFrom) params.set('dateFrom', dateFrom);
        if (dateTo) params.set('dateTo', dateTo);

        data = await apiRequest<{
          summary: AdminReturnsSummary;
          requests: ReturnRequestDetail[];
        }>(`/api/admin/returns?${params.toString()}`, { token: adminToken });
      }
      setSummary(data.summary);
      setRequests(data.requests);
      if (data.requests.length > 0) {
        setSelectedId((prev) =>
          prev && data.requests.some((r) => r.id === prev) ? prev : data.requests[0].id
        );
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to load return requests.',
      });
    } finally {
      setLoading(false);
    }
  }, [adminToken, filter, searchQuery, refundStatusFilter, dateFrom, dateTo]);

  useEffect(() => {
    loadDrivers();
  }, [loadDrivers]);

  useEffect(() => {
    loadReturns();
  }, [loadReturns]);

  const selected = useMemo(
    () => requests.find((r) => r.id === selectedId) || null,
    [requests, selectedId]
  );

  // Sync form states when selected return changes
  useEffect(() => {
    if (!selected) return;
    setCustomerComment(selected.customerComment || '');
    setRejectionReason(selected.rejectionReason || '');
    setReviewInternalNote('');

    const assignedId = selected.assignedStaffId || selected.pickup?.assignedStaffId || '';
    setSelectedStaffId(assignedId ? String(assignedId) : '');
    setPickupDate(selected.pickup?.pickupDate || '');
    setPickupSlot(selected.pickup?.pickupSlot || '10:00 AM - 02:00 PM');
    setCourierPartner(selected.pickup?.courierPartner || '');
    setPickupTracking(selected.pickup?.trackingNumber || '');
    setPickupStatus(
      selected.pickup?.pickupStatus === 'not_scheduled' || selected.pickup?.pickupStatus === 'accepted'
        ? 'scheduled'
        : selected.pickup?.pickupStatus || 'scheduled'
    );
    setPickupNotes(selected.pickup?.notes || '');

    setInspectionStatus(selected.inspectionStatus || 'pending');
    setInspectionNotes(selected.inspectionNotes || '');
    setRejectOnFail(false);

    const itemTotal = selected.items[0]?.purchaseLineTotal || 0;
    const paidCap = selected.orderSummary?.amountPaid || itemTotal;
    const calcDefault = selected.refundCalculation?.finalRefundAmount;
    const defaultRefundAmt =
      selected.refund?.amount || calcDefault || Math.min(itemTotal || paidCap, paidCap);
    setRefundAmount(String(defaultRefundAmt || ''));
    setRefundMode(selected.refund?.refundMode || 'original_payment_method');
    setRefundTxRef(selected.refund?.transactionReference || '');
    setRefundNotes(selected.refund?.notes || '');
    setPaymentConfirmed(true);
    setRefundRejectReason(selected.refundRejectionReason || '');

    setExCourier(selected.exchange?.courierName || '');
    setExTracking(selected.exchange?.trackingNumber || '');
    setExNotes('');

    setWfNextStatus(selected.status);
    setWfItemCondition(selected.itemCondition || '');
    setWfConditionNotes(selected.conditionNotes || '');
    setWfClassification(selected.isStatutoryException ? 'statutory' : 'voluntary');
    setWfDeduction(
      selected.isStatutoryException
        ? '0'
        : String(selected.refundCalculation?.applicableDeductions ?? 50)
    );
    setWfRejectionReason(selected.rejectionReason || '');
    setWfRefundMode(selected.refund?.refundMode || 'original_payment_method');
    setWfTxRef(selected.refund?.transactionReference || '');
    setWfNotes('');

    if (selected.requestType === 'exchange') {
      setRepVariantId(selected.exchange?.replacementVariantId || 0);
      setRepSizeCode(selected.exchange?.replacementSizeCode || '');
      if (isSupabaseConfigured()) {
        setExchangeOptions([]);
      } else {
        apiRequest<{ options: ExchangeStockOption[] }>(
          `/api/admin/returns/${selected.id}/exchange-options`,
          { token: adminToken }
        )
          .then((res) => setExchangeOptions(res.options || []))
          .catch(() => setExchangeOptions([]));
      }
    } else {
      setExchangeOptions([]);
    }
  }, [selected, adminToken]);

  const loadOrderLookup = useCallback(
    async (queryText = '') => {
      setLookupLoading(true);
      try {
        const res = await apiRequest<{ orders: LookupOrderRecord[] }>(
          `/api/admin/returns/order-lookup?q=${encodeURIComponent(queryText.trim())}`,
          { token: adminToken }
        );
        setLookupOrders(res.orders || []);
        if ((res.orders || []).length > 0 && !res.orders.some((o) => o.id === selectedOrderId)) {
          const firstOrd = res.orders[0];
          setSelectedOrderId(firstOrd.id);
          setSelectedOrderItemId(firstOrd.items[0]?.id || 0);
          setCarePhoneNote(firstOrd.customerPhone || '');
        }
      } catch (err) {
        setFeedback({
          type: 'err',
          msg: err instanceof Error ? err.message : 'Unable to search orders.',
        });
      } finally {
        setLookupLoading(false);
      }
    },
    [adminToken, selectedOrderId]
  );

  const selectedLookupOrder = useMemo(
    () => lookupOrders.find((o) => o.id === selectedOrderId) || null,
    [lookupOrders, selectedOrderId]
  );

  const handleCreateCustomerCareReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLookupOrder || !selectedOrderItemId) {
      setFeedback({ type: 'err', msg: 'Please select an order and item first.' });
      return;
    }
    setFeedback(null);
    setBusyAction(true);
    try {
      const res = await apiRequest<{ request: ReturnRequestDetail }>('/api/admin/returns', {
        method: 'POST',
        token: adminToken,
        body: {
          orderId: selectedLookupOrder.id,
          orderNumber: selectedLookupOrder.orderNumber,
          orderItemId: selectedOrderItemId,
          reasonCode: careReasonCode,
          returnCategory: careCategory,
          customerExplanation: careExplanation,
          registeredPhoneNote: carePhoneNote,
        },
      });
      setCareExplanation('');
      setShowCreatePanel(false);
      setFeedback({
        type: 'ok',
        msg: `Return request ${res.request.returnNumber} recorded for Order ${selectedLookupOrder.orderNumber}.`,
      });
      await loadReturns();
      setSelectedId(res.request.id);
      onDataUpdated();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to record return request.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const runAction = async (
    endpoint: string,
    body: Record<string, unknown>,
    successMsg: string
  ) => {
    setFeedback(null);
    setBusyAction(true);
    try {
      if (isSupabaseConfigured()) {
        const match = endpoint.match(/\/api\/admin\/returns\/(\d+)\/(workflow|review)/);
        if (!match) {
          throw new Error(
            'This sub-step (driver dispatch, courier pickup, exchange stock reservation, or refund gateway) requires additional Supabase tables not yet configured. Use the Return & Refund Status update section above.'
          );
        }
        const returnId = Number(match[1]);
        const actionType = match[2];
        if (actionType === 'workflow') {
          const notesParts = [
            body.itemCondition ? `Condition: ${String(body.itemCondition)}` : '',
            body.conditionNotes ? String(body.conditionNotes) : '',
            body.notes ? String(body.notes) : '',
            body.transactionReference ? `Ref: ${String(body.transactionReference)}` : '',
          ].filter(Boolean);
          await updateAdminReturnInSupabase(returnId, {
            status: typeof body.nextStatus === 'string' ? body.nextStatus : undefined,
            adminNotes: notesParts.length > 0 ? notesParts.join(' · ') : undefined,
            rejectionReason:
              typeof body.rejectionReason === 'string' ? body.rejectionReason : undefined,
          });
        } else {
          const decision = String(body.decision || '');
          const statusMap: Record<string, string> = {
            pending_review: 'Pending Review',
            under_review: 'Under Review',
            approve: 'Return Approved',
            complete: 'Return Completed',
            reject: 'Return Rejected',
          };
          const noteParts = [
            body.internalNote ? String(body.internalNote) : '',
            body.customerComment ? `Customer msg: ${String(body.customerComment)}` : '',
          ].filter(Boolean);
          await updateAdminReturnInSupabase(returnId, {
            status: statusMap[decision] || undefined,
            adminNotes: noteParts.length > 0 ? noteParts.join(' · ') : undefined,
            rejectionReason:
              decision === 'reject' ? String(body.rejectionReason || '') : undefined,
          });
        }
      } else {
        await apiRequest<{ request: ReturnRequestDetail }>(endpoint, {
          method: 'POST',
          token: adminToken,
          body,
        });
      }
      setFeedback({ type: 'ok', msg: successMsg });
      await loadReturns();
      onDataUpdated();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Action failed.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const selectedHasConfirmedPickup = useMemo(() => {
    if (!selected) return false;
    return Boolean(
      selected.pickupConfirmedAt ||
        selected.pickup?.pickupConfirmedAt ||
        [
          'Return In Transit',
          'Received',
          'Verified',
          'Dress Collected',
          'Received at Inspection Location',
          'Quality Inspection',
          'Product Picked Up',
          'Product Received',
          'Quality Check',
          'Refund Processing',
          'Refunded',
          'Refund Completed',
        ].includes(selected.status)
    );
  }, [selected]);

  const selectedSla = useMemo(() => {
    if (!selected || !selected.refundDeadlineAt) return null;
    if (
      selected.status === 'Refunded' ||
      selected.status === 'Refund Completed' ||
      selected.status === 'Return Rejected' ||
      selected.status === 'Rejected'
    ) {
      return null;
    }
    return formatSlaCountdown(selected.refundDeadlineAt, nowMs);
  }, [selected, nowMs]);

  const isClosedRejected =
    selected?.status === 'Rejected' || selected?.status === 'Return Rejected';
  const isRefundDone =
    selected?.status === 'Refunded' ||
    selected?.status === 'Refund Completed' ||
    selected?.refund?.status === 'completed';

  const wfPaidAmount = selected?.refundCalculation?.customerPaidAmount ?? selected?.orderSummary?.amountPaid ?? 0;
  const wfEffectiveDeduction =
    wfClassification === 'statutory' ? 0 : Math.max(0, Math.min(wfPaidAmount, Number(wfDeduction) || 0));
  const wfPreviewFinalRefund = Math.max(0, Number((wfPaidAmount - wfEffectiveDeduction).toFixed(2)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold">Return &amp; Refund Management</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Approve 3-day return &amp; exchange requests, assign reverse pickup drivers, verify pickup confirmation photos, inspect garments, and complete 12-hour refunds.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canReview && (
            <button
              type="button"
              onClick={() => {
                const nextOpen = !showCreatePanel;
                setShowCreatePanel(nextOpen);
                if (nextOpen && lookupOrders.length === 0) {
                  loadOrderLookup('');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#8C1D2F] text-white rounded-lg hover:bg-[#701625] cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>{showCreatePanel ? 'Close Return Recorder' : 'Record Return Request (Customer Care)'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadReturns}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] rounded-lg hover:bg-[#FAF9F7] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
        </div>
      </div>

      {/* Customer Care Return Recording Form */}
      {canReview && showCreatePanel && (
        <form
          onSubmit={handleCreateCustomerCareReturn}
          className="p-4 sm:p-5 rounded-xl border border-[#8C1D2F]/35 bg-[#FFFFFF] dark:bg-[#16161A] space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <PhoneCall className="w-4 h-4 text-[#8C1D2F]" />
              <span>Record Customer Care Return Request Against Actual Order</span>
            </div>
            <span className="text-[11px] text-[#6B6862]">
              Verify registered customer phone &amp; order details before logging
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-[#9A958D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                placeholder="Search by Order # (e.g. 5831047), Customer Name, Phone, or Email..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <button
              type="button"
              disabled={lookupLoading}
              onClick={() => loadOrderLookup(lookupQuery)}
              className="px-4 py-2 font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
            >
              {lookupLoading ? 'Searching...' : 'Search Orders'}
            </button>
          </div>

          {lookupOrders.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto">
              {lookupOrders.map((ord) => {
                const isSel = ord.id === selectedOrderId;
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(ord.id);
                      setSelectedOrderItemId(ord.items[0]?.id || 0);
                      setCarePhoneNote(ord.customerPhone || '');
                    }}
                    className={`p-3 rounded-lg border text-left space-y-1 cursor-pointer transition-colors ${
                      isSel
                        ? 'border-[#8C1D2F] bg-[#8C1D2F]/8 dark:bg-[#8C1D2F]/20'
                        : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular font-bold">{ord.orderNumber}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]">
                        {ord.orderStatus}
                      </span>
                    </div>
                    <div className="font-medium truncate">{ord.customerName}</div>
                    <div className="text-[11px] font-mono-tabular text-[#6B6862]">
                      Phone: {ord.customerPhone || 'Not provided'}
                    </div>
                    <div className="text-[11px] text-[#6B6862]">
                      Paid: <strong className="font-mono-tabular">{formatINR(ord.amountPaid)}</strong> · Total:{' '}
                      <strong className="font-mono-tabular">{formatINR(ord.totalAmount)}</strong>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {selectedLookupOrder && (
            <div className="p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  Selected Order: <strong className="font-mono-tabular">{selectedLookupOrder.orderNumber}</strong> ·{' '}
                  <strong>{selectedLookupOrder.customerName}</strong> ({selectedLookupOrder.customerPhone})
                </div>
                <span className="text-[11px] text-[#6B6862]">
                  Paid: {formatINR(selectedLookupOrder.amountPaid)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-[#6B6862] mb-1">Order Item</label>
                  <select
                    value={selectedOrderItemId}
                    onChange={(e) => setSelectedOrderItemId(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                  >
                    {selectedLookupOrder.items.map((it) => (
                      <option key={it.id} value={it.id} disabled={Boolean(it.activeReturnNumber)}>
                        {it.productName} ({it.sizeCode} · {formatINR(it.unitPrice * it.quantity)})
                        {it.activeReturnNumber ? ` — Active: ${it.activeReturnNumber}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#6B6862] mb-1">Return Reason</label>
                  <select
                    value={careReasonCode}
                    onChange={(e) => {
                      const nextCode = e.target.value as ReturnReasonCode;
                      setCareReasonCode(nextCode);
                      const matched = CUSTOMER_CARE_REASONS.find((r) => r.code === nextCode);
                      setCareCategory(matched?.isStatutory ? 'statutory' : 'voluntary');
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                  >
                    {CUSTOMER_CARE_REASONS.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#6B6862] mb-1">Policy Classification</label>
                  <select
                    value={careCategory}
                    onChange={(e) => setCareCategory(e.target.value as 'voluntary' | 'statutory')}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                  >
                    <option value="voluntary">Voluntary Return (Up to ₹50 handling deduction)</option>
                    <option value="statutory">Defective / Wrong / Statutory Protection (₹0 deduction)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-[#6B6862] mb-1">Verified Registered Phone</label>
                  <input
                    type="text"
                    value={carePhoneNote}
                    onChange={(e) => setCarePhoneNote(e.target.value)}
                    placeholder="Customer registered phone..."
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-[#6B6862] mb-1">
                    Return Reason / Customer Care Notes *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={careExplanation}
                    onChange={(e) => setCareExplanation(e.target.value)}
                    placeholder="Summarize customer call details and reason for return..."
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 font-semibold bg-[#8C1D2F] text-white rounded-lg hover:bg-[#701625] cursor-pointer disabled:opacity-45"
                >
                  {busyAction ? 'Recording...' : 'Record Return Request'}
                </button>
              </div>
            </div>
          )}
        </form>
      )}

      {/* 10+ KPI Cards */}
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2.5">
        {[
          ['Total Requests', summary.totalRequests],
          ['Pending Review', summary.pendingRequests],
          ['Approved', summary.approvedReturns],
          ['Pickup Pending', summary.pickupPending],
          ['Collected', summary.dressesCollected],
          ['Inspection Pending', summary.inspectionPending],
          ['Refunds Pending', summary.refundsPending],
          ['Refunds Completed', summary.completedReturns],
          ['Refunds Rejected', summary.refundsRejected],
          ['Exchanges', summary.exchangeRequests],
        ].map(([label, val]) => (
          <div
            key={String(label)}
            className="p-3 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          >
            <div className="text-[10px] text-[#6B6862] dark:text-[#A39F97] leading-tight">
              {label}
            </div>
            <div className="font-mono-tabular text-lg font-bold mt-1">{val}</div>
          </div>
        ))}
      </div>

      {/* Filter Tabs + Search + Date Range & Refund Filter */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                filter === tab.key
                  ? 'border-[#141413] bg-[#141413] text-white dark:border-[#F5F3EE] dark:bg-[#F5F3EE] dark:text-[#141413]'
                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#57544F] dark:text-[#A39F97]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <div className="relative sm:col-span-2">
            <Search className="w-3.5 h-3.5 text-[#9A958D] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Return ID, Order ID, Customer, Dress, or Driver..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
          </div>
          <select
            value={refundStatusFilter}
            onChange={(e) => setRefundStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          >
            <option value="">All Refund Statuses</option>
            <option value="pending">Refund Pending</option>
            <option value="processing">Refund Processing</option>
            <option value="completed">Refund Completed</option>
            <option value="rejected">Refund Rejected</option>
          </select>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-1.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="From Date"
              className="w-full px-2 py-2 text-[11px] rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="To Date"
              className="w-full px-2 py-2 text-[11px] rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg text-xs ${
            feedback.type === 'ok'
              ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
              : 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Split Queue & Action Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <div className="xl:col-span-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60 overflow-hidden">
          {requests.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B6862]">
              No return or exchange requests match the active filter.
            </div>
          ) : (
            requests.map((req) => {
              const firstItem = req.items[0];
              const active = selected?.id === req.id;
              const sla =
                req.refundDeadlineAt &&
                !['Refunded', 'Refund Completed', 'Return Rejected', 'Rejected'].includes(req.status)
                  ? formatSlaCountdown(req.refundDeadlineAt, nowMs)
                  : null;
              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => setSelectedId(req.id)}
                  className={`w-full p-4 text-left flex items-start gap-3 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#8C1D2F]/8 dark:bg-[#8C1D2F]/18 border-l-4 border-l-[#8C1D2F]'
                      : 'hover:bg-[#FAF9F7] dark:hover:bg-[#1C1C22]'
                  }`}
                >
                  {firstItem?.colorImageUrl && (
                    <div className="w-12 h-15 rounded overflow-hidden shrink-0 bg-[#EFECE6]">
                      <SmartImage
                        src={firstItem.colorImageUrl}
                        alt={firstItem.productName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-xs font-bold text-[#141413] dark:text-[#F5F3EE]">
                        {req.returnNumber}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusBadgeClass(
                          req.status
                        )}`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <div className="text-xs font-medium truncate">
                      {firstItem?.productName || 'Order Item'}
                    </div>
                    <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] truncate">
                      Order {req.orderNumber} · {req.customer?.name || 'Customer'}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228]">
                        {req.requestType === 'exchange' ? 'Exchange' : 'Return'}
                      </span>
                      {req.assignedStaffName && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#DBEAFE] text-[#1E40AF]">
                          Driver: {req.assignedStaffName}
                        </span>
                      )}
                      {sla && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                            sla.overdue
                              ? 'bg-[#FEE2E2] text-[#991B1B]'
                              : 'bg-[#FEF3C7] text-[#92400E]'
                          }`}
                        >
                          {sla.text}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Detail Workspace */}
        <div className="xl:col-span-7 space-y-4">
          {!selected ? (
            <div className="p-10 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-center text-xs text-[#6B6862]">
              Select a return or exchange request from the queue to inspect photos, assign a driver, verify pickup, inspect quality, or complete a refund.
            </div>
          ) : (
            <>
              {/* Overview & Proof Photos */}
              <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular text-base font-bold">
                        {selected.returnNumber}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded text-xs font-semibold ${getStatusBadgeClass(
                          selected.status
                        )}`}
                      >
                        {selected.status}
                      </span>
                      {selectedSla && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-semibold ${
                            selectedSla.overdue
                              ? 'bg-[#FEE2E2] text-[#991B1B]'
                              : 'bg-[#FEF3C7] text-[#92400E]'
                          }`}
                        >
                          <Timer className="w-3 h-3" />
                          <span>{selectedSla.text}</span>
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#6B6862] mt-1">
                      Order <strong className="font-mono-tabular">{selected.orderNumber}</strong> · Requested{' '}
                      {formatDate(selected.createdAt)} · Delivered{' '}
                      {formatDate(selected.deliveredAtSnapshot)} · Return Deadline{' '}
                      {formatDate(selected.returnDeadlineAt)}
                    </div>
                    {(() => {
                      const reqMs = parseSqliteOrIsoDate(selected.createdAt);
                      const dlMs = parseSqliteOrIsoDate(selected.returnDeadlineAt);
                      const eligible = Number.isFinite(reqMs) && Number.isFinite(dlMs) && reqMs <= dlMs;
                      return (
                        <div className="mt-1">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                              eligible
                                ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                                : 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                            }`}
                          >
                            Return Eligibility: {eligible ? 'Eligible (Submitted within 3 calendar days)' : 'Expired (Submitted after 3 calendar day deadline)'}
                          </span>
                        </div>
                      );
                    })()}
                    {selected.pickupDeadlineAt && (
                      <div className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] mt-0.5 font-medium">
                        2-Day Reverse Pickup Deadline: {formatDate(selected.pickupDeadlineAt)}
                      </div>
                    )}
                  </div>
                  <div className="text-left sm:text-right text-xs">
                    <div>
                      Order Paid:{' '}
                      <strong className="font-mono-tabular">
                        {formatINR(selected.orderSummary?.amountPaid || 0)}
                      </strong>
                    </div>
                    <div className="text-[#6B6862] capitalize">
                      Payment: {selected.orderSummary?.paymentStatus.replace(/_/g, ' ')}
                    </div>
                  </div>
                </div>

                {/* Refund Calculation Breakdown Snapshot */}
                {selected.refundCalculation && (
                  <div className="p-3.5 rounded-lg bg-[#8C1D2F]/6 dark:bg-[#8C1D2F]/15 border border-[#8C1D2F]/25 space-y-2 text-xs">
                    <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      Calculated Refund Breakdown (At Return Submission)
                    </div>
                    <div className="grid grid-cols-1 min-[380px]:grid-cols-3 gap-2 font-mono-tabular">
                      <div>
                        <span className="block text-[10px] text-[#6B6862]">Customer Paid</span>
                        <strong>{formatINR(selected.refundCalculation.customerPaidAmount)}</strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[#6B6862]">Disclosed Deductions</span>
                        <strong className="text-[#D97706]">
                          -{formatINR(selected.refundCalculation.applicableDeductions)}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[#6B6862]">Final Refund</span>
                        <strong className="text-[#15803D]">
                          {formatINR(selected.refundCalculation.finalRefundAmount)}
                        </strong>
                      </div>
                    </div>
                    {selected.refundCalculation.policyNotice && (
                      <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                        {selected.refundCalculation.policyNotice}
                      </p>
                    )}
                  </div>
                )}

                {/* Customer & Item */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#8C1D2F]" />
                      <span>Customer Details</span>
                    </div>
                    <div className="font-medium">{selected.customer?.name}</div>
                    <div className="font-mono-tabular text-[#6B6862]">{selected.customer?.phone}</div>
                    <div className="text-[#6B6862] truncate">{selected.customer?.email}</div>
                    {selected.customer?.deliveryAddress && (
                      <div className="text-[11px] text-[#6B6862] pt-1">
                        {String(selected.customer.deliveryAddress.line1 || '')},{' '}
                        {String(selected.customer.deliveryAddress.city || '')},{' '}
                        {String(selected.customer.deliveryAddress.state || '')}{' '}
                        {String(selected.customer.deliveryAddress.postalCode || '')}
                      </div>
                    )}
                  </div>

                  {selected.items[0] && (
                    <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] flex gap-3">
                      <div className="w-14 h-18 rounded overflow-hidden shrink-0 bg-[#EFECE6]">
                        <SmartImage
                          src={selected.items[0].colorImageUrl}
                          alt={selected.items[0].productName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="font-semibold truncate">{selected.items[0].productName}</div>
                        <div className="text-[#6B6862]">
                          {selected.items[0].colorName} · Size {selected.items[0].sizeCode} · Qty{' '}
                          {selected.items[0].quantity}
                        </div>
                        <div className="font-mono-tabular font-semibold">
                          Item Total: {formatINR(selected.items[0].purchaseLineTotal)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Complaint Details & Proof Images */}
                <div className="p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">Reason: {selected.reasonLabel}</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                        selected.hasOriginalPackaging
                          ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                          : 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                      }`}
                    >
                      {selected.hasOriginalPackaging
                        ? 'Original Packaging Box Confirmed'
                        : 'Original Box Not Confirmed'}
                    </span>
                    {selected.isStatutoryException && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] text-[10px] font-semibold">
                        <ShieldAlert className="w-3 h-3" />
                        Statutory Exception
                      </span>
                    )}
                  </div>
                  <p className="text-[#57544F] dark:text-[#C5C0B8] leading-relaxed">
                    {selected.customerExplanation?.trim()
                      ? `“${selected.customerExplanation}”`
                      : 'No additional description provided by customer.'}
                  </p>
                  {selected.createdByRole && selected.createdByRole !== 'customer' && (
                    <div className="text-[11px] text-[#6B6862]">
                      Recorded by Customer Care ({selected.createdByEmail || selected.createdByRole})
                    </div>
                  )}
                  {selected.itemCondition && (
                    <div className="p-2.5 rounded-lg bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]">
                      <strong>Returned Item Condition:</strong> {selected.itemCondition}
                      {selected.conditionNotes ? ` — ${selected.conditionNotes}` : ''}
                    </div>
                  )}
                  {(selected.approvedAt ||
                    selected.inTransitAt ||
                    selected.receivedAt ||
                    selected.verifiedAt ||
                    selected.refundedAt ||
                    selected.rejectedAt) && (
                    <div className="flex flex-wrap gap-2 text-[10px] text-[#6B6862] pt-1">
                      {selected.approvedAt && <span>Approved: {formatDate(selected.approvedAt)}</span>}
                      {selected.inTransitAt && <span>In Transit: {formatDate(selected.inTransitAt)}</span>}
                      {selected.receivedAt && <span>Received: {formatDate(selected.receivedAt)}</span>}
                      {selected.verifiedAt && <span>Verified: {formatDate(selected.verifiedAt)}</span>}
                      {selected.refundedAt && <span>Refunded: {formatDate(selected.refundedAt)}</span>}
                      {selected.rejectedAt && <span>Rejected: {formatDate(selected.rejectedAt)}</span>}
                    </div>
                  )}
                  {selected.images.length > 0 && (
                    <div className="pt-1">
                      <div className="text-[11px] font-medium text-[#6B6862] mb-1.5">
                        Uploaded Photos (click to zoom)
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {selected.images.map((img) => (
                          <button
                            key={img.id}
                            type="button"
                            onClick={() => setLightboxImage(img.imageUrl)}
                            className="w-16 h-18 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                          >
                            <SmartImage
                              src={img.imageUrl}
                              alt={img.caption || 'Proof'}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Streamlined Return Lifecycle, Condition Verification & ₹50 Voluntary / ₹0 Statutory Refund Panel */}
              {(canReview || canInspect || canAuthorizeRefund) && (
                <div className="p-4 sm:p-5 rounded-xl border border-[#8C1D2F]/30 bg-[#FFFFFF] dark:bg-[#16161A] space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <ClipboardCheck className="w-4 h-4 text-[#8C1D2F]" />
                      <span>Return Lifecycle, Item Condition &amp; Refund Approval</span>
                    </h3>
                    <span className="text-[11px] font-mono-tabular text-[#6B6862]">
                      Paid {formatINR(wfPaidAmount)} − Deduction {formatINR(wfEffectiveDeduction)} ={' '}
                      <strong className="text-[#15803D]">Refund {formatINR(wfPreviewFinalRefund)}</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#6B6862] mb-1">Target Return Status</label>
                      <select
                        value={wfNextStatus}
                        onChange={(e) => setWfNextStatus(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      >
                        {POLICY_RETURN_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#6B6862] mb-1">Return Classification</label>
                      <select
                        value={wfClassification}
                        onChange={(e) => {
                          const nextClass = e.target.value as 'voluntary' | 'statutory';
                          setWfClassification(nextClass);
                          if (nextClass === 'statutory') {
                            setWfDeduction('0');
                          } else if (Number(wfDeduction) === 0) {
                            setWfDeduction('50');
                          }
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      >
                        <option value="voluntary">Voluntary Return (Up to ₹50 handling deduction)</option>
                        <option value="statutory">Statutory / Legal Full Refund (₹0 deduction)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#6B6862] mb-1">
                        Applicable Handling Deduction (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={wfPaidAmount || undefined}
                        disabled={wfClassification === 'statutory'}
                        value={wfClassification === 'statutory' ? '0' : wfDeduction}
                        onChange={(e) => setWfDeduction(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular disabled:opacity-60"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#6B6862] mb-1">
                        Returned Item Condition {['Verified', 'Refunded'].includes(wfNextStatus) ? '(Required)' : ''}
                      </label>
                      <select
                        value={wfItemCondition}
                        onChange={(e) => setWfItemCondition(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      >
                        <option value="">Select condition upon receipt...</option>
                        {ITEM_CONDITION_PRESETS.map((cond) => (
                          <option key={cond} value={cond}>
                            {cond}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#6B6862] mb-1">Condition Notes</label>
                      <input
                        type="text"
                        value={wfConditionNotes}
                        onChange={(e) => setWfConditionNotes(e.target.value)}
                        placeholder="Packaging integrity, tags, fabric & stitching details..."
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                    </div>
                  </div>

                  {wfNextStatus === 'Rejected' && (
                    <div>
                      <label className="block text-[11px] text-[#991B1B] mb-1">
                        Rejection Reason (Mandatory, min 5 characters)
                      </label>
                      <input
                        type="text"
                        value={wfRejectionReason}
                        onChange={(e) => setWfRejectionReason(e.target.value)}
                        placeholder="Clear policy reason for rejecting return request..."
                        className="w-full px-3 py-2 rounded-lg border border-[#DC2626]/40 bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                    </div>
                  )}

                  {['Refund Processing', 'Refunded'].includes(wfNextStatus) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-[#6B6862] mb-1">Refund Mode</label>
                        <select
                          value={wfRefundMode}
                          onChange={(e) => setWfRefundMode(e.target.value as typeof wfRefundMode)}
                          className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        >
                          <option value="manual_confirmation">Cash Refund / Manual Confirmation</option>
                          <option value="bank_transfer">Bank Transfer (NEFT/IMPS)</option>
                          <option value="original_payment_method">Original Payment Method (COD)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6B6862] mb-1">
                          Refund / UTR Reference ID {wfNextStatus === 'Refunded' ? '(Required, min 4 chars)' : '(Optional)'}
                        </label>
                        <input
                          type="text"
                          value={wfTxRef}
                          onChange={(e) => setWfTxRef(e.target.value)}
                          placeholder="Cash receipt / UTR / Bank Ref..."
                          className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      value={wfNotes}
                      onChange={(e) => setWfNotes(e.target.value)}
                      placeholder="Optional customer-visible workflow note..."
                      className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px] px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        runAction(
                          `/api/admin/returns/${selected.id}/workflow`,
                          {
                            nextStatus: wfNextStatus,
                            itemCondition: wfItemCondition,
                            conditionNotes: wfConditionNotes,
                            returnClassification: wfClassification,
                            applicableDeduction: wfEffectiveDeduction,
                            rejectionReason: wfRejectionReason,
                            refundMode: wfRefundMode,
                            transactionReference: wfTxRef,
                            notes: wfNotes,
                          },
                          `Updated return ${selected.returnNumber} to ${wfNextStatus}.`
                        )
                      }
                      className="px-4 py-2 font-semibold bg-[#8C1D2F] text-white rounded-lg hover:bg-[#701625] cursor-pointer disabled:opacity-45"
                    >
                      Save Return &amp; Refund Status
                    </button>
                  </div>
                </div>
              )}

              {/* 1. Review & Approval / Rejection */}
              {canReview && (
              <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#8C1D2F]" />
                  <span>1. Review, Approve (Starts 2-Day Pickup Window) or Reject</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] text-[#6B6862] mb-1">
                      Customer-Visible Comment
                    </label>
                    <input
                      type="text"
                      value={customerComment}
                      onChange={(e) => setCustomerComment(e.target.value)}
                      placeholder="Message visible to customer..."
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#6B6862] mb-1">
                      Rejection Reason (Mandatory if rejecting)
                    </label>
                    <input
                      type="text"
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="Clear explanation for rejection..."
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={reviewInternalNote}
                  onChange={(e) => setReviewInternalNote(e.target.value)}
                  placeholder="Optional internal note (hidden from customer)..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      runAction(
                        `/api/admin/returns/${selected.id}/review`,
                        {
                          decision: 'pending_review',
                          customerComment,
                          internalNote: reviewInternalNote,
                        },
                        'Set status to Pending Review.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Pending Review</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      runAction(
                        `/api/admin/returns/${selected.id}/review`,
                        {
                          decision: 'under_review',
                          customerComment,
                          internalNote: reviewInternalNote,
                        },
                        'Marked Under Review.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Under Review</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      runAction(
                        `/api/admin/returns/${selected.id}/review`,
                        {
                          decision: 'approve',
                          customerComment,
                          internalNote: reviewInternalNote,
                        },
                        'Return request approved (refund remains separate for manual review).'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#15803D] text-white rounded-lg cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approved</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      runAction(
                        `/api/admin/returns/${selected.id}/review`,
                        {
                          decision: 'complete',
                          customerComment,
                          internalNote: reviewInternalNote,
                        },
                        'Marked as Return Completed.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#1D4ED8] text-white rounded-lg cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Return Completed</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      runAction(
                        `/api/admin/returns/${selected.id}/review`,
                        {
                          decision: 'reject',
                          rejectionReason,
                          customerComment,
                          internalNote: reviewInternalNote,
                        },
                        'Return request rejected.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#DC2626] text-white rounded-lg cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject Request</span>
                  </button>
                </div>
                <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#57544F] dark:text-[#B5B0A8]">
                    Re-request status:{' '}
                    <strong>
                      {selected.allowReRequest
                        ? 'Customer is allowed to submit another return request for this item.'
                        : 'Duplicate return requests are blocked for this order item.'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      runAction(
                        `/api/admin/returns/${selected.id}/allow-re-request`,
                        { allowReRequest: !selected.allowReRequest },
                        !selected.allowReRequest
                          ? 'Allowed customer to submit another return request for this item.'
                          : 'Closed re-request permission for this order item.'
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-50 ${
                      selected.allowReRequest
                        ? 'border-[#DC2626]/40 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEE2E2]/40'
                        : 'border-[#8C1D2F]/40 text-[#8C1D2F] dark:text-[#E5C98B] hover:bg-[#8C1D2F]/10'
                    }`}
                  >
                    {selected.allowReRequest ? 'Disable Re-Request' : 'Allow Another Return Request'}
                  </button>
                </div>
              </div>
              )}

              {/* 2. Driver Assignment & Reverse Pickup Management */}
              {canManagePickup && (
              <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#8C1D2F]" />
                    <span>2. Reverse Pickup Driver Assignment &amp; Verification</span>
                  </h3>
                  {selected.pickup?.assignedStaffName && (
                    <span className="text-xs px-2.5 py-1 rounded bg-[#DBEAFE] text-[#1E40AF] font-semibold">
                      Assigned: {selected.pickup.assignedStaffName} ({selected.pickup.assignedStaffCode})
                    </span>
                  )}
                </div>

                {/* Assign Driver Row */}
                <div className="p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-2.5 text-xs">
                  <div className="font-semibold">Assign Delivery Driver for Reverse Pickup</div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <select
                      value={selectedStaffId}
                      onChange={(e) => setSelectedStaffId(e.target.value)}
                      className="sm:col-span-2 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                    >
                      <option value="">Select Active Staff / Driver...</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.fullName} ({d.staffCode}) · {d.jobRole.replace('_', ' ')} · ₹{d.returnPickupIncentive}/pickup
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={pickupDate}
                      onChange={(e) => setPickupDate(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                    />
                    <button
                      type="button"
                      disabled={busyAction || !selectedStaffId || isClosedRejected || isRefundDone}
                      onClick={() =>
                        runAction(
                          `/api/admin/returns/${selected.id}/assign-driver`,
                          {
                            staffId: Number(selectedStaffId),
                            pickupDate: pickupDate || undefined,
                            pickupSlot: pickupSlot || undefined,
                            notes: pickupNotes || undefined,
                          },
                          'Reverse pickup driver assigned.'
                        )
                      }
                      className="px-3 py-2 font-semibold bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-45"
                    >
                      Assign Driver
                    </button>
                  </div>
                </div>

                {/* Confirmed Driver Collection Photo & Timestamp Card */}
                {selected.pickup?.confirmationPhotoUrl && (
                  <div className="p-3.5 rounded-lg border border-[#16A34A]/35 bg-[#DCFCE7]/50 dark:bg-[#14532D]/30 flex flex-wrap items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => setLightboxImage(selected.pickup!.confirmationPhotoUrl)}
                      className="w-16 h-16 rounded-lg overflow-hidden border border-[#16A34A]/40 shrink-0 cursor-pointer"
                    >
                      <SmartImage
                        src={selected.pickup.confirmationPhotoUrl}
                        alt="Driver pickup confirmation"
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <div className="space-y-0.5">
                      <div className="font-semibold flex items-center gap-1.5 text-[#166534] dark:text-[#BBF7D0]">
                        <Camera className="w-3.5 h-3.5" />
                        <span>Driver Collection Confirmed (Click photo to zoom)</span>
                      </div>
                      <div>
                        Collected on <strong>{selected.pickup.collectedDate || '—'}</strong> at{' '}
                        <strong>{selected.pickup.collectedTime || '—'}</strong> · Confirmed by{' '}
                        <span className="font-mono-tabular">
                          {selected.pickup.pickupConfirmedBy || selected.pickup.assignedStaffCode}
                        </span>
                      </div>
                      {selected.pickup.pickupIncentiveAmount > 0 && (
                        <div className="text-[11px] text-[#15803D] dark:text-[#86EFAC]">
                          Driver Pickup Incentive: {formatINR(selected.pickup.pickupIncentiveAmount)}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Pickup Status Update Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] text-[#6B6862] mb-1">Pickup Status</label>
                    <select
                      value={pickupStatus}
                      onChange={(e) => setPickupStatus(e.target.value as typeof pickupStatus)}
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    >
                      <option value="scheduled">Pickup Scheduled</option>
                      <option value="on_the_way">Driver On The Way</option>
                      <option value="collected">Dress Collected (Requires Photo)</option>
                      <option value="received">Received at Inspection Location</option>
                      <option value="failed">Pickup Failed</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#6B6862] mb-1">Pickup Slot</label>
                    <input
                      type="text"
                      value={pickupSlot}
                      onChange={(e) => setPickupSlot(e.target.value)}
                      placeholder="10:00 AM - 02:00 PM"
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#6B6862] mb-1">Courier / Fleet</label>
                    <input
                      type="text"
                      value={courierPartner}
                      onChange={(e) => setCourierPartner(e.target.value)}
                      placeholder="ZENZE In-House Fleet"
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#6B6862] mb-1">Tracking Number</label>
                    <input
                      type="text"
                      value={pickupTracking}
                      onChange={(e) => setPickupTracking(e.target.value)}
                      placeholder="AWB / Tracking ID"
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-[#6B6862] mb-1">Pickup Notes</label>
                    <input
                      type="text"
                      value={pickupNotes}
                      onChange={(e) => setPickupNotes(e.target.value)}
                      placeholder="Driver / pickup remarks..."
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyAction || isClosedRejected}
                  onClick={() =>
                    runAction(
                      `/api/admin/returns/${selected.id}/pickup`,
                      {
                        pickupStatus,
                        pickupDate,
                        pickupSlot,
                        courierPartner,
                        trackingNumber: pickupTracking,
                        notes: pickupNotes,
                      },
                      'Return pickup details saved.'
                    )
                  }
                  className="px-4 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer disabled:opacity-45"
                >
                  Save Pickup Update
                </button>
              </div>
              )}

              {/* 3. Quality Inspection */}
              {canInspect && (
              <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-[#8C1D2F]" />
                  <span>3. Quality Inspection</span>
                </h3>
                {!selectedHasConfirmedPickup && (
                  <div className="p-3 rounded-lg bg-[#FEF3C7]/70 dark:bg-[#451A03]/40 text-xs text-[#92400E] dark:text-[#FCD34D]">
                    Quality inspection is locked until the driver confirms dress collection with a pickup photo and date/time.
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] text-[#6B6862] mb-1">
                      Inspection Outcome
                    </label>
                    <select
                      value={inspectionStatus}
                      onChange={(e) =>
                        setInspectionStatus(e.target.value as 'pending' | 'passed' | 'failed')
                      }
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    >
                      <option value="pending">Pending</option>
                      <option value="passed">Passed</option>
                      <option value="failed">Failed</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-[#6B6862] mb-1">
                      Inspection Notes
                    </label>
                    <input
                      type="text"
                      value={inspectionNotes}
                      onChange={(e) => setInspectionNotes(e.target.value)}
                      placeholder="Tags intact, garment condition, stitching inspection..."
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                </div>
                {inspectionStatus === 'failed' && (
                  <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rejectOnFail}
                      onChange={(e) => setRejectOnFail(e.target.checked)}
                    />
                    <span>Reject return request due to failed quality inspection</span>
                  </label>
                )}
                <div>
                  <button
                    type="button"
                    disabled={busyAction || !selectedHasConfirmedPickup}
                    onClick={() =>
                      runAction(
                        `/api/admin/returns/${selected.id}/inspect`,
                        { inspectionStatus, inspectionNotes, rejectOnFail },
                        'Quality inspection recorded.'
                      )
                    }
                    className="px-4 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer disabled:opacity-45"
                  >
                    Save Quality Inspection
                  </button>
                </div>
              </div>
              )}

              {/* 4A. Exchange Management */}
              {(canReview || canManagePickup) && selected.requestType === 'exchange' && selected.exchange && (
                <div className="p-4 sm:p-5 rounded-xl border border-[#8C1D2F]/35 bg-[#FFFFFF] dark:bg-[#16161A] space-y-3">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <ArrowLeftRight className="w-4 h-4 text-[#8C1D2F]" />
                    <span>4. Exchange Replacement &amp; Inventory Verification</span>
                  </h3>
                  <div className="text-xs text-[#6B6862]">
                    Requested: <strong>{selected.exchange.replacementColorName}</strong> · Size{' '}
                    <strong>{selected.exchange.replacementSizeCode}</strong> · Status:{' '}
                    <strong className="capitalize">{selected.exchange.status.replace(/_/g, ' ')}</strong>
                  </div>

                  {exchangeOptions.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-[11px] text-[#6B6862] mb-1">
                          Replacement Variant
                        </label>
                        <select
                          value={repVariantId}
                          onChange={(e) => {
                            const nextId = Number(e.target.value);
                            setRepVariantId(nextId);
                            const opt = exchangeOptions.find((o) => o.variantId === nextId);
                            if (opt && opt.sizes[0]) setRepSizeCode(opt.sizes[0].sizeCode);
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        >
                          {exchangeOptions.map((opt) => (
                            <option key={opt.variantId} value={opt.variantId}>
                              {opt.colorName}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6B6862] mb-1">
                          Replacement Size (Live Stock)
                        </label>
                        <select
                          value={repSizeCode}
                          onChange={(e) => setRepSizeCode(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        >
                          {(
                            exchangeOptions.find((o) => o.variantId === repVariantId)?.sizes || []
                          ).map((sz) => (
                            <option key={sz.sizeCode} value={sz.sizeCode}>
                              Size {sz.sizeCode} — {sz.stockQty} in stock
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <input
                      type="text"
                      value={exCourier}
                      onChange={(e) => setExCourier(e.target.value)}
                      placeholder="Replacement Courier"
                      className="px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                    <input
                      type="text"
                      value={exTracking}
                      onChange={(e) => setExTracking(e.target.value)}
                      placeholder="Replacement Tracking #"
                      className="px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                    <input
                      type="text"
                      value={exNotes}
                      onChange={(e) => setExNotes(e.target.value)}
                      placeholder="Exchange note / rejection reason..."
                      className="px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        runAction(
                          `/api/admin/returns/${selected.id}/exchange`,
                          {
                            action: 'approve',
                            replacementVariantId: repVariantId,
                            replacementSizeCode: repSizeCode,
                            notes: exNotes,
                          },
                          'Exchange approved & replacement stock reserved.'
                        )
                      }
                      className="px-3.5 py-2 text-xs font-semibold bg-[#15803D] text-white rounded-lg cursor-pointer"
                    >
                      Approve &amp; Reserve Stock
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        runAction(
                          `/api/admin/returns/${selected.id}/exchange`,
                          {
                            action: 'ship',
                            courierName: exCourier,
                            trackingNumber: exTracking,
                            notes: exNotes,
                          },
                          'Exchange marked Shipped.'
                        )
                      }
                      className="px-3.5 py-2 text-xs font-semibold bg-[#1E40AF] text-white rounded-lg cursor-pointer"
                    >
                      Mark Exchange Shipped
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        runAction(
                          `/api/admin/returns/${selected.id}/exchange`,
                          { action: 'deliver', notes: exNotes },
                          'Exchange marked Delivered.'
                        )
                      }
                      className="px-3.5 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
                    >
                      Mark Exchange Delivered
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        runAction(
                          `/api/admin/returns/${selected.id}/exchange`,
                          { action: 'reject', notes: exNotes },
                          'Exchange rejected.'
                        )
                      }
                      className="px-3.5 py-2 text-xs font-semibold bg-[#DC2626] text-white rounded-lg cursor-pointer"
                    >
                      Reject Exchange
                    </button>
                  </div>
                </div>
              )}

              {/* 4B. 12-Hour Refund Verification & Completion */}
              <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <IndianRupee className="w-4 h-4 text-[#8C1D2F]" />
                    <span>
                      {selected.requestType === 'exchange' ? '5.' : '4.'} 12-Hour Refund Verification &amp; Completion
                    </span>
                  </h3>
                  {selectedSla && (
                    <span
                      className={`text-[11px] px-2.5 py-0.5 rounded font-semibold ${
                        selectedSla.overdue
                          ? 'bg-[#FEE2E2] text-[#991B1B]'
                          : 'bg-[#FEF3C7] text-[#92400E]'
                      }`}
                    >
                      {selectedSla.text}
                    </span>
                  )}
                </div>

                {selected.escalatedToAdmin && (
                  <div className="p-3 rounded-lg border border-[#DC2626]/35 bg-[#FEE2E2]/50 dark:bg-[#451A1A]/50 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
                    <strong>Escalated to Main Admin</strong>
                    {selected.escalationNote ? ` — ${selected.escalationNote}` : ''}
                    {selected.escalatedBy ? ` (by ${selected.escalatedBy})` : ''}
                  </div>
                )}

                {isRefundDone ? (
                  <div className="p-3.5 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#BBF7D0] text-xs space-y-1">
                    <div className="font-semibold">
                      Refund Completed ({formatINR(selected.refund?.amount || 0)})
                    </div>
                    <div>
                      Mode: <strong className="capitalize">{selected.refund?.refundMode.replace(/_/g, ' ')}</strong> · Transaction Reference ID:{' '}
                      <strong className="font-mono-tabular">{selected.refund?.transactionReference}</strong>
                    </div>
                    <div className="text-[11px] opacity-85">
                      Duplicate refunds are permanently blocked for this request.
                    </div>
                  </div>
                ) : !canAuthorizeRefund ? (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-xs space-y-1">
                      <div className="font-semibold">Refund Authorization Restricted to Main Admin</div>
                      <p className="text-[#6B6862]">
                        Current Refund Status: <strong>{selected.refund?.status || 'Not Initiated'}</strong> · Calculated Refund:{' '}
                        <strong className="font-mono-tabular">
                          {formatINR(selected.refundCalculation?.finalRefundAmount ?? selected.orderSummary?.amountPaid ?? 0)}
                        </strong>
                      </p>
                    </div>
                    {canEscalateRefund && !selected.escalatedToAdmin && (
                      <div className="flex flex-wrap gap-2 text-xs">
                        <input
                          type="text"
                          value={escalateReason}
                          onChange={(e) => setEscalateReason(e.target.value)}
                          placeholder="Reason to escalate refund issue to Main Admin (min 5 chars)..."
                          className="w-full sm:flex-1 sm:min-w-[220px] px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                        <button
                          type="button"
                          disabled={busyAction || escalateReason.trim().length < 5}
                          onClick={async () => {
                            await runAction(
                              `/api/admin/returns/${selected.id}/escalate`,
                              { reason: escalateReason.trim() },
                              'Refund issue escalated to Main Admin.'
                            );
                            setEscalateReason('');
                          }}
                          className="px-3.5 py-2 font-semibold bg-[#D97706] text-white rounded-lg cursor-pointer disabled:opacity-45"
                        >
                          Escalate Refund to Admin
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <p className="text-[11px] text-[#6B6862]">
                      Linked to Order <strong>{selected.orderNumber}</strong> (Max refundable:{' '}
                      <strong className="font-mono-tabular">
                        {formatINR(selected.orderSummary?.amountPaid || 0)}
                      </strong>
                      ). Quality inspection must pass and a valid Transaction / UTR Reference ID (min 4 chars) + payment confirmation are required before completing.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-[11px] text-[#6B6862] mb-1">
                          Refund Amount (₹)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={selected.orderSummary?.amountPaid || undefined}
                          value={refundAmount}
                          onChange={(e) => setRefundAmount(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6B6862] mb-1">Refund Mode</label>
                        <select
                          value={refundMode}
                          onChange={(e) => setRefundMode(e.target.value as typeof refundMode)}
                          className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        >
                          <option value="manual_confirmation">Cash Refund / Manual Confirmation</option>
                          <option value="bank_transfer">Bank Transfer (NEFT/IMPS)</option>
                          <option value="original_payment_method">Original Payment Method (COD)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6B6862] mb-1">
                          Transaction / UTR Reference ID (Mandatory to Complete)
                        </label>
                        <input
                          type="text"
                          value={refundTxRef}
                          onChange={(e) => setRefundTxRef(e.target.value)}
                          placeholder="Cash receipt / UTR / Bank Ref..."
                          className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6B6862] mb-1">Refund Notes</label>
                        <input
                          type="text"
                          value={refundNotes}
                          onChange={(e) => setRefundNotes(e.target.value)}
                          placeholder="Reconciliation remarks..."
                          className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={paymentConfirmed}
                        onChange={(e) => setPaymentConfirmed(e.target.checked)}
                        className="accent-[#15803D]"
                      />
                      <span>I confirm that the refund payout has been verified &amp; sent to the customer.</span>
                    </label>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyAction || isClosedRejected}
                        onClick={() =>
                          runAction(
                            `/api/admin/returns/${selected.id}/refund`,
                            {
                              action: 'initiate',
                              amount: Number(refundAmount),
                              refundMode,
                              transactionReference: refundTxRef,
                              notes: refundNotes,
                            },
                            'Refund moved to Refund Processing.'
                          )
                        }
                        className="px-4 py-2 text-xs font-semibold bg-[#1E40AF] text-white rounded-lg cursor-pointer disabled:opacity-45"
                      >
                        Initiate Refund (Refund Processing)
                      </button>
                      <button
                        type="button"
                        disabled={busyAction || isClosedRejected || !paymentConfirmed}
                        onClick={() =>
                          runAction(
                            `/api/admin/returns/${selected.id}/refund`,
                            {
                              action: 'complete',
                              amount: Number(refundAmount),
                              refundMode,
                              transactionReference: refundTxRef,
                              paymentConfirmed,
                              notes: refundNotes,
                            },
                            'Refund verified and marked Refund Completed.'
                          )
                        }
                        className="px-4 py-2 text-xs font-semibold bg-[#15803D] text-white rounded-lg cursor-pointer disabled:opacity-45"
                      >
                        Verify &amp; Complete Refund
                      </button>
                    </div>

                    {/* Reject Refund with Legal Reason */}
                    <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-2">
                      <label className="block text-[11px] text-[#6B6862]">
                        Reject Refund (Requires valid disclosed inspection / legal reason, min 10 chars)
                      </label>
                      <div className="flex flex-wrap sm:flex-nowrap gap-2">
                        <input
                          type="text"
                          value={refundRejectReason}
                          onChange={(e) => setRefundRejectReason(e.target.value)}
                          placeholder="e.g. Returned garment shows heavy wear and missing original price tag..."
                          className="w-full sm:flex-1 px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                        <button
                          type="button"
                          disabled={busyAction || isClosedRejected}
                          onClick={() =>
                            runAction(
                              `/api/admin/returns/${selected.id}/refund`,
                              {
                                action: 'reject',
                                rejectionReason: refundRejectReason,
                              },
                              'Refund rejected with customer-visible legal explanation.'
                            )
                          }
                          className="px-3.5 py-2 text-xs font-semibold bg-[#DC2626] text-white rounded-lg cursor-pointer disabled:opacity-45"
                        >
                          Reject Refund
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* 5. Notes & Full Audit History */}
              <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#8C1D2F]" />
                  <span>Notes &amp; Complete Audit History</span>
                </h3>
                <div className="space-y-2 text-xs">
                  <textarea
                    rows={2}
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder="Add an internal admin note or customer-visible update..."
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={noteInternalOnly}
                        onChange={(e) => setNoteInternalOnly(e.target.checked)}
                      />
                      <span>Internal admin note only (hidden from customer)</span>
                    </label>
                    <button
                      type="button"
                      disabled={busyAction || newNote.trim().length < 2}
                      onClick={async () => {
                        await runAction(
                          `/api/admin/returns/${selected.id}/notes`,
                          { note: newNote.trim(), internalOnly: noteInternalOnly },
                          noteInternalOnly
                            ? 'Internal note added.'
                            : 'Customer-visible update posted.'
                        );
                        setNewNote('');
                      }}
                      className="px-3.5 py-1.5 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer disabled:opacity-45"
                    >
                      Save Note
                    </button>
                  </div>
                </div>

                <div className="border-t border-[#E8E4DC] dark:border-[#27272C] pt-3 space-y-2 max-h-60 overflow-y-auto">
                  {selected.history.map((h) => (
                    <div
                      key={h.id}
                      className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs flex flex-wrap justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{h.status}</span>
                          {h.internalOnly && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-[#4B5563] text-white">
                              INTERNAL
                            </span>
                          )}
                          <span className="text-[10px] text-[#6B6862]">
                            by {h.actorRole} {h.actorEmail ? `(${h.actorEmail})` : ''}
                          </span>
                        </div>
                        <div className="text-[#57544F] dark:text-[#C5C0B8]">{h.note}</div>
                      </div>
                      <span className="font-mono-tabular text-[10px] text-[#9A958D]">
                        {formatDate(h.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Proof Image Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 overflow-y-auto flex items-center justify-center p-4 sm:p-6"
          onClick={() => setLightboxImage(null)}
        >
          <div className="my-auto relative max-w-2xl w-full flex flex-col items-center max-h-[90dvh]" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Close photo preview"
              className="absolute top-2 right-2 sm:-top-3 sm:-right-3 z-10 p-2 rounded-full bg-white text-[#141413] shadow cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxImage}
              alt="Return proof"
              className="max-h-[84dvh] max-w-full w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
