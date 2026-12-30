import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Edit3,
  PackagePlus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest } from '../../lib/api';
import {
  fetchAdminInventoryFromSupabase,
  restockInventoryItemInSupabase,
  updateInventoryItemInSupabase,
} from '../../lib/supabaseAdmin';

interface InventoryItem {
  inventoryId: number;
  productId: number;
  productCode: string;
  productName: string;
  slug: string;
  isPublished: boolean;
  variantId: number;
  colorName: string;
  colorHex: string;
  imageUrl: string;
  sizeCode: string;
  stockQty: number;
  isEnabled?: boolean;
  sku: string;
  status: 'out_of_stock' | 'low_stock' | 'in_stock';
  updatedAt: string;
}

interface InventoryLog {
  id: number;
  productId: number;
  productName: string;
  colorName: string;
  variantId: number;
  sizeCode: string;
  orderId: number | null;
  orderNumber: string;
  eventType: string;
  deltaQty: number;
  previousQty: number;
  newQty: number;
  note: string;
  actorEmail: string;
  createdAt: string;
}

interface InventoryOverviewResponse {
  lowStockThreshold: number;
  summary: {
    totalSkus: number;
    totalUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalReserved: number;
    totalRestored: number;
    totalRestocked: number;
  };
  items: InventoryItem[];
  recentLogs: InventoryLog[];
}

function eventLabel(eventType: string): { label: string; tone: string } {
  switch (eventType) {
    case 'order_reserved':
      return {
        label: 'Order Reserved',
        tone: 'text-[#8C1D2F] dark:text-[#E06D7E] bg-[#FEE2E2]/60 dark:bg-[#3A171C]',
      };
    case 'order_cancelled_restore':
      return {
        label: 'Cancel Restore',
        tone: 'text-[#166534] dark:text-[#86EFAC] bg-[#DCFCE7]/70 dark:bg-[#123320]',
      };
    case 'order_reinstated_reserve':
      return {
        label: 'Reopened Reserve',
        tone: 'text-[#92400E] dark:text-[#FCD34D] bg-[#FEF3C7]/70 dark:bg-[#3A2B12]',
      };
    case 'restock_added':
      return {
        label: 'New Stock Arrival',
        tone: 'text-[#1D4ED8] dark:text-[#93C5FD] bg-[#DBEAFE]/70 dark:bg-[#14233C]',
      };
    case 'initial':
      return {
        label: 'Initial Upload',
        tone: 'text-[#57544F] dark:text-[#D5D1C8] bg-[#EFECE6] dark:bg-[#232329]',
      };
    case 'exchange_deducted':
      return {
        label: 'Exchange Reserved',
        tone: 'text-[#92400E] dark:text-[#FCD34D] bg-[#FEF3C7]/70 dark:bg-[#3A2B12]',
      };
    case 'admin_set':
      return {
        label: 'Admin Set Stock',
        tone: 'text-[#6D28D9] dark:text-[#C4B5FD] bg-[#EDE9FE]/70 dark:bg-[#23193D]',
      };
    default:
      return {
        label: 'Updated',
        tone: 'text-[#57544F] dark:text-[#D5D1C8] bg-[#EFECE6] dark:bg-[#232329]',
      };
  }
}

export function AdminInventoryPanel({
  token,
  onInventoryChanged,
}: {
  token: string | null;
  onInventoryChanged?: () => void;
}) {
  const [data, setData] = useState<InventoryOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'alerts' | 'low_stock' | 'out_of_stock'>('all');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'stock' | 'activity'>('stock');

  const [restockTarget, setRestockTarget] = useState<InventoryItem | null>(null);
  const [restockQty, setRestockQty] = useState('5');
  const [restockNote, setRestockNote] = useState('');
  const [restockBusy, setRestockBusy] = useState(false);

  const [editTarget, setEditTarget] = useState<InventoryItem | null>(null);
  const [editQty, setEditQty] = useState('0');
  const [editEnabled, setEditEnabled] = useState(true);
  const [editNote, setEditNote] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadInventory = useCallback(async () => {
    if (!token && !isSupabaseConfigured()) return;
    setLoading(true);
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        const res = await fetchAdminInventoryFromSupabase({
          status: statusFilter,
          search: search.trim(),
        });
        setData(res);
        return;
      }
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiRequest<InventoryOverviewResponse>(
        `/api/admin/inventory${qs.toString() ? `?${qs.toString()}` : ''}`,
        { token }
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory.');
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, search]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const handleSubmitRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !restockTarget) return;
    const qty = Math.floor(Number(restockQty));
    if (!Number.isFinite(qty) || qty < 1 || qty > 10000) {
      setNotice({ type: 'err', text: 'Enter a whole number between 1 and 10,000.' });
      return;
    }
    setRestockBusy(true);
    setNotice(null);
    try {
      const result = isSupabaseConfigured()
        ? await restockInventoryItemInSupabase({
            variantId: restockTarget.variantId,
            sizeCode: restockTarget.sizeCode,
            addQty: qty,
          })
        : (
            await apiRequest<{
              restocked: boolean;
              result: {
                productName: string;
                colorName: string;
                sizeCode: string;
                previousQty: number;
                addedQty: number;
                newQty: number;
              };
            }>('/api/admin/inventory/restock', {
              method: 'POST',
              token,
              body: {
                variantId: restockTarget.variantId,
                sizeCode: restockTarget.sizeCode,
                addQty: qty,
                note: restockNote.trim(),
              },
            })
          ).result;
      setNotice({
        type: 'ok',
        text: `Added +${result.addedQty} to ${result.productName} (${result.colorName}, Size ${result.sizeCode}): ${result.previousQty} → ${result.newQty}.`,
      });
      setRestockTarget(null);
      setRestockQty('5');
      setRestockNote('');
      await loadInventory();
      onInventoryChanged?.();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to add new stock.',
      });
    } finally {
      setRestockBusy(false);
    }
  };

  const handleSubmitEditSize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editTarget) return;
    const raw = editQty.trim();
    const qty = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty < 0 || qty > 100000) {
      setNotice({ type: 'err', text: 'Stock quantity must be a whole number (0 or greater).' });
      return;
    }
    setEditBusy(true);
    setNotice(null);
    try {
      const result = isSupabaseConfigured()
        ? await updateInventoryItemInSupabase({
            variantId: editTarget.variantId,
            sizeCode: editTarget.sizeCode,
            stockQty: qty,
            isEnabled: editEnabled,
          })
        : (
            await apiRequest<{
              updated: boolean;
              result: {
                productName: string;
                colorName: string;
                sizeCode: string;
                previousQty: number;
                newQty: number;
                isEnabled: boolean;
              };
            }>('/api/admin/inventory/size', {
              method: 'PUT',
              token,
              body: {
                variantId: editTarget.variantId,
                sizeCode: editTarget.sizeCode,
                stockQty: qty,
                isEnabled: editEnabled,
                note: editNote.trim(),
              },
            })
          ).result;
      setNotice({
        type: 'ok',
        text: `Updated ${result.productName} (${result.colorName}, Size ${result.sizeCode}): ${result.previousQty} → ${result.newQty} · ${result.isEnabled ? 'Enabled' : 'Hidden'}.`,
      });
      setEditTarget(null);
      setEditNote('');
      await loadInventory();
      onInventoryChanged?.();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update size stock.',
      });
    } finally {
      setEditBusy(false);
    }
  };

  const summary = data?.summary;
  const threshold = data?.lowStockThreshold ?? 3;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Automatic Stock &amp; Inventory
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-1">
            Orders automatically deduct stock and pre-dispatch cancellations restore it. Use &ldquo;Add Stock&rdquo; only when fresh inventory arrives.
          </p>
        </div>
        <button
          type="button"
          onClick={loadInventory}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] hover:border-[#C6A769] transition-colors cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Live Stock</span>
        </button>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 text-xs font-medium border flex items-center justify-between gap-3 ${
            notice.type === 'ok'
              ? 'bg-[#F0FDF4] dark:bg-[#10261A] border-[#16A34A]/40 text-[#166534] dark:text-[#86EFAC]'
              : 'bg-[#FEF2F2] dark:bg-[#2E1418] border-[#DC2626]/40 text-[#991B1B] dark:text-[#FCA5A5]'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.12em] text-[#6B6862]">
            <span>Available Units</span>
            <Boxes className="w-4 h-4 text-[#C6A769]" />
          </div>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            {summary?.totalUnits ?? 0}
          </div>
          <div className="text-[11px] text-[#6B6862] mt-1">
            Across {summary?.totalSkus ?? 0} sizes
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setViewMode('stock');
            setStatusFilter('low_stock');
          }}
          className="text-left p-4 border border-[#F59E0B]/40 bg-[#FFFBEB] dark:bg-[#261E0E] hover:border-[#D97706] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.12em] text-[#92400E] dark:text-[#FCD34D]">
            <span>Low Stock Alerts</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-[#92400E] dark:text-[#FDE68A]">
            {summary?.lowStockCount ?? 0}
          </div>
          <div className="text-[11px] text-[#B45309] dark:text-[#FCD34D]/80 mt-1">
            {threshold} or fewer left
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewMode('stock');
            setStatusFilter('out_of_stock');
          }}
          className="text-left p-4 border border-[#DC2626]/40 bg-[#FEF2F2] dark:bg-[#2B1417] hover:border-[#DC2626] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.12em] text-[#991B1B] dark:text-[#FCA5A5]">
            <span>Out of Stock</span>
            <X className="w-4 h-4" />
          </div>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-[#991B1B] dark:text-[#FECACA]">
            {summary?.outOfStockCount ?? 0}
          </div>
          <div className="text-[11px] text-[#B91C1C] dark:text-[#FCA5A5]/80 mt-1">
            Auto-disabled for orders
          </div>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('activity')}
          className="text-left p-4 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] hover:border-[#C6A769] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.12em] text-[#6B6862]">
            <span>Auto Movements</span>
            <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
          </div>
          <div className="mt-2 font-mono-tabular text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            {summary?.totalReserved ?? 0}
          </div>
          <div className="text-[11px] text-[#6B6862] mt-1">
            Sold · {summary?.totalRestored ?? 0} restored
          </div>
        </button>
      </div>

      {/* Mode Switch + Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('stock')}
            className={`px-3.5 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
              viewMode === 'stock'
                ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413]'
                : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C]'
            }`}
          >
            Current Stock
          </button>
          <button
            type="button"
            onClick={() => setViewMode('activity')}
            className={`px-3.5 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
              viewMode === 'activity'
                ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413]'
                : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C]'
            }`}
          >
            Automatic Activity Log
          </button>
        </div>

        {viewMode === 'stock' && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'alerts', label: 'Alerts' },
                  { id: 'low_stock', label: 'Low Stock' },
                  { id: 'out_of_stock', label: 'Out of Stock' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-[#C6A769] text-[#0B0B0D] border-[#C6A769]'
                      : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8E8980] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product, size, SKU..."
                className="w-full sm:w-56 pl-8 pr-3 py-1.5 text-xs border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
              />
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 border border-[#DC2626]/40 bg-[#FEF2F2] text-[#991B1B] text-xs">
          {error}
        </div>
      )}

      {/* Current Stock Table */}
      {viewMode === 'stock' ? (
        <div className="border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[640px]">
            <thead className="bg-[#FAF9F7] dark:bg-[#111114] border-b border-[#E8E4DC] dark:border-[#27272C] text-[10px] uppercase tracking-[0.14em] text-[#6B6862]">
              <tr>
                <th className="px-4 py-3 font-semibold">Product</th>
                <th className="px-4 py-3 font-semibold">Colour</th>
                <th className="px-4 py-3 font-semibold">Size</th>
                <th className="px-4 py-3 font-semibold text-right">Live Stock</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Fresh Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
              {!loading && (data?.items || []).length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#6B6862]">
                    No matching stock records found.
                  </td>
                </tr>
              )}
              {(data?.items || []).map((item) => (
                <tr
                  key={`${item.variantId}-${item.sizeCode}`}
                  className="hover:bg-[#FAF9F7]/70 dark:hover:bg-[#1C1C22]/60"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-11 bg-[#EFECE6] dark:bg-[#232329] shrink-0 overflow-hidden">
                        {item.imageUrl ? (
                          <SmartImage src={item.imageUrl} alt={item.productName} className="w-full h-full object-cover" />
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] truncate max-w-[220px]">
                          {item.productName}
                        </div>
                        <div className="text-[10px] font-mono-tabular text-[#6B6862]">
                          {item.sku || item.productCode}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: item.colorHex }}
                      />
                      <span>{item.colorName}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3 font-semibold font-mono-tabular">{item.sizeCode}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-sm font-bold">
                    {item.stockQty}
                  </td>
                  <td className="px-4 py-3">
                    {item.isEnabled === false ? (
                      <span className="inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-[#E8E4DC] text-[#6B6862] dark:bg-[#27272C] dark:text-[#A39F97]">
                        Hidden
                      </span>
                    ) : item.status === 'out_of_stock' ? (
                      <span className="inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]">
                        Not Available
                      </span>
                    ) : item.status === 'low_stock' ? (
                      <span className="inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-[#FEF3C7] text-[#92400E] dark:bg-[#45310F] dark:text-[#FCD34D]">
                        Low Stock
                      </span>
                    ) : (
                      <span className="inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#86EFAC]">
                        In Stock
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditTarget(item);
                          setEditQty(String(item.stockQty));
                          setEditEnabled(item.isEnabled !== false);
                          setEditNote('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E8E4DC] dark:border-[#27272C] hover:border-[#C6A769] text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRestockTarget(item);
                          setRestockQty('5');
                          setRestockNote('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B0B0D] text-white border border-[#C6A769]/60 hover:bg-[#C6A769] hover:text-[#0B0B0D] text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                        <span>Add Stock</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        /* Automatic Activity Feed */
        <div className="border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
          {(data?.recentLogs || []).length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B6862]">
              No stock movement events recorded yet. Orders, cancellations, and restocks will appear here automatically.
            </div>
          ) : (
            (data?.recentLogs || []).map((log) => {
              const meta = eventLabel(log.eventType);
              const isPos = log.deltaQty >= 0;
              return (
                <div key={log.id} className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${meta.tone}`}>
                        {meta.label}
                      </span>
                      <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        {log.productName}
                      </span>
                      <span className="text-[#6B6862]">
                        {log.colorName} · Size {log.sizeCode}
                      </span>
                      {log.orderNumber && (
                        <span className="font-mono-tabular text-[11px] text-[#8C1D2F] dark:text-[#E06D7E]">
                          {log.orderNumber}
                        </span>
                      )}
                    </div>
                    {log.note && (
                      <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] truncate">
                        {log.note}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0 font-mono-tabular">
                    <span
                      className={`inline-flex items-center gap-0.5 font-bold ${
                        isPos ? 'text-[#166534] dark:text-[#86EFAC]' : 'text-[#8C1D2F] dark:text-[#E06D7E]'
                      }`}
                    >
                      {isPos ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                      {isPos ? `+${log.deltaQty}` : log.deltaQty}
                    </span>
                    <span className="text-[11px] text-[#6B6862]">
                      {log.previousQty} → <strong className="text-[#141413] dark:text-[#F5F3EE]">{log.newQty}</strong>
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Additive Restock Modal */}
      {restockTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add New Stock Arrival"
        >
          <div className="w-full max-w-md border border-[#C6A769]/50 bg-white dark:bg-[#16161A] p-5 sm:p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Add New Stock Arrival
                </h3>
                <p className="text-[#6B6862] mt-0.5">
                  {restockTarget.productName} · {restockTarget.colorName} · Size {restockTarget.sizeCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                aria-label="Close restock dialog"
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-[#FAF9F7] dark:bg-[#111114] border border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between">
              <span className="text-[#6B6862]">Current Available Stock</span>
              <strong className="font-mono-tabular text-sm">{restockTarget.stockQty} units</strong>
            </div>

            <form onSubmit={handleSubmitRestock} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">New Quantity Arrived (adds to current stock)</label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  step={1}
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10] font-mono-tabular text-sm"
                />
                <p className="text-[11px] text-[#6B6862] mt-1">
                  Updated stock will be{' '}
                  <strong className="font-mono-tabular">
                    {restockTarget.stockQty + Math.max(0, Math.floor(Number(restockQty) || 0))}
                  </strong>{' '}
                  units.
                </p>
              </div>

              <div>
                <label className="block font-semibold mb-1">Note (optional)</label>
                <input
                  type="text"
                  maxLength={200}
                  value={restockNote}
                  onChange={(e) => setRestockNote(e.target.value)}
                  placeholder="e.g. Supplier batch #42 received"
                  className="w-full px-3 py-2 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRestockTarget(null)}
                  className="px-4 py-2 border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={restockBusy}
                  className="px-4 py-2 bg-[#0B0B0D] text-white border border-[#C6A769]/60 hover:bg-[#C6A769] hover:text-[#0B0B0D] font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {restockBusy ? 'Adding...' : 'Add New Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Exact Set Size Stock & Enable/Disable Modal */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Size Stock"
        >
          <div className="w-full max-w-md border border-[#C6A769]/50 bg-white dark:bg-[#16161A] p-5 sm:p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Edit Size Stock &amp; Visibility
                </h3>
                <p className="text-[#6B6862] mt-0.5">
                  {editTarget.productName} · {editTarget.colorName} · Size {editTarget.sizeCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                aria-label="Close edit size dialog"
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitEditSize} className="space-y-3">
              <label className="flex items-center justify-between gap-3 p-3 bg-[#FAF9F7] dark:bg-[#111114] border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer">
                <div>
                  <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    Show Size {editTarget.sizeCode} to Customers
                  </div>
                  <div className="text-[11px] text-[#6B6862]">
                    {editEnabled
                      ? 'Visible on product page (shows "Not Available" if stock is 0).'
                      : 'Hidden from customer product page.'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={editEnabled}
                  onChange={(e) => setEditEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#8C1D2F] cursor-pointer"
                />
              </label>

              <div>
                <label className="block font-semibold mb-1">Exact Stock Quantity (whole number, min 0)</label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  step={1}
                  required
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10] font-mono-tabular text-sm"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Note (optional)</label>
                <input
                  type="text"
                  maxLength={200}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="e.g. Stock recount"
                  className="w-full px-3 py-2 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editBusy}
                  className="px-4 py-2 bg-[#8C1D2F] text-white font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {editBusy ? 'Saving...' : 'Save Size Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
