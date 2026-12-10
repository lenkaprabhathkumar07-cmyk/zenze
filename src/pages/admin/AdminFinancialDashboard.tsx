import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Plus, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/format';
import type {
  BusinessAuditLog,
  BusinessExpenseRecord,
  CompanyFinancialSummary,
} from '../../shared/types';

export function AdminFinancialDashboard({ adminToken }: { adminToken: string }) {
  const [summary, setSummary] = useState<CompanyFinancialSummary | null>(null);
  const [auditLogs, setAuditLogs] = useState<BusinessAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add Expense / Payable Form
  const [expenseCategory, setExpenseCategory] =
    useState<BusinessExpenseRecord['expenseCategory']>('supplier');
  const [vendorName, setVendorName] = useState('');
  const [vendorContact, setVendorContact] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'paid'>('pending');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadFinancials = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [finRes, logRes] = await Promise.all([
        apiRequest<{ summary: CompanyFinancialSummary }>('/api/admin/financials', { token: adminToken }),
        apiRequest<{ logs: BusinessAuditLog[] }>('/api/admin/audit-logs?limit=40', { token: adminToken }),
      ]);
      setSummary(finRes.summary);
      setAuditLogs(logRes.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load financial dashboard.');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    loadFinancials();
  }, [loadFinancials]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/admin/expenses', {
        method: 'POST',
        token: adminToken,
        body: {
          expenseCategory,
          vendorName,
          vendorContact,
          amount: Number(amount) || 0,
          paymentStatus,
          dueDate,
          notes,
        },
      });
      setVendorName('');
      setVendorContact('');
      setAmount('');
      setDueDate('');
      setNotes('');
      await loadFinancials();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record expense.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettleExpense = async (expId: number) => {
    try {
      await apiRequest(`/api/admin/expenses/${expId}/pay`, {
        method: 'PUT',
        token: adminToken,
        body: { notes: 'Marked paid from Financial Dashboard.' },
      });
      await loadFinancials();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update payable.');
    }
  };

  if (loading && !summary) {
    return <p className="text-xs text-[#6B6862]">Loading live financial metrics...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Company Financial Dashboard</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Live revenue, GST tax separation, COGS, staff salary payouts, and pending supplier/tailor payables from the database.
          </p>
        </div>
        <button
          type="button"
          onClick={loadFinancials}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Live Ledger</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
          {error}
        </div>
      )}

      {summary && (
        <>
          {/* KPI Groups */}
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <p className="text-[11px] text-[#6B6862]">Total Customer Orders</p>
              <p className="text-xl font-semibold font-mono-tabular mt-1">{summary.totalCustomerOrders}</p>
              <p className="text-[10px] text-[#6B6862] mt-0.5">
                {summary.deliveredOrdersCount} delivered · {summary.cancelledOrdersCount} cancelled
              </p>
            </div>
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <p className="text-[11px] text-[#6B6862]">Total Sales (Gross Incl. GST)</p>
              <p className="text-xl font-semibold font-mono-tabular mt-1">{formatINR(summary.totalSales)}</p>
            </div>
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <p className="text-[11px] text-[#6B6862]">Total Company Revenue (Excl. GST)</p>
              <p className="text-xl font-semibold font-mono-tabular mt-1 text-[#8C1D2F] dark:text-[#E06D7E]">
                {formatINR(summary.totalCompanyRevenue)}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <p className="text-[11px] text-[#6B6862]">Actual Company Profit</p>
              <p
                className={`text-xl font-semibold font-mono-tabular mt-1 ${
                  summary.actualCompanyProfit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                }`}
              >
                {formatINR(summary.actualCompanyProfit)}
              </p>
              <p className="text-[10px] text-[#6B6862] mt-0.5">Net revenue minus all COGS & salaries</p>
            </div>

            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <p className="text-[11px] text-[#6B6862]">Total Dress Purchase Costs</p>
              <p className="text-lg font-semibold font-mono-tabular mt-1">{formatINR(summary.totalDressPurchaseCosts)}</p>
            </div>
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <p className="text-[11px] text-[#6B6862]">Total Tailor Payments / Costs</p>
              <p className="text-lg font-semibold font-mono-tabular mt-1">{formatINR(summary.totalTailorPayments)}</p>
              <p className="text-[10px] text-[#6B6862] mt-0.5">Est. total: {formatINR(summary.totalTailorCostsEstimated)}</p>
            </div>
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <p className="text-[11px] text-[#6B6862]">Total Delivery Expenses</p>
              <p className="text-lg font-semibold font-mono-tabular mt-1">{formatINR(summary.totalDeliveryExpenses)}</p>
            </div>
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <p className="text-[11px] text-[#6B6862]">Total Packaging Expenses</p>
              <p className="text-lg font-semibold font-mono-tabular mt-1">{formatINR(summary.totalPackagingExpenses)}</p>
            </div>

            <div className="p-4 rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] dark:bg-[#292010]">
              <p className="text-[11px] text-[#92400E] dark:text-[#FCD34D]">GST Collected / Payable</p>
              <p className="text-lg font-semibold font-mono-tabular mt-1 text-[#B45309] dark:text-[#FDE68A]">
                {formatINR(summary.totalGstCollected)}
              </p>
              <p className="text-[10px] text-[#92400E]/80 dark:text-[#FCD34D]/80 mt-0.5">Excluded from profit</p>
            </div>
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <p className="text-[11px] text-[#6B6862]">Pending Supplier Payments</p>
              <p className="text-lg font-semibold font-mono-tabular mt-1 text-[#DC2626]">
                {formatINR(summary.pendingSupplierPayments)}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <p className="text-[11px] text-[#6B6862]">Pending Tailor Payments</p>
              <p className="text-lg font-semibold font-mono-tabular mt-1 text-[#DC2626]">
                {formatINR(summary.pendingTailorPayments)}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <p className="text-[11px] text-[#6B6862]">Pending Staff Salaries</p>
              <p className="text-lg font-semibold font-mono-tabular mt-1 text-[#DC2626]">
                {formatINR(summary.pendingDeliveryStaffSalaries)}
              </p>
              <p className="text-[10px] text-[#6B6862] mt-0.5">
                Paid: {formatINR(summary.totalStaffSalariesPaid)} / {formatINR(summary.totalStaffSalariesEarned)}
              </p>
            </div>
          </div>

          {/* Record Supplier / Tailor / Expense Bill */}
          <form
            onSubmit={handleAddExpense}
            className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
          >
            <h3 className="text-sm font-semibold">Record Supplier, Tailor or Operating Payable / Expense</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-medium mb-1">Category</label>
                <select
                  value={expenseCategory}
                  onChange={(e) => setExpenseCategory(e.target.value as BusinessExpenseRecord['expenseCategory'])}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  <option value="supplier">Supplier Payment</option>
                  <option value="tailor">Tailor Bill</option>
                  <option value="packaging">Packaging Expense</option>
                  <option value="delivery">Delivery Courier</option>
                  <option value="other">Other Expense</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Vendor / Person Name</label>
                <input
                  type="text"
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="Supplier or Master Tailor"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Contact</label>
                <input
                  type="text"
                  value={vendorContact}
                  onChange={(e) => setVendorContact(e.target.value)}
                  placeholder="Phone / details"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Amount (₹)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Status</label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as 'pending' | 'paid')}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  <option value="pending">Pending Payable</option>
                  <option value="paid">Already Paid</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Due Date</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes (invoice number, batch, etc.)"
                className="w-full sm:flex-1 sm:min-w-[200px] px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{submitting ? 'Saving...' : 'Log Expense / Payable'}</span>
              </button>
            </div>
          </form>

          {/* Payables Table */}
          <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
            <h3 className="text-sm font-semibold mb-3">Supplier, Tailor & Expense Payables Ledger</h3>
            {summary.recentExpenses.length === 0 ? (
              <p className="text-xs text-[#6B6862]">No standalone expense or vendor payable bills logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Vendor / Person</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Paid</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                  {summary.recentExpenses.map((exp) => (
                    <tr key={exp.id}>
                      <td className="py-2.5 pr-3 font-mono-tabular font-semibold">{exp.expenseCode}</td>
                      <td className="py-2.5 pr-3 capitalize">{exp.expenseCategory}</td>
                      <td className="py-2.5 pr-3">
                        <div>{exp.vendorName}</div>
                        {exp.notes && <div className="text-[10px] text-[#6B6862]">{exp.notes}</div>}
                      </td>
                      <td className="py-2.5 pr-3 font-mono-tabular">{formatINR(exp.amount)}</td>
                      <td className="py-2.5 pr-3 font-mono-tabular">{formatINR(exp.paidAmount)}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            exp.paymentStatus === 'paid'
                              ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                              : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03] dark:text-[#FDE68A]'
                          }`}
                        >
                          {exp.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-[#6B6862]">{formatDate(exp.createdAt)}</td>
                      <td className="py-2.5 text-right">
                        {exp.paymentStatus !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => handleSettleExpense(exp.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Mark Paid</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Audit Logs */}
          <div className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
            <h3 className="text-sm font-semibold mb-3">Business Financial & Operations Audit Trail</h3>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-[#6B6862]">No business audit events logged yet.</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC]/70 dark:border-[#27272C] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono-tabular text-[11px] font-semibold text-[#8C1D2F] dark:text-[#E06D7E] mr-2">
                        [{log.entityType}:{log.entityId}]
                      </span>
                      <span>{log.summary}</span>
                    </div>
                    <div className="text-[10px] text-[#6B6862]">
                      {log.actorEmail} · {formatDate(log.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
