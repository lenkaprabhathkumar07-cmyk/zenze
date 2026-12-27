import React, { useEffect, useState } from 'react';
import { Check, Search, SlidersHorizontal, X } from 'lucide-react';
import { formatINR } from '../lib/format';
import { READY_MADE_SIZES } from '../shared/types';
import {
  DEFAULT_READY_TO_WEAR_FILTERS,
  READY_TO_WEAR_MAX_PRICE,
  READY_TO_WEAR_MIN_PRICE,
  READY_TO_WEAR_PRICE_STEP,
  READY_TO_WEAR_SORT_OPTIONS,
  countActiveFilters,
  getSortLabel,
  isPriceFilterActive,
  normalizeReadyToWearFilters,
  type ReadyToWearFilterState,
  type ReadyToWearSortOption,
} from '../shared/readyToWearFilters';

interface ReadyToWearFilterBarProps {
  isGirls: boolean;
  search: string;
  onSearchChange: (next: string) => void;
  searchPlaceholder: string;
  searchLabel: string;
  filters: ReadyToWearFilterState;
  availableBrands: string[];
  onApplyFilters: (next: ReadyToWearFilterState) => void;
  onClearAllFilters: () => void;
  resultCount: number;
}

export function ReadyToWearFilterBar({
  isGirls,
  search,
  onSearchChange,
  searchPlaceholder,
  searchLabel,
  filters,
  availableBrands,
  onApplyFilters,
  onClearAllFilters,
  resultCount,
}: ReadyToWearFilterBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [draft, setDraft] = useState<ReadyToWearFilterState>(() =>
    normalizeReadyToWearFilters(filters)
  );

  const activeCount = countActiveFilters(filters);
  const priceRangeSpan = READY_TO_WEAR_MAX_PRICE - READY_TO_WEAR_MIN_PRICE;
  const minPercent =
    ((draft.minPrice - READY_TO_WEAR_MIN_PRICE) / priceRangeSpan) * 100;
  const maxPercent =
    ((draft.maxPrice - READY_TO_WEAR_MIN_PRICE) / priceRangeSpan) * 100;

  useEffect(() => {
    if (!drawerOpen) return;
    setDraft(normalizeReadyToWearFilters(filters));
  }, [drawerOpen, filters]);

  useEffect(() => {
    if (!drawerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [drawerOpen]);

  const toggleDraftBrand = (brandName: string) => {
    setDraft((prev) => {
      const target = brandName.toLowerCase();
      const exists = prev.brands.some((b) => b.toLowerCase() === target);
      return {
        ...prev,
        brands: exists
          ? prev.brands.filter((b) => b.toLowerCase() !== target)
          : [...prev.brands, brandName],
      };
    });
  };

  const toggleDraftSize = (sizeCode: string) => {
    setDraft((prev) => {
      const upper = sizeCode.toUpperCase();
      const exists = prev.sizes.includes(upper);
      return {
        ...prev,
        sizes: exists
          ? prev.sizes.filter((s) => s !== upper)
          : [...prev.sizes, upper],
      };
    });
  };

  const handleMinPriceChange = (rawValue: number) => {
    setDraft((prev) => ({
      ...prev,
      minPrice: Math.min(rawValue, prev.maxPrice),
    }));
  };

  const handleMaxPriceChange = (rawValue: number) => {
    setDraft((prev) => ({
      ...prev,
      maxPrice: Math.max(rawValue, prev.minPrice),
    }));
  };

  const handleApply = () => {
    onApplyFilters(normalizeReadyToWearFilters(draft));
    setDrawerOpen(false);
  };

  const handleClearInDrawer = () => {
    setDraft({ ...DEFAULT_READY_TO_WEAR_FILTERS, brands: [], sizes: [] });
    onClearAllFilters();
  };

  const removeActiveBrand = (brandName: string) => {
    onApplyFilters({
      ...filters,
      brands: filters.brands.filter(
        (b) => b.toLowerCase() !== brandName.toLowerCase()
      ),
    });
  };

  const removeActiveSize = (sizeCode: string) => {
    onApplyFilters({
      ...filters,
      sizes: filters.sizes.filter((s) => s !== sizeCode),
    });
  };

  const surfaceInputClasses = isGirls
    ? 'border-[#E6DBD0] dark:border-[#2C282B] bg-[#FFFFFF] dark:bg-[#171518] focus:border-[#D4B475] focus:ring-2 focus:ring-[#D4B475]/20 shadow-[0_6px_24px_-14px_rgba(20,16,12,0.16)]'
    : 'border-[#E4DED3] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#151519] focus:border-[#D4B475] focus:ring-2 focus:ring-[#D4B475]/20 shadow-[0_6px_24px_-14px_rgba(20,20,19,0.16)]';

  return (
    <div className="space-y-3">
      {/* Search Bar + Adjacent Filter Button */}
      <div className="max-w-2xl mx-auto flex items-center gap-2 sm:gap-3 w-full">
        <div className="relative group flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-[#B39458] dark:text-[#D4B475] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none transition-colors"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchLabel}
            className={`w-full min-h-[48px] sm:min-h-[52px] pl-11 pr-10 py-3 rounded-full border text-sm text-[#141413] dark:text-[#FAF9F7] placeholder:text-[#8E877B] dark:placeholder:text-[#7E786E] outline-none transition-all duration-200 ${surfaceInputClasses}`}
          />
          {search.trim() !== '' && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-[#7A7368] hover:text-[#141413] dark:hover:text-[#FAF9F7] hover:bg-[#F3EFE8] dark:hover:bg-[#242429] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={drawerOpen}
          aria-label={
            activeCount > 0
              ? `Open filters and sorting (${activeCount} active)`
              : 'Open filters and sorting'
          }
          className={`shrink-0 inline-flex items-center justify-center gap-2 min-h-[48px] sm:min-h-[52px] px-4 sm:px-5 rounded-full border text-xs sm:text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4B475] ${
            activeCount > 0
              ? 'border-[#141413] bg-[#141413] text-[#FAF9F7] dark:border-[#F5F3EE] dark:bg-[#F5F3EE] dark:text-[#141413]'
              : `${surfaceInputClasses} text-[#141413] dark:text-[#FAF9F7] hover:border-[#D4B475]`
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Filter</span>
          {activeCount > 0 && (
            <span
              className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-mono-tabular font-semibold inline-flex items-center justify-center ${
                'bg-[#D4B475] text-[#141413]'
              }`}
            >
              {activeCount}
            </span>
          )}
        </button>
      </div>

      {/* Selected Filters Summary Strip */}
      {activeCount > 0 && (
        <div
          className="max-w-4xl mx-auto flex flex-wrap items-center justify-center gap-2 pt-1"
          aria-label="Active filters"
        >
          {filters.sort !== 'featured' && (
            <button
              type="button"
              onClick={() => onApplyFilters({ ...filters, sort: 'featured' })}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#D4B475]/60 bg-[#FAF6EE] dark:bg-[#1E1A14] text-[11px] font-medium text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] cursor-pointer"
              aria-label={`Remove sort ${getSortLabel(filters.sort)}`}
            >
              <span>Sort: {getSortLabel(filters.sort)}</span>
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          )}

          {isPriceFilterActive(filters) && (
            <button
              type="button"
              onClick={() =>
                onApplyFilters({
                  ...filters,
                  minPrice: READY_TO_WEAR_MIN_PRICE,
                  maxPrice: READY_TO_WEAR_MAX_PRICE,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#D4B475]/60 bg-[#FAF6EE] dark:bg-[#1E1A14] text-[11px] font-medium text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] cursor-pointer font-mono-tabular"
              aria-label={`Remove price filter ${formatINR(filters.minPrice)} to ${formatINR(filters.maxPrice)}`}
            >
              <span>
                {formatINR(filters.minPrice)} – {formatINR(filters.maxPrice)}
              </span>
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          )}

          {filters.brands.map((brandName) => (
            <button
              key={`active-brand-${brandName}`}
              type="button"
              onClick={() => removeActiveBrand(brandName)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#D4B475]/60 bg-[#FAF6EE] dark:bg-[#1E1A14] text-[11px] font-medium text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] cursor-pointer"
              aria-label={`Remove brand filter ${brandName}`}
            >
              <span>{brandName}</span>
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          ))}

          {filters.sizes.map((sizeCode) => (
            <button
              key={`active-size-${sizeCode}`}
              type="button"
              onClick={() => removeActiveSize(sizeCode)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#D4B475]/60 bg-[#FAF6EE] dark:bg-[#1E1A14] text-[11px] font-medium text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] cursor-pointer font-mono-tabular"
              aria-label={`Remove size filter ${sizeCode}`}
            >
              <span>Size {sizeCode}</span>
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          ))}

          <button
            type="button"
            onClick={onClearAllFilters}
            className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8C1D2F] dark:text-[#E06D7E] hover:underline px-2 py-1 cursor-pointer"
          >
            Clear All
          </button>
        </div>
      )}

      {/* Responsive Filter & Sort Panel: Bottom Sheet on Mobile, Side Drawer on Desktop */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Filter and sort ready-to-wear dresses"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />

          {/* Sheet / Drawer Surface */}
          <div className="relative z-10 w-full md:max-w-sm bg-[#FFFFFF] dark:bg-[#141417] text-[#141413] dark:text-[#F5F3EE] rounded-t-2xl md:rounded-none max-h-[88dvh] md:max-h-dvh h-auto md:h-full flex flex-col border-t md:border-t-0 md:border-l border-[#E8E4DC] dark:border-[#27272C] shadow-2xl overflow-hidden">
            {/* Mobile drag handle */}
            <div className="md:hidden pt-2.5 flex justify-center shrink-0">
              <span className="w-10 h-1 rounded-full bg-[#D9D4CA] dark:bg-[#3A3A40]" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E8E4DC] dark:border-[#27272C] shrink-0">
              <div>
                <h2 className="font-display text-lg font-semibold leading-tight">
                  Filters &amp; Sort
                </h2>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                  {resultCount} {resultCount === 1 ? 'dress' : 'dresses'} shown
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close filter panel"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#57544F] dark:text-[#B5B0A8] hover:bg-[#F3EFE8] dark:hover:bg-[#242429] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4B475]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-5 py-5 space-y-6">
              {/* 1. Sort By */}
              <fieldset className="space-y-3">
                <legend className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
                  Sort By
                </legend>
                <div className="grid grid-cols-1 gap-2">
                  {READY_TO_WEAR_SORT_OPTIONS.map((option) => {
                    const selected = draft.sort === option.value;
                    return (
                      <label
                        key={option.value}
                        className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-sm cursor-pointer transition-colors ${
                          selected
                            ? 'border-[#141413] bg-[#FAF6EE] dark:border-[#D4B475] dark:bg-[#1E1A14] font-medium'
                            : 'border-[#E8E4DC] dark:border-[#27272C] hover:border-[#D4B475]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <input
                            type="radio"
                            name="rtw-sort"
                            value={option.value}
                            checked={selected}
                            onChange={() =>
                              setDraft((prev) => ({
                                ...prev,
                                sort: option.value as ReadyToWearSortOption,
                              }))
                            }
                            className="accent-[#8C1D2F] w-4 h-4"
                          />
                          <span>{option.label}</span>
                        </span>
                        {selected && (
                          <Check className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E]" aria-hidden="true" />
                        )}
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* 2. Brands (hidden automatically if no brands exist in uploaded products) */}
              {availableBrands.length > 0 && (
                <fieldset className="space-y-3 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]">
                  <legend className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
                    Brands
                  </legend>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {availableBrands.map((brandName) => {
                      const checked = draft.brands.some(
                        (b) => b.toLowerCase() === brandName.toLowerCase()
                      );
                      return (
                        <label
                          key={brandName}
                          className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-sm cursor-pointer transition-colors ${
                            checked
                              ? 'border-[#141413] bg-[#FAF6EE] dark:border-[#D4B475] dark:bg-[#1E1A14] font-medium'
                              : 'border-transparent hover:bg-[#F7F4EE] dark:hover:bg-[#1B1B20]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDraftBrand(brandName)}
                            className="accent-[#8C1D2F] w-4 h-4 rounded shrink-0"
                          />
                          <span className="truncate">{brandName}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {/* 3. Price Range (Dual-handle slider ₹0 – ₹5,000) */}
              <div className="space-y-4 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
                    Price Range
                  </span>
                  <span className="text-xs font-mono-tabular font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    {formatINR(draft.minPrice)} – {formatINR(draft.maxPrice)}
                  </span>
                </div>

                <div className="relative h-8 flex items-center select-none">
                  {/* Track background */}
                  <div className="absolute left-0 right-0 h-1.5 rounded-full bg-[#E8E4DC] dark:bg-[#2C2C32]" />
                  {/* Active selected range segment */}
                  <div
                    className="absolute h-1.5 rounded-full bg-[#8C1D2F] dark:bg-[#D4B475]"
                    style={{
                      left: `${minPercent}%`,
                      right: `${100 - maxPercent}%`,
                    }}
                  />
                  {/* Minimum Handle */}
                  <input
                    type="range"
                    min={READY_TO_WEAR_MIN_PRICE}
                    max={READY_TO_WEAR_MAX_PRICE}
                    step={READY_TO_WEAR_PRICE_STEP}
                    value={draft.minPrice}
                    onChange={(e) => handleMinPriceChange(Number(e.target.value))}
                    aria-label="Minimum price"
                    aria-valuemin={READY_TO_WEAR_MIN_PRICE}
                    aria-valuemax={READY_TO_WEAR_MAX_PRICE}
                    aria-valuenow={draft.minPrice}
                    aria-valuetext={formatINR(draft.minPrice)}
                    className="absolute inset-0 w-full h-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#FFFFFF] [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#8C1D2F] dark:[&::-webkit-slider-thumb]:border-[#D4B475] [&::-webkit-slider-thumb]:shadow-md [&::-webkit-slider-thumb]:cursor-pointer [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-[#FFFFFF] [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#8C1D2F] dark:[&::-moz-range-thumb]:border-[#D4B475] [&::-moz-range-thumb]:shadow-md [&::-moz-range-thumb]:cursor-pointer focus-visible:outline-none"
                    style={{ zIndex: draft.minPrice >= READY_TO_WEAR_MAX_PRICE - 200 ? 4 : 3 }}
                  />
                  {/* Maximum Handle */}
                  <input
                    type="range"
                    min={READY_TO_WEAR_MIN_PRICE}
                    max={READY_TO_WEAR_MAX_PRICE}
                    step={READY_TO_WEAR_PRICE_STEP}
                    value={draft.maxPrice}
                    onChange={(e) => handleMaxPriceChange(Number(e.target.value))}
                    aria-label="Maximum price"
                    aria-valuemin={READY_TO_WEAR_MIN_PRICE}
                    aria-valuemax={READY_TO_WEAR_MAX_PRICE}
                    aria-valuenow={draft.maxPrice}
                    aria-valuetext={formatINR(draft.maxPrice)}
                    className="absolute inset-0 w-full h-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#FFFFFF] [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#8C1D2F] dark:[&::-webkit-slider-thumb]:border-[#D4B475] [&::-webkit-slider-thumb]:shadow-md [&::-webkit-slider-thumb]:cursor-pointer [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-[#FFFFFF] [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#8C1D2F] dark:[&::-moz-range-thumb]:border-[#D4B475] [&::-moz-range-thumb]:shadow-md [&::-moz-range-thumb]:cursor-pointer focus-visible:outline-none"
                    style={{ zIndex: 3 }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                  <span>{formatINR(READY_TO_WEAR_MIN_PRICE)}</span>
                  <span>{formatINR(READY_TO_WEAR_MAX_PRICE)}</span>
                </div>
              </div>

              {/* 4. Sizes (XS – XXL, real stock > 0 and enabled) */}
              <fieldset className="space-y-3 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]">
                <legend className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
                  Size
                </legend>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                  Shows only dresses with the selected size currently in stock.
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {READY_MADE_SIZES.map((sizeCode) => {
                    const selected = draft.sizes.includes(sizeCode);
                    return (
                      <button
                        key={sizeCode}
                        type="button"
                        onClick={() => toggleDraftSize(sizeCode)}
                        aria-pressed={selected}
                        className={`min-h-[42px] px-3 rounded-lg border text-xs font-mono-tabular font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4B475] ${
                          selected
                            ? 'border-[#141413] bg-[#141413] text-[#FAF9F7] dark:border-[#F5F3EE] dark:bg-[#F5F3EE] dark:text-[#141413]'
                            : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1B1B20] text-[#141413] dark:text-[#F5F3EE] hover:border-[#D4B475]'
                        }`}
                      >
                        {sizeCode}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </div>

            {/* Sticky Footer */}
            <div className="px-5 py-4 border-t border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141417] flex items-center gap-3 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={handleClearInDrawer}
                className="flex-1 min-h-[46px] px-4 rounded-full border border-[#D9D4CA] dark:border-[#32323A] text-xs font-semibold uppercase tracking-[0.1em] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#F7F4EE] dark:hover:bg-[#1E1E24] transition-colors cursor-pointer"
              >
                Clear All
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="flex-[1.4] min-h-[46px] px-5 rounded-full bg-[#8C1D2F] hover:bg-[#731625] text-white text-xs font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
