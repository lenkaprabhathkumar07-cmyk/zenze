import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Compass, Flame, Search, SlidersHorizontal, X } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { isGirlsParentSection, isMensParentSection, resolveDepartmentGender } from '../shared/gender';
import type { Product } from '../shared/types';

export type ShopPageMode = 'shop' | 'explore';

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
    tailorDesigns,
    offerSections,
    activeOffers,
    fashionConfig,
    updateFashionPreference,
    navigate,
    customerToken,
    recentlyViewedIds,
    getPageState,
    setPageState,
  } = useStore();
  const [recommendedProducts, setRecommendedProducts] = useState<Product[]>([]);
  const [recommendBasis, setRecommendBasis] = useState('');

  const queryParams = useMemo(() => {
    const idx = route.indexOf('?');
    return new URLSearchParams(idx >= 0 ? route.slice(idx) : '');
  }, [route]);

  const normalizeSectionParam = (raw: string | null) => {
    if (!raw) return 'all';
    const lower = raw.trim().toLowerCase();
    if (lower === 'womens' || lower === 'women' || lower === 'girls' || lower === 'girl') return 'Girls';
    if (lower === 'mens' || lower === 'men' || lower === 'boys' || lower === 'boy') return 'Mens';
    return raw;
  };

  const exploreGender: 'boys' | 'girls' | null = useMemo(() => {
    if (effectiveMode !== 'explore') return null;
    const raw = (queryParams.get('section') || '').trim().toLowerCase();
    if (raw === 'boys' || raw === 'boy' || raw === 'mens' || raw === 'men') return 'boys';
    if (raw === 'girls' || raw === 'girl' || raw === 'womens' || raw === 'women') return 'girls';
    return null;
  }, [effectiveMode, queryParams]);

  const [search, setSearch] = useState(() => getPageState('shop_search', queryParams.get('search') || ''));
  const [typeFilter, setTypeFilter] = useState<string>(() =>
    getPageState('shop_type', queryParams.get('type') || 'all')
  );
  const [sectionFilter, setSectionFilter] = useState<string>(() =>
    effectiveMode === 'explore'
      ? exploreGender === 'boys'
        ? 'Mens'
        : exploreGender === 'girls'
          ? 'Girls'
          : 'all'
      : getPageState('shop_section', normalizeSectionParam(queryParams.get('section')))
  );
  const [categoryFilter, setCategoryFilter] = useState<string>(() =>
    getPageState('shop_category', queryParams.get('category') || 'all')
  );
  const [collectionFilter, setCollectionFilter] = useState<string>(() =>
    getPageState('shop_collection', queryParams.get('collection') || 'all')
  );
  const [colorFilter, setColorFilter] = useState<string>(() => getPageState('shop_color', 'all'));
  const [sizeFilter, setSizeFilter] = useState<string>(() => getPageState('shop_size', 'all'));
  const [priceRangeFilter, setPriceRangeFilter] = useState<string>(() => getPageState('shop_price', 'all'));
  const [tagFilter, setTagFilter] = useState<string>(() => getPageState('shop_tag', queryParams.get('tag') || ''));
  const [sortBy, setSortBy] = useState<string>(() =>
    getPageState('shop_sort', queryParams.get('sort') || 'featured')
  );
  const [offerFilter, setOfferFilter] = useState<string>(queryParams.get('offer') || '');
  const [offerSectionFilter, setOfferSectionFilter] = useState<string>(
    queryParams.get('offerSection') || ''
  );

  // In Explore mode, keep active section locked strictly to the URL gender selection
  const activeSectionFilter =
    effectiveMode === 'explore'
      ? exploreGender === 'boys'
        ? 'Mens'
        : exploreGender === 'girls'
          ? 'Girls'
          : 'all'
      : sectionFilter;

  const activeRouteRef = useRef(route);
  const prevExploreGenderRef = useRef<'boys' | 'girls' | null>(exploreGender);

  useEffect(() => {
    const genderChanged =
      effectiveMode === 'explore' && prevExploreGenderRef.current !== exploreGender;
    if (genderChanged) {
      prevExploreGenderRef.current = exploreGender;
      activeRouteRef.current = route;
      const nextSection =
        exploreGender === 'boys' ? 'Mens' : exploreGender === 'girls' ? 'Girls' : 'all';
      setSectionFilter(nextSection);
      setCategoryFilter('all');
      setCollectionFilter('all');
      setColorFilter('all');
      setSizeFilter('all');
      setTagFilter('');
      setOfferFilter('');
      setOfferSectionFilter('');
      setPageState('shop_category', 'all');
      setPageState('shop_collection', 'all');
      setPageState('shop_color', 'all');
      setPageState('shop_size', 'all');
      setPageState('shop_tag', '');
      return;
    }
    if (activeRouteRef.current !== route) {
      activeRouteRef.current = route;
      setSearch(getPageState('shop_search', queryParams.get('search') || ''));
      setTypeFilter(getPageState('shop_type', queryParams.get('type') || 'all'));
      setSectionFilter(
        effectiveMode === 'explore'
          ? exploreGender === 'boys'
            ? 'Mens'
            : exploreGender === 'girls'
              ? 'Girls'
              : 'all'
          : getPageState('shop_section', normalizeSectionParam(queryParams.get('section')))
      );
      setCategoryFilter(
        effectiveMode === 'explore'
          ? queryParams.get('category') || 'all'
          : getPageState('shop_category', queryParams.get('category') || 'all')
      );
      setCollectionFilter(
        effectiveMode === 'explore'
          ? queryParams.get('collection') || 'all'
          : getPageState('shop_collection', queryParams.get('collection') || 'all')
      );
      setOfferFilter(queryParams.get('offer') || '');
      setOfferSectionFilter(queryParams.get('offerSection') || '');
      setTagFilter(getPageState('shop_tag', queryParams.get('tag') || ''));
      setColorFilter(getPageState('shop_color', 'all'));
      setSizeFilter(getPageState('shop_size', 'all'));
      setPriceRangeFilter(getPageState('shop_price', 'all'));
      setSortBy(getPageState('shop_sort', queryParams.get('sort') || 'featured'));
      return;
    }
    setPageState('shop_search', search);
    setPageState('shop_type', typeFilter);
    if (effectiveMode !== 'explore') {
      setPageState('shop_section', sectionFilter);
    }
    setPageState('shop_category', categoryFilter);
    setPageState('shop_collection', collectionFilter);
    setPageState('shop_tag', tagFilter);
    setPageState('shop_sort', sortBy);
    setPageState('shop_color', colorFilter);
    setPageState('shop_size', sizeFilter);
    setPageState('shop_price', priceRangeFilter);
  }, [
    route,
    queryParams,
    effectiveMode,
    exploreGender,
    search,
    typeFilter,
    sectionFilter,
    categoryFilter,
    collectionFilter,
    tagFilter,
    sortBy,
    colorFilter,
    sizeFilter,
    priceRangeFilter,
    getPageState,
    setPageState,
  ]);

  useEffect(() => {
    let visitorKey = '';
    try {
      visitorKey = window.localStorage.getItem('zenze_task_session_id') || '';
    } catch {
      visitorKey = '';
    }
    const viewedParam = recentlyViewedIds.join(',');
    const deptParam = activeSectionFilter !== 'all' ? activeSectionFilter : '';
    apiRequest<{ products: Product[]; basisSummary: string }>(
      `/api/recommendations?viewedIds=${encodeURIComponent(viewedParam)}&visitorKey=${encodeURIComponent(visitorKey)}&department=${encodeURIComponent(deptParam)}&limit=4`,
      { token: customerToken || undefined }
    )
      .then((res) => {
        const list = res.products || [];
        if (effectiveMode === 'explore' && exploreGender) {
          const target = exploreGender === 'boys' ? 'Mens' : 'Girls';
          setRecommendedProducts(list.filter((p) => resolveDepartmentGender(p.parentSection) === target));
        } else {
          setRecommendedProducts(list);
        }
        setRecommendBasis(res.basisSummary || '');
      })
      .catch(() => {});
  }, [customerToken, recentlyViewedIds, activeSectionFilter, effectiveMode, exploreGender]);

  const mensCategories = useMemo(
    () => categories.filter((c) => isMensParentSection(c.parentSection)),
    [categories]
  );

  const girlsCategories = useMemo(() => {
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

  const approvedGirlsDesignsCount = useMemo(
    () =>
      tailorDesigns.filter(
        (d) => d.department === 'Womens' && d.approvalStatus === 'approved' && d.isActive !== false
      ).length,
    [tailorDesigns]
  );

  const kidsCategories = useMemo(
    () => categories.filter((c) => resolveDepartmentGender(c.parentSection) === 'Kids'),
    [categories]
  );

  const baseScopedProducts = useMemo(() => {
    if (effectiveMode === 'explore' && exploreGender) {
      const target = exploreGender === 'boys' ? 'Mens' : 'Girls';
      return products.filter((p) => resolveDepartmentGender(p.parentSection) === target);
    }
    return products;
  }, [products, effectiveMode, exploreGender]);

  // Popular & Best-Selling driven strictly by verified order sales (`unitsSold`), falling back to Admin best-seller highlight when no sales yet
  const popularBestSellingProducts = useMemo(() => {
    const withSales = baseScopedProducts
      .filter((p) => (p.unitsSold || 0) > 0)
      .sort((a, b) => (b.unitsSold || 0) - (a.unitsSold || 0) || b.id - a.id);
    if (withSales.length >= 4) {
      return withSales.slice(0, 8);
    }
    const flagged = baseScopedProducts.filter(
      (p) => p.isBestSeller && !withSales.some((ws) => ws.id === p.id)
    );
    return [...withSales, ...flagged].slice(0, 8);
  }, [baseScopedProducts]);

  const scopedForMeta = useMemo(() => {
    if (activeSectionFilter === 'all') return baseScopedProducts;
    const lowerSec = activeSectionFilter.toLowerCase();
    if (lowerSec === 'traditional' || lowerSec === 'special') {
      return baseScopedProducts.filter((p) => p.parentSection.toLowerCase() === lowerSec);
    }
    const targetGender = resolveDepartmentGender(activeSectionFilter);
    return baseScopedProducts.filter((p) => resolveDepartmentGender(p.parentSection) === targetGender);
  }, [baseScopedProducts, activeSectionFilter]);

  const availableColors = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of scopedForMeta) {
      for (const v of p.variants) {
        if (!map.has(v.colorName)) map.set(v.colorName, v.colorHex);
      }
    }
    return Array.from(map.entries());
  }, [scopedForMeta]);

  const availableSizes = useMemo(() => {
    const set = new Set<string>();
    for (const p of scopedForMeta) {
      for (const v of p.variants) {
        for (const inv of v.inventory) {
          if (inv.stockQty > 0 && inv.sizeCode) set.add(inv.sizeCode);
        }
      }
    }
    return Array.from(set);
  }, [scopedForMeta]);

  const availableCollections = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of scopedForMeta) {
      const col = String(p.collectionName || '').trim();
      if (col) {
        counts.set(col, (counts.get(col) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [scopedForMeta]);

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
    let list = [...baseScopedProducts];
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
    if (activeSectionFilter !== 'all') {
      const lowerSec = activeSectionFilter.toLowerCase();
      if (lowerSec === 'traditional' || lowerSec === 'special') {
        list = list.filter((p) => p.parentSection.toLowerCase() === lowerSec);
      } else {
        const targetGender = resolveDepartmentGender(activeSectionFilter);
        list = list.filter((p) => resolveDepartmentGender(p.parentSection) === targetGender);
      }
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
    } else if (sortBy === 'best_selling') {
      list.sort((a, b) => {
        const diff = (b.unitsSold || 0) - (a.unitsSold || 0);
        if (diff !== 0) return diff;
        if (a.isBestSeller !== b.isBestSeller) return a.isBestSeller ? -1 : 1;
        return b.id - a.id;
      });
    } else if (sortBy === 'low_selling') {
      list.sort((a, b) => {
        const diff = (a.unitsSold || 0) - (b.unitsSold || 0);
        if (diff !== 0) return diff;
        const ta = Date.parse(a.createdAt || '') || 0;
        const tb = Date.parse(b.createdAt || '') || 0;
        return tb - ta || b.id - a.id;
      });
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
    baseScopedProducts,
    categories,
    activeOfferObj,
    activeOfferSectionObj,
    offerSections,
    typeFilter,
    activeSectionFilter,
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
    if (effectiveMode !== 'explore') {
      setSectionFilter('all');
    }
    setCategoryFilter('all');
    setCollectionFilter('all');
    setColorFilter('all');
    setSizeFilter('all');
    setPriceRangeFilter('all');
    setTagFilter('');
    setOfferFilter('');
    setOfferSectionFilter('');
    setSortBy('featured');
    if (effectiveMode === 'explore' && exploreGender) {
      navigate(`/explore?section=${exploreGender}`);
    } else {
      navigate(effectiveMode === 'explore' ? '/explore' : '/shop');
    }
  };

  const hasActiveFilters =
    Boolean(search) ||
    typeFilter !== 'all' ||
    (effectiveMode !== 'explore' && sectionFilter !== 'all') ||
    categoryFilter !== 'all' ||
    collectionFilter !== 'all' ||
    colorFilter !== 'all' ||
    sizeFilter !== 'all' ||
    priceRangeFilter !== 'all' ||
    Boolean(tagFilter) ||
    Boolean(offerFilter) ||
    Boolean(offerSectionFilter);

  // EXPLORE GATE: Ask "Are you shopping for Boys or Girls?" before showing any catalog or categories
  if (effectiveMode === 'explore' && !exploreGender) {
    const handleExploreGenderSelect = async (choice: 'boys' | 'girls') => {
      try {
        await updateFashionPreference(choice === 'boys' ? 'Mens' : 'Womens');
      } catch {
        // preserve navigation even if preference sync fails
      }
      navigate(`/explore?section=${choice}`);
    };

    return (
      <section className="min-h-[calc(100dvh-8.5rem)] max-w-4xl mx-auto px-3 sm:px-6 py-6 sm:py-12 flex flex-col justify-center">
        <div className="text-center space-y-2 mb-6 sm:mb-9">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#8C1D2F] dark:text-[#E5C98B]">
            <Compass className="w-3.5 h-3.5" />
            <span>EXPLORE</span>
          </p>
          <h1 className="font-display text-[clamp(1.45rem,4vw,2.65rem)] font-semibold text-[#141413] dark:text-[#F5F3EE] text-balance leading-[1.12]">
            Are you shopping for Boys or Girls?
          </h1>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-6 items-stretch">
          {(
            [
              {
                id: 'boys' as const,
                label: 'BOYS',
                image: fashionConfig.boyImage,
                alt: 'Explore Boys fashion collection',
              },
              {
                id: 'girls' as const,
                label: 'GIRLS',
                image: fashionConfig.girlImage,
                alt: 'Explore Girls fashion collection',
              },
            ] as const
          ).map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => void handleExploreGenderSelect(card.id)}
              className="group flex flex-col w-full overflow-hidden rounded-xl sm:rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] shadow-md hover:shadow-xl hover:border-[#8C1D2F]/60 dark:hover:border-[#C8A46B] transition-all duration-200 ease-out active:scale-[0.98] hover:-translate-y-0.5 cursor-pointer text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C1D2F]"
            >
              <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24]">
                <SmartImage
                  src={card.image}
                  alt={card.alt}
                  className="w-full h-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                />
              </div>
              <div className="p-2.5 sm:p-5 space-y-1 flex-1 flex flex-col justify-center">
                <span className="font-display text-base min-[360px]:text-lg sm:text-2xl font-bold uppercase tracking-[0.1em] sm:tracking-[0.16em] text-[#141413] dark:text-[#F5F3EE]">
                  {card.label}
                </span>
                <span className="inline-flex items-center justify-center gap-1 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.1em] sm:tracking-[0.14em] text-[#8C1D2F] dark:text-[#E5C98B]">
                  <span>Explore</span>
                  <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 py-6 sm:py-10">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E8E4DC] dark:border-[#27272C]">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs text-[#8C1D2F] dark:text-[#E06D7E] font-medium mb-1">
            {effectiveMode === 'explore' && <Compass className="w-3.5 h-3.5" />}
            <span>
              {effectiveMode === 'explore'
                ? exploreGender === 'boys'
                  ? "Boys' Collection"
                  : "Girls' Collection"
                : 'ZENZE Collection'}
            </span>
          </p>
          <h1 className="font-display text-[clamp(1.75rem,4vw,2.5rem)] font-semibold text-[#141413] dark:text-[#F5F3EE] text-balance leading-[1.1]">
            {effectiveMode === 'explore'
              ? exploreGender === 'boys'
                ? "Explore Boys' Dresses & Styles"
                : "Explore Girls' Dresses & Styles"
              : 'Shop All Dresses & Bespoke Designs'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {effectiveMode === 'explore' && exploreGender && (
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EFECE6] dark:bg-[#1B1B20] border border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => {
                  void updateFashionPreference('Mens');
                  navigate('/explore?section=boys');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  exploreGender === 'boys'
                    ? 'bg-[#141413] text-white dark:bg-[#E5C98B] dark:text-[#141413]'
                    : 'text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-white'
                }`}
              >
                Boys
              </button>
              <button
                type="button"
                onClick={() => {
                  void updateFashionPreference('Womens');
                  navigate('/explore?section=girls');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  exploreGender === 'girls'
                    ? 'bg-[#8C1D2F] text-white dark:bg-[#E5C98B] dark:text-[#141413]'
                    : 'text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-white'
                }`}
              >
                Girls
              </button>
            </div>
          )}
          <p className="text-xs font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
            Showing {filtered.length} of {baseScopedProducts.length} pieces
          </p>
        </div>
      </div>

      {/* EXPLORE DISCOVERY BLOCKS (Strictly isolated to Boys OR Girls) */}
      {effectiveMode === 'explore' && exploreGender && (
        <div className="space-y-9 py-6 border-b border-[#E8E4DC] dark:border-[#27272C]">
          {/* Strictly Scoped Categories */}
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  {exploreGender === 'boys' ? "Boys' Categories" : "Girls' Categories"}
                </h2>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                  {exploreGender === 'boys'
                    ? "Showing only Boys' dresses and styles."
                    : "Showing only Girls' dresses and styles."}
                </p>
              </div>
              {(categoryFilter !== 'all' || sectionFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter('all');
                    setSectionFilter('all');
                  }}
                  className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                >
                  Show All Categories
                </button>
              )}
            </div>

            {exploreGender === 'boys' && mensCategories.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#141413] dark:text-[#F5F3EE]">
                    Men&apos;s Categories
                  </h3>
                  <button
                    type="button"
                    onClick={() => navigate('/mens')}
                    className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                  >
                    Enter Men&apos;s Section
                  </button>
                </div>
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {mensCategories.map((cat) => {
                    const count = products.filter(
                      (p) => p.categoryId === cat.id && isMensParentSection(p.parentSection)
                    ).length;
                    const active =
                      categoryFilter === String(cat.id) ||
                      categoryFilter.toLowerCase() === cat.slug.toLowerCase();
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          if (active) {
                            setCategoryFilter('all');
                          } else {
                            setSectionFilter('Mens');
                            setCategoryFilter(String(cat.id));
                          }
                        }}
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
                            Men · <span className="font-mono-tabular">{count}</span>
                          </div>
                          <h4 className="text-xs sm:text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] line-clamp-1">
                            {cat.name}
                          </h4>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {exploreGender === 'girls' && girlsCategories.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8C1D2F] dark:text-[#E06D7E]">
                    Girls&apos; Categories
                  </h3>
                  <button
                    type="button"
                    onClick={() => navigate('/womens')}
                    className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                  >
                    Enter Girls&apos; Section
                  </button>
                </div>
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {girlsCategories.map((cat) => {
                    const isStitching = cat.slug.toLowerCase() === 'stitching-dresses';
                    const count = isStitching
                      ? approvedGirlsDesignsCount
                      : products.filter(
                          (p) => p.categoryId === cat.id && isGirlsParentSection(p.parentSection)
                        ).length;
                    const active =
                      categoryFilter === String(cat.id) ||
                      categoryFilter.toLowerCase() === cat.slug.toLowerCase();
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => navigate(`/girls/category/${encodeURIComponent(cat.slug)}`)}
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
                            {isStitching ? 'Girls · Stitching' : 'Girls'} ·{' '}
                            <span className="font-mono-tabular">{count}</span>
                          </div>
                          <h4 className="text-xs sm:text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] line-clamp-1">
                            {cat.name}
                          </h4>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {false && kidsCategories.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#E8E4DC] dark:border-[#27272C] pb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#57544F] dark:text-[#B5B0A8]">
                    Kids Categories
                  </h3>
                </div>
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                  {kidsCategories.map((cat) => {
                    const count = products.filter((p) => p.categoryId === cat.id).length;
                    const active =
                      categoryFilter === String(cat.id) ||
                      categoryFilter.toLowerCase() === cat.slug.toLowerCase();
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          if (active) {
                            setCategoryFilter('all');
                          } else {
                            setSectionFilter('Kids');
                            setCategoryFilter(String(cat.id));
                          }
                        }}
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
                            Kids · <span className="font-mono-tabular">{count}</span>
                          </div>
                          <h4 className="text-xs sm:text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] line-clamp-1">
                            {cat.name}
                          </h4>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Fashion Collections & Atelier Labels */}
          {availableCollections.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Fashion Collections &amp; Labels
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

          {/* Popular & Best-Selling Shelf (Real Orders + Best-Seller Highlights) */}
          {popularBestSellingProducts.length > 0 && (
            <div className="space-y-4 pt-2">
              <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-[#8C1D2F] dark:text-[#E06D7E]">
                    <Flame className="w-3.5 h-3.5" />
                    <span>Popular &amp; Best-Selling</span>
                  </p>
                  <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE] mt-0.5">
                    Most Ordered by Customers
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSortBy('best_selling')}
                  className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                >
                  Sort Catalog by Best-Selling
                </button>
              </div>
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6">
                {popularBestSellingProducts.slice(0, 4).map((product) => (
                  <div key={`best-${product.id}`} className="space-y-1.5">
                    <ProductCard product={product} />
                    {(product.unitsSold || 0) > 0 && (
                      <p className="text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                        {product.unitsSold} verified {product.unitsSold === 1 ? 'order' : 'orders'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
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
            className="flex-1 min-w-[130px] sm:flex-none sm:min-w-0 min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
          >
            <option value="all">All Types</option>
            <option value="ready_to_ship">Ready-to-Ship</option>
            <option value="custom_stitching">Custom-Stitching</option>
          </select>

          {effectiveMode !== 'explore' && (
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              aria-label="Filter by department"
              className="flex-1 min-w-[130px] sm:flex-none sm:min-w-0 min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
            >
              <option value="all">All Departments</option>
              <option value="Girls">Girls&apos; Fashion</option>
              <option value="Mens">Men&apos;s Fashion</option>
              <option value="Kids">Kids Fashion</option>
              <option value="Traditional">Traditional Wear</option>
              <option value="Special">Special Collections</option>
            </select>
          )}

          <select
            value={colorFilter}
            onChange={(e) => setColorFilter(e.target.value)}
            aria-label="Filter by colour"
            className="flex-1 min-w-[130px] sm:flex-none sm:min-w-0 min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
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
            className="flex-1 min-w-[130px] sm:flex-none sm:min-w-0 min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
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
            className="flex-1 min-w-[130px] sm:flex-none sm:min-w-0 min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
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
            className="flex-1 min-w-[130px] sm:flex-none sm:min-w-0 min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
          >
            <option value="featured">Featured</option>
            <option value="best_selling">Popular &amp; Best-Selling</option>
            <option value="low_selling">Undiscovered / Fewest Orders</option>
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
