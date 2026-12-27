import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Gift, Save, Search, X } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import type { CartUnlockSettings } from '../../shared/cartUnlock';
import type { Product } from '../../shared/types';
import { SmartImage } from '../../components/SmartImage';

interface Props {
  token: string | null;
}

interface ProductRewardDraft {
  tasksEnabled: boolean;
  under2m: string;
  between2And4m: string;
  between4And5m: string;
}

export function AdminGameRewardsPanel({ token }: Props) {
  const [settings, setSettings] = useState<CartUnlockSettings | null>(null);
  const [maxCapInput, setMaxCapInput] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [drafts, setDrafts] = useState<Record<number, ProductRewardDraft>>({});
  const [search, setSearch] = useState('');
  const [onlyEligible, setOnlyEligible] = useState(false);

  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingProductId, setSavingProductId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hydrateDrafts = (list: Product[]) => {
    const next: Record<number, ProductRewardDraft> = {};
    for (const p of list) {
      const bands = p.unlockDiscounts;
      const b45 = Math.max(bands?.between5And6m ?? 0, bands?.between6And7m ?? 0);
      next[p.id] = {
        tasksEnabled: Boolean(p.tasksEnabled),
        under2m: String(bands?.under2m ?? 0),
        between2And4m: String(bands?.between2And5m ?? 0),
        between4And5m: String(b45),
      };
    }
    setDrafts(next);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sRes, pRes] = await Promise.all([
        apiRequest<{ settings: CartUnlockSettings }>('/api/admin/cart-unlock/settings', {
          token: token || undefined,
        }),
        apiRequest<{ products: Product[] }>('/api/admin/products', {
          token: token || undefined,
        }),
      ]);
      setSettings(sRes.settings);
      setMaxCapInput(
        sRes.settings.maxRewardCap !== null && sRes.settings.maxRewardCap !== undefined
          ? String(sRes.settings.maxRewardCap)
          : ''
      );
      const list = pRes.products || [];
      setProducts(list);
      hydrateDrafts(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load game reward settings.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    setError(null);
    setFeedback(null);
    try {
      const parsedCap = maxCapInput.trim() === '' ? null : Number(maxCapInput);
      const res = await apiRequest<{ settings: CartUnlockSettings }>(
        '/api/admin/cart-unlock/settings',
        {
          method: 'PUT',
          token: token || undefined,
          body: {
            offerValidityHours: Number(settings.offerValidityHours),
            applyDiscountToDelivery: Boolean(settings.applyDiscountToDelivery),
            minGuaranteedRewardAfter7m: Number(settings.minGuaranteedRewardAfter7m),
            maxRewardCap: parsedCap,
            dinoCart3Plus700: Number(settings.dinoCart3Plus700 ?? 150),
            dinoCart3Plus1500: Number(settings.dinoCart3Plus1500 ?? 200),
            dinoCart3Plus2500: Number(settings.dinoCart3Plus2500 ?? 270),
          },
        }
      );
      setSettings(res.settings);
      setMaxCapInput(res.settings.maxRewardCap !== null ? String(res.settings.maxRewardCap) : '');
      setFeedback('Saved global game reward rules.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save global reward rules.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveProduct = async (product: Product) => {
    const d = drafts[product.id];
    if (!d) return;
    setSavingProductId(product.id);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ product: Product }>(
        `/api/admin/products/${product.id}/unlock-discounts`,
        {
          method: 'PUT',
          token: token || undefined,
          body: {
            tasksEnabled: d.tasksEnabled,
            under2m: Number(d.under2m || 0),
            between2And5m: Number(d.between2And4m || 0),
            between4And5m: Number(d.between4And5m || 0),
            between5And6m: Number(d.between4And5m || 0),
            between6And7m: Number(d.between4And5m || 0),
          },
        }
      );
      setProducts((prev) => prev.map((p) => (p.id === product.id ? res.product : p)));
      setFeedback(`Saved reward amounts for "${product.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product reward rules.');
    } finally {
      setSavingProductId(null);
    }
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (onlyEligible && !drafts[p.id]?.tasksEnabled) return false;
      if (q) {
        return `${p.name} ${p.slug} ${p.id}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [products, drafts, search, onlyEligible]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-8 text-center text-xs text-[#6B6862] dark:text-[#A39F97]">
        Loading game reward settings...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl border border-red-500/40 bg-red-50 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Global Reward Rules */}
      {settings && (
        <form
          onSubmit={(e) => void handleSaveGlobalSettings(e)}
          className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Gift className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" />
              <div>
                <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Global Game Reward Rules
                </h3>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                  Guaranteed full-5:00 offer, optional maximum cap, and checkout validity window. Rewards never stack.
                </p>
              </div>
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {savingSettings ? 'Saving...' : 'Save Global Rules'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Guaranteed Reward (Full 5:00, ₹)
              </span>
              <input
                type="number"
                min={0}
                max={5000}
                value={settings.minGuaranteedRewardAfter7m}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev
                      ? { ...prev, minGuaranteedRewardAfter7m: Number(e.target.value || 0) }
                      : prev
                  )
                }
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
              />
              <span className="text-[10px] text-[#6B6862] dark:text-[#A39F97] block">
                Default ₹50 when a full 5-minute timer expires.
              </span>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Max Reward Cap (₹, optional)
              </span>
              <input
                type="number"
                min={0}
                max={50000}
                value={maxCapInput}
                placeholder="No global cap"
                onChange={(e) => setMaxCapInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
              />
              <span className="text-[10px] text-[#6B6862] dark:text-[#A39F97] block">
                Blank uses each product&apos;s own configured maximum.
              </span>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Offer Validity (Hours)
              </span>
              <input
                type="number"
                min={1}
                max={720}
                value={settings.offerValidityHours}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev ? { ...prev, offerValidityHours: Number(e.target.value || 24) } : prev
                  )
                }
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
              />
              <span className="text-[10px] text-[#6B6862] dark:text-[#A39F97] block">
                How long unlocked discounts remain usable at checkout.
              </span>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Delivery Fee Eligibility
              </span>
              <select
                value={settings.applyDiscountToDelivery ? 'yes' : 'no'}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev ? { ...prev, applyDiscountToDelivery: e.target.value === 'yes' } : prev
                  )
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
              >
                <option value="no">Product Price Only</option>
                <option value="yes">Allow on Delivery Too</option>
              </select>
            </label>
          </div>

          <div className="pt-4 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-3">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-[0.1em] text-[#8C1D2F] dark:text-[#E06D7E]">
                3+ DRESS CART REWARDS
              </h4>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Cart-level Dino Runner discounts when a customer has 3 or more eligible dress units. Only the highest achieved milestone applies once per cart. Scores 0–699 always award ₹50 guaranteed.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  700 score reward (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={settings.dinoCart3Plus700 ?? 150}
                  onChange={(e) =>
                    setSettings((prev) =>
                      prev ? { ...prev, dinoCart3Plus700: Number(e.target.value || 0) } : prev
                    )
                  }
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                />
                <span className="text-[10px] text-[#6B6862] dark:text-[#A39F97] block">
                  Default: ₹150
                </span>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  1500 score reward (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={settings.dinoCart3Plus1500 ?? 200}
                  onChange={(e) =>
                    setSettings((prev) =>
                      prev ? { ...prev, dinoCart3Plus1500: Number(e.target.value || 0) } : prev
                    )
                  }
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                />
                <span className="text-[10px] text-[#6B6862] dark:text-[#A39F97] block">
                  Default: ₹200
                </span>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  2500 score reward (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={settings.dinoCart3Plus2500 ?? 270}
                  onChange={(e) =>
                    setSettings((prev) =>
                      prev ? { ...prev, dinoCart3Plus2500: Number(e.target.value || 0) } : prev
                    )
                  }
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                />
                <span className="text-[10px] text-[#6B6862] dark:text-[#A39F97] block">
                  Default: ₹270
                </span>
              </label>
            </div>
          </div>
        </form>
      )}

      {/* Per-Product Eligible Rewards */}
      <div className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Product-Specific Reward Amounts
            </h3>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              Toggle eligible dresses and set exact ₹ discounts for each completion time band.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8A857C] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search dresses..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115] w-48"
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-[#57544F] dark:text-[#B5B0A8] cursor-pointer">
              <input
                type="checkbox"
                checked={onlyEligible}
                onChange={(e) => setOnlyEligible(e.target.checked)}
                className="rounded border-[#D4CFC5]"
              />
              Eligible only
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#FAF9F7] dark:bg-[#121216] border-b border-[#E8E4DC] dark:border-[#27272C] text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
              <tr>
                <th className="px-3.5 py-2.5">Product</th>
                <th className="px-3 py-2.5">Price</th>
                <th className="px-3 py-2.5">Eligible</th>
                <th className="px-2 py-2.5">0–2m (₹)</th>
                <th className="px-2 py-2.5">2–4m (₹)</th>
                <th className="px-2 py-2.5">4–5m (₹)</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE6] dark:divide-[#24242B]">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#6B6862] dark:text-[#A39F97]">
                    No products match the current filter.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const d = drafts[p.id];
                  if (!d) return null;
                  const updateField = (k: keyof ProductRewardDraft, val: string | boolean) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [p.id]: { ...prev[p.id], [k]: val },
                    }));
                  return (
                    <tr key={p.id}>
                      <td className="px-3.5 py-2.5 min-w-[180px]">
                        <div className="flex items-center gap-2.5">
                          {p.primaryImages?.[0] ? (
                            <SmartImage
                              src={p.primaryImages[0]}
                              alt={p.name}
                              className="w-9 h-10 rounded-md object-cover border border-[#E8E4DC] dark:border-[#2E2E36] shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-10 rounded-md bg-[#F0EDE6] dark:bg-[#24242B] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                              {p.name}
                            </p>
                            <p className="text-[10px] text-[#6B6862] dark:text-[#A39F97]">
                              {p.isPublished ? 'Published' : 'Draft'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-tabular font-semibold whitespace-nowrap">
                        {formatINR(
                          p.priceBreakdown?.unitTotal ??
                            p.priceBreakdown?.originalUnitPrice ??
                            p.adminPricing?.sellingPrice ??
                            0
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={d.tasksEnabled}
                          onChange={(e) => updateField('tasksEnabled', e.target.checked)}
                          aria-label={`Enable rewards for ${p.name}`}
                          className="w-4 h-4 accent-[#8C1D2F] cursor-pointer"
                        />
                      </td>
                      {(['under2m', 'between2And4m', 'between4And5m'] as const).map(
                        (field) => (
                          <td key={field} className="px-2 py-2.5">
                            <input
                              type="number"
                              min={0}
                              value={d[field]}
                              onChange={(e) => updateField(field, e.target.value)}
                              className="w-20 px-2 py-1 text-xs font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                            />
                          </td>
                        )
                      )}
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={savingProductId === p.id}
                          onClick={() => void handleSaveProduct(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3 h-3" />
                          {savingProductId === p.id ? 'Saving' : 'Save'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
