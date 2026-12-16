import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Scissors, Search, SlidersHorizontal, X } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { SmartImage } from '../components/SmartImage';
import { StitchingDressesCatalog } from '../components/StitchingDressesCatalog';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { isGirlsParentSection } from '../shared/gender';
import type { Category, Product } from '../shared/types';

const GIRLS_CATEGORY_SLUGS_ORDER = [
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

export function GirlsCategoryPage({ slug }: { slug: string }) {
  const { products, categories, tailorDesigns, navigate, loadingStore } = useStore();

  const normalizedSlug = slug.trim().toLowerCase();

  const girlsCategories = useMemo(
    () =>
      categories
        .filter((c) => c.isActive && isGirlsParentSection(c.parentSection))
        .sort((a, b) => {
          const ai = GIRLS_CATEGORY_SLUGS_ORDER.indexOf(a.slug.toLowerCase());
          const bi = GIRLS_CATEGORY_SLUGS_ORDER.indexOf(b.slug.toLowerCase());
          if (ai !== -1 && bi !== -1) return ai - bi;
          if (ai !== -1) return -1;
          if (bi !== -1) return 1;
          return a.displayOrder - b.displayOrder || a.id - b.id;
        }),
    [categories]
  );

  const matchedCategory = useMemo(
    () => girlsCategories.find((c) => c.slug.toLowerCase() === normalizedSlug) || null,
    [girlsCategories, normalizedSlug]
  );

  const approvedGirlsDesignsCount = useMemo(
    () =>
      tailorDesigns.filter(
        (d) => d.department === 'Womens' && d.approvalStatus === 'approved' && d.isActive !== false
      ).length,
    [tailorDesigns]
  );

  const [fetchedCategory, setFetchedCategory] = useState<Category | null>(null);
  const [fetchedProducts, setFetchedProducts] = useState<Product[] | null>(null);
  const [fetching, setFetching] = useState(false);

  const [search, setSearch] = useState('');
  const [sizeFilter, setSizeFilter] = useState('all');
  const [colorFilter, setColorFilter] = useState('all');
  const [priceFilter, setPriceFilter] = useState('all');
  const [sortBy, setSortBy] = useState('featured');

  useEffect(() => {
    setSearch('');
    setSizeFilter('all');
    setColorFilter('all');
    setPriceFilter('all');
    setSortBy('featured');
    setFetchedCategory(null);
    setFetchedProducts(null);
  }, [normalizedSlug]);

  useEffect(() => {
    let cancelled = false;
    setFetching(true);
    apiRequest<{ category: Category; products: Product[] }>(
      `/api/girls/categories/${encodeURIComponent(normalizedSlug)}`
    )
      .then((res) => {
        if (!cancelled) {
          setFetchedCategory(res.category);
          setFetchedProducts(res.products || []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFetchedCategory(null);
          setFetchedProducts(null);
        }
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [normalizedSlug, products.length]);

  const activeCategory = matchedCategory || fetchedCategory;
  const isStitchingCategory =
    (activeCategory?.slug || normalizedSlug).toLowerCase() === 'stitching-dresses';

  const categoryProducts = useMemo(() => {
    if (!activeCategory || isStitchingCategory) return [];
    const base =
      fetchedProducts !== null
        ? fetchedProducts
        : products.filter(
            (p) => p.categoryId === activeCategory.id && isGirlsParentSection(p.parentSection)
          );
    return base.filter(
      (p) =>
        p.categoryId === activeCategory.id &&
        isGirlsParentSection(p.parentSection) &&
        p.isPublished !== false
    );
  }, [activeCategory, isStitchingCategory, fetchedProducts, products]);

  const availableSizes = useMemo(() => {
    const set = new Set<string>();
    for (const p of categoryProducts) {
      for (const v of p.variants) {
        for (const inv of v.inventory) {
          if (inv.stockQty > 0 && inv.sizeCode) set.add(inv.sizeCode);
        }
      }
    }
    return Array.from(set);
  }, [categoryProducts]);

  const availableColors = useMemo(() => {
    const set = new Set<string>();
    for (const p of categoryProducts) {
      for (const v of p.variants) {
        if (v.colorName.trim()) set.add(v.colorName);
      }
    }
    return Array.from(set);
  }, [categoryProducts]);

  const hasFilter =
    Boolean(search.trim()) ||
    sizeFilter !== 'all' ||
    colorFilter !== 'all' ||
    priceFilter !== 'all' ||
    sortBy !== 'featured';

  const filteredProducts = useMemo(() => {
    let list = [...categoryProducts];
    if (sizeFilter !== 'all') {
      list = list.filter((p) =>
        p.variants.some((v) =>
          v.inventory.some(
            (inv) => inv.sizeCode.toLowerCase() === sizeFilter.toLowerCase() && inv.stockQty > 0
          )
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
      list = list.filter(
        (p) => p.priceBreakdown.unitTotal >= 2000 && p.priceBreakdown.unitTotal <= 4999
      );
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
          p.collectionName.toLowerCase().includes(q) ||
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
  }, [categoryProducts, sizeFilter, colorFilter, priceFilter, search, sortBy]);

  const clearFilters = () => {
    setSearch('');
    setSizeFilter('all');
    setColorFilter('all');
    setPriceFilter('all');
    setSortBy('featured');
  };

  if (!activeCategory && (loadingStore || fetching)) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#6B6862] dark:text-[#A39F97] text-xs uppercase tracking-[0.2em]">
        Loading Girls Category...
      </div>
    );
  }

  if (!activeCategory) {
    return (
      <div className="min-h-[60vh] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] px-4 sm:px-6 py-16">
        <div className="max-w-xl mx-auto p-8 rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-center space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8C1D2F] dark:text-[#E06D7E]">
            ZENZE · Girls&apos; Collection
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold">
            Category Not Found
          </h1>
          <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97]">
            This Girls category is currently unavailable or inactive.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/womens')}
              className="min-h-[40px] px-5 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-semibold cursor-pointer"
            >
              Girls&apos; Section
            </button>
            <button
              type="button"
              onClick={() => navigate('/womens/instant')}
              className="min-h-[40px] px-5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] text-xs font-semibold hover:border-[#8C1D2F] cursor-pointer"
            >
              Browse Instant Order
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] pb-16">
      {/* Category Header */}
      <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-6 border-b border-[#E8E4DC] dark:border-[#27272C]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex items-start gap-4">
            {activeCategory.imageUrl && (
              <div className="hidden sm:block w-16 h-20 rounded-xl overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0">
                <SmartImage
                  src={activeCategory.imageUrl}
                  alt={activeCategory.name}
                  className="w-full h-full object-cover object-top"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8C1D2F] dark:text-[#E06D7E]">
                <span>
                  {isStitchingCategory
                    ? "ZENZE · Girls' Bespoke Stitching"
                    : "ZENZE · Girls' Ready-to-Shop"}
                </span>
              </div>
              <h1 className="font-display text-[clamp(1.75rem,4vw,2.65rem)] font-semibold leading-[1.1]">
                {activeCategory.name}
              </h1>
              {activeCategory.description && (
                <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] max-w-2xl">
                  {activeCategory.description}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span className="text-xs font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
              {isStitchingCategory
                ? `${approvedGirlsDesignsCount} ${approvedGirlsDesignsCount === 1 ? 'Design' : 'Designs'}`
                : `${categoryProducts.length} ${categoryProducts.length === 1 ? 'Product' : 'Products'}`}
            </span>
            <button
              type="button"
              onClick={() => navigate('/womens/instant')}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] text-xs font-medium cursor-pointer"
            >
              Ready-Made Dresses
            </button>
            <button
              type="button"
              onClick={() => navigate('/womens/stitch')}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white text-xs font-semibold cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Stitch My Dress</span>
            </button>
          </div>
        </div>
      </section>

      {/* Girls Category Switcher + Filter Toolbar */}
      <section className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF]/85 dark:bg-[#141417]/85 backdrop-blur-sm">
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-4 space-y-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {girlsCategories.map((cat) => {
              const isCurrent = cat.id === activeCategory.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => navigate(`/girls/category/${encodeURIComponent(cat.slug)}`)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    isCurrent
                      ? 'bg-[#8C1D2F] border-[#8C1D2F] text-white'
                      : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#18181D] text-[#57544F] dark:text-[#B5B0A8] hover:border-[#8C1D2F] hover:text-[#141413] dark:hover:text-[#F5F3EE]'
                  }`}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>

          {!isStitchingCategory && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-4 relative">
                <Search className="w-4 h-4 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Search in ${activeCategory.name}...`}
                  className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div className="lg:col-span-8 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs text-[#6B6862] dark:text-[#A39F97]">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filter:</span>
                </span>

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
                  <option value="5000_plus">₹5,000+</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  aria-label="Sort products"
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
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Main Content: Dedicated Stitching Dresses Catalog vs Ready-Made Product Grid */}
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-8 sm:pt-10">
        {isStitchingCategory ? (
          <StitchingDressesCatalog />
        ) : filteredProducts.length === 0 ? (
          <div className="p-8 sm:p-12 text-center rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
            <h2 className="font-display text-xl sm:text-2xl font-semibold">
              {hasFilter
                ? `No ${activeCategory.name} matched your filters`
                : `No products listed in ${activeCategory.name} yet`}
            </h2>
            <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] max-w-md mx-auto">
              {hasFilter
                ? 'Try clearing your active filters to view all available pieces in this category.'
                : 'New Girls pieces added by ZENZE Admin to this category will appear here immediately.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {hasFilter ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="min-h-[40px] px-5 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
                >
                  Reset Filters
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/womens/instant')}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-5 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
                  >
                    <span>Browse Girls&apos; Instant Order</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/girls/category/stitching-dresses')}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-5 py-2 text-xs font-semibold border border-[#E8E4DC] dark:border-[#27272C] rounded-lg hover:border-[#8C1D2F] cursor-pointer"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Explore Stitching Dresses</span>
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-10">
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
