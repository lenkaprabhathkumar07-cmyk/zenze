import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { ProductCard } from '../components/ProductCard';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { isMensParentSection } from '../shared/gender';
import type { FashionSectionConfig, Product } from '../shared/types';

function matchMensSectionProducts(section: FashionSectionConfig, mensProducts: Product[]): Product[] {
  const fVal = section.filterValue.trim().toLowerCase();
  if (section.filterType === 'flag') {
    if (fVal === 'istrending') return mensProducts.filter((p) => p.isTrending);
    if (fVal === 'isnewarrival') return mensProducts.filter((p) => p.isNewArrival);
    if (fVal === 'isbestseller') return mensProducts.filter((p) => p.isBestSeller);
  }
  if (section.filterType === 'product_type') {
    return mensProducts.filter((p) => p.productType.toLowerCase() === fVal);
  }
  if (section.filterType === 'recommended') {
    return mensProducts.slice(0, 6);
  }
  if (section.filterType === 'tag') {
    return mensProducts.filter(
      (p) =>
        (p.styleTags || []).some((t) => t.toLowerCase() === fVal) ||
        p.categoryName.toLowerCase().includes(fVal) ||
        p.name.toLowerCase().includes(fVal) ||
        p.collectionName.toLowerCase().includes(fVal)
    );
  }
  return mensProducts;
}

export function MensFashionPage() {
  const {
    route,
    products,
    fashionConfig,
    fashionSections,
    homepageBanners,
    navigate,
    navigateBannerDestination,
    getPageState,
    setPageState,
  } = useStore();

  const [search, setSearch] = useState(() => getPageState('mens_search', ''));
  const [sizeFilter, setSizeFilter] = useState(() => getPageState('mens_size', 'all'));
  const [priceFilter, setPriceFilter] = useState(() => getPageState('mens_price', 'all'));
  const activeRouteRef = useRef(route);

  useEffect(() => {
    if (activeRouteRef.current !== route) {
      activeRouteRef.current = route;
      setSearch(getPageState('mens_search', ''));
      setSizeFilter(getPageState('mens_size', 'all'));
      setPriceFilter(getPageState('mens_price', 'all'));
      return;
    }
    setPageState('mens_search', search);
    setPageState('mens_size', sizeFilter);
    setPageState('mens_price', priceFilter);
  }, [route, search, sizeFilter, priceFilter, getPageState, setPageState]);

  const mensHeroBanner = useMemo(
    () => homepageBanners.find((b) => b.placement === 'mens_hero') || null,
    [homepageBanners]
  );
  const mensPromoBanners = useMemo(
    () => homepageBanners.filter((b) => b.placement === 'mens_promo'),
    [homepageBanners]
  );

  // Strictly real DB products belonging to Men's department (never mixes Girls/Women's clothing)
  const mensProducts = useMemo(() => {
    return products.filter((p) => isMensParentSection(p.parentSection));
  }, [products]);

  const activeSections = useMemo(() => {
    return fashionSections
      .filter((s) => s.department === 'Mens' && s.isActive)
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }, [fashionSections]);

  const availableSizes = useMemo(() => {
    const set = new Set<string>();
    for (const p of mensProducts) {
      for (const v of p.variants) {
        for (const inv of v.inventory) {
          if (inv.stockQty > 0 && inv.sizeCode) set.add(inv.sizeCode);
        }
      }
    }
    return Array.from(set);
  }, [mensProducts]);

  const hasQuickFilter = Boolean(search.trim()) || sizeFilter !== 'all' || priceFilter !== 'all';

  const filteredMensProducts = useMemo(() => {
    let list = [...mensProducts];
    if (sizeFilter !== 'all') {
      list = list.filter((p) =>
        p.variants.some((v) =>
          v.inventory.some((inv) => inv.sizeCode.toLowerCase() === sizeFilter.toLowerCase() && inv.stockQty > 0)
        )
      );
    }
    if (priceFilter === 'under_999') {
      list = list.filter((p) => p.priceBreakdown.unitTotal <= 999);
    } else if (priceFilter === '1000_2999') {
      list = list.filter((p) => p.priceBreakdown.unitTotal >= 1000 && p.priceBreakdown.unitTotal <= 2999);
    } else if (priceFilter === '3000_plus') {
      list = list.filter((p) => p.priceBreakdown.unitTotal >= 3000);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.fabricName.toLowerCase().includes(q) ||
          (p.styleTags || []).some((t) => t.toLowerCase().includes(q))
      );
    }
    return list;
  }, [mensProducts, search, sizeFilter, priceFilter]);

  const heroTitle = mensHeroBanner?.title || fashionConfig.mensHeroTitle;
  const heroSubtitle = mensHeroBanner?.subtitle || fashionConfig.mensHeroSubtitle;

  return (
    <div className="bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]">
      {/* 1. MEN'S HERO BANNER (Clean text-only editorial surface) */}
      <section className="bg-[#FFFFFF] dark:bg-[#121216] text-[#141413] dark:text-[#F5F3EE] border-b border-[#E8E4DC] dark:border-[#27272C]">
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 lg:py-14 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#8C1D2F] dark:text-[#E06D7E]">
              <BrandLogo variant="submark" imgClassName="h-4" />
              <span>ZENZE · MEN&apos;S FASHION</span>
            </div>
            <h1 className="font-display text-[clamp(1.85rem,4.5vw,3rem)] font-semibold text-[#141413] dark:text-[#F5F3EE] text-balance leading-[1.1]">
              {heroTitle}
            </h1>
            <p className="text-sm sm:text-base text-[#57544F] dark:text-[#B5B0A8] max-w-xl leading-relaxed">
              {heroSubtitle}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1.5">
              {mensHeroBanner ? (
                <button
                  type="button"
                  onClick={() => navigateBannerDestination(mensHeroBanner)}
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 sm:px-5 py-2.5 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white dark:hover:bg-[#8C1D2F] dark:hover:text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <span>{mensHeroBanner.buttonText || 'Explore Featured'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/shop?section=Mens')}
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 sm:px-5 py-2.5 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white dark:hover:bg-[#8C1D2F] dark:hover:text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <span>Shop All Menswear ({mensProducts.length})</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/style-select')}
                className="min-h-[42px] px-3.5 sm:px-4 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#18181D] text-xs font-medium text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] transition-colors cursor-pointer"
              >
                Change Style (Boy / Girl)
              </button>
              <button
                type="button"
                onClick={() => navigate('/womens')}
                className="min-h-[42px] px-3.5 sm:px-4 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#18181D] text-xs font-medium text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] transition-colors cursor-pointer"
              >
                Switch to Girls&apos; Fashion
              </button>
            </div>
          </div>

          <div className="text-xs font-mono-tabular text-[#6B6862] dark:text-[#A39F97] shrink-0">
            {mensProducts.length} Live Men&apos;s Pieces · {activeSections.length} Curated Edits
          </div>
        </div>
      </section>

      {/* Optional Men's Promotional Banners */}
      {mensPromoBanners.length > 0 && (
        <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {mensPromoBanners.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => navigateBannerDestination(b)}
                className="group relative min-h-[168px] rounded-xl overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] text-white text-left cursor-pointer flex items-end"
              >
                {b.bannerImage && (
                  <SmartImage
                    src={b.bannerImage}
                    alt={b.title}
                    className="absolute inset-0 w-full h-full object-cover opacity-75 group-hover:scale-105 transition-transform duration-500"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-r from-[#0E0E10]/90 via-[#0E0E10]/60 to-transparent" />
                <div className="relative z-10 p-5 w-full flex flex-col justify-between gap-3 max-w-md">
                  <div className="space-y-1">
                    <h2 className="font-display text-xl sm:text-2xl font-semibold">{b.title}</h2>
                    {b.subtitle && <p className="text-xs text-[#D6D1C7] line-clamp-2">{b.subtitle}</p>}
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                    <span>{b.buttonText || 'Explore Edit'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Quick Category Jump Strip + Filter Toolbar */}
      <div className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF]/80 dark:bg-[#141417]/80 backdrop-blur-sm">
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-4 space-y-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {activeSections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => {
                  const el = document.getElementById(`mens-sec-${sec.sectionKey}`);
                  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#18181D] text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] hover:border-[#8C1D2F] hover:text-[#141413] dark:hover:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {sec.title}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Men's Shirts, Bandhgalas, Kurtas..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]"
              />
            </div>

            <div className="md:col-span-7 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs text-[#6B6862] dark:text-[#A39F97]">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Refine:</span>
              </span>
              <select
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value)}
                aria-label="Filter Men's size"
                className="min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="all">All Sizes</option>
                {availableSizes.map((s) => (
                  <option key={s} value={s}>
                    Size {s}
                  </option>
                ))}
              </select>

              <select
                value={priceFilter}
                onChange={(e) => setPriceFilter(e.target.value)}
                aria-label="Filter Men's price"
                className="min-h-[40px] max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="all">All Prices</option>
                <option value="under_999">Under ₹999</option>
                <option value="1000_2999">₹1,000 – ₹2,999</option>
                <option value="3000_plus">₹3,000+</option>
              </select>

              {hasQuickFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setSizeFilter('all');
                    setPriceFilter('all');
                  }}
                  className="inline-flex items-center gap-1 min-h-[38px] px-2 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Filtered Results View vs Editorial Section Showcase */}
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-12 sm:space-y-14">
        {hasQuickFilter ? (
          <section className="space-y-6">
            <div className="flex items-end justify-between border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
              <div>
                <p className="text-xs text-[#8C1D2F] dark:text-[#E06D7E] font-medium">Filtered Results</p>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold">
                  Men's Collection ({filteredMensProducts.length})
                </h2>
              </div>
            </div>
            {filteredMensProducts.length === 0 ? (
              <div className="p-8 sm:p-10 text-center rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
                <p className="font-display text-xl font-semibold mb-2">No matching men's items found</p>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                  Try clearing filters or browsing the full Men's showcase below.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-10">
                {filteredMensProducts.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            )}
          </section>
        ) : (
          activeSections.map((sec) => {
            const matched = matchMensSectionProducts(sec, mensProducts);
            return (
              <section key={sec.id} id={`mens-sec-${sec.sectionKey}`} className="scroll-mt-24 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
                  <div>
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      {sec.title}
                    </h2>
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
                        ? navigate(`/shop?section=Mens&tag=${encodeURIComponent(sec.filterValue)}`)
                        : navigate('/shop?section=Mens')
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
                      New releases for <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">{sec.title}</span> will appear here once published from the ZENZE catalog.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/shop?section=Mens')}
                      className="text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                    >
                      View Available Menswear
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-10">
                    {matched.slice(0, 8).map((product) => (
                      <ProductCard key={`${sec.id}-${product.id}`} product={product} />
                    ))}
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
