import React, { useMemo } from 'react';
import { ArrowRight, Scissors, ShoppingBag } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { isGirlsParentSection } from '../shared/gender';

export function WomensFashionLandingPage() {
  const {
    fashionConfig,
    homepageBanners,
    navigate,
    navigateBannerDestination,
    products,
    categories,
    tailorDesigns,
  } = useStore();

  const womensHeroBanner = useMemo(
    () => homepageBanners.find((b) => b.placement === 'womens_hero') || null,
    [homepageBanners]
  );
  const womensPromoBanners = useMemo(
    () => homepageBanners.filter((b) => b.placement === 'womens_promo'),
    [homepageBanners]
  );

  const womensReadyCount = useMemo(
    () => products.filter((p) => isGirlsParentSection(p.parentSection)).length,
    [products]
  );

  const approvedGirlsDesignsCount = useMemo(
    () =>
      tailorDesigns.filter(
        (d) => d.department === 'Womens' && d.approvalStatus === 'approved' && d.isActive !== false
      ).length,
    [tailorDesigns]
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

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] pb-16">
      {/* Header Banner */}
      <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 sm:pt-12 pb-6 sm:pb-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E8E4DC] dark:border-[#27272C]">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#8C1D2F] dark:text-[#E06D7E]">
              <BrandLogo variant="submark" imgClassName="h-4" />
              <span>ZENZE · GIRLS&apos; FASHION</span>
            </div>
            <h1 className="font-display text-[clamp(1.85rem,4.5vw,3rem)] font-semibold text-balance leading-[1.1]">
              {womensHeroBanner?.title || fashionConfig.womensHeroTitle}
            </h1>
            <p className="text-sm sm:text-base text-[#6B6862] dark:text-[#A39F97]">
              {womensHeroBanner?.subtitle || fashionConfig.womensHeroSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/style-select')}
              className="min-h-[40px] px-4 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] cursor-pointer"
            >
              Change Style (Boy / Girl)
            </button>
            <button
              type="button"
              onClick={() => navigate('/mens')}
              className="min-h-[40px] px-4 py-2 text-xs font-medium rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white cursor-pointer"
            >
              Visit Men's Fashion
            </button>
          </div>
        </div>
      </section>

      {/* Optional Women's Admin Promo Banners */}
      {womensPromoBanners.length > 0 && (
        <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pb-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {womensPromoBanners.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => navigateBannerDestination(b)}
                className="group relative min-h-[160px] rounded-xl overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] text-white text-left cursor-pointer flex items-end"
              >
                {b.bannerImage && (
                  <SmartImage
                    src={b.bannerImage}
                    alt={b.title}
                    className="absolute inset-0 w-full h-full object-cover opacity-75 group-hover:scale-105 transition-transform duration-500"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-r from-[#0E0E10]/90 via-[#0E0E10]/60 to-transparent" />
                <div className="relative z-10 p-5 w-full flex flex-col justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-semibold">{b.title}</h2>
                    {b.subtitle && <p className="text-xs text-[#D6D1C7] mt-0.5 line-clamp-2">{b.subtitle}</p>}
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <span>{b.buttonText || 'Explore'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* TWO LARGE PREMIUM FASHION CARDS */}
      <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
          {/* OPTION A: INSTANT ORDER */}
          <div
            onClick={() => navigate('/womens/instant')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigate('/womens/instant');
              }
            }}
            className="group relative min-h-[380px] sm:min-h-[440px] md:min-h-[460px] aspect-[3/4] sm:aspect-[4/5] max-h-[680px] w-full overflow-hidden rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] text-white shadow-xl cursor-pointer"
          >
            <SmartImage
              src={fashionConfig.instantImage}
              alt={fashionConfig.instantTitle}
              className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.04]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E10] via-[#0E0E10]/45 to-transparent" />

            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 lg:p-10 space-y-2.5 sm:space-y-3">
              <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#E6DFD3]">
                <ShoppingBag className="w-3.5 h-3.5 text-[#E06D7E] shrink-0" />
                <span className="font-semibold">Option A · Ready-to-Ship ({womensReadyCount} Pieces)</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold text-white">
                {fashionConfig.instantTitle}
              </h2>
              <p className="text-xs sm:text-sm lg:text-base text-[#D6D1C7] max-w-md leading-relaxed line-clamp-3">
                {fashionConfig.instantSubtitle}
              </p>
              <div className="pt-1.5 sm:pt-2">
                <span className="inline-flex items-center gap-2 sm:gap-2.5 px-5 sm:px-6 py-2.5 sm:py-3 rounded-lg bg-[#FAF9F7] text-[#141413] group-hover:bg-[#8C1D2F] group-hover:text-white text-xs sm:text-sm font-semibold transition-colors">
                  <span>{fashionConfig.instantCta}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1 shrink-0" />
                </span>
              </div>
            </div>
          </div>

          {/* OPTION B: STITCH MY DRESS */}
          <div
            onClick={() => navigate('/womens/stitch')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigate('/womens/stitch');
              }
            }}
            className="group relative min-h-[380px] sm:min-h-[440px] md:min-h-[460px] aspect-[3/4] sm:aspect-[4/5] max-h-[680px] w-full overflow-hidden rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] text-white shadow-xl cursor-pointer"
          >
            <SmartImage
              src={fashionConfig.stitchImage}
              alt={fashionConfig.stitchTitle}
              className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.04]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E10] via-[#0E0E10]/45 to-transparent" />

            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 lg:p-10 space-y-2.5 sm:space-y-3">
              <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#E6DFD3]">
                <Scissors className="w-3.5 h-3.5 text-[#E06D7E] shrink-0" />
                <span className="font-semibold">Option B · 3 Bespoke Tailoring Services</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold text-white">
                {fashionConfig.stitchTitle}
              </h2>
              <p className="text-xs sm:text-sm lg:text-base text-[#D6D1C7] max-w-md leading-relaxed line-clamp-3">
                {fashionConfig.stitchSubtitle}
              </p>
              <div className="pt-1.5 sm:pt-2">
                <span className="inline-flex items-center gap-2 sm:gap-2.5 px-5 sm:px-6 py-2.5 sm:py-3 rounded-lg bg-[#FAF9F7] text-[#141413] group-hover:bg-[#8C1D2F] group-hover:text-white text-xs sm:text-sm font-semibold transition-colors">
                  <span>{fashionConfig.stitchCta}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1 shrink-0" />
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* GIRLS PRODUCT CATEGORIES */}
      {girlsCategories.length > 0 && (
        <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-12 sm:pt-14 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8C1D2F] dark:text-[#E06D7E]">
                Girls&apos; Categories
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold">
                Shop Girls by Category
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/womens/instant')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer shrink-0"
            >
              <span>View All Girls Dresses</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4">
            {girlsCategories.map((cat) => {
              const isStitching = cat.slug.toLowerCase() === 'stitching-dresses';
              const count = isStitching
                ? approvedGirlsDesignsCount
                : products.filter(
                    (p) => p.categoryId === cat.id && isGirlsParentSection(p.parentSection)
                  ).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => navigate(`/girls/category/${encodeURIComponent(cat.slug)}`)}
                  className="group text-left rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] dark:hover:border-[#E06D7E] overflow-hidden transition-all cursor-pointer"
                >
                  <div className="aspect-[4/3] w-full bg-[#EFECE6] dark:bg-[#1E1E24] overflow-hidden">
                    <SmartImage
                      src={cat.imageUrl || ''}
                      alt={cat.name}
                      className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-3 sm:p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      <span>{isStitching ? 'Girls · Stitching' : 'Girls'}</span>
                      <span className="font-mono-tabular">{count}</span>
                    </div>
                    <h3 className="text-xs sm:text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] line-clamp-1">
                      {cat.name}
                    </h3>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
