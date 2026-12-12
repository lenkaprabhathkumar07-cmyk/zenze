import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Clock, Flame, Layers, Ruler, Sparkles, Tag, Ticket } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { ProductCard } from '../components/ProductCard';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../lib/format';
import { apiRequest } from '../lib/api';
import type { HomepageBanner, Product } from '../shared/types';

type CollectionTab =
  | 'all'
  | 'trending'
  | 'new'
  | 'ready_to_ship'
  | 'custom_stitching'
  | 'Womens'
  | 'Mens'
  | 'Kids'
  | 'Traditional';

function BannerCard({
  banner,
  variant = 'standard',
  onAction,
}: {
  banner: HomepageBanner;
  variant?: 'top_promo' | 'grand_sale' | 'standard';
  onAction: (banner: HomepageBanner) => void;
}) {
  const discountLabel =
    banner.discountType === 'percent' && banner.discountValue > 0
      ? `UP TO ${banner.discountValue}% OFF`
      : banner.discountType === 'flat' && banner.discountValue > 0
        ? `FLAT ${formatINR(banner.discountValue)} OFF`
        : '';

  if (variant === 'top_promo') {
    return (
      <button
        type="button"
        onClick={() => onAction(banner)}
        className="group relative w-full overflow-hidden rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] text-left cursor-pointer min-h-[112px] sm:min-h-[132px] flex items-center shrink-0"
      >
        {banner.bannerImage && (
          <SmartImage
            src={banner.bannerImage}
            alt={banner.title}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/60 to-black/30" />
        <div className="relative z-10 w-full px-5 sm:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            {(banner.offerText || discountLabel) && (
              <p className="text-[11px] font-semibold tracking-[0.16em] uppercase text-[#E6D5B8]">
                {[banner.offerText, discountLabel].filter(Boolean).join(' · ')}
              </p>
            )}
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-white leading-tight">
              {banner.title}
            </h2>
            {banner.subtitle && (
              <p className="text-xs text-[#E7E3DC] line-clamp-1">{banner.subtitle}</p>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#FFFFFF] text-[#141413] group-hover:bg-[#8C1D2F] group-hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto">
            <span>Shop Now</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </button>
    );
  }

  return (
    <div
      className={`group relative overflow-hidden rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] flex items-end ${
        variant === 'grand_sale' ? 'min-h-[240px] sm:min-h-[300px]' : 'min-h-[190px]'
      }`}
    >
      {banner.bannerImage && (
        <SmartImage
          src={banner.bannerImage}
          alt={banner.title}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/20" />
      <div className="relative z-10 p-5 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 w-full">
        <div className="space-y-1.5 max-w-xl min-w-0">
          {(banner.offerText || discountLabel) && (
            <div className="inline-flex items-center gap-1.5 text-[11px] tracking-[0.16em] uppercase text-[#E6D5B8] font-semibold">
              <Tag className="w-3.5 h-3.5 shrink-0" />
              <span className="break-words">{[banner.offerText, discountLabel].filter(Boolean).join(' · ')}</span>
            </div>
          )}
          <h2
            className={`font-display font-semibold text-white leading-tight ${
              variant === 'grand_sale' ? 'text-[clamp(1.5rem,3.6vw,2.25rem)]' : 'text-[clamp(1.4rem,3vw,1.875rem)]'
            }`}
          >
            {banner.title}
          </h2>
          {banner.subtitle && (
            <p className="text-xs sm:text-sm text-[#E7E3DC] line-clamp-2">{banner.subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onAction(banner)}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2.5 text-xs font-medium bg-[#FFFFFF] text-[#141413] hover:bg-[#8C1D2F] hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <span>Shop Offer</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

const HERO_SLIDE_INTERVAL_MS = 3000;

function HeroBannerSlider({
  banners,
  defaultTagline,
  defaultHeroTitle,
  defaultHeroSubtitle,
  onNavigate,
  onNavigateBanner,
}: {
  banners: HomepageBanner[];
  defaultTagline: string;
  defaultHeroTitle: string;
  defaultHeroSubtitle: string;
  onNavigate: (to: string) => void;
  onNavigateBanner: (banner: HomepageBanner) => void;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const count = banners.length;
  const safeIdx = count > 0 ? activeIdx % count : 0;

  useEffect(() => {
    if (count <= 1 || isPaused) return undefined;
    const timer = window.setTimeout(() => {
      setActiveIdx((prev) => (prev + 1) % count);
    }, HERO_SLIDE_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [safeIdx, count, isPaused]);

  const goToSlide = (nextIndex: number) => {
    if (count <= 0) return;
    setActiveIdx(((nextIndex % count) + count) % count);
  };

  if (count === 0) {
    return (
      <section className="relative w-full min-h-[340px] h-[clamp(340px,62svh,560px)] overflow-hidden bg-[#141413]">
        <SmartImage
          src="/src/assets/images/hero_zenkart_atelier_1796290087456.jpg"
          alt="ZENZE Couture Campaign"
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/15" />

        <div className="absolute inset-0 max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-col justify-end pb-7 sm:pb-12 lg:pb-14">
          <div className="max-w-2xl space-y-2.5 sm:space-y-3.5">
            <div className="inline-flex items-center gap-2 text-[11px] sm:text-xs tracking-[0.18em] text-[#E6D5B8] font-medium flex-wrap">
              <BrandLogo variant="submark" tone="dark" imgClassName="h-4" />
              <span>ZENZE · {defaultTagline}</span>
            </div>
            <h1 className="font-display text-[clamp(1.75rem,4.8vw,3.75rem)] font-semibold text-white leading-[1.08] text-balance">
              {defaultHeroTitle}
            </h1>
            <p className="text-xs sm:text-base text-[#E7E3DC] max-w-xl leading-relaxed line-clamp-2 sm:line-clamp-3">
              {defaultHeroSubtitle}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('/shop')}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 sm:px-6 py-2.5 sm:py-3 text-xs sm:text-sm font-medium bg-[#FFFFFF] text-[#141413] hover:bg-[#8C1D2F] hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Explore Collection</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/shop?type=custom_stitching')}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 sm:px-6 py-2.5 sm:py-3 text-xs sm:text-sm font-medium text-white border border-white/40 hover:bg-white/10 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Custom-Stitching Studio</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured Collections"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsPaused(false);
        }
      }}
      onTouchStart={(e) => {
        setIsPaused(true);
        touchStartXRef.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const startX = touchStartXRef.current;
        const endX = e.changedTouches[0]?.clientX ?? null;
        if (startX !== null && endX !== null && count > 1) {
          const delta = endX - startX;
          if (delta > 40) goToSlide(safeIdx - 1);
          else if (delta < -40) goToSlide(safeIdx + 1);
        }
        touchStartXRef.current = null;
        setIsPaused(false);
      }}
      onTouchCancel={() => {
        touchStartXRef.current = null;
        setIsPaused(false);
      }}
      className="relative w-full min-h-[340px] h-[clamp(340px,62svh,560px)] overflow-hidden bg-[#141413] select-none"
    >
      {banners.map((banner, idx) => {
        const isCurrent = idx === safeIdx;
        return (
          <div
            key={banner.id}
            aria-hidden={!isCurrent}
            className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
              isCurrent ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
            }`}
          >
            <SmartImage
              src={banner.bannerImage}
              alt={banner.title}
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/15" />

            <div className="absolute inset-0 max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-col justify-end pb-9 sm:pb-14">
              <div className="max-w-2xl space-y-2.5 sm:space-y-3">
                {banner.subtitle && (
                  <p className="text-[11px] sm:text-xs tracking-[0.2em] uppercase text-[#E6D5B8] font-medium">
                    {banner.subtitle}
                  </p>
                )}
                <h1 className="font-display text-[clamp(1.75rem,4.8vw,3.75rem)] font-semibold text-white leading-[1.08] text-balance">
                  {banner.title}
                </h1>
                {banner.description && (
                  <p className="text-xs sm:text-base text-[#E7E3DC] max-w-xl leading-relaxed line-clamp-2 sm:line-clamp-3">
                    {banner.description}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    tabIndex={isCurrent ? 0 : -1}
                    onClick={() => onNavigateBanner(banner)}
                    className="inline-flex items-center gap-2 min-h-[40px] px-5 py-2.5 sm:px-6 sm:py-3 text-xs sm:text-sm font-medium bg-[#FFFFFF] text-[#141413] hover:bg-[#8C1D2F] hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{banner.buttonText || 'Explore Collection'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* Manual Prev/Next & Clickable Slide Indicators */}
      {count > 1 && (
        <>
          <button
            type="button"
            onClick={() => goToSlide(safeIdx - 1)}
            aria-label="Previous hero slide"
            className="hidden sm:inline-flex absolute left-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 items-center justify-center rounded-full bg-black/40 hover:bg-black/70 text-white border border-white/20 backdrop-blur-xs transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => goToSlide(safeIdx + 1)}
            aria-label="Next hero slide"
            className="hidden sm:inline-flex absolute right-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 items-center justify-center rounded-full bg-black/40 hover:bg-black/70 text-white border border-white/20 backdrop-blur-xs transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0 z-20 flex items-center gap-1.5">
            {banners.map((b, idx) => (
              <button
                key={b.id}
                type="button"
                onClick={() => goToSlide(idx)}
                aria-label={`Show slide ${idx + 1}: ${b.title}`}
                aria-current={idx === safeIdx ? 'true' : 'false'}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === safeIdx ? 'w-6 bg-white' : 'w-2 bg-white/45 hover:bg-white/75'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export function HomePage() {
  const {
    navigate,
    navigateBannerDestination,
    settings,
    categories,
    products,
    offerSections,
    promoBanners,
    homepageBanners,
    activeCoupons,
    recentlyViewedProducts,
    loadingStore,
    showToast,
  } = useStore();
  const [activeTab, setActiveTab] = useState<CollectionTab>('all');

  const heroSliderBanners = useMemo(
    () => homepageBanners.filter((b) => b.placement === 'hero_slider'),
    [homepageBanners]
  );
  const topPromoBanners = useMemo(
    () => homepageBanners.filter((b) => b.placement === 'top_promo'),
    [homepageBanners]
  );
  const grandSaleBanners = useMemo(
    () => homepageBanners.filter((b) => b.placement === 'grand_sale'),
    [homepageBanners]
  );
  const dealBanners = useMemo(
    () => homepageBanners.filter((b) => b.placement === 'deal_banner'),
    [homepageBanners]
  );
  const midStripBanners = useMemo(
    () => homepageBanners.filter((b) => b.placement === 'mid_strip'),
    [homepageBanners]
  );

  // Department showcases populated dynamically from active catalog
  const womensProducts = useMemo(() => products.filter((p) => p.parentSection === 'Womens'), [products]);
  const mensProducts = useMemo(() => products.filter((p) => p.parentSection === 'Mens'), [products]);
  const kidsProducts = useMemo(() => products.filter((p) => p.parentSection === 'Kids'), [products]);

  const dealOfDaySection = useMemo(
    () => offerSections.find((s) => s.sectionKey === 'deal_of_the_day') || null,
    [offerSections]
  );

  const remainingOfferSections = useMemo(
    () => offerSections.filter((s) => s.sectionKey !== 'deal_of_the_day'),
    [offerSections]
  );

  const filteredProducts = useMemo(() => {
    switch (activeTab) {
      case 'trending':
        return products.filter((p) => p.isTrending);
      case 'new':
        return products.filter((p) => p.isNewArrival);
      case 'ready_to_ship':
        return products.filter((p) => p.productType === 'ready_to_ship');
      case 'custom_stitching':
        return products.filter((p) => p.productType === 'custom_stitching');
      case 'Womens':
      case 'Mens':
      case 'Kids':
      case 'Traditional':
        return products.filter((p) => p.parentSection === activeTab);
      default:
        return products;
    }
  }, [activeTab, products]);

  return (
    <div className="pb-12">
      {/* 1. Dynamic Top Promotional Offer Banners (Admin Homepage Management — zero hardcoded demo banners) */}
      {topPromoBanners.length > 0 && (
        <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-4 pb-2">
          <div className={`grid grid-cols-1 ${topPromoBanners.length > 1 ? 'md:grid-cols-2' : ''} gap-3`}>
            {topPromoBanners.map((banner) => (
              <BannerCard
                key={banner.id}
                banner={banner}
                variant="top_promo"
                onAction={navigateBannerDestination}
              />
            ))}
          </div>
        </section>
      )}

      {/* 2. Horizontal Category Shortcuts with Images (Mobile-first Snapdeal-style strip) */}
      {categories.length > 0 && (
        <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-center justify-between gap-4 mb-3">
            <h2 className="text-xs sm:text-sm font-semibold tracking-wide text-[#141413] dark:text-[#F5F3EE]">
              Shop by Category
            </h2>
            <button
              type="button"
              onClick={() => navigate('/categories')}
              className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
            >
              All Categories →
            </button>
          </div>
          <div className="flex items-stretch gap-3 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar">
            {categories.map((cat) => {
              const fallbackThumb =
                products.find((p) => p.categoryId === cat.id)?.variants[0]?.images[0] ||
                products.find((p) => p.categoryId === cat.id)?.primaryImages[0] ||
                '';
              const thumb = cat.imageUrl || fallbackThumb;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => navigate(`/shop?category=${encodeURIComponent(cat.slug)}`)}
                  className="group snap-start shrink-0 w-24 sm:w-28 flex flex-col items-center text-center gap-2 p-2 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] transition-colors cursor-pointer"
                >
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0">
                    {thumb ? (
                      <SmartImage
                        src={thumb}
                        alt={cat.name}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#8E8980]">
                        <Layers className="w-5 h-5" />
                      </div>
                    )}
                  </div>
                  <div className="space-y-0.5 w-full">
                    <p className="text-[11px] font-semibold text-[#141413] dark:text-[#F5F3EE] line-clamp-1">
                      {cat.name}
                    </p>
                    <p className="text-[10px] text-[#6B6862] dark:text-[#A39F97] truncate">
                      {cat.parentSection}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Dynamic Editorial Storefront Hero Slider (3s Fade Transition, Admin-managed with default fallback) */}
      <HeroBannerSlider
        banners={heroSliderBanners}
        defaultTagline={settings.tagline}
        defaultHeroTitle={settings.heroTitle}
        defaultHeroSubtitle={settings.heroSubtitle}
        onNavigate={navigate}
        onNavigateBanner={navigateBannerDestination}
      />

      {/* 4. Large Grand Sale Promotional Banners (Dynamic from Admin Homepage Management) */}
      {grandSaleBanners.length > 0 && (
        <section id="offer-section-grand_sale" className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-8 sm:pt-10 space-y-5">
          {grandSaleBanners.map((banner) => (
            <BannerCard
              key={banner.id}
              banner={banner}
              variant="grand_sale"
              onAction={navigateBannerDestination}
            />
          ))}
        </section>
      )}

      {/* 5. Live Checkout Coupon Strip (Only shown when active non-expired coupons exist) */}
      {activeCoupons.length > 0 && (
        <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
          <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Ticket className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Live Coupon Codes
                </h2>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                  Tap a code to copy and apply in your Shopping Basket.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              {activeCoupons.slice(0, 4).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(c.code).catch(() => {});
                    showToast(`Copied coupon ${c.code} — apply at checkout.`);
                  }}
                  className="shrink-0 text-left px-3.5 py-2 rounded-lg border border-dashed border-[#8C1D2F]/50 bg-[#FAF9F7] dark:bg-[#0E0E10] hover:border-[#8C1D2F] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-xs font-bold text-[#8C1D2F] dark:text-[#E06D7E]">
                      {c.code}
                    </span>
                    <span className="text-[11px] font-medium text-[#16A34A]">
                      {c.discountType === 'percent' ? `${c.discountValue}% OFF` : `${formatINR(c.discountValue)} OFF`}
                    </span>
                  </div>
                  <p className="text-[10px] text-[#6B6862] dark:text-[#A39F97] truncate max-w-[180px]">
                    {c.firstOrderOnly ? 'First Order · ' : ''}
                    {c.minOrderValue > 0 ? `Min ${formatINR(c.minOrderValue)}` : c.title || 'All Orders'}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 6. Deal of the Day Section (Dynamic Offer + Deal Banner) */}
      {(dealBanners.length > 0 || dealOfDaySection) && (
        <section id="offer-section-deal_of_the_day" className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-8 sm:pt-10 space-y-6">
          {dealBanners.length > 0 && (
            <div className={`grid grid-cols-1 ${dealBanners.length > 1 ? 'md:grid-cols-2' : ''} gap-5`}>
              {dealBanners.map((banner) => (
                <BannerCard key={banner.id} banner={banner} onAction={navigateBannerDestination} />
              ))}
            </div>
          )}

          {dealOfDaySection && (
            <div className="p-4 sm:p-7 rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E] mb-1">
                    <Flame className="w-4 h-4" />
                    <span>Limited-Time Spotlight</span>
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    {dealOfDaySection.title}
                  </h2>
                  {dealOfDaySection.subtitle && (
                    <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] mt-1">
                      {dealOfDaySection.subtitle}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      dealOfDaySection.activeOfferId
                        ? `/shop?offer=${dealOfDaySection.activeOfferId}`
                        : `/shop?offerSection=deal_of_the_day`
                    )
                  }
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#141413] dark:text-[#F5F3EE] hover:text-[#8C1D2F] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>View All ({dealOfDaySection.products.length})</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                {dealOfDaySection.products.slice(0, 4).map((product) => (
                  <ProductCard key={`deal-${product.id}`} product={product} />
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 7. Additional Offer Promotional Banners (from Offers & Promotions banner_only + Mid-Strip Homepage Banners) */}
      {(promoBanners.length > 0 || midStripBanners.length > 0) && (
        <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-8 sm:pt-10 space-y-5">
          {midStripBanners.length > 0 && (
            <div className={`grid grid-cols-1 ${midStripBanners.length > 1 ? 'md:grid-cols-2' : ''} gap-5`}>
              {midStripBanners.map((banner) => (
                <BannerCard key={banner.id} banner={banner} onAction={navigateBannerDestination} />
              ))}
            </div>
          )}

          {promoBanners.length > 0 && (
            <div className={`grid grid-cols-1 ${promoBanners.length > 1 ? 'md:grid-cols-2' : ''} gap-5`}>
              {promoBanners.map((banner) => (
                <div
                  key={banner.id}
                  className="relative overflow-hidden rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] min-h-[180px] flex items-end"
                >
                  {banner.bannerImage && (
                    <SmartImage
                      src={banner.bannerImage}
                      alt={banner.title}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/55 to-black/25" />
                  <div className="relative z-10 p-5 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 w-full">
                    <div className="space-y-1.5 max-w-lg">
                      <div className="inline-flex items-center gap-1.5 text-[11px] tracking-[0.16em] uppercase text-[#E6D5B8] font-medium">
                        <Tag className="w-3.5 h-3.5" />
                        <span>{banner.offerCategory || 'Special Promotion'}</span>
                      </div>
                      <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                        {banner.title}
                      </h2>
                      {banner.subtitle && (
                        <p className="text-xs sm:text-sm text-[#E7E3DC] line-clamp-2">
                          {banner.subtitle}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/shop?offer=${banner.id}`)}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2.5 text-xs font-medium bg-[#FFFFFF] text-[#141413] hover:bg-[#8C1D2F] hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                    >
                      <span>Shop Offer</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 8. Dynamic Price & Offer Collections (Under ₹299, Under ₹599, Under ₹999, Trending Now, Best Deals, New Arrivals, Festival, First Order, Traditional, Custom Stitching) */}
      {remainingOfferSections.length > 0 && (
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-10 sm:pt-12 space-y-10 sm:space-y-12">
          {remainingOfferSections.map((section) => (
            <section
              key={section.sectionKey}
              id={`offer-section-${section.sectionKey}`}
              className="space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3.5">
                <div>
                  <p className="text-xs text-[#8C1D2F] dark:text-[#E06D7E] font-medium mb-0.5">
                    {section.maxPriceCap
                      ? `Curated Below ₹${section.maxPriceCap}`
                      : section.activeOfferId
                        ? 'Featured Offer Collection'
                        : 'Dynamic Collection'}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    {section.title}
                  </h2>
                  {section.subtitle && (
                    <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                      {section.subtitle}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      section.activeOfferId
                        ? `/shop?offer=${section.activeOfferId}`
                        : `/shop?offerSection=${section.sectionKey}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#141413] dark:text-[#F5F3EE] hover:text-[#8C1D2F] dark:hover:text-[#E06D7E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>View All ({section.products.length})</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-10">
                {section.products.slice(0, 8).map((product) => (
                  <ProductCard key={`${section.sectionKey}-${product.id}`} product={product} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* 9. Men's Fashion, Women's Fashion & Kids Fashion Department Highlights */}
      {(womensProducts.length > 0 || mensProducts.length > 0 || kidsProducts.length > 0) && (
        <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-12 sm:pt-14 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
            <div>
              <p className="text-xs text-[#8C1D2F] dark:text-[#E06D7E] font-medium mb-0.5">
                Wardrobe Departments
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Women's, Men's & Kids Fashion
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/shop')}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#141413] dark:text-[#F5F3EE] hover:text-[#8C1D2F] cursor-pointer"
            >
              <span>Browse Full Store</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                key: 'Womens',
                to: '/womens',
                title: "Women's Fashion",
                sub: `${womensProducts.length} Ready-to-Ship & Custom Silhouettes`,
                img:
                  categories.find((c) => c.parentSection === 'Womens')?.imageUrl ||
                  womensProducts[0]?.variants[0]?.images[0] ||
                  womensProducts[0]?.primaryImages[0] ||
                  '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg',
                count: womensProducts.length,
              },
              {
                key: 'Mens',
                to: '/mens',
                title: "Men's Fashion",
                sub: `${mensProducts.length} Tailored Kurtas, Bandhgalas & Separates`,
                img:
                  categories.find((c) => c.parentSection === 'Mens')?.imageUrl ||
                  mensProducts[0]?.variants[0]?.images[0] ||
                  mensProducts[0]?.primaryImages[0] ||
                  '/src/assets/images/dress_ivory_bandhgala_1796290088754.jpg',
                count: mensProducts.length,
              },
              {
                key: 'Kids',
                to: '/shop?section=Kids',
                title: 'Kids Fashion',
                sub:
                  kidsProducts.length > 0
                    ? `${kidsProducts.length} Festive & Everyday Kidswear`
                    : 'Festive & Boutique Kidswear',
                img:
                  categories.find((c) => c.parentSection === 'Kids')?.imageUrl ||
                  kidsProducts[0]?.variants[0]?.images[0] ||
                  kidsProducts[0]?.primaryImages[0] ||
                  '/src/assets/images/category_kids_fashion_1796461402176.jpg',
                count: kidsProducts.length,
              },
            ].map((dept) => (
              <button
                key={dept.key}
                type="button"
                onClick={() => navigate(dept.to)}
                className="group relative h-56 sm:h-64 overflow-hidden rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] text-left cursor-pointer flex items-end"
              >
                <SmartImage
                  src={dept.img}
                  alt={dept.title}
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
                <div className="relative z-10 p-5 w-full flex items-end justify-between gap-3">
                  <div>
                    <h3 className="font-display text-2xl font-semibold text-white">{dept.title}</h3>
                    <p className="text-xs text-[#E7E3DC] mt-0.5">{dept.sub}</p>
                  </div>
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white text-[#141413] group-hover:bg-[#8C1D2F] group-hover:text-white transition-colors shrink-0">
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 10. Curated Collection Showcase with Department & Type Filter Tabs */}
      <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-12 sm:pt-14 pb-8 sm:pb-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs text-[#8C1D2F] dark:text-[#E06D7E] font-medium mb-1">
              Curated Wardrobe
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Signature Dresses & Bespoke Designs
            </h2>
          </div>

          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#141413] dark:text-[#F5F3EE] hover:text-[#8C1D2F] dark:hover:text-[#E06D7E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>View All Dresses</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-7 border-b border-[#E8E4DC] dark:border-[#27272C] no-scrollbar">
          {(
            [
              { id: 'all', label: 'All Designs' },
              { id: 'trending', label: 'Trending Now' },
              { id: 'new', label: 'New Arrivals' },
              { id: 'ready_to_ship', label: 'Ready-to-Ship' },
              { id: 'custom_stitching', label: 'Custom-Stitching' },
              { id: 'Womens', label: "Women's Fashion" },
              { id: 'Mens', label: "Men's Fashion" },
              { id: 'Kids', label: 'Kids Fashion' },
              { id: 'Traditional', label: 'Traditional Wear' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413]'
                    : 'text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {loadingStore ? (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="space-y-3 animate-pulse">
                <div className="aspect-[3/4] rounded-lg bg-[#E8E4DC] dark:bg-[#1E1E24]" />
                <div className="h-4 w-2/3 bg-[#E8E4DC] dark:bg-[#1E1E24] rounded" />
                <div className="h-4 w-1/3 bg-[#E8E4DC] dark:bg-[#1E1E24] rounded" />
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="py-14 px-4 text-center border border-[#E8E4DC] dark:border-[#27272C] rounded-xl bg-[#FFFFFF] dark:bg-[#16161A]">
            <p className="text-sm text-[#6B6862] dark:text-[#A39F97] mb-4">
              No designs match this collection filter yet.
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className="min-h-[40px] px-4 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
            >
              Show All Designs
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-11">
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      {/* 10B. Recommended for You (Personalized / Real Popularity) */}
      <HomeRecommendationsSection />

      {/* 11. Recently Viewed Products Shelf */}
      {recentlyViewedProducts.length > 0 && (
        <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 pb-10 sm:pb-12">
          <div className="flex items-center justify-between gap-4 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3.5 mb-6">
            <div className="flex items-center gap-2 min-w-0">
              <Clock className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                Recently Viewed Products
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/shop')}
              className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer shrink-0 whitespace-nowrap"
            >
              Continue Browsing →
            </button>
          </div>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6">
            {recentlyViewedProducts.slice(0, 4).map((product) => (
              <ProductCard key={`recent-${product.id}`} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* 12. Dual Experience — Ready-to-Ship vs Custom-Stitching */}
      <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-4 pb-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 items-stretch">
          <div className="p-6 sm:p-10 rounded-xl bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#6B6862] dark:text-[#A39F97]">
                <Sparkles className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
                <span>Immediate Wardrobe · 100% Checkout</span>
              </div>
              <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Ready-to-Ship Couture
              </h3>
              <p className="text-sm text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
                Pre-tailored signature silhouettes inspected and held in live size-by-colour inventory. Select your exact shade, check real-time stock, and receive dispatch within 24–48 hours.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => navigate('/shop?type=ready_to_ship')}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 text-xs font-medium bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-md transition-colors cursor-pointer"
              >
                <span>Shop Ready-to-Ship</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-6 sm:p-10 rounded-xl bg-[#141413] dark:bg-[#19191F] text-[#F5F3EE] border border-[#27272C] flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#E6D5B8]">
                <Ruler className="w-4 h-4 shrink-0" />
                <span>Made to Order · 20%–40% Advance</span>
              </div>
              <h3 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                Custom-Stitching
              </h3>
              <p className="text-sm text-[#B5B0A8] leading-relaxed">
                Reserve your bespoke dress by paying only the configured advance percentage. Within 12 hours of verified payment, receive your secure WhatsApp measurement link to submit custom body measurements and neckline, sleeve, or length preferences.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => navigate('/shop?type=custom_stitching')}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 text-xs font-medium bg-[#FFFFFF] text-[#141413] hover:bg-[#E6D5B8] rounded-md transition-colors cursor-pointer"
              >
                <span>Explore Custom Designs</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function HomeRecommendationsSection() {
  const { customerToken, recentlyViewedIds, navigate } = useStore();
  const [items, setItems] = useState<Product[]>([]);
  const [basis, setBasis] = useState('');

  useEffect(() => {
    let visitorKey = '';
    try {
      visitorKey = window.localStorage.getItem('zenze_task_session_id') || '';
    } catch {
      visitorKey = '';
    }
    apiRequest<{ products: Product[]; basisSummary: string }>(
      `/api/recommendations?viewedIds=${encodeURIComponent(recentlyViewedIds.join(','))}&visitorKey=${encodeURIComponent(visitorKey)}&limit=4`,
      { token: customerToken || undefined }
    )
      .then((res) => {
        setItems(res.products || []);
        setBasis(res.basisSummary || '');
      })
      .catch(() => {});
  }, [customerToken, recentlyViewedIds]);

  if (items.length === 0) return null;

  return (
    <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3.5 mb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8C1D2F] dark:text-[#E06D7E]">
            Personalized Selection
          </p>
          <h2 className="font-display text-xl sm:text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Recommended for You
          </h2>
          {basis && <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5">{basis}</p>}
        </div>
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer shrink-0 whitespace-nowrap"
        >
          Explore All →
        </button>
      </div>
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6">
        {items.map((product) => (
          <ProductCard key={`home-rec-${product.id}`} product={product} />
        ))}
      </div>
    </section>
  );
}
