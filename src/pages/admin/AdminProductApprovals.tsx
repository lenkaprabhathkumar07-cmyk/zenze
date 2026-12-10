import React, { useState } from 'react';
import { Check, CheckCircle2, Edit3, XCircle } from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/format';
import type { Product } from '../../shared/types';

export function AdminProductApprovals({
  adminToken,
  products,
  onEditProduct,
  onDataUpdated,
}: {
  adminToken: string;
  products: Product[];
  onEditProduct: (p: Product) => void;
  onDataUpdated: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<'pending_approval' | 'rejected' | 'all'>('pending_approval');
  const [notesById, setNotesById] = useState<Record<number, string>>({});
  const [tasksEnabledById, setTasksEnabledById] = useState<Record<number, boolean>>({});
  const [specialPriceById, setSpecialPriceById] = useState<Record<number, string>>({});
  const [processingId, setProcessingId] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const getTasksEnabled = (p: Product) => tasksEnabledById[p.id] ?? Boolean(p.tasksEnabled);
  const getSpecialPrice = (p: Product) =>
    specialPriceById[p.id] ??
    (p.taskCompletionPrice != null
      ? String(p.taskCompletionPrice)
      : p.adminPricing?.taskCompletionPrice != null
        ? String(p.adminPricing.taskCompletionPrice)
        : '');

  const visibleProducts = products.filter((p) => {
    const st = p.approvalStatus || 'approved';
    if (filter === 'pending_approval') return st === 'pending_approval' || st === 'draft';
    if (filter === 'rejected') return st === 'rejected';
    return true;
  });

  const pendingCount = products.filter(
    (p) => p.approvalStatus === 'pending_approval' || p.approvalStatus === 'draft'
  ).length;

  const handleDecision = async (
    product: Product,
    decision: 'approve' | 'reject',
    publish: boolean
  ) => {
    setError(null);
    setMessage(null);
    const tasksEnabled = getTasksEnabled(product);
    const specialRaw = getSpecialPrice(product).trim();
    const specialNum = specialRaw === '' ? null : Number(specialRaw);
    const normalPrice = Number(product.priceBreakdown.unitTotal || product.adminPricing?.sellingPrice || 0);

    if (decision === 'approve' && tasksEnabled) {
      if (specialNum === null || !Number.isFinite(specialNum) || specialNum <= 0) {
        setError(`Enter a valid Special Challenge Price (> ₹0) for "${product.name}" or disable Tasks & Games.`);
        return;
      }
      if (normalPrice > 0 && specialNum >= normalPrice) {
        setError(`Special Challenge Price for "${product.name}" must be lower than ${formatINR(normalPrice)}.`);
        return;
      }
    }

    setProcessingId(product.id);
    try {
      const notes = (notesById[product.id] || '').trim();
      await apiRequest(`/api/admin/products/${product.id}/approval`, {
        method: 'POST',
        token: adminToken,
        body: {
          decision,
          publish,
          notes,
          tasksEnabled,
          taskCompletionPrice: tasksEnabled ? specialNum : null,
        },
      });
      setMessage(
        decision === 'approve'
          ? `Approved "${product.name}"${publish ? ' and published to live storefront.' : ' (kept hidden draft).'}`
          : `Returned "${product.name}" to Product Manager with feedback.`
      );
      await onDataUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval action failed.');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">
            Product Approval Queue ({pendingCount} Pending)
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Review dresses submitted by Product Managers, verify costing and customer pricing, and approve for live customer publishing or reject with notes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(
            [
              ['pending_approval', 'Pending Approval'],
              ['rejected', 'Rejected / Returned'],
              ['all', 'All Catalog'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-2 rounded-lg border cursor-pointer ${
                filter === key
                  ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413]'
                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
              }`}
            >
              {label}
            </button>
          ))}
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

      {visibleProducts.length === 0 ? (
        <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-center text-xs text-[#6B6862]">
          No dresses waiting in this approval queue.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleProducts.map((p) => {
            const img = p.variants[0]?.images[0] || p.primaryImages[0];
            const status = p.approvalStatus || 'approved';
            const totalStock = p.variants.reduce(
              (sum, v) => sum + v.inventory.reduce((s, inv) => s + Number(inv.stockQty || 0), 0),
              0
            );
            return (
              <article
                key={p.id}
                className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex flex-col min-[420px]:flex-row items-start gap-4 min-w-0 flex-1">
                    <div className="w-20 h-24 rounded-lg overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0">
                      <SmartImage src={img} alt={p.name} className="w-full h-full object-cover" />
                    </div>
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-tabular font-semibold text-[#8C1D2F]">
                          {p.productCode || `PRD-${p.id}`}
                        </span>
                        <span className="text-[#6B6862]">· {p.categoryName}</span>
                        <span className="text-[#6B6862]">
                          · {p.productType === 'custom_stitching' ? 'Custom Stitching' : 'Ready-to-Ship'}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-semibold">{p.name}</h3>
                      <p className="text-xs text-[#6B6862] max-w-2xl line-clamp-2">{p.description}</p>
                      <div className="text-[11px] text-[#6B6862] flex flex-wrap gap-x-3 gap-y-1 pt-1">
                        <span>Material: {p.dressMaterial || p.fabricName || '—'}</span>
                        <span>Quality: {p.fabricQuality || '—'}</span>
                        <span>Supplier: {p.supplierName || '—'}</span>
                        <span>Stock: {totalStock} pcs</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-left sm:text-right text-xs space-y-1">
                    <span
                      className={`inline-block px-2.5 py-1 rounded font-medium ${
                        status === 'approved'
                          ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                          : status === 'rejected'
                            ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                            : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03] dark:text-[#FCD34D]'
                      }`}
                    >
                      {status.replace(/_/g, ' ').toUpperCase()}
                    </span>
                    <div className="text-[11px] text-[#6B6862]">
                      {p.submittedAt ? `Submitted ${formatDate(p.submittedAt)}` : `Created ${formatDate(p.createdAt)}`}
                    </div>
                  </div>
                </div>

                {/* Financial / Costing Snapshot */}
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-5 gap-3 p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC]/80 dark:border-[#27272C] text-xs">
                  <div>
                    <div className="text-[10px] text-[#6B6862]">Purchase + Stitching</div>
                    <div className="font-mono-tabular font-semibold">
                      {formatINR(p.adminPricing?.totalProductCost || 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#6B6862]">Additional Expenses</div>
                    <div className="font-mono-tabular font-semibold">
                      {formatINR(p.adminPricing?.totalAdditionalExpenses || 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#6B6862]">Company Profit</div>
                    <div className="font-mono-tabular font-semibold text-[#16A34A]">
                      {formatINR(p.adminPricing?.companyProfit || 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#6B6862]">Customer Final Price</div>
                    <div className="font-mono-tabular font-semibold">
                      {formatINR(p.priceBreakdown.unitTotal || p.adminPricing?.sellingPrice || 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#6B6862]">Est. Return Refund</div>
                    <div className="font-mono-tabular font-semibold">
                      {formatINR(p.adminPricing?.estimatedFinalRefund || 0)}
                    </div>
                  </div>
                </div>

                {p.approvalNotes && (
                  <p className="text-xs text-[#6B6862]">
                    Previous Review Note: <strong>{p.approvalNotes}</strong>
                  </p>
                )}

                {/* Admin-Controlled Tasks & Games Gate */}
                <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      Apply Tasks &amp; Games?
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setTasksEnabledById((prev) => ({ ...prev, [p.id]: false }))}
                        className={`px-2.5 py-1 rounded border cursor-pointer ${
                          !getTasksEnabled(p)
                            ? 'border-[#141413] bg-white dark:border-[#F5F3EE] dark:bg-[#16161A] font-semibold'
                            : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                        }`}
                      >
                        NO – Disable Tasks &amp; Games
                      </button>
                      <button
                        type="button"
                        onClick={() => setTasksEnabledById((prev) => ({ ...prev, [p.id]: true }))}
                        className={`px-2.5 py-1 rounded border cursor-pointer ${
                          getTasksEnabled(p)
                            ? 'border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold'
                            : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                        }`}
                      >
                        YES – Enable Tasks &amp; Games
                      </button>
                    </div>
                  </div>
                  {getTasksEnabled(p) && (
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
                        Special Challenge Price (₹) *:
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={getSpecialPrice(p)}
                        onChange={(e) =>
                          setSpecialPriceById((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        placeholder="Must be below normal price"
                        className="w-44 px-2.5 py-1.5 rounded border border-[#8C1D2F] bg-white dark:bg-[#16161A] font-mono-tabular"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    value={notesById[p.id] ?? ''}
                    onChange={(e) => setNotesById((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    placeholder="Approval note or mandatory rejection feedback..."
                    className="w-full sm:flex-1 sm:min-w-[220px] px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                  <button
                    type="button"
                    onClick={() => onEditProduct(p)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Inspect / Edit</span>
                  </button>
                  <button
                    type="button"
                    disabled={processingId === p.id}
                    onClick={() => handleDecision(p, 'reject', false)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-[#DC2626] text-[#DC2626] rounded-lg cursor-pointer hover:bg-[#FEE2E2]/40 disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    disabled={processingId === p.id}
                    onClick={() => handleDecision(p, 'approve', true)}
                    className="inline-flex items-center gap-1 px-4 py-2 text-xs font-medium bg-[#16A34A] text-white rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{processingId === p.id ? 'Processing...' : 'Approve & Publish Live'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
