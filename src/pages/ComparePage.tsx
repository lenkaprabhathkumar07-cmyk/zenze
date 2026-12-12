import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Scale, ShoppingBag, Star, Trash2, X } from 'lucide-react';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';
import type { Product } from '../shared/types';

export function ComparePage() {
  const { compareIds, compareProducts, removeCompare, clearCompare, navigate, customerToken } = useStore();
  const [liveProducts, setLiveProducts] = useState<Product[]>(compareProducts);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (compareIds.length === 0) {
      setLiveProducts([]);
      return;
    }
    setLiveProducts(compareProducts);
    setLoading(true);
    apiRequest<{ products: Product[] }>(`/api/products/compare?ids=${compareIds.join(',')}`, {
      token: customerToken || undefined,
    })
      .then((res) => {
        if (Array.isArray(res.products)) {
          setLiveProducts(res.products);
        }
      })
      .catch(() => {
        setLiveProducts(compareProducts);
      })
      .finally(() => setLoading(false));
  }, [compareIds, compareProducts, customerToken]);

  const rows: Array<{
    label: string;
    render: (p: Product) => React.ReactNode;
  }> = [
    {
      label: 'Price',
      render: (p) => {
        const isUnlocked = Boolean(p.priceBreakdown.taskSpecialPriceApplied || p.specialPriceUnlocked);
        const normalPrice = Math.max(p.priceBreakdown.unitTotal, p.priceBreakdown.originalUnitPrice);
        const specialPrice =
          p.tasksEnabled && p.taskCompletionPrice != null && p.taskCompletionPrice > 0
            ? Math.round(Number(p.taskCompletionPrice)) + (p.variants[0]?.priceAdjustment ?? 0)
            : null;
        const hasUnlockOption = Boolean(
          p.tasksEnabled && specialPrice !== null && specialPrice > 0 && specialPrice < normalPrice
        );
        return (
          <div className="space-y-1.5">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                Normal Dress Price
              </div>
              <div
                className={`font-mono-tabular font-semibold text-base ${
                  isUnlocked
                    ? 'line-through text-[#8E8980]'
                    : 'text-[#141413] dark:text-[#F5F3EE]'
                }`}
              >
                {formatINR(normalPrice)}
              </div>
            </div>
            {hasUnlockOption && specialPrice !== null && (
              <div>
                <div
                  className={`text-[10px] uppercase tracking-wider font-semibold ${
                    isUnlocked
                      ? 'text-[#15803D] dark:text-[#86EFAC]'
                      : 'text-[#8C1D2F] dark:text-[#E06D7E]'
                  }`}
                >
                  ZENZE UNLOCK Price
                </div>
                <div
                  className={`font-mono-tabular font-bold text-base ${
                    isUnlocked
                      ? 'text-[#15803D] dark:text-[#86EFAC]'
                      : 'text-[#6B6862] dark:text-[#A39F97]'
                  }`}
                >
                  {formatINR(specialPrice)} {isUnlocked ? '· Unlocked' : '· Locked'}
                </div>
              </div>
            )}
            {p.productType === 'custom_stitching' && (
              <div className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E]">
                {p.priceBreakdown.advancePercentage}% Advance ({formatINR(p.priceBreakdown.advanceAmount)})
              </div>
            )}
          </div>
        );
      },
    },
    {
      label: 'Collection & Type',
      render: (p) => (
        <div className="space-y-0.5 text-xs">
          <div className="font-medium text-[#141413] dark:text-[#F5F3EE]">
            {p.productType === 'custom_stitching' ? 'Custom Stitching' : 'Ready-to-Ship'}
          </div>
          <div className="text-[#6B6862] dark:text-[#A39F97]">
            {[p.parentSection, p.categoryName, p.collectionName].filter(Boolean).join(' · ')}
          </div>
        </div>
      ),
    },
    {
      label: 'Customer Rating',
      render: (p) =>
        p.reviewSummary && p.reviewSummary.reviewCount > 0 ? (
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#141413] dark:text-[#F5F3EE]">
            <Star className="w-3.5 h-3.5 fill-[#D97706] text-[#D97706]" />
            <span className="font-mono-tabular">{p.reviewSummary.averageRating.toFixed(1)}</span>
            <span className="text-[#6B6862] dark:text-[#A39F97]">
              ({p.reviewSummary.reviewCount} verified)
            </span>
          </div>
        ) : (
          <span className="text-xs text-[#6B6862] dark:text-[#A39F97]">No verified reviews yet</span>
        ),
    },
    {
      label: 'Availability',
      render: (p) => {
        if (p.productType === 'custom_stitching') {
          return (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">
              <Check className="w-3.5 h-3.5" />
              <span>Made to Order ({p.preparationOrStitchingTime || 'Tailored'})</span>
            </span>
          );
        }
        return (p.totalStockQty ?? 0) > 0 ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">
            <Check className="w-3.5 h-3.5" />
            <span>In Stock ({p.totalStockQty} available)</span>
          </span>
        ) : (
          <span className="text-xs font-medium text-[#DC2626]">Currently Out of Stock</span>
        );
      },
    },
    {
      label: 'Fabric & Material',
      render: (p) => (
        <div className="space-y-1 text-xs text-[#57544F] dark:text-[#B5B0A8]">
          <div className="font-medium text-[#141413] dark:text-[#F5F3EE]">{p.fabricName || '—'}</div>
          {p.fabricComposition && <div>{p.fabricComposition}</div>}
          {p.fabricQuality && <div>Quality: {p.fabricQuality}</div>}
          {p.dressMaterial && <div>Material: {p.dressMaterial}</div>}
        </div>
      ),
    },
    {
      label: 'Silhouette & Cut',
      render: (p) => {
        const parts = [
          p.dressLength && `Length: ${p.dressLength}`,
          p.neckDesign && `Neck: ${p.neckDesign}`,
          p.sleeveType && `Sleeve: ${p.sleeveType}`,
          p.fitType && `Fit: ${p.fitType}`,
          p.pattern && `Pattern: ${p.pattern}`,
        ].filter(Boolean);
        return (
          <div className="space-y-1 text-xs text-[#57544F] dark:text-[#B5B0A8]">
            {parts.length > 0 ? parts.map((line) => <div key={line}>{line}</div>) : '—'}
          </div>
        );
      },
    },
    {
      label: 'Colours & Sizes',
      render: (p) => {
        const sizes = Array.from(
          new Set(
            p.variants.flatMap((v) =>
              v.inventory.filter((i) => p.productType === 'custom_stitching' || i.stockQty > 0).map((i) => i.sizeCode)
            )
          )
        );
        return (
          <div className="space-y-1.5 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {p.variants.map((v) => (
                <span
                  key={v.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#E8E4DC] dark:border-[#27272C]"
                >
                  <span className="w-2.5 h-2.5 rounded-full border border-black/15" style={{ backgroundColor: v.colorHex }} />
                  <span>{v.colorName}</span>
                </span>
              ))}
            </div>
            {sizes.length > 0 && (
              <div className="text-[#6B6862] dark:text-[#A39F97]">
                Sizes: {sizes.join(', ')}
              </div>
            )}
          </div>
        );
      },
    },
    {
      label: 'Description',
      render: (p) => (
        <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
          {p.description || '—'}
        </p>
      ),
    },
    {
      label: 'Care & Lining',
      render: (p) => (
        <div className="space-y-1 text-xs text-[#57544F] dark:text-[#B5B0A8]">
          {p.liningDetails && <div>Lining: {p.liningDetails}</div>}
          {p.embroideryDetails && <div>Work: {p.embroideryDetails}</div>}
          {p.washingInstructions && <div>Care: {p.washingInstructions}</div>}
          {!p.liningDetails && !p.embroideryDetails && !p.washingInstructions && '—'}
        </div>
      ),
    },
  ];

  return (
    <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#E8E4DC] dark:border-[#27272C]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
            <Scale className="w-4 h-4" />
            <span>Side-by-Side Dress Comparison</span>
          </div>
          <h1 className="font-display text-[clamp(1.65rem,3.6vw,2.25rem)] font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Compare Dresses ({liveProducts.length}/3)
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Browse Dresses</span>
          </button>
          {liveProducts.length > 0 && (
            <button
              type="button"
              onClick={clearCompare}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-medium rounded-lg text-[#DC2626] border border-[#DC2626]/30 hover:bg-[#DC2626]/10 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All</span>
            </button>
          )}
        </div>
      </div>

      {loading && liveProducts.length === 0 ? (
        <div className="p-10 text-center text-sm text-[#6B6862]">Loading comparison details...</div>
      ) : liveProducts.length === 0 ? (
        <div className="py-16 px-4 text-center rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
          <div className="w-12 h-12 mx-auto rounded-full bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#2C2C33] flex items-center justify-center">
            <Scale className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              No dresses selected to compare
            </h2>
            <p className="text-sm text-[#6B6862] dark:text-[#A39F97] max-w-md mx-auto">
              Select the Compare button on up to 3 dresses across our catalog to examine fabrics, silhouettes, ratings, and pricing side by side.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white cursor-pointer"
          >
            <span>Explore Catalog</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <>
          {/* Mobile stacked comparison cards */}
          <div className="grid grid-cols-1 gap-6 md:hidden">
            {liveProducts.map((product) => {
              const cover = product.variants[0]?.images[0] || product.primaryImages[0] || '';
              return (
                <div
                  key={`mobile-cmp-${product.id}`}
                  className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden"
                >
                  <div className="flex items-start gap-3.5 p-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
                    <button
                      type="button"
                      onClick={() => navigate(`/product/${product.slug}`)}
                      className="w-20 h-28 rounded-lg overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24] cursor-pointer"
                    >
                      <SmartImage src={cover} alt={product.name} className="w-full h-full object-cover" />
                    </button>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/product/${product.slug}`)}
                        className="font-display text-lg font-semibold text-left text-[#141413] dark:text-[#F5F3EE] hover:text-[#8C1D2F] cursor-pointer"
                      >
                        {product.name}
                      </button>
                      <div>{rows[0].render(product)}</div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => navigate(`/product/${product.slug}`)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>View Dress</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeCompare(product.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#DC2626] border border-[#DC2626]/30 rounded-md cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  </div>
                  <dl className="divide-y divide-[#E8E4DC] dark:divide-[#27272C] px-4">
                    {rows.slice(1).map((row) => (
                      <div key={row.label} className="py-3 space-y-1">
                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                          {row.label}
                        </dt>
                        <dd>{row.render(product)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })}
          </div>

          {/* Desktop side-by-side table */}
          <div className="hidden md:block rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C]">
                  <th className="w-48 p-5 align-top text-xs font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97] bg-[#FAF9F7] dark:bg-[#121216]">
                    Garment Attribute
                  </th>
                  {liveProducts.map((product) => {
                    const cover = product.variants[0]?.images[0] || product.primaryImages[0] || '';
                    return (
                      <th key={product.id} className="p-5 align-top min-w-[240px] border-l border-[#E8E4DC] dark:border-[#27272C]">
                        <div className="space-y-3">
                          <div className="relative aspect-[3/4] max-h-72 w-full rounded-lg overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24]">
                            <button
                              type="button"
                              onClick={() => navigate(`/product/${product.slug}`)}
                              className="w-full h-full block cursor-pointer"
                            >
                              <SmartImage src={cover} alt={product.name} className="w-full h-full object-cover" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeCompare(product.id)}
                              aria-label={`Remove ${product.name} from compare`}
                              className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/95 dark:bg-[#16161A]/95 text-[#141413] dark:text-[#F5F3EE] hover:text-[#DC2626] flex items-center justify-center shadow-sm cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <div>
                            <button
                              type="button"
                              onClick={() => navigate(`/product/${product.slug}`)}
                              className="font-display text-lg font-semibold text-left text-[#141413] dark:text-[#F5F3EE] hover:text-[#8C1D2F] cursor-pointer"
                            >
                              {product.name}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate(`/product/${product.slug}`)}
                            className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white transition-colors cursor-pointer"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>View Dress</span>
                          </button>
                        </div>
                      </th>
                    );
                  })}
                  {liveProducts.length < 3 && (
                    <th className="p-5 align-middle min-w-[200px] border-l border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7]/50 dark:bg-[#121216]/50">
                      <button
                        type="button"
                        onClick={() => navigate('/shop')}
                        className="w-full py-12 px-4 rounded-xl border border-dashed border-[#D6C7C9] dark:border-[#3A282C] text-center space-y-2 hover:border-[#8C1D2F] transition-colors cursor-pointer"
                      >
                        <Scale className="w-5 h-5 mx-auto text-[#8C1D2F] dark:text-[#E06D7E]" />
                        <div className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                          Add Another Dress
                        </div>
                        <div className="text-[11px] font-normal text-[#6B6862] dark:text-[#A39F97]">
                          Compare up to {3 - liveProducts.length} more
                        </div>
                      </button>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC] dark:divide-[#27272C]">
                {rows.map((row) => (
                  <tr key={row.label}>
                    <td className="p-4 sm:p-5 align-top text-xs font-semibold text-[#6B6862] dark:text-[#A39F97] bg-[#FAF9F7] dark:bg-[#121216]">
                      {row.label}
                    </td>
                    {liveProducts.map((product) => (
                      <td key={`${row.label}-${product.id}`} className="p-4 sm:p-5 align-top border-l border-[#E8E4DC] dark:border-[#27272C]">
                        {row.render(product)}
                      </td>
                    ))}
                    {liveProducts.length < 3 && (
                      <td className="p-4 sm:p-5 border-l border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7]/50 dark:bg-[#121216]/50" />
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
