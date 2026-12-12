import React, { useEffect, useMemo, useState } from 'react';
import { Compass, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import type { Product } from '../shared/types';

export type ShopPageMode = 'shop' | 'explore' | 'new_in';

export function ShopPage({
  mode,
  isCategoriesView = false,
}: {
  mode?: ShopPageMode;
  isCategoriesView?: boolean;
}) {
  const effectiveMode: ShopPageMode = mode || (isCategoriesView ? 'explore' : 'shop');
  const {
    route,
    products,
    categories,
    offerSections,
    activeOffers,
    navigate,
    customerToken,
    recentlyViewedIds,
  } = useStore();
  const [recommendedProducts, setRecommendedProducts] = useState<Product[]>([]);
  const [recommendBasis, setRecommendBasis] = useState('');

  const queryParams = useMemo(() => {
    const idx = route.indexOf('?');
    return new URLSearchParams(idx >= 0 ? route.slice(idx) : '');
  }, [route]);

  const [search, setSearch] = useState(queryParams.get('search') || '');
  const [typeFilter, setTypeFilter] = useState<string>(queryParams.get('type') || 'all');
  const [sectionFilter, setSectionFilter] = useState<string>(queryParams.get('section') || 'all');
  const [categoryFilter, setCategoryFilter] = useState<string>(queryParams.get('category') || 'all');
  const [collectionFilter, setCollectionFilter] = useState<string>(queryParams.get('collection') || 'all');
  const [colorFilter, setColorFilter] = useState<string>('all');
  const [sizeFilter, setSizeFilter] = useState<string>('all');
  const [priceRangeFilter, setPriceRangeFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>(queryParams.get('tag') || '');
  const [newInScope, setNewInScope] = useState<'all_recent' | 'tagged_only'>('all_recent');
  const [sortBy, setSortBy] = useState<string>(
    effectiveMode === 'new_in' ? 'newest' : queryParams.get('sort') || 'featured'
  );
  const [offerFilter, setOfferFilter] = useState<string>(queryParams.get('offer') || '');
  const [offerSectionFilter, setOfferSectionFilter] = useState<string>(
    queryParams.get('offerSection') || ''
  );

  useEffect(() => {
    setSearch(queryParams.get('search') || '');
    setTypeFilter(queryParams.get('type') || 'all');
    setSectionFilter(queryParams.get('section') || 'all');
    setCategoryFilter(queryParams.get('category') || 'all');
    setCollectionFilter(queryParams.get('collection') || 'all');
    setOfferFilter(queryParams.get('offer') || '');
    setOfferSectionFilter(queryParams.get('offerSection') || '');
    setTagFilter(queryParams.get('tag') || '');
    setSortBy(effectiveMode === 'new_in' ? 'newest' : queryParams.get('sort') || 'featured');
    if (effectiveMode !== 'new_in') {
      setNewInScope('all_recent');
    }
  }, [queryParams, effectiveMode]);

  useEffect(() => {
    let visitorKey = '';
    try {
      visitorKey = window.localStorage.getItem('zenze_task_session_id') || '';
    } catch {
      visitorKey = '';
    }
    const viewedParam = recentlyViewedIds.join(',');
    const deptParam = sectionFilter !== 'all' ? sectionFilter : '';
    apiRequest<{ products: Product[]; basisSummary: string }>(
      `/api/recommendations?viewedIds=${encodeURIComponent(viewedParam)}&visitorKey=${encodeURIComponent(visitorKey)}&department=${encodeURIComponent(deptParam)}&limit=4`,
      { token: customerToken || undefined }
    )
      .then((res) => {
        setRecommendedProducts(res.products || []);
        setRecommendBasis(res.basisSummary || '');
      })
      .catch(() => {});
  }, [customerToken, recentlyViewedIds, sectionFilter]);

  const availableColors = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      for (const v of p.variants) {
        if (!map.has(v.colorName)) map.set(v.colorName, v.colorHex);
      }
    }
    return Array.from(map.entries());
  }, [products]);

  const availableSizes = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      for (const v of p.variants) {
        for (const inv of v.inventory) {
          if (inv.stockQty > 0 && inv.sizeCode) set.add(inv.sizeCode);
        }
      }
    }
    return Array.from(set);
  }, [products]);

  const availableCollections = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      const col = String(p.collectionName || '').trim();
      if (col) {
        counts.set(col, (counts.get(col) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [products]);

  const activeOfferObj = useMemo(
    () => (offerFilter ? activeOffers.find((o) => String(o.id) === offerFilter) || null : null),
    [offerFilter, activeOffers]
  );

  const activeOfferSectionObj = useMemo(
    () =>
      offerSectionFilter
        ? offerSections.find((s) => s.sectionKey === offerSectionFilter) || null
        : null,
    [offerSectionFilter, offerSections]
  );

  const filtered = useMemo(() => {
    let list = [...products];
    if (effectiveMode === 'new_in' && newInScope === 'tagged_only') {
      list = list.filter((p) => p.isNewArrival);
    }
    if (activeOfferObj) {
      if (activeOfferObj.products.length > 0) {
        const assignedIds = new Set(activeOfferObj.products.map((p) => p.productId));
        list = list.filter((p) => assignedIds.has(p.id));
      } else if (activeOfferObj.targetSection !== 'banner_only') {
        const matchedSec = offerSections.find((s) => s.sectionKey === activeOfferObj.targetSection);
        if (matchedSec) {
          const secIds = new Set(matchedSec.products.map((p) => p.id));
          list = list.filter((p) => secIds.has(p.id));
        }
      }
    } else if (activeOfferSectionObj) {
      const secIds = new Set(activeOfferSectionObj.products.map((p) => p.id));
      list = list.filter((p) => secIds.has(p.id));
    }
    if (typeFilter !== 'all') {
      list = list.filter((p) => p.productType === typeFilter);
    }
    if (sectionFilter !== 'all') {
      list = list.filter((p) => p.parentSection.toLowerCase() === sectionFilter.toLowerCase());
    }
    if (categoryFilter !== 'all') {
      const matchedCat = categories.find(
        (c) => String(c.id) === categoryFilter || c.slug.toLowerCase() === categoryFilter.toLowerCase()
      );
      if (matchedCat) {
        list = list.filter((p) => p.categoryId === matchedCat.id);
      } else {
        list = list.filter((p) => String(p.categoryId) === categoryFilter);
      }
    }
    if (collectionFilter !== 'all') {
      list = list.filter((p) => p.collectionName.toLowerCase() === collectionFilter.toLowerCase());
    }
    if (colorFilter !== 'all') {
      list = list.filter((p) =>
        p.variants.some((v) => v.colorName.toLowerCase() === colorFilter.toLowerCase())
      );
    }
    if (sizeFilter !== 'all') {
      list = list.filter((p) =>
        p.variants.some((v) =>
          v.inventory.some((inv) => inv.sizeCode.toLowerCase() === sizeFilter.toLowerCase() && inv.stockQty > 0)
        )
      );
    }
    if (priceRangeFilter === 'under_999') {
      list = list.filter((p) => p.priceBreakdown.unitTotal <= 999);
    } else if (priceRangeFilter === '1000_2499') {
      list = list.filter((p) => p.priceBreakdown.unitTotal >= 1000 && p.priceBreakdown.unitTotal <= 2499);
    } else if (priceRangeFilter === '2500_4999') {
      list = list.filter((p) => p.priceBreakdown.unitTotal >= 2500 && p.priceBreakdown.unitTotal <= 4999);
    } else if (priceRangeFilter === '5000_plus') {
      list = list.filter((p) => p.priceBreakdown.unitTotal >= 5000);
    }
    if (tagFilter.trim()) {
      const target = tagFilter.trim().toLowerCase();
      list = list.filter((p) => (p.styleTags || []).some((t) => t.toLowerCase() === target));
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.fabricName.toLowerCase().includes(q) ||
          p.collectionName.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          (p.styleTags || []).some((t) => t.toLowerCase().includes(q))
      );
    }
    if (sortBy === 'price_asc') {
      list.sort((a, b) => a.priceBreakdown.unitTotal - b.priceBreakdown.unitTotal);
    } else if (sortBy === 'price_desc') {
      list.sort((a, b) => b.priceBreakdown.unitTotal - a.priceBreakdown.unitTotal);
    } else if (sortBy === 'newest') {
      list.sort((a, b) => {
        const ta = Date.parse(a.createdAt || '') || 0;
        const tb = Date.parse(b.createdAt || '') || 0;
        if (tb !== ta) return tb - ta;
        if (b.id !== a.id) return b.id - a.id;
        return a.isNewArrival === b.isNewArrival ? 0 : a.isNewArrival ? -1 : 1;
      });
    }
    return list;
  }, [
    products,
    categories,
    effectiveMode,
    newInScope,
    activeOfferObj,
    activeOfferSectionObj,
    offerSections,
    typeFilter,
    sectionFilter,
    categoryFilter,
    collectionFilter,
    colorFilter,
    sizeFilter,
    priceRangeFilter,
    tagFilter,
    search,
    sortBy,
  ]);

  const clearFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setSectionFilter('all');
    setCategoryFilter('all');
    setCollectionFilter('all');
    setColorFilter('all');
    setSizeFilter('all');
    setPriceRangeFilter('all');
    setTagFilter('');
    setOfferFilter('');
    setOfferSectionFilter('');
    setNewInScope('all_recent');
    setSortBy(effectiveMode === 'new_in' ? 'newest' : 'featured');
    navigate(
      effectiveMode === 'explore' ? '/explore' : effectiveMode === 'new_in' ? '/new-in' : '/shop'
    );
  };

  const hasActiveFilters =
    Boolean(search) ||
    typeFilter !== 'all' ||
    sectionFilter !== 'all' ||
    categoryFilter !== 'all' ||
    collectionFilter !== 'all' ||
    colorFilter !== 'all' ||
    sizeFilter !== 'all' ||
    priceRangeFilter !== 'all' ||
    Boolean(tagFilter) ||
    Boolean(offerFilter) ||
    Boolean(offerSectionFilter) ||
    (effectiveMode === 'new_in' && newInScope !== 'all_recent');

  return (
    <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-10">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E8E4DC] dark:border-[#27272C]">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs text-[#8C1D2F] dark:text-[#E06D7E] font-medium mb-1">
            {effectiveMode === 'explore' && <Compass className="w-3.5 h-3.5" />}
            {effectiveMode === 'new_in' && <Sparkles className="w-3.5 h-3.5" />}
            <span>
              {effectiveMode === 'explore'
                ? 'Fashion Discovery'
                : effectiveMode === 'new_in'
                  ? 'Just Landed · Newest First'
                  : 'ZENZE Collection'}
            </span>
          </p>
          <h1 className="font-display text-[clamp(1.75rem,4vw,2.5rem)] font-semibold text-[#141413] dark:text-[#F5F3EE] text-balance leading-[1.1]">
            {effectiveMode === 'explore'
              ? 'Explore Categories, Collections & Edits'
              : effectiveMode === 'new_in'
                ? 'New In — Latest Arrivals'
                : 'Shop All Dresses & Bespoke Designs'}
          </h1>
        </div>
        <p className="text-xs font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
          Showing {filtered.length} of {products.length} pieces
        </p>
      </div>

      {/* NEW IN Scope Selector */}
      {effectiveMode === 'new_in' && (
        <div className="pt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE6] dark:bg-[#1B1B20] border border-[#E8E4DC] dark:border-[#27272C] max-w-full">
            <button
              type="button"
              onClick={() => setNewInScope('all_recent')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                newInScope === 'all_recent'
                  ? 'bg-[#FFFFFF] dark:bg-[#141416] text-[#141413] dark:text-[#F5F3EE] shadow-xs'
                  : 'text-[#6B6862] dark:text-[#A39F97]'
              }`}
            >
              All Recently Added ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setNewInScope('tagged_only')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                newInScope === 'tagged_only'
                  ? 'bg-[#FFFFFF] dark:bg-[#141416] text-[#141413] dark:text-[#F5F3EE] shadow-xs'
                  : 'text-[#6B6862] dark:text-[#A39F97]'
              }`}
            >
              New Arrival Highlights ({products.filter((p) => p.isNewArrival).length})
            </button>
          </div>
          <span className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Sorted chronologically by newest release first
          </span>
        </div>
      )}

      {/* EXPLORE DISCOVERY BLOCKS */}
      {effectiveMode === 'explore' && (
        <div className="space-y-8 py-6 border-b border-[#E8E4DC] dark:border-[#27272C]">
          {/* Categories Discovery Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Categories
              </h2>
              {categoryFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                >
                  Show All Categories
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
              {categories.map((cat) => {
                const count = products.filter((p) => p.categoryId === cat.id).length;
                const active =
                  categoryFilter === String(cat.id) ||
                  categoryFilter.toLowerCase() === cat.slug.toLowerCase();
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(active ? 'all' : String(cat.id))}
                    className={`group text-left rounded-xl border overflow-hidden transition-all cursor-pointer ${
                      active
                        ? 'border-[#8C1D2F] dark:border-[#E06D7E] bg-[#FFFFFF] dark:bg-[#19191F] ring-1 ring-[#8C1D2F]/30'
                        : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F]/50'
                    }`}
                  >
                    <div className="aspect-[4/3] w-full bg-[#EFECE6] dark:bg-[#1E1E24] overflow-hidden">
                      <SmartImage
                        src={cat.imageUrl || ''}
                        alt={cat.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <div className="p-3 space-y-0.5">
                      <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] truncate">
                        {cat.parentSection} · <span className="font-mono-tabular">{count}</span>
                      </div>
                      <h3 className="text-xs sm:text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] line-clamp-1">
                        {cat.name}
                      </h3>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fashion Collections & Atelier Labels */}
          {availableCollections.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Fashion Collections & Labels
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCollectionFilter('all')}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    collectionFilter === 'all'
                      ? 'bg-[#8C1D2F] text-white border-[#8C1D2F]'
                      : 'bg-[#FFFFFF] dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8] hover:border-[#8C1D2F]'
                  }`}
                >
                  All Labels
                </button>
                {availableCollections.map((col) => {
                  const active = collectionFilter.toLowerCase() === col.name.toLowerCase();
                  return (
                    <button
                      key={col.name}
                      type="button"
                      onClick={() => setCollectionFilter(active ? 'all' : col.name)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#8C1D2F] text-white border-[#8C1D2F]'
                          : 'bg-[#FFFFFF] dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F]'
                      }`}
                    >
                      {col.name} <span className="opacity-70 font-mono-tabular">({col.count})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Shopping Sections */}
          <div className="space-y-2.5">
            <h2 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Shopping Sections
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setTypeFilter(typeFilter === 'ready_to_ship' ? 'all' : 'ready_to_ship')
                }
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  typeFilter === 'ready_to_ship'
                    ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] border-[#141413]'
                    : 'bg-[#FFFFFF] dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]'
                }`}
              >
                Ready-to-Ship
              </button>
              <button
                type="button"
                onClick={() =>
                  setTypeFilter(typeFilter === 'custom_stitching' ? 'all' : 'custom_stitching')
                }
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  typeFilter === 'custom_stitching'
                    ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] border-[#141413]'
                    : 'bg-[#FFFFFF] dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]'
                }`}
              >
                Custom-Stitching
              </button>
              {offerSections.map((sec) => {
                const active = offerSectionFilter === sec.sectionKey;
                return (
                  <button
                    key={sec.sectionKey}
                    type="button"
                    onClick={() => setOfferSectionFilter(active ? '' : sec.sectionKey)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#8C1D2F] text-white border-[#8C1D2F]'
                        : 'bg-[#FFFFFF] dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]'
                    }`}
                  >
                    {sec.title}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="py-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-4 relative">
          <Search className="w-4 h-4 text-[#6B6862] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by dress, fabric, collection, or style..."
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:border-[#8C1D2F]"
          />
        </div>

        <div className="lg:col-span-8 flex flex-wrap items-center gap-2 sm:gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs text-[#6B6862] dark:text-[#A39F97] mr-1">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filter:</span>
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by product type"
            className="min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
          >
            <option value="all">All Types</option>
            <option value="ready_to_ship">Ready-to-Ship</option>
            <option value="custom_stitching">Custom-Stitching</option>
          </select>

          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            aria-label="Filter by department"
            className="min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
          >
            <option value="all">All Departments</option>
            <option value="Womens">Women's Fashion</option>
            <option value="Mens">Men's Fashion</option>
            <option value="Kids">Kids Fashion</option>
            <option value="Traditional">Traditional Wear</option>
            <option value="Special">Special Collections</option>
          </select>

          <select
            value={colorFilter}
            onChange={(e) => setColorFilter(e.target.value)}
            aria-label="Filter by colour"
            className="min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
          >
            <option value="all">All Colours</option>
            {availableColors.map(([cName]) => (
              <option key={cName} value={cName}>
                {cName}
              </option>
            ))}
          </select>

          <select
            value={sizeFilter}
            onChange={(e) => setSizeFilter(e.target.value)}
            aria-label="Filter by size"
            className="min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
          >
            <option value="all">All Sizes</option>
            {availableSizes.map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>

          <select
            value={priceRangeFilter}
            onChange={(e) => setPriceRangeFilter(e.target.value)}
            aria-label="Filter by price range"
            className="min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
          >
            <option value="all">All Prices</option>
            <option value="under_999">Under ₹999</option>
            <option value="1000_2499">₹1,000 – ₹2,499</option>
            <option value="2500_4999">₹2,500 – ₹4,999</option>
            <option value="5000_plus">₹5,000+</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort products"
            className="min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
          >
            <option value="featured">Featured</option>
            <option value="newest">Newest First</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 min-h-[40px] px-3 py-2 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-16 sm:py-20 px-4 text-center border border-[#E8E4DC] dark:border-[#27272C] rounded-xl bg-[#FFFFFF] dark:bg-[#16161A] mt-4">
          <p className="font-display text-2xl text-[#141413] dark:text-[#F5F3EE] mb-2">
            No matching pieces found
          </p>
          <p className="text-sm text-[#6B6862] dark:text-[#A39F97] mb-6">
            Adjust your filters or explore our complete Ready-to-Ship and Custom-Stitching wardrobe.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="min-h-[42px] px-5 py-2.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
          >
            Clear All Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-11 pt-4">
          {filtered.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}

      {/* Personalized Recommendations Shelf */}
      {recommendedProducts.length > 0 && (
        <section className="mt-14 pt-10 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8C1D2F] dark:text-[#E06D7E]">
              Curated Selection
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE] mt-0.5">
              Recommended for You
            </h2>
            {recommendBasis && (
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5">{recommendBasis}</p>
            )}
          </div>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6">
            {recommendedProducts.map((product) => (
              <ProductCard key={`shop-rec-${product.id}`} product={product} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
