import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Scissors, Search, SlidersHorizontal, X } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { useStore } from '../context/StoreContext';
import { isGirlsParentSection } from '../shared/gender';
import type { FashionSectionConfig, Product } from '../shared/types';

function matchWomensInstantProducts(
  section: FashionSectionConfig,
  womensProducts: Product[]
): Product[] {
  const fVal = section.filterValue.trim().toLowerCase();
  if (section.filterType === 'flag') {
    if (fVal === 'istrending') return womensProducts.filter((p) => p.isTrending);
    if (fVal === 'isnewarrival') return womensProducts.filter((p) => p.isNewArrival);
    if (fVal === 'isbestseller') return womensProducts.filter((p) => p.isBestSeller);
  }
  if (section.filterType === 'price_tier') {
    if (fVal === 'premium') return womensProducts.filter((p) => p.priceBreakdown.unitTotal >= 4500);
    if (fVal === 'budget') return womensProducts.filter((p) => p.priceBreakdown.unitTotal < 4500);
  }
  if (section.filterType === 'tag') {
    return womensProducts.filter(
      (p) =>
        (p.styleTags || []).some((t) => t.toLowerCase() === fVal) ||
        p.categoryName.toLowerCase().includes(fVal) ||
        p.name.toLowerCase().includes(fVal) ||
        p.collectionName.toLowerCase().includes(fVal)
    );
  }
  return womensProducts;
}

export function WomensInstantPage() {
  const { products, categories, fashionSections, fashionConfig, navigate, route, getPageState, setPageState } = useStore();

  const [search, setSearch] = useState(() => getPageState('womens_instant_search', ''));
  const [categoryFilter, setCategoryFilter] = useState(() => getPageState('womens_instant_cat', 'all'));
  const [sizeFilter, setSizeFilter] = useState(() => getPageState('womens_instant_size', 'all'));
  const [colorFilter, setColorFilter] = useState(() => getPageState('womens_instant_color', 'all'));
  const [priceFilter, setPriceFilter] = useState(() => getPageState('womens_instant_price', 'all'));
  const [sortBy, setSortBy] = useState(() => getPageState('womens_instant_sort', 'featured'));
  const activeRouteRef = useRef(route);

  useEffect(() => {
    if (activeRouteRef.current !== route) {
      activeRouteRef.current = route;
      setSearch(getPageState('womens_instant_search', ''));
      setCategoryFilter(getPageState('womens_instant_cat', 'all'));
      setSizeFilter(getPageState('womens_instant_size', 'all'));
      setColorFilter(getPageState('womens_instant_color', 'all'));
      setPriceFilter(getPageState('womens_instant_price', 'all'));
      setSortBy(getPageState('womens_instant_sort', 'featured'));
      return;
    }
    setPageState('womens_instant_search', search);
    setPageState('womens_instant_cat', categoryFilter);
    setPageState('womens_instant_size', sizeFilter);
    setPageState('womens_instant_color', colorFilter);
    setPageState('womens_instant_price', priceFilter);
    setPageState('womens_instant_sort', sortBy);
  }, [route, search, categoryFilter, sizeFilter, colorFilter, priceFilter, sortBy, getPageState, setPageState]);

  const womensProducts = useMemo(() => {
    return products.filter((p) => isGirlsParentSection(p.parentSection));
  }, [products]);

  const featuredTraditionalDresses = useMemo(() => {
    const ready = womensProducts.filter((p) => p.productType === 'ready_to_ship');
    return [...ready]
      .sort((a, b) => {
        const aTrad = String(a.productCode || '').startsWith('ZNZ-GT-') ? 0 : 1;
        const bTrad = String(b.productCode || '').startsWith('ZNZ-GT-') ? 0 : 1;
        if (aTrad !== bTrad) return aTrad - bTrad;
        const aReal = a.isDemo ? 1 : 0;
        const bReal = b.isDemo ? 1 : 0;
        if (aReal !== bReal) return aReal - bReal;
        return a.id - b.id;
      })
      .slice(0, 10);
  }, [womensProducts]);

  const womensCategories = useMemo(() => {
    const coreSlugsOrder = [
      'kurtis',
      'kurta-sets',
      'co-ord-sets',
      'western-dresses',
      'party-wear',
      'tops-bottom-wear',
      'maxi-dresses',
      'lehengas',
      'sarees',
      'jumpsuits',
      'stitching-dresses',
    ];
    return categories
      .filter((c) => c.isActive && isGirlsParentSection(c.parentSection))
      .sort((a, b) => {
        const ai = coreSlugsOrder.indexOf(a.slug.toLowerCase());
        const bi = coreSlugsOrder.indexOf(b.slug.toLowerCase());
        if (ai !== -1 && bi !== -1) return ai - bi;
        if (ai !== -1) return -1;
        if (bi !== -1) return 1;
        return a.displayOrder - b.displayOrder || a.id - b.id;
      });
  }, [categories]);

  const womensReadyCategories = useMemo(
    () => womensCategories.filter((c) => c.slug.toLowerCase() !== 'stitching-dresses'),
    [womensCategories]
  );

  const activeSections = useMemo(() => {
    return fashionSections
      .filter((s) => s.department === 'Womens_Instant' && s.isActive)
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }, [fashionSections]);

  const availableSizes = useMemo(() => {
    const set = new Set<string>();
    for (const p of womensProducts) {
      for (const v of p.variants) {
        for (const inv of v.inventory) {
          if (inv.stockQty > 0 && inv.sizeCode) set.add(inv.sizeCode);
        }
      }
    }
    return Array.from(set);
  }, [womensProducts]);

  const availableColors = useMemo(() => {
    const set = new Set<string>();
    for (const p of womensProducts) {
      for (const v of p.variants) {
        if (v.colorName) set.add(v.colorName);
      }
    }
    return Array.from(set);
  }, [womensProducts]);

  const hasFilter =
    Boolean(search.trim()) ||
    categoryFilter !== 'all' ||
    sizeFilter !== 'all' ||
    colorFilter !== 'all' ||
    priceFilter !== 'all' ||
    sortBy !== 'featured';

  const filteredProducts = useMemo(() => {
    let list = [...womensProducts];
    if (categoryFilter !== 'all') {
      list = list.filter((p) => String(p.categoryId) === categoryFilter);
    }
    if (sizeFilter !== 'all') {
      list = list.filter((p) =>
        p.variants.some((v) =>
          v.inventory.some((inv) => inv.sizeCode.toLowerCase() === sizeFilter.toLowerCase() && inv.stockQty > 0)
        )
      );
    }
    if (colorFilter !== 'all') {
      list = list.filter((p) =>
        p.variants.some((v) => v.colorName.toLowerCase() === colorFilter.toLowerCase())
      );
    }
    if (priceFilter === 'under_1999') {
      list = list.filter((p) => p.priceBreakdown.unitTotal <= 1999);
    } else if (priceFilter === '2000_4999') {
      list = list.filter((p) => p.priceBreakdown.unitTotal >= 2000 && p.priceBreakdown.unitTotal <= 4999);
    } else if (priceFilter === '5000_plus') {
      list = list.filter((p) => p.priceBreakdown.unitTotal >= 5000);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.fabricName.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          (p.styleTags || []).some((t) => t.toLowerCase().includes(q))
      );
    }
    if (sortBy === 'price_asc') {
      list.sort((a, b) => a.priceBreakdown.unitTotal - b.priceBreakdown.unitTotal);
    } else if (sortBy === 'price_desc') {
      list.sort((a, b) => b.priceBreakdown.unitTotal - a.priceBreakdown.unitTotal);
    } else if (sortBy === 'newest') {
      list.sort((a, b) => (a.isNewArrival === b.isNewArrival ? b.id - a.id : a.isNewArrival ? -1 : 1));
    }
    return list;
  }, [womensProducts, categoryFilter, sizeFilter, colorFilter, priceFilter, search, sortBy]);

  const clearAll = () => {
    setSearch('');
    setCategoryFilter('all');
    setSizeFilter('all');
    setColorFilter('all');
    setPriceFilter('all');
    setSortBy('featured');
  };

  return (
    <div className="bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] pb-16">
      {/* Header */}
      <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-6 border-b border-[#E8E4DC] dark:border-[#27272C]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <h1 className="font-display text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-[1.1]">
              {fashionConfig.instantTitle}
            </h1>
            <p className="text-sm text-[#6B6862] dark:text-[#A39F97]">
              {fashionConfig.instantSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
              {womensProducts.length} Live Silhouettes
            </span>
            <button
              type="button"
              onClick={() => navigate('/womens/stitch')}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white text-xs font-semibold cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Switch to Stitch My Dress</span>
            </button>
          </div>
        </div>
      </section>

      {/* Filter Toolbar + Section Jump Chips */}
      <section className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF]/80 dark:bg-[#141417]/80 backdrop-blur-sm">
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-4 space-y-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {womensCategories.map((cat) => (
              <button
                key={`cat-link-${cat.id}`}
                type="button"
                onClick={() => navigate(`/girls/category/${encodeURIComponent(cat.slug)}`)}
                className="min-h-[34px] px-3 py-1 rounded-md border border-[#8C1D2F]/30 bg-[#FFF8F8] dark:bg-[#231518] text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E] hover:bg-[#8C1D2F] hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {cat.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {activeSections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => {
                  const el = document.getElementById(`womens-sec-${sec.sectionKey}`);
                  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#18181D] text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] hover:border-[#8C1D2F] hover:text-[#141413] dark:hover:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {sec.title}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
            <div className="lg:col-span-4 relative">
              <Search className="w-4 h-4 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Kurtis, Sarees, Anarkalis, Party Wear..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            <div className="lg:col-span-8 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs text-[#6B6862] dark:text-[#A39F97]">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filter:</span>
              </span>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="all">All Categories</option>
                {womensReadyCategories.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value)}
                aria-label="Filter by size"
                className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="all">All Sizes</option>
                {availableSizes.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={colorFilter}
                onChange={(e) => setColorFilter(e.target.value)}
                aria-label="Filter by colour"
                className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="all">All Colours</option>
                {availableColors.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={priceFilter}
                onChange={(e) => setPriceFilter(e.target.value)}
                aria-label="Filter by price"
                className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="all">All Prices</option>
                <option value="under_1999">Under ₹1,999</option>
                <option value="2000_4999">₹2,000 – ₹4,999</option>
                <option value="5000_plus">₹5,000+ (Premium)</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort dresses"
                className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="featured">Featured</option>
                <option value="newest">Newest First</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>

              {hasFilter && (
                <button
                  type="button"
                  onClick={clearAll}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-8 sm:pt-10 space-y-12 sm:space-y-14">
        {hasFilter ? (
          <section className="space-y-6">
            <div className="flex items-end justify-between border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
              <div>
                <p className="text-xs text-[#8C1D2F] dark:text-[#E06D7E] font-medium">Instant Order Filter</p>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold">
                  Showing {filteredProducts.length} Dresses
                </h2>
              </div>
            </div>
            {filteredProducts.length === 0 ? (
              <div className="p-8 sm:p-10 text-center rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3">
                <p className="font-display text-xl font-semibold">No dresses matched your selected filters</p>
                <button
                  type="button"
                  onClick={clearAll}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-10">
                {filteredProducts.map((product) => (
                  <ProductCard key={product.id} product={product} showDescription />
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            {featuredTraditionalDresses.length > 0 && (
              <section className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8C1D2F] dark:text-[#E06D7E]">
                      Ready-Made Collection · Cash on Delivery
                    </p>
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold">
                      Indian Traditional Girls&apos; Dresses ({featuredTraditionalDresses.length})
                    </h2>
                    <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                      Ready-to-ship ethnic silhouettes — choose your size and click Order for instant Cash on Delivery ordering.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-10">
                  {featuredTraditionalDresses.map((product) => (
                    <ProductCard key={`trad-${product.id}`} product={product} showDescription />
                  ))}
                </div>
              </section>
            )}

            {activeSections.map((sec) => {
              const matched = matchWomensInstantProducts(sec, womensProducts);
              return (
                <section key={sec.id} id={`womens-sec-${sec.sectionKey}`} className="scroll-mt-24 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-semibold">{sec.title}</h2>
                      {sec.subtitle && (
                        <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                          {sec.subtitle}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        sec.filterType === 'tag'
                          ? navigate(`/shop?section=Girls&tag=${encodeURIComponent(sec.filterValue)}`)
                          : navigate('/shop?section=Girls')
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer shrink-0"
                    >
                      <span>Explore {sec.title}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {matched.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF]/60 dark:bg-[#16161A]/60 flex flex-wrap items-center justify-between gap-4">
                      <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97]">
                        No ready-to-order pieces tagged in <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">{sec.title}</span> yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate('/womens/stitch')}
                        className="text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                      >
                        Want this bespoke? Visit Stitch My Dress →
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-10">
                      {matched.slice(0, 8).map((product) => (
                        <ProductCard key={`${sec.id}-${product.id}`} product={product} showDescription />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
