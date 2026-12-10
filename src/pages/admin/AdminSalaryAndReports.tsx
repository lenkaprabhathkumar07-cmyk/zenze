import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CreditCard,
  FileDown,
  Plus,
  Printer,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/format';
import type {
  MonthlyStaffReport,
  SalaryPaymentMethod,
  SalaryRecord,
} from '../../shared/types';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function buildSimplePdfBlob(lines: string[]): Blob {
  // Generates a valid single-page PDF 1.4 binary document using built-in Helvetica font
  const safeAscii = (s: string) =>
    s
      .replace(/₹/g, 'INR ')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');

  const streamOps: string[] = ['BT', '/F1 10 Tf', '40 760 Td', '13 TL'];
  lines.slice(0, 54).forEach((line, idx) => {
    const escaped = safeAscii(line).slice(0, 96);
    if (idx === 0) {
      streamOps.push(`(${escaped}) Tj`);
    } else {
      streamOps.push(`T* (${escaped}) Tj`);
    }
  });
  streamOps.push('ET');
  const contentStream = streamOps.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

function downloadMonthlyReportPdf(report: MonthlyStaffReport) {
  const monthLabel = `${MONTHS[report.month - 1] || report.month} ${report.year}`;
  const lines: string[] = [
    `ZENZE ATELIER - MONTHLY EMPLOYEE SALARY & DELIVERY REPORT (${monthLabel})`,
    `Period: ${report.startDate} to ${report.endDate}`,
    `--------------------------------------------------------------------------------`,
    `Employee Name: ${report.staff.fullName}    Staff ID: ${report.staff.staffCode}`,
    `Job Role: ${report.staff.jobRole}    Payment Mode: ${report.paymentType}`,
    `Rate: ${report.paymentType === 'per_parcel' ? `INR ${report.paymentPerParcel}/parcel` : `INR ${report.fixedMonthlyRate}/month`}`,
    `--------------------------------------------------------------------------------`,
    `PARCEL SUMMARY:`,
    `  Total Parcels Assigned: ${report.totalParcelsAssigned}`,
    `  Successfully Delivered Parcels: ${report.deliveredParcels}`,
    `  Pending Parcels: ${report.pendingParcels}`,
    `  Failed Deliveries: ${report.failedDeliveries}`,
    `  Returned Parcels: ${report.returnedParcels}`,
    `  Confirmed Return Pickups: ${report.returnPickupsCount} (Rate: INR ${report.returnPickupIncentiveRate}/pickup)`,
    `--------------------------------------------------------------------------------`,
    `SALARY & PAYABLE BREAKDOWN:`,
    `  Delivery Base Earnings: INR ${report.baseEarnings}`,
    `  Return Pickup Incentives: INR ${report.returnPickupEarnings}`,
    `  Bonuses Added: INR ${report.totalBonuses}`,
    `  Deductions:    INR ${report.totalDeductions}`,
    `  Final Payable Salary: INR ${report.finalPayableAmount}`,
    `  Previously Paid Amount: INR ${report.previouslyPaidAmount}`,
    `  Remaining Salary Due: INR ${report.remainingSalary}    Status: ${report.paymentStatus}`,
  ];

  if (report.deductionDetails.length > 0) {
    lines.push('DEDUCTION REASONS:');
    report.deductionDetails.forEach((d) =>
      lines.push(`  - INR ${d.amount}: ${d.reason} (${d.createdAt.slice(0, 10)})`)
    );
  }
  if (report.payments.length > 0) {
    lines.push('PAYMENT TRANSACTIONS:');
    report.payments.forEach((p) =>
      lines.push(`  - ${p.paymentDate}: INR ${p.amount} via ${p.paymentMethod} (${p.transactionReference || 'N/A'})`)
    );
  }
  if (report.parcels.length > 0) {
    lines.push('ASSIGNED PARCELS IN PERIOD:');
    report.parcels.slice(0, 16).forEach((p) =>
      lines.push(`  - ${p.parcelCode} | ${p.orderNumber} | ${p.customerName} | ${p.parcelStatus}`)
    );
  }

  const blob = buildSimplePdfBlob(lines);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ZENZE_Report_${report.staff.staffCode}_${report.year}-${String(report.month).padStart(2, '0')}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function AdminSalaryAndReports({
  adminToken,
  mode,
}: {
  adminToken: string;
  mode: 'salaries' | 'reports';
}) {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [query, setQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [salaries, setSalaries] = useState<SalaryRecord[]>([]);
  const [reports, setReports] = useState<MonthlyStaffReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Adjustment Modal State
  const [adjTarget, setAdjTarget] = useState<SalaryRecord | null>(null);
  const [adjType, setAdjType] = useState<'bonus' | 'deduction'>('bonus');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');

  // Payment Modal State
  const [payTarget, setPayTarget] = useState<SalaryRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<SalaryPaymentMethod>('UPI');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'salaries') {
        const params = new URLSearchParams({ month: String(month), year: String(year) });
        if (query.trim()) params.set('q', query.trim());
        const res = await apiRequest<{ salaries: SalaryRecord[] }>(
          `/api/admin/salaries?${params.toString()}`,
          { token: adminToken }
        );
        setSalaries(res.salaries);
      } else {
        const params = new URLSearchParams({ month: String(month), year: String(year) });
        if (query.trim()) params.set('q', query.trim());
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
        const res = await apiRequest<{ reports: MonthlyStaffReport[] }>(
          `/api/admin/reports/monthly?${params.toString()}`,
          { token: adminToken }
        );
        setReports(res.reports);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load salary data.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, mode, month, year, query, startDate, endDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRecalculate = async () => {
    setError(null);
    setMessage(null);
    try {
      await apiRequest('/api/admin/salaries/recalculate', {
        method: 'POST',
        token: adminToken,
        body: { month, year },
      });
      setMessage(`Recalculated delivered parcel salaries for ${MONTHS[month - 1]} ${year}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to recalculate salaries.');
    }
  };

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjTarget) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/api/admin/salaries/${adjTarget.id}/adjustments`, {
        method: 'POST',
        token: adminToken,
        body: {
          adjustmentType: adjType,
          amount: Number(adjAmount) || 0,
          reason: adjReason,
        },
      });
      setMessage(
        `${adjType === 'bonus' ? 'Bonus' : 'Deduction'} recorded for ${adjTarget.staffName} (${adjTarget.staffCode}).`
      );
      setAdjTarget(null);
      setAdjAmount('');
      setAdjReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record adjustment.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/api/admin/salaries/${payTarget.id}/payments`, {
        method: 'POST',
        token: adminToken,
        body: {
          amount: Number(payAmount) || 0,
          paymentDate: payDate,
          paymentMethod: payMethod,
          transactionReference: payRef,
          notes: payNotes,
        },
      });
      setMessage(`Salary payment of ₹${payAmount} recorded for ${payTarget.staffName}.`);
      setPayTarget(null);
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record salary payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">
            {mode === 'salaries' ? 'Delivery Staff Salary Management' : 'Monthly Employee Reports'}
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            {mode === 'salaries'
              ? 'Only verified Delivered parcels count toward per-parcel pay. Supports bonuses, reasoned deductions, and partial/full payouts.'
              : 'Search by Employee Name, Staff ID, Month/Year, or custom Date Range with printable & PDF export.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-52">
            <Search className="w-3.5 h-3.5 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Staff Name or ID (ZKS-...)"
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
          </div>
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="w-full min-[360px]:w-auto px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          >
            {MONTHS.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={2020}
            max={2100}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-full min-[360px]:w-20 px-2.5 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          />
          {mode === 'salaries' ? (
            <button
              type="button"
              onClick={handleRecalculate}
              className="w-full min-[420px]:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Recalculate</span>
            </button>
          ) : (
            <>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                title="Custom Start Date"
                className="w-full min-[400px]:w-auto px-2.5 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                title="Custom End Date"
                className="w-full min-[400px]:w-auto px-2.5 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              />
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full min-[400px]:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] rounded-lg cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            </>
          )}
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

      {/* SALARIES MODE */}
      {mode === 'salaries' && (
        <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
          {loading ? (
            <p className="text-xs text-[#6B6862]">Loading monthly salary ledger...</p>
          ) : salaries.length === 0 ? (
            <p className="text-xs text-[#6B6862]">No staff salary records found for this period.</p>
          ) : (
            <table className="w-full min-w-[860px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  <th className="py-2 pr-3">Staff</th>
                  <th className="py-2 pr-3">Pay Model</th>
                  <th className="py-2 pr-3">Delivered / Assigned</th>
                  <th className="py-2 pr-3">Return Pickups</th>
                  <th className="py-2 pr-3">Base / Pickup Pay</th>
                  <th className="py-2 pr-3">Bonuses / Ded.</th>
                  <th className="py-2 pr-3">Final Salary</th>
                  <th className="py-2 pr-3">Paid / Remaining</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                {salaries.map((sr) => (
                  <tr key={sr.id}>
                    <td className="py-3 pr-3">
                      <div className="font-semibold">{sr.staffName}</div>
                      <div className="text-[11px] font-mono-tabular text-[#8C1D2F] dark:text-[#E06D7E]">
                        {sr.staffCode} · {sr.jobRole}
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular">
                      {sr.paymentType === 'per_parcel'
                        ? `${formatINR(sr.rateAmount)}/parcel`
                        : `${formatINR(sr.rateAmount)}/mo`}
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular">
                      <div>
                        <strong>{sr.deliveredParcelsCount}</strong> delivered / {sr.assignedParcelsCount} assigned
                      </div>
                      <div className="text-[10px] text-[#6B6862]">
                        {sr.pendingParcelsCount} pending · {sr.failedParcelsCount} failed · {sr.returnedParcelsCount} ret.
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular">
                      <div>
                        <strong>{sr.returnPickupsCount}</strong> collected
                      </div>
                      <div className="text-[10px] text-[#15803D] dark:text-[#86EFAC]">
                        +{formatINR(sr.returnPickupEarnings)} incentive
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular">
                      <div>{formatINR(sr.baseEarnings)}</div>
                      {sr.returnPickupEarnings > 0 && (
                        <div className="text-[10px] text-[#6B6862]">
                          +{formatINR(sr.returnPickupEarnings)} pickup
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular">
                      <span className="text-[#16A34A]">+{formatINR(sr.totalBonuses)}</span>
                      <span className="mx-1 text-[#6B6862]">/</span>
                      <span className="text-[#DC2626]">-{formatINR(sr.totalDeductions)}</span>
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular font-semibold">{formatINR(sr.finalSalary)}</td>
                    <td className="py-3 pr-3 font-mono-tabular">
                      <div className="text-[#16A34A]">Paid: {formatINR(sr.totalPaid)}</div>
                      <div className="text-[11px] text-[#DC2626]">Due: {formatINR(sr.remainingSalary)}</div>
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                          sr.paymentStatus === 'Paid'
                            ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                            : sr.paymentStatus === 'Partially Paid'
                              ? 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]'
                              : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03] dark:text-[#FDE68A]'
                        }`}
                      >
                        {sr.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setAdjTarget(sr);
                          setAdjType('bonus');
                          setAdjAmount('');
                          setAdjReason('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Bonus / Ded.</span>
                      </button>
                      {sr.remainingSalary > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(sr);
                            setPayAmount(String(sr.remainingSalary));
                            setPayMethod('UPI');
                            setPayRef('');
                            setPayNotes('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#8C1D2F] text-white rounded cursor-pointer"
                        >
                          <CreditCard className="w-3 h-3" />
                          <span>Pay</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* MONTHLY REPORTS MODE */}
      {mode === 'reports' && (
        <div className="space-y-6">
          {loading ? (
            <p className="text-xs text-[#6B6862]">Generating monthly employee reports...</p>
          ) : reports.length === 0 ? (
            <p className="text-xs text-[#6B6862]">No matching employees found for this period.</p>
          ) : (
            reports.map((rep) => (
              <div
                key={rep.staff.id}
                className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono-tabular font-semibold px-2 py-0.5 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-[#8C1D2F] dark:text-[#E06D7E]">
                        {rep.staff.staffCode}
                      </span>
                      <h3 className="font-display text-xl font-semibold">{rep.staff.fullName}</h3>
                      <span className="text-xs text-[#6B6862] capitalize">({rep.staff.jobRole.replace('_', ' ')})</span>
                    </div>
                    <p className="text-[11px] text-[#6B6862] mt-1">
                      Period: {rep.startDate} to {rep.endDate} · Payment:{' '}
                      {rep.paymentType === 'per_parcel'
                        ? `${formatINR(rep.paymentPerParcel)} / delivered parcel`
                        : `${formatINR(rep.fixedMonthlyRate)} fixed monthly`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadMonthlyReportPdf(rep)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono-tabular">
                  <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10]">
                    <span className="block text-[10px] text-[#6B6862]">Parcels Assigned</span>
                    <strong className="text-sm">{rep.totalParcelsAssigned}</strong>
                  </div>
                  <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10]">
                    <span className="block text-[10px] text-[#6B6862]">Delivered Parcels</span>
                    <strong className="text-sm text-[#16A34A]">{rep.deliveredParcels}</strong>
                  </div>
                  <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10]">
                    <span className="block text-[10px] text-[#6B6862]">Pending Parcels</span>
                    <strong className="text-sm">{rep.pendingParcels}</strong>
                  </div>
                  <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10]">
                    <span className="block text-[10px] text-[#6B6862]">Failed Deliveries</span>
                    <strong className="text-sm text-[#DC2626]">{rep.failedDeliveries}</strong>
                  </div>
                  <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10]">
                    <span className="block text-[10px] text-[#6B6862]">Returned Parcels</span>
                    <strong className="text-sm text-[#D97706]">{rep.returnedParcels}</strong>
                  </div>
                  <div className="p-3 rounded-lg bg-[#8C1D2F]/8 dark:bg-[#8C1D2F]/20">
                    <span className="block text-[10px] text-[#8C1D2F] dark:text-[#E06D7E]">Return Pickups</span>
                    <strong className="text-sm">{rep.returnPickupsCount}</strong>
                  </div>
                </div>

                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs font-mono-tabular border-t border-[#E8E4DC] dark:border-[#27272C] pt-4">
                  <div>
                    <span className="block text-[10px] text-[#6B6862]">Delivery Earnings</span>
                    <strong>{formatINR(rep.baseEarnings)}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#6B6862]">Pickup Incentives</span>
                    <strong className="text-[#15803D]">+{formatINR(rep.returnPickupEarnings)}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#6B6862]">Bonuses</span>
                    <strong className="text-[#16A34A]">+{formatINR(rep.totalBonuses)}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#6B6862]">Deductions</span>
                    <strong className="text-[#DC2626]">-{formatINR(rep.totalDeductions)}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#6B6862]">Previously Paid</span>
                    <strong>{formatINR(rep.previouslyPaidAmount)}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#6B6862]">Remaining Salary</span>
                    <strong className="text-[#DC2626]">{formatINR(rep.remainingSalary)}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#6B6862]">Final Payable ({rep.paymentStatus})</span>
                    <strong className="text-[#8C1D2F] dark:text-[#E06D7E]">{formatINR(rep.finalPayableAmount)}</strong>
                  </div>
                </div>

                {(rep.deductionDetails.length > 0 || rep.bonusDetails.length > 0 || rep.payments.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    {(rep.bonusDetails.length > 0 || rep.deductionDetails.length > 0) && (
                      <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-1.5">
                        <p className="font-semibold text-[11px]">Bonuses & Deductions (with Reasons)</p>
                        {rep.bonusDetails.map((b) => (
                          <div key={b.id} className="flex justify-between text-[#16A34A]">
                            <span>Bonus: {b.reason}</span>
                            <span className="font-mono-tabular">+{formatINR(b.amount)}</span>
                          </div>
                        ))}
                        {rep.deductionDetails.map((d) => (
                          <div key={d.id} className="flex justify-between text-[#DC2626]">
                            <span>Deduction: {d.reason}</span>
                            <span className="font-mono-tabular">-{formatINR(d.amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {rep.payments.length > 0 && (
                      <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-1.5">
                        <p className="font-semibold text-[11px]">Salary Payment History</p>
                        {rep.payments.map((p) => (
                          <div key={p.id} className="flex justify-between">
                            <span>
                              {p.paymentDate} · {p.paymentMethod}
                              {p.transactionReference ? ` (${p.transactionReference})` : ''}
                            </span>
                            <span className="font-mono-tabular font-semibold">{formatINR(p.amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {rep.parcels.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                          <th className="py-1.5 pr-3">Parcel ID</th>
                          <th className="py-1.5 pr-3">Order</th>
                          <th className="py-1.5 pr-3">Customer</th>
                          <th className="py-1.5 pr-3">Products</th>
                          <th className="py-1.5 pr-3">Amount</th>
                          <th className="py-1.5 pr-3">Delivered</th>
                          <th className="py-1.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8E4DC]/50 dark:divide-[#27272C]/50">
                        {rep.parcels.map((p) => (
                          <tr key={p.parcelId}>
                            <td className="py-1.5 pr-3 font-mono-tabular font-semibold">{p.parcelCode}</td>
                            <td className="py-1.5 pr-3 font-mono-tabular">{p.orderNumber}</td>
                            <td className="py-1.5 pr-3">{p.customerName}</td>
                            <td className="py-1.5 pr-3 truncate max-w-[200px]">{p.productNames}</td>
                            <td className="py-1.5 pr-3 font-mono-tabular">{formatINR(p.orderAmount)}</td>
                            <td className="py-1.5 pr-3 text-[#6B6862]">{p.deliveredAt ? formatDate(p.deliveredAt) : '—'}</td>
                            <td className="py-1.5 font-medium">{p.parcelStatus}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {rep.returnPickups && rep.returnPickups.length > 0 && (
                  <div className="overflow-x-auto border-t border-[#E8E4DC] dark:border-[#27272C] pt-3">
                    <div className="text-[11px] font-semibold mb-2 text-[#8C1D2F] dark:text-[#E06D7E]">
                      Confirmed Return Pickups (Separate Incentive Tracking)
                    </div>
                    <table className="w-full min-w-[540px] text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                          <th className="py-1.5 pr-3">Return ID</th>
                          <th className="py-1.5 pr-3">Customer</th>
                          <th className="py-1.5 pr-3">Collected Date &amp; Time</th>
                          <th className="py-1.5 pr-3">Confirmed At</th>
                          <th className="py-1.5">Pickup Incentive</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8E4DC]/50 dark:divide-[#27272C]/50">
                        {rep.returnPickups.map((rp) => (
                          <tr key={rp.id}>
                            <td className="py-1.5 pr-3 font-mono-tabular font-semibold">{rp.returnNumber}</td>
                            <td className="py-1.5 pr-3">{rp.customerName}</td>
                            <td className="py-1.5 pr-3 font-mono-tabular">
                              {rp.collectedDate} {rp.collectedTime}
                            </td>
                            <td className="py-1.5 pr-3 text-[#6B6862]">
                              {rp.pickupConfirmedAt ? formatDate(rp.pickupConfirmedAt) : '—'}
                            </td>
                            <td className="py-1.5 font-mono-tabular font-semibold text-[#15803D]">
                              +{formatINR(rp.pickupIncentiveAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Bonus / Deduction Modal */}
      {adjTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 overflow-y-auto flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveAdjustment}
            className="my-auto w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">
                Add Bonus or Deduction · {adjTarget.staffName}
              </h3>
              <button
                type="button"
                onClick={() => setAdjTarget(null)}
                className="p-1 rounded border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Adjustment Type</label>
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value as 'bonus' | 'deduction')}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  <option value="bonus">Bonus (+)</option>
                  <option value="deduction">Deduction (-)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Amount (₹)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(e.target.value)}
                  className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">
                  Reason {adjType === 'deduction' ? '(Mandatory)' : '(Optional)'}
                </label>
                <input
                  type="text"
                  required={adjType === 'deduction'}
                  minLength={adjType === 'deduction' ? 3 : 0}
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder={adjType === 'deduction' ? 'e.g. Damaged parcel penalty or advance recovery' : 'e.g. Festival delivery bonus'}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 text-xs font-medium bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Recording...' : `Save ${adjType === 'bonus' ? 'Bonus' : 'Deduction'}`}
            </button>
          </form>
        </div>
      )}

      {/* Record Salary Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 overflow-y-auto flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleRecordPayment}
            className="my-auto w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-semibold">Record Salary Payment</h3>
                <p className="text-xs text-[#6B6862]">
                  {payTarget.staffName} ({payTarget.staffCode}) · Remaining: {formatINR(payTarget.remainingSalary)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1 rounded border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Payment Amount (₹, supports partial pay)</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={payTarget.remainingSalary}
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Payment Method</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as SalaryPaymentMethod)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Payment Date</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Transaction Reference / UTR</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="UPI Ref / NEFT / Cash voucher"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional remarks"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 text-xs font-medium bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Recording...' : 'Confirm Salary Payment'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
