import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';

export function IntroLandingPage() {
  const { completeIntro, navigate, brandIdentity } = useStore();
  const prefersReducedMotion = useReducedMotion();
  const brandName = brandIdentity.brandName || 'ZENZE';

  const handleGetStarted = () => {
    completeIntro();
    navigate('/login');
  };

  return (
    <div className="min-h-[100dvh] bg-[#0B0B0D] text-[#FAF9F7] flex flex-col justify-between overflow-x-clip">
      {/* Minimal Single-Row Header */}
      <header className="w-full max-w-7xl mx-auto px-5 sm:px-8 py-5 sm:py-6 flex items-center justify-between gap-4 border-b border-[#FAF9F7]/10">
        <div className="inline-flex items-center gap-3 whitespace-nowrap shrink-0">
          <BrandLogo variant="submark" tone="dark" imgClassName="h-8 sm:h-9 w-auto" alt={`${brandName} Logo`} />
          <div className="flex flex-col leading-none">
            <span className="font-display text-xl sm:text-2xl font-semibold tracking-[0.26em] text-[#FAF9F7]">
              {brandName}
            </span>
            <span className="mt-1 text-[7.5px] sm:text-[8.5px] font-medium uppercase tracking-[0.2em] text-[#C9C2B6]">
              STYLE WITHOUT LIMITS.
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            completeIntro();
            navigate('/login');
          }}
          className="min-h-[40px] px-4 py-2 text-xs font-medium tracking-[0.12em] uppercase text-[#D6D1C7] hover:text-[#FFFFFF] border border-[#FAF9F7]/20 hover:border-[#FAF9F7]/50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Login
        </button>
      </header>

      {/* Main Editorial Hero Split */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-5 sm:px-8 py-8 sm:py-12 lg:py-14 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left Identity & Introduction Column */}
          <motion.section
            initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7 flex flex-col justify-center space-y-6 sm:space-y-8 py-2"
          >
            <div className="flex items-center gap-4 sm:gap-5">
              <div className="w-[68px] h-[68px] sm:w-[88px] sm:h-[88px] flex items-center justify-center rounded-xl bg-[#16161A] border border-[#27272C] shrink-0">
                <BrandLogo
                  variant="submark"
                  tone="dark"
                  imgClassName="w-10 h-10 sm:w-14 sm:h-14"
                  alt={`${brandName} Emblem`}
                />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-[clamp(2.5rem,6vw,4.5rem)] font-semibold tracking-[0.22em] leading-none text-[#FFFFFF]">
                  {brandName}
                </h1>
                <p className="mt-2.5 text-xs sm:text-sm font-semibold tracking-[0.28em] uppercase text-[#C9C2B6]">
                  STYLE WITHOUT LIMITS.
                </p>
              </div>
            </div>

            <div className="h-px w-full max-w-xl bg-[#FAF9F7]/15" />

            <div className="space-y-4 max-w-xl">
              <h2 className="font-display text-[clamp(1.75rem,3.4vw,2.75rem)] leading-[1.12] font-medium text-[#FAF9F7] text-balance">
                A curated fashion shopping platform built for modern menswear, womenswear, and bespoke tailoring.
              </h2>
              <p className="text-sm sm:text-base leading-relaxed text-[#B5B0A8]">
                Discover Ready-to-Ship designer silhouettes, commission custom-stitched dresses crafted with independent master tailors, and unlock exclusive collection privileges across every wardrobe category.
              </p>
            </div>

            <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
              <button
                type="button"
                onClick={handleGetStarted}
                className="min-h-[48px] px-8 py-3.5 inline-flex items-center justify-center gap-3 rounded-lg bg-[#FAF9F7] text-[#141413] hover:bg-[#FFFFFF] text-xs sm:text-sm font-semibold tracking-[0.18em] uppercase transition-transform active:scale-[0.99] whitespace-nowrap cursor-pointer"
              >
                <span>GET STARTED</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>

            {/* Quiet Unboxed Editorial Highlights */}
            <div className="pt-4 border-t border-[#FAF9F7]/10 grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 max-w-xl">
              <div>
                <p className="text-xs font-semibold text-[#FAF9F7]">Ready-to-Ship</p>
                <p className="mt-1 text-xs text-[#9A958C]">
                  Curated garments with verified sizing for Men and Girls.
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#FAF9F7]">Stitch My Dress</p>
                <p className="mt-1 text-xs text-[#9A958C]">
                  Original tailor designs tailored cleanly to your fit.
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#FAF9F7]">ZENZE UNLOCK</p>
                <p className="mt-1 text-xs text-[#9A958C]">
                  Interactive style challenges for special collection pricing.
                </p>
              </div>
            </div>
          </motion.section>

          {/* Right Editorial Photography Panel */}
          <motion.aside
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5 flex"
          >
            <div className="relative w-full min-h-[280px] sm:min-h-[380px] lg:min-h-[540px] rounded-xl overflow-hidden border border-[#27272C] bg-[#16161A]">
              <SmartImage
                src="/src/assets/images/hero_zenkart_atelier_1796290087456.jpg"
                alt="ZENZE fashion collection showcase"
                className="w-full h-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0B0B0D]/90 via-[#0B0B0D]/25 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 space-y-1.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#C9C2B6]">
                  ZENZE Fashion Platform
                </p>
                <p className="font-display text-xl sm:text-2xl font-medium text-[#FAF9F7] text-balance">
                  Crafted Silhouettes · Tailored Fit · Seamless Shopping
                </p>
              </div>
            </div>
          </motion.aside>
        </div>
      </main>

      {/* Quiet Footer */}
      <footer className="w-full max-w-7xl mx-auto px-5 sm:px-8 py-4 border-t border-[#FAF9F7]/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8E8980]">
        <span>{brandName} · Fashion Shopping Platform</span>
        <span className="uppercase tracking-[0.2em] text-[#C9C2B6]">STYLE WITHOUT LIMITS.</span>
      </footer>
    </div>
  );
}
