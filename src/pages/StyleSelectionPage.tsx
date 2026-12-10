import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Check } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';

export function StyleSelectionPage() {
  const { fashionConfig, updateFashionPreference, navigate, customerUser, preferredStyleHint } = useStore();
  const [selecting, setSelecting] = useState<'Mens' | 'Womens' | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const savedStyle = customerUser?.preferredFashionSection || preferredStyleHint || '';

  const boyLabel =
    fashionConfig.boyTitle && fashionConfig.boyTitle !== 'BOY' ? fashionConfig.boyTitle : 'BOY';
  const boyHeading =
    !fashionConfig.boyLabel || fashionConfig.boyLabel === "MEN'S FASHION"
      ? "Men's Fashion"
      : fashionConfig.boyLabel;
  const boySubtitle =
    !fashionConfig.boySubtitle || fashionConfig.boySubtitle.startsWith('Contemporary tailoring')
      ? "Explore men's collections."
      : fashionConfig.boySubtitle;
  const boyCta =
    !fashionConfig.boyCta || fashionConfig.boyCta === "EXPLORE MEN'S COLLECTION"
      ? 'EXPLORE MEN'
      : fashionConfig.boyCta;

  const girlLabel =
    fashionConfig.girlTitle && fashionConfig.girlTitle !== 'GIRL' ? fashionConfig.girlTitle : 'GIRL';
  const girlHeading =
    !fashionConfig.girlLabel || fashionConfig.girlLabel === "WOMEN'S FASHION"
      ? "Women's Fashion"
      : fashionConfig.girlLabel;
  const girlSubtitle =
    !fashionConfig.girlSubtitle || fashionConfig.girlSubtitle.startsWith('Ready-to-wear silhouettes')
      ? "Explore women's collections."
      : fashionConfig.girlSubtitle;
  const girlCta =
    !fashionConfig.girlCta || fashionConfig.girlCta === "EXPLORE WOMEN'S COLLECTION"
      ? 'EXPLORE WOMEN'
      : fashionConfig.girlCta;

  const pageHeading =
    !fashionConfig.welcomeHeading || fashionConfig.welcomeHeading === 'Welcome to ZENZE'
      ? 'CHOOSE YOUR STYLE'
      : fashionConfig.welcomeHeading;

  const handleSelect = async (dept: 'Mens' | 'Womens') => {
    setSelecting(dept);
    try {
      await updateFashionPreference(dept);
    } finally {
      setSelecting(null);
      navigate(dept === 'Mens' ? '/mens' : '/womens');
    }
  };

  return (
    <motion.section
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: prefersReducedMotion ? 0.15 : 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="min-h-[calc(100dvh-4rem)] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 flex flex-col justify-between"
    >
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto w-full space-y-6 sm:space-y-10">
        {/* Editorial Heading */}
        <header className="text-center max-w-2xl mx-auto space-y-2.5 sm:space-y-3">
          <div className="flex justify-center">
            <BrandLogo variant="primary" imgClassName="h-12 sm:h-16" />
          </div>
          <div className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#8C1D2F] dark:text-[#E06D7E] break-words">
            <span>{customerUser ? `Signed in as ${customerUser.name}` : 'ZENZE Wardrobe Entry'}</span>
          </div>
          <h1 className="font-display text-[clamp(2rem,5vw,3.75rem)] font-semibold tracking-tight text-balance uppercase leading-[1.08]">
            {pageHeading}
          </h1>
          <p className="font-display text-[clamp(1.1rem,2.4vw,1.5rem)] text-[#6B6862] dark:text-[#A39F97]">
            {fashionConfig.welcomeSubheading && fashionConfig.welcomeSubheading !== 'Discover Your Style'
              ? fashionConfig.welcomeSubheading
              : 'Select your curated fashion universe.'}
          </p>
        </header>

        {/* Returning customer preserved preference quick-continue bar */}
        {savedStyle && (
          <div className="max-w-3xl mx-auto rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="space-y-0.5 text-center sm:text-left">
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8C1D2F] dark:text-[#E06D7E]">
                Saved Style Preference
              </div>
              <p className="text-sm font-medium">
                Continue in{' '}
                <span className="font-semibold">
                  {savedStyle === 'Mens' ? "BOY — Men's Fashion" : "GIRL — Women's Fashion"}
                </span>
                , or choose a card below to switch anytime.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate(savedStyle === 'Mens' ? '/mens' : '/womens')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Continue to {savedStyle === 'Mens' ? "Men's Fashion" : "Women's Fashion"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Two Large Premium Visual Fashion Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
          {/* CARD 1 – BOY (MEN'S FASHION) */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => handleSelect('Mens')}
            role="button"
            tabIndex={0}
            aria-label={`BOY — ${boyHeading}. ${boyCta}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleSelect('Mens');
              }
            }}
            className={`group relative min-h-[380px] sm:min-h-[440px] md:min-h-[460px] aspect-[3/4] sm:aspect-[4/5] max-h-[680px] w-full overflow-hidden rounded-2xl border bg-[#141413] text-white shadow-xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#8C1D2F] transition-colors ${
              savedStyle === 'Mens'
                ? 'border-[#8C1D2F] dark:border-[#E06D7E]'
                : 'border-[#E8E4DC] dark:border-[#27272C]'
            }`}
          >
            <SmartImage
              src={fashionConfig.boyImage}
              alt={`${boyLabel} — ${boyHeading}`}
              className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.04]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E10] via-[#0E0E10]/45 to-transparent" />

            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 lg:p-10 space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs uppercase tracking-[0.22em] text-[#E6DFD3]">
                <span className="font-semibold text-white">{boyLabel}</span>
                {savedStyle === 'Mens' ? (
                  <span className="inline-flex items-center gap-1 text-[#F3D9DE] font-semibold">
                    <Check className="w-3.5 h-3.5" />
                    <span>SELECTED</span>
                  </span>
                ) : (
                  <span className="opacity-80 font-mono-tabular">01</span>
                )}
              </div>
              <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold text-white">
                {boyHeading}
              </h2>
              <p className="text-xs sm:text-sm lg:text-base text-[#D6D1C7] max-w-md leading-relaxed line-clamp-3">
                {boySubtitle}
              </p>
              <div className="pt-1.5 sm:pt-2">
                <span className="inline-flex items-center gap-2 sm:gap-2.5 px-5 sm:px-6 py-2.5 sm:py-3 rounded-lg bg-[#FAF9F7] text-[#141413] group-hover:bg-[#8C1D2F] group-hover:text-white text-xs sm:text-sm font-semibold tracking-wider uppercase transition-colors">
                  <span>{selecting === 'Mens' ? 'OPENING MEN’S FASHION...' : boyCta}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1 shrink-0" />
                </span>
              </div>
            </div>
          </motion.div>

          {/* CARD 2 – GIRL (WOMEN'S FASHION) */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.55, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => handleSelect('Womens')}
            role="button"
            tabIndex={0}
            aria-label={`GIRL — ${girlHeading}. ${girlCta}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleSelect('Womens');
              }
            }}
            className={`group relative min-h-[380px] sm:min-h-[440px] md:min-h-[460px] aspect-[3/4] sm:aspect-[4/5] max-h-[680px] w-full overflow-hidden rounded-2xl border bg-[#141413] text-white shadow-xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#8C1D2F] transition-colors ${
              savedStyle === 'Womens'
                ? 'border-[#8C1D2F] dark:border-[#E06D7E]'
                : 'border-[#E8E4DC] dark:border-[#27272C]'
            }`}
          >
            <SmartImage
              src={fashionConfig.girlImage}
              alt={`${girlLabel} — ${girlHeading}`}
              className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.04]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E10] via-[#0E0E10]/45 to-transparent" />

            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 lg:p-10 space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs uppercase tracking-[0.22em] text-[#E6DFD3]">
                <span className="font-semibold text-white">{girlLabel}</span>
                {savedStyle === 'Womens' ? (
                  <span className="inline-flex items-center gap-1 text-[#F3D9DE] font-semibold">
                    <Check className="w-3.5 h-3.5" />
                    <span>SELECTED</span>
                  </span>
                ) : (
                  <span className="opacity-80 font-mono-tabular">02</span>
                )}
              </div>
              <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold text-white">
                {girlHeading}
              </h2>
              <p className="text-xs sm:text-sm lg:text-base text-[#D6D1C7] max-w-md leading-relaxed line-clamp-3">
                {girlSubtitle}
              </p>
              <div className="pt-1.5 sm:pt-2">
                <span className="inline-flex items-center gap-2 sm:gap-2.5 px-5 sm:px-6 py-2.5 sm:py-3 rounded-lg bg-[#FAF9F7] text-[#141413] group-hover:bg-[#8C1D2F] group-hover:text-white text-xs sm:text-sm font-semibold tracking-wider uppercase transition-colors">
                  <span>{selecting === 'Womens' ? 'OPENING WOMEN’S FASHION...' : girlCta}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1 shrink-0" />
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      </div>

      {/* Subtle Collection Browse Link */}
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto w-full pt-8 text-center">
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="min-h-[40px] px-3 text-xs font-medium text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] underline underline-offset-4 cursor-pointer"
        >
          Explore All Collections
        </button>
      </div>
    </motion.section>
  );
}
