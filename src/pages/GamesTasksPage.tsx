import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../lib/format';
import { isGirlsParentSection, isMensParentSection } from '../shared/gender';

export function GamesTasksPage() {
  const { products, loadingStore, navigate, route, getPageState, setPageState } = useStore();
  const [audienceFilter, setAudienceFilter] = useState<'all' | 'men' | 'girls'>(() =>
    getPageState<'all' | 'men' | 'girls'>('unlock_audience', 'all')
  );
  const [searchQuery, setSearchQuery] = useState(() => getPageState('unlock_search', ''));
  const activeRouteRef = useRef(route);

  useEffect(() => {
    if (activeRouteRef.current !== route) {
      activeRouteRef.current = route;
      setAudienceFilter(getPageState<'all' | 'men' | 'girls'>('unlock_audience', 'all'));
      setSearchQuery(getPageState('unlock_search', ''));
      return;
    }
    setPageState('unlock_audience', audienceFilter);
    setPageState('unlock_search', searchQuery);
  }, [route, audienceFilter, searchQuery, getPageState, setPageState]);

  const eligibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.tasksEnabled) return false;
      const normalPrice = Math.max(
        Number(p.priceBreakdown?.unitTotal ?? 0),
        Number(p.priceBreakdown?.originalUnitPrice ?? 0)
      );
      const specialPrice = p.taskCompletionPrice != null ? Number(p.taskCompletionPrice) : 0;
      if (!Number.isFinite(specialPrice) || specialPrice <= 0 || specialPrice >= normalPrice) {
        return false;
      }
      if (audienceFilter === 'men' && !isMensParentSection(p.parentSection)) return false;
      if (audienceFilter === 'girls' && !isGirlsParentSection(p.parentSection)) return false;
      if (q) {
        const hay = `${p.name} ${p.collectionName || ''} ${p.categoryName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, audienceFilter, searchQuery]);

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]">
      {/* Minimal Editorial Header */}
      <section className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] text-[#FAF9F7]">
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-10 sm:py-14 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h1 className="font-display text-[clamp(2rem,4vw,3.1rem)] leading-[1.06] font-semibold tracking-[0.04em]">
              ZENZE UNLOCK
            </h1>
            <p className="text-sm text-[#D5D1C8] leading-relaxed">
              Explore curated pieces with ZENZE UNLOCK enabled. Complete 6 challenges on a product to unlock its special price.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'men', label: 'Men' },
                { key: 'girls', label: 'Girls' },
              ] as const
            ).map((tab) => {
              const active = audienceFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setAudienceFilter(tab.key)}
                  className={`px-4 py-2 text-xs font-medium tracking-wide border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FAF9F7] text-[#141413] border-[#FAF9F7]'
                      : 'bg-transparent text-[#D5D1C8] border-[#3A3937] hover:border-[#FAF9F7] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Search & Eligible Dresses Grid */}
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative max-w-sm w-full">
            <Search className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search eligible dresses..."
              aria-label="Search eligible dresses"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
            />
          </div>
        </div>

        {loadingStore && products.length === 0 ? (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={`skel-${i}`}
                className="border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden animate-pulse"
              >
                <div className="aspect-[3/4] bg-[#EFECE6] dark:bg-[#1E1E24]" />
                <div className="p-3 sm:p-4 space-y-3">
                  <div className="h-4 w-3/4 bg-[#EFECE6] dark:bg-[#1E1E24]" />
                  <div className="h-4 w-1/2 bg-[#EFECE6] dark:bg-[#1E1E24]" />
                  <div className="h-10 w-full bg-[#EFECE6] dark:bg-[#1E1E24]" />
                </div>
              </div>
            ))}
          </div>
        ) : eligibleProducts.length === 0 ? (
          <div className="border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-10 text-center space-y-4">
            <h2 className="font-display text-2xl font-semibold">No Eligible Dresses Found</h2>
            <p className="text-sm text-[#6B6862] dark:text-[#A39F97] max-w-md mx-auto">
              There are currently no dresses matching your filter. Try switching filters or explore our collections.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {(audienceFilter !== 'all' || searchQuery.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setAudienceFilter('all');
                    setSearchQuery('');
                  }}
                  className="px-5 py-2.5 text-xs font-medium border border-[#141413] dark:border-[#F5F3EE] cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/explore')}
                className="px-5 py-2.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] cursor-pointer"
              >
                Explore Collections
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-5">
            {eligibleProducts.map((product) => {
              const imageUrl =
                product.primaryImages?.[0] || product.variants?.[0]?.images?.[0] || '';
              const activePrice = Number(product.priceBreakdown?.unitTotal ?? 0);
              const originalPrice = Math.max(
                activePrice,
                Number(product.priceBreakdown?.originalUnitPrice ?? activePrice)
              );
              const isUnlocked = Boolean(
                product.priceBreakdown?.taskSpecialPriceApplied || product.specialPriceUnlocked
              );
              const availableSizes = Array.from(
                new Set(
                  product.variants.flatMap((v) =>
                    v.inventory
                      .filter((inv) => product.productType === 'custom_stitching' || inv.stockQty > 0)
                      .map((inv) => inv.sizeCode)
                  )
                )
              );

              return (
                <article
                  key={product.id}
                  className="group min-w-0 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] flex flex-col justify-between overflow-hidden transition-colors hover:border-[#141413] dark:hover:border-[#F5F3EE]"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => navigate(`/product/${encodeURIComponent(product.slug)}`)}
                      className="block w-full aspect-[3/4] bg-[#EFECE6] dark:bg-[#1E1E24] overflow-hidden cursor-pointer"
                    >
                      <SmartImage
                        src={imageUrl}
                        alt={product.name}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </button>

                    <div className="p-3 sm:p-4 space-y-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => navigate(`/product/${encodeURIComponent(product.slug)}`)}
                        className="block text-left w-full cursor-pointer min-w-0"
                      >
                        <h2 className="font-display text-base sm:text-lg font-medium leading-snug text-[#141413] dark:text-[#F5F3EE] line-clamp-2 break-words group-hover:text-[#8C1D2F] dark:group-hover:text-[#E06D7E] transition-colors">
                          {product.name}
                        </h2>
                      </button>

                      {availableSizes.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97] mr-0.5">
                            Sizes
                          </span>
                          {availableSizes.map((sz) => (
                            <span
                              key={sz}
                              className="px-1.5 py-0.5 text-[10px] font-mono-tabular font-medium border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1E1E24] text-[#141413] dark:text-[#F5F3EE]"
                            >
                              {sz}
                            </span>
                          ))}
                        </div>
                      )}

                      {(() => {
                        const unlockVal =
                          product.taskCompletionPrice != null
                            ? Math.round(Number(product.taskCompletionPrice)) + (product.variants[0]?.priceAdjustment ?? 0)
                            : null;
                        return isUnlocked ? (
                          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                            <div className="min-w-0">
                              <span className="block text-[10px] uppercase tracking-[0.12em] text-[#6B6862] dark:text-[#A39F97]">
                                Normal Dress Price
                              </span>
                              <span className="font-mono-tabular text-xs sm:text-sm text-[#8E8980] line-through">
                                {formatINR(originalPrice)}
                              </span>
                            </div>
                            <div className="min-w-0 sm:text-right">
                              <span className="block text-[10px] uppercase tracking-[0.12em] font-semibold text-[#15803D] dark:text-[#86EFAC]">
                                ZENZE UNLOCK Price
                              </span>
                              <span className="font-mono-tabular text-sm sm:text-base font-bold text-[#15803D] dark:text-[#86EFAC]">
                                {formatINR(activePrice)} · Unlocked
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-end justify-between gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                            <div className="min-w-0">
                              <span className="block text-[10px] uppercase tracking-[0.12em] text-[#6B6862] dark:text-[#A39F97]">
                                Normal Dress Price
                              </span>
                              <span className="font-mono-tabular text-xs sm:text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                {formatINR(originalPrice)}
                              </span>
                            </div>
                            <div className="min-w-0 sm:text-right">
                              <span className="block text-[10px] uppercase tracking-[0.12em] font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                                ZENZE UNLOCK Price
                              </span>
                              <span className="font-mono-tabular text-xs sm:text-sm font-bold text-[#6B6862] dark:text-[#A39F97]">
                                {unlockVal !== null ? `${formatINR(unlockVal)} · Locked` : 'Locked'}
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="px-3 sm:px-4 pb-3 sm:pb-4">
                    <button
                      type="button"
                      onClick={() => navigate(`/product/${encodeURIComponent(product.slug)}`)}
                      className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white dark:hover:bg-[#8C1D2F] dark:hover:text-white text-[11px] sm:text-xs font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer"
                    >
                      <span>{isUnlocked ? 'View Unlocked Price' : 'Start ZENZE Unlock'}</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
