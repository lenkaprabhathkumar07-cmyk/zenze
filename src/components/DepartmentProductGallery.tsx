import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../lib/format';
import { isGirlsParentSection, isMensParentSection } from '../shared/gender';
import {
  DEFAULT_READY_TO_WEAR_FILTERS,
  countActiveFilters,
  extractAvailableBrands,
  filterAndSortReadyToWearProducts,
  normalizeReadyToWearFilters,
  type ReadyToWearFilterState,
} from '../shared/readyToWearFilters';
import type { Product } from '../shared/types';
import { ReadyToWearFilterBar } from './ReadyToWearFilterBar';
import { SmartImage } from './SmartImage';

interface DepartmentProductGalleryProps {
  department: 'Mens' | 'Girls';
  readyMadeOnly?: boolean;
}

function getProductImage(product: Product): string {
  const firstAvailableVariant = product.variants.find((v) => v.isEnabled && v.images?.length > 0);
  return firstAvailableVariant?.images?.[0] || product.primaryImages?.[0] || '';
}

function getProductPrice(product: Product): number {
  const basePrice = Number(product.priceBreakdown?.unitTotal ?? 0);
  return Number.isFinite(basePrice) && basePrice >= 0 ? basePrice : 0;
}

function isReadyMadeVariantAvailable(
  product: Product,
  variant: Product['variants'][number] | undefined
): boolean {
  return Boolean(
    variant &&
      variant.isEnabled &&
      !variant.isOutOfStock &&
      (product.productType === 'custom_stitching' ||
        variant.inventory.some((inv) => inv.isEnabled !== false && inv.stockQty > 0))
  );
}

function GirlsReadyMadeCard({ product }: { product: Product }) {
  const { navigate, addToCart } = useStore();
  const firstAvailableIdx = product.variants.findIndex((v) =>
    isReadyMadeVariantAvailable(product, v)
  );
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(() =>
    firstAvailableIdx >= 0 ? firstAvailableIdx : 0
  );

  useEffect(() => {
    const idx = product.variants.findIndex((v) => isReadyMadeVariantAvailable(product, v));
    setSelectedVariantIdx(idx >= 0 ? idx : 0);
  }, [product.id]);

  const activeVariant = product.variants[selectedVariantIdx] || product.variants[0];
  const displayImage = activeVariant?.images?.[0] || product.primaryImages?.[0] || '';
  const activeVariantAvailable = isReadyMadeVariantAvailable(product, activeVariant);

  const baseComparisonVariant =
    (firstAvailableIdx >= 0 ? product.variants[firstAvailableIdx] : product.variants[0]) ||
    product.variants[0];
  const variantDelta = activeVariant
    ? activeVariant.priceAdjustment - (baseComparisonVariant?.priceAdjustment ?? 0)
    : 0;
  const displayPrice = Math.max(0, getProductPrice(product) + variantDelta);

  const availableSizes = activeVariant && activeVariantAvailable
    ? activeVariant.inventory
        .filter((inv) => inv.isEnabled !== false && (product.productType === 'custom_stitching' || inv.stockQty > 0))
        .map((inv) => inv.sizeCode)
    : [];

  const [selectedSize, setSelectedSize] = useState<string>(() => availableSizes[0] || '');
  useEffect(() => {
    if (!availableSizes.includes(selectedSize)) {
      setSelectedSize(availableSizes[0] || '');
    }
  }, [product.id, selectedVariantIdx, availableSizes.join('|')]);

  return (
    <article className="group flex flex-col w-full min-w-0 h-full">
      <button
        type="button"
        onClick={() => navigate(`/product/${product.slug}`)}
        className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border bg-[#F5EEE8] dark:bg-[#191618] border-[#EAE0D7] dark:border-[#2B2629] group-hover:border-[#D4B475]/75 group-hover:shadow-[0_18px_40px_-24px_rgba(140,104,52,0.3)] transition-all duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4B475] text-left"
      >
        <SmartImage
          src={displayImage}
          alt={product.name}
          className="w-full h-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
      </button>

      <div className="pt-3.5 sm:pt-4 flex-1 flex flex-col justify-between gap-2.5 min-w-0">
        <div className="space-y-2 min-w-0">
          <button
            type="button"
            onClick={() => navigate(`/product/${product.slug}`)}
            className="block w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4B475] rounded"
          >
            {product.brand?.trim() && (
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A6D32] dark:text-[#D4B475] truncate">
                {product.brand.trim()}
              </p>
            )}
            <h2 className="text-[13px] sm:text-[15px] font-medium text-[#141413] dark:text-[#FAF9F7] leading-snug line-clamp-2 group-hover:text-[#8A6D32] dark:group-hover:text-[#E8CE96] transition-colors">
              {product.name}
            </h2>
          </button>

          <div className="flex items-center gap-2.5">
            <span className="h-px w-4 bg-[#D4B475]/70 transition-all duration-300 group-hover:w-7 group-hover:bg-[#D4B475]" />
            <p className="font-mono-tabular text-sm sm:text-[15px] font-semibold text-[#141413] dark:text-[#FAF9F7]">
              {formatINR(displayPrice)}
            </p>
          </div>

          {product.variants.length > 0 && (
            <div className="flex items-center flex-wrap gap-1.5">
              {product.variants.map((variant, idx) => {
                const avail = isReadyMadeVariantAvailable(product, variant);
                const label = variant.colorName.trim() || `Colour ${idx + 1}`;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    disabled={!avail}
                    onClick={() => {
                      if (avail) setSelectedVariantIdx(idx);
                    }}
                    title={avail ? label : `${label} (Out of Stock)`}
                    aria-label={avail ? `Select ${label}` : `${label} Out of Stock`}
                    className={`w-4 h-4 rounded-full border transition-transform ${
                      !avail
                        ? 'opacity-35 cursor-not-allowed border-[#DC2626]/60'
                        : idx === selectedVariantIdx
                          ? 'scale-110 ring-2 ring-[#141413] dark:ring-[#F5F3EE] ring-offset-1 ring-offset-[#FCF9F6] dark:ring-offset-[#0F0E10] border-black/25 dark:border-white/25 cursor-pointer'
                          : 'border-black/25 dark:border-white/25 hover:scale-110 cursor-pointer'
                    }`}
                    style={{ backgroundColor: variant.colorHex }}
                  />
                );
              })}
              {activeVariant?.colorName?.trim() && (
                <span className="text-[11px] text-[#7A7368] dark:text-[#A39F97] truncate max-w-full">
                  {activeVariant.colorName}
                  {!activeVariantAvailable ? ' · Out of Stock' : ''}
                </span>
              )}
            </div>
          )}

          {availableSizes.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1">
              {availableSizes.map((sz) => {
                const isSelected = selectedSize === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSelectedSize(sz)}
                    className={`min-w-[26px] px-1.5 py-0.5 text-[10px] font-mono-tabular font-medium rounded border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#141413] bg-[#141413] text-[#FAF9F7] dark:border-[#F5F3EE] dark:bg-[#F5F3EE] dark:text-[#141413]'
                        : 'border-[#E6DBD0] dark:border-[#2C282B] bg-[#FFFFFF] dark:bg-[#171518] text-[#141413] dark:text-[#FAF9F7] hover:border-[#D4B475]'
                    }`}
                  >
                    {sz}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
              Out of Stock
            </p>
          )}
        </div>

        <button
          type="button"
          disabled={!activeVariantAvailable || !activeVariant || !selectedSize}
          onClick={() => {
            if (!activeVariant || !selectedSize) return;
            addToCart({
              product,
              variantId: activeVariant.id,
              colorName: activeVariant.colorName || 'Signature',
              colorHex: activeVariant.colorHex,
              colorImage: displayImage,
              sizeCode: selectedSize,
              quantity: 1,
              fabricSelected: product.fabricName || 'Standard',
              urgentStitching: false,
              premiumPackaging: false,
              customizationNotes: '',
            });
          }}
          className="w-full min-h-[38px] px-3 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white text-[11px] sm:text-xs font-semibold tracking-[0.06em] uppercase inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
          <span>{activeVariantAvailable && selectedSize ? 'ADD TO CART' : 'Out of Stock'}</span>
        </button>
      </div>
    </article>
  );
}

export function DepartmentProductGallery({
  department,
  readyMadeOnly = false,
}: DepartmentProductGalleryProps) {
  const { route, products, loadingStore, navigate, getPageState, setPageState } = useStore();
  const isGirls = department === 'Girls';
  const stateKey = isGirls ? 'girls_gallery_search' : 'mens_gallery_search';
  const filterStateKey = isGirls ? 'girls_gallery_filters' : 'mens_gallery_filters';

  const [search, setSearch] = useState(() => getPageState(stateKey, ''));
  const [filters, setFilters] = useState<ReadyToWearFilterState>(() =>
    normalizeReadyToWearFilters(
      getPageState<ReadyToWearFilterState>(filterStateKey, DEFAULT_READY_TO_WEAR_FILTERS)
    )
  );
  const activeRouteRef = useRef(route);

  useEffect(() => {
    if (activeRouteRef.current !== route) {
      activeRouteRef.current = route;
      setSearch(getPageState(stateKey, ''));
      setFilters(
        normalizeReadyToWearFilters(
          getPageState<ReadyToWearFilterState>(filterStateKey, DEFAULT_READY_TO_WEAR_FILTERS)
        )
      );
      return;
    }
    setPageState(stateKey, search);
    setPageState(filterStateKey, filters);
  }, [route, search, filters, stateKey, filterStateKey, getPageState, setPageState]);

  // Strictly real database products belonging to this department only — zero cross-category mixing.
  const departmentProducts = useMemo(() => {
    return products.filter((p) => {
      if (p.isPublished === false) return false;
      if (readyMadeOnly && p.productType !== 'ready_to_ship') return false;
      return isGirls
        ? isGirlsParentSection(p.parentSection)
        : isMensParentSection(p.parentSection);
    });
  }, [products, isGirls, readyMadeOnly]);

  // Dynamic brands from actual uploaded products in this Ready-to-Wear gallery only.
  const availableBrands = useMemo(
    () => extractAvailableBrands(departmentProducts),
    [departmentProducts]
  );

  const { products: filteredProducts, hasVerifiedBestSellers } = useMemo(
    () =>
      filterAndSortReadyToWearProducts(departmentProducts, filters, search, {
        matchColorAndFabricInSearch: isGirls && readyMadeOnly,
      }),
    [departmentProducts, filters, search, isGirls, readyMadeOnly]
  );

  const activeFilterCount = countActiveFilters(filters);
  const isEmptyBestSellers =
    filters.sort === 'best_sellers' && !hasVerifiedBestSellers;

  const handleClearAllFilters = () => {
    setFilters({ ...DEFAULT_READY_TO_WEAR_FILTERS, brands: [], sizes: [] });
  };

  const searchPlaceholder = isGirls ? "Search girls' dresses..." : "Search men's clothing...";
  const searchLabel = isGirls ? "Search girls' dresses by name" : "Search men's clothing by name";

  return (
    <div
      className={`min-h-[calc(100dvh-4rem)] w-full ${
        isGirls
          ? 'bg-[#FCF9F6] dark:bg-[#0F0E10]'
          : 'bg-[#FAF9F7] dark:bg-[#0E0E10]'
      } text-[#141413] dark:text-[#F5F3EE]`}
    >
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-6 sm:pt-12 pb-14 sm:pb-24 space-y-6 sm:space-y-12">
        {/* Element 1: Clean Search Bar + Adjacent Amazon-Style Filter Button */}
        <ReadyToWearFilterBar
          isGirls={isGirls}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder={searchPlaceholder}
          searchLabel={searchLabel}
          filters={filters}
          availableBrands={availableBrands}
          onApplyFilters={setFilters}
          onClearAllFilters={handleClearAllFilters}
          resultCount={filteredProducts.length}
        />

        {/* Element 2: Uploaded Product Gallery */}
        {loadingStore && products.length === 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-10">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="space-y-3 animate-pulse">
                <div className="aspect-[3/4] w-full rounded-xl bg-[#ECE7DE] dark:bg-[#1B1B20]" />
                <div className="h-3.5 w-3/4 rounded bg-[#ECE7DE] dark:bg-[#1B1B20]" />
                <div className="h-3.5 w-1/3 rounded bg-[#ECE7DE] dark:bg-[#1B1B20]" />
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="max-w-md mx-auto py-16 px-6 text-center space-y-4">
            <div className="flex items-center justify-center gap-3">
              <span className="h-px w-10 bg-[#D4B475]/55" />
              <span className="w-1.5 h-1.5 rotate-45 bg-[#D4B475]" />
              <span className="h-px w-10 bg-[#D4B475]/55" />
            </div>
            <p className="font-display text-2xl font-medium text-[#141413] dark:text-[#FAF9F7]">
              {isEmptyBestSellers
                ? 'No verified Best Sellers yet'
                : search.trim() || activeFilterCount > 0
                  ? 'No Products Found'
                  : isGirls
                    ? "No girls' dresses available yet"
                    : "No men's products available yet"}
            </p>
            {isEmptyBestSellers && (
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Best Sellers are ranked strictly from completed and delivered customer orders.
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {isEmptyBestSellers && (
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, sort: 'featured' }))}
                  className="inline-flex items-center justify-center min-h-[40px] px-5 rounded-full bg-[#8C1D2F] hover:bg-[#731625] text-white text-xs font-medium tracking-[0.12em] uppercase transition-colors cursor-pointer"
                >
                  Show Featured
                </button>
              )}
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="inline-flex items-center justify-center min-h-[40px] px-5 rounded-full border border-[#D4B475]/60 hover:bg-[#D4B475]/10 text-xs font-medium tracking-[0.14em] uppercase text-[#8A6D32] dark:text-[#E8CE96] transition-colors cursor-pointer"
                >
                  Clear All Filters
                </button>
              )}
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="inline-flex items-center justify-center min-h-[40px] px-5 rounded-full border border-[#D4B475]/60 hover:bg-[#D4B475]/10 text-xs font-medium tracking-[0.14em] uppercase text-[#8A6D32] dark:text-[#E8CE96] transition-colors cursor-pointer"
                >
                  Clear Search
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-6 sm:gap-x-6 sm:gap-y-10 lg:gap-x-7 lg:gap-y-12">
            {filteredProducts.map((product) => {
              if (isGirls && readyMadeOnly) {
                return <GirlsReadyMadeCard key={product.id} product={product} />;
              }
              const imageSrc = getProductImage(product);
              const price = getProductPrice(product);
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => navigate(`/product/${product.slug}`)}
                  className="group text-left flex flex-col w-full min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4B475] rounded-xl"
                >
                  <div
                    className={`relative aspect-[3/4] w-full overflow-hidden rounded-xl border transition-all duration-300 ${
                      isGirls
                        ? 'bg-[#F5EEE8] dark:bg-[#191618] border-[#EAE0D7] dark:border-[#2B2629] group-hover:border-[#D4B475]/75 group-hover:shadow-[0_18px_40px_-24px_rgba(140,104,52,0.3)]'
                        : 'bg-[#F0ECE4] dark:bg-[#17171B] border-[#E7E2D8] dark:border-[#27272C] group-hover:border-[#D4B475]/75 group-hover:shadow-[0_18px_40px_-24px_rgba(20,20,19,0.28)]'
                    }`}
                  >
                    <SmartImage
                      src={imageSrc}
                      alt={product.name}
                      className="w-full h-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                    />
                  </div>

                  <div className="pt-3.5 sm:pt-4 space-y-1.5 min-w-0">
                    {product.brand?.trim() && (
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A6D32] dark:text-[#D4B475] truncate">
                        {product.brand.trim()}
                      </p>
                    )}
                    <h2 className="text-[13px] sm:text-[15px] font-medium text-[#141413] dark:text-[#FAF9F7] leading-snug line-clamp-2 group-hover:text-[#8A6D32] dark:group-hover:text-[#E8CE96] transition-colors">
                      {product.name}
                    </h2>
                    <div className="flex items-center gap-2.5">
                      <span className="h-px w-4 bg-[#D4B475]/70 transition-all duration-300 group-hover:w-7 group-hover:bg-[#D4B475]" />
                      <p className="font-mono-tabular text-sm sm:text-[15px] font-semibold text-[#141413] dark:text-[#FAF9F7]">
                        {formatINR(price)}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
