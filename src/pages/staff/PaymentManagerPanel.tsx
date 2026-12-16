import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, FileBarChart, RefreshCw, RotateCcw, Wallet } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/format';
import { AdminFinancialDashboard } from '../admin/AdminFinancialDashboard';
import { AdminReturnManagement } from '../admin/AdminReturnManagement';

interface PaymentReportData {
  summary: {
    verifiedCount: number;
    verifiedTotal: number;
    advanceTotal: number;
    balanceTotal: number;
    pendingOrderBalances: number;
    refundCompletedTotal: number;
    refundPendingTotal: number;
  };
  byMethod: Array<{ payment_method: string; cnt: number; total_amt: number }>;
  recentPayments: Array<Record<string, unknown>>;
}

export function PaymentManagerPanel({
  token,
  canViewPayments,
  canManagePayables,
  canViewRefunds,
  canAuthorizeRefund,
  canViewReports,
  onDataUpdated,
}: {
  token: string;
  canViewPayments: boolean;
  canManagePayables: boolean;
  canViewRefunds: boolean;
  canAuthorizeRefund: boolean;
  canViewReports: boolean;
  onDataUpdated: () => void;
}) {
  const defaultTab = canViewPayments
    ? 'customer_payments'
    : canManagePayables
      ? 'payables'
      : canViewRefunds
        ? 'refunds'
        : 'reports';
  const [tab, setTab] = useState<'customer_payments' | 'payables' | 'refunds' | 'reports'>(defaultTab);
  const [payments, setPayments] = useState<Array<Record<string, unknown>>>([]);
  const [report, setReport] = useState<PaymentReportData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === 'customer_payments' && canViewPayments) {
        const res = await apiRequest<{ payments: Array<Record<string, unknown>> }>('/api/admin/payments', {
          token,
        });
        setPayments(res.payments);
      } else if (tab === 'reports' && canViewReports) {
        const res = await apiRequest<PaymentReportData>('/api/admin/payment-reports', { token });
        setReport(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payment records.');
    } finally {
      setLoading(false);
    }
  }, [token, tab, canViewPayments, canViewReports]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Payments, Payables & Financial Reports</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Monitor customer Cash on Delivery (COD) collections, supplier &amp; tailor payables, refund queues, and reconciliation reports.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {canViewPayments && (
            <button
              type="button"
              onClick={() => setTab('customer_payments')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border cursor-pointer ${
                tab === 'customer_payments'
                  ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413]'
                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Customer Payments</span>
            </button>
          )}
          {canManagePayables && (
            <button
              type="button"
              onClick={() => setTab('payables')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border cursor-pointer ${
                tab === 'payables'
                  ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413]'
                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Supplier & Tailor Payables</span>
            </button>
          )}
          {canViewRefunds && (
            <button
              type="button"
              onClick={() => setTab('refunds')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border cursor-pointer ${
                tab === 'refunds'
                  ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413]'
                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Refund Requests</span>
            </button>
          )}
          {canViewReports && (
            <button
              type="button"
              onClick={() => setTab('reports')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border cursor-pointer ${
                tab === 'reports'
                  ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413]'
                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
              }`}
            >
              <FileBarChart className="w-3.5 h-3.5" />
              <span>Payment Reports</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
          {error}
        </div>
      )}

      {tab === 'customer_payments' && canViewPayments && (
        <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Verified & Pending Customer Transactions</h3>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1 min-h-[36px] text-xs text-[#8C1D2F] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>
          {loading ? (
            <p className="text-xs text-[#6B6862]">Loading payments...</p>
          ) : payments.length === 0 ? (
            <p className="text-xs text-[#6B6862]">No customer payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  <th className="py-2 pr-3">Order</th>
                  <th className="py-2 pr-3">Customer</th>
                  <th className="py-2 pr-3">Stage</th>
                  <th className="py-2 pr-3">Method</th>
                  <th className="py-2 pr-3">Payment / Tx Ref</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                {payments.map((p) => (
                  <tr key={String(p.id)}>
                    <td className="py-2.5 pr-3 font-mono-tabular font-semibold">{String(p.order_number)}</td>
                    <td className="py-2.5 pr-3">{String(p.customer_name)}</td>
                    <td className="py-2.5 pr-3 capitalize">{String(p.payment_stage)}</td>
                    <td className="py-2.5 pr-3 uppercase">{String(p.payment_method)}</td>
                    <td className="py-2.5 pr-3 font-mono-tabular text-[11px]">
                      {String(p.gateway_payment_id || p.gateway_order_id || '—')}
                    </td>
                    <td className="py-2.5 pr-3 font-mono-tabular font-semibold">{formatINR(Number(p.amount))}</td>
                    <td className="py-2.5 pr-3 capitalize">{String(p.status)}</td>
                    <td className="py-2.5 text-[#6B6862]">{formatDate(String(p.created_at))}</td>
                  </tr>
                ))}
              </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'payables' && canManagePayables && <AdminFinancialDashboard adminToken={token} />}

      {tab === 'refunds' && canViewRefunds && (
        <AdminReturnManagement
          adminToken={token}
          canReview={false}
          canManagePickup={false}
          canInspect={false}
          canAuthorizeRefund={canAuthorizeRefund}
          canEscalateRefund={true}
          onDataUpdated={onDataUpdated}
        />
      )}

      {tab === 'reports' && canViewReports && report && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            {[
              ['Verified Collections', formatINR(report.summary.verifiedTotal)],
              ['Advance Collections', formatINR(report.summary.advanceTotal)],
              ['Balance Collections', formatINR(report.summary.balanceTotal)],
              ['Pending Customer Balances', formatINR(report.summary.pendingOrderBalances)],
              ['Refunds Completed', formatINR(report.summary.refundCompletedTotal)],
              ['Refunds Processing', formatINR(report.summary.refundPendingTotal)],
              ['Verified Payment Count', report.summary.verifiedCount],
            ].map(([lbl, val]) => (
              <div
                key={String(lbl)}
                className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              >
                <p className="text-[11px] text-[#6B6862]">{lbl}</p>
                <p className="text-lg font-semibold font-mono-tabular mt-1">{val}</p>
              </div>
            ))}
          </div>

          <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
            <h3 className="text-sm font-semibold mb-3">Payment Method Breakdown</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[360px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                    <th className="py-2 pr-4">Method</th>
                    <th className="py-2 pr-4">Transactions</th>
                    <th className="py-2">Total Volume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                  {report.byMethod.map((row) => (
                    <tr key={row.payment_method}>
                      <td className="py-2.5 pr-4 uppercase font-medium">{row.payment_method}</td>
                      <td className="py-2.5 pr-4 font-mono-tabular">{row.cnt}</td>
                      <td className="py-2.5 font-mono-tabular font-semibold">{formatINR(row.total_amt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
