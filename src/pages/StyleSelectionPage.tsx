import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Check } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SmartImage } from '../components/SmartImage';
import { ZenzeVideosSection } from '../components/ZenzeVideosSection';
import { useStore } from '../context/StoreContext';

export function StyleSelectionPage() {
  const { fashionConfig, updateFashionPreference, navigate, customerUser, preferredStyleHint } = useStore();
  const [selecting, setSelecting] = useState<'Mens' | 'Womens' | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const savedStyle = customerUser?.preferredFashionSection || preferredStyleHint || '';

  const boyLabel =
    fashionConfig.boyTitle && fashionConfig.boyTitle !== 'BOY' ? fashionConfig.boyTitle : 'BOYS';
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
    fashionConfig.girlTitle && fashionConfig.girlTitle !== 'GIRL' ? fashionConfig.girlTitle : 'GIRLS';
  const girlHeading =
    !fashionConfig.girlLabel || fashionConfig.girlLabel === "WOMEN'S FASHION"
      ? "Girls' Fashion"
      : fashionConfig.girlLabel;
  const girlSubtitle =
    !fashionConfig.girlSubtitle || fashionConfig.girlSubtitle.startsWith('Ready-to-wear silhouettes')
      ? "Explore girls' collections."
      : fashionConfig.girlSubtitle;
  const girlCta =
    !fashionConfig.girlCta || fashionConfig.girlCta === "EXPLORE WOMEN'S COLLECTION"
      ? 'EXPLORE GIRLS'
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
      className="min-h-[calc(100dvh-7.75rem)] md:min-h-[calc(100dvh-4rem)] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] px-3 sm:px-6 lg:px-8 py-4 sm:py-8 lg:py-12 flex flex-col justify-center md:justify-between overflow-x-clip"
    >
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto w-full space-y-4 sm:space-y-8 md:space-y-10">
        {/* Editorial Heading */}
        <header className="text-center max-w-2xl mx-auto space-y-1.5 sm:space-y-3">
          <div className="flex justify-center">
            <BrandLogo
              variant="primary"
              imgClassName="h-8 sm:h-12 md:h-16"
              showTagline
              align="center"
              taglineClassName="mt-1 sm:mt-2 text-[8px] sm:text-[10px] md:text-[11px] font-semibold tracking-[0.24em] sm:tracking-[0.28em]"
            />
          </div>
          <h1 className="font-display text-[clamp(1.35rem,5vw,3.75rem)] font-semibold tracking-tight text-balance uppercase leading-[1.08]">
            {pageHeading}
          </h1>
          <p className="font-display text-[clamp(0.85rem,2.4vw,1.5rem)] text-[#6B6862] dark:text-[#A39F97]">
            {fashionConfig.welcomeSubheading && fashionConfig.welcomeSubheading !== 'Discover Your Style'
              ? fashionConfig.welcomeSubheading
              : 'Select your curated fashion universe.'}
          </p>
        </header>

        {/* Side-by-Side Premium Fashion Cards (BOYS Left, GIRLS Right on Mobile & Desktop) */}
        <div className="grid grid-cols-2 gap-3 sm:gap-5 md:gap-6 lg:gap-8 items-stretch">
          {/* CARD 1 – BOYS (MEN'S FASHION) */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.5, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => handleSelect('Mens')}
            role="button"
            tabIndex={0}
            aria-label={`${boyLabel} — ${boyHeading}. ${boyCta}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleSelect('Mens');
              }
            }}
            className={`group relative flex flex-col md:block w-full overflow-hidden rounded-xl md:rounded-2xl border bg-[#FFFFFF] md:bg-[#141413] dark:bg-[#16161A] md:dark:bg-[#141413] text-[#141413] md:text-white dark:text-[#F5F3EE] shadow-md md:shadow-xl cursor-pointer select-none transition-all duration-200 ease-out active:scale-[0.98] hover:-translate-y-0.5 hover:shadow-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8C1D2F] md:min-h-[420px] lg:min-h-[480px] md:aspect-[4/5] md:max-h-[680px] ${
              savedStyle === 'Mens'
                ? 'border-[#8C1D2F] dark:border-[#E06D7E] ring-1 ring-[#8C1D2F]/25'
                : 'border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]/50 md:hover:border-[#C8A46B]'
            }`}
          >
            <div className="relative aspect-[4/5] md:aspect-auto w-full md:h-full overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0">
              <SmartImage
                src={fashionConfig.boyImage}
                alt={`${boyLabel} — ${boyHeading}`}
                className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.04]"
              />
              <div className="hidden md:block absolute inset-0 bg-gradient-to-t from-[#0E0E10] via-[#0E0E10]/45 to-transparent" />
              {savedStyle === 'Mens' && (
                <span className="md:hidden absolute top-2 right-2 inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#8C1D2F] text-white shadow">
                  <Check className="w-3.5 h-3.5" aria-label="Selected" />
                </span>
              )}
            </div>

            {/* Compact Mobile Card Label */}
            <div className="md:hidden flex-1 flex flex-col justify-between p-2 min-[360px]:p-2.5 sm:p-4 gap-1.5 text-center bg-[#FFFFFF] dark:bg-[#16161A]">
              <h2 className="font-display text-sm min-[360px]:text-base sm:text-xl font-bold uppercase tracking-[0.08em] min-[360px]:tracking-[0.12em] sm:tracking-[0.14em] text-[#141413] dark:text-[#F5F3EE] leading-tight">
                {boyLabel}
              </h2>
              <div className="inline-flex items-center justify-center gap-1 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.1em] sm:tracking-[0.12em] text-[#8C1D2F] dark:text-[#E06D7E]">
                <span className="truncate">{selecting === 'Mens' ? 'Opening...' : 'Explore'}</span>
                <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </div>
            </div>

            {/* Existing Desktop Full-Bleed Overlay */}
            <div className="hidden md:block absolute inset-x-0 bottom-0 p-7 lg:p-10 space-y-3">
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
              <h2 className="font-display text-3xl lg:text-4xl font-semibold text-white">
                {boyHeading}
              </h2>
              <p className="text-sm lg:text-base text-[#D6D1C7] max-w-md leading-relaxed line-clamp-3">
                {boySubtitle}
              </p>
              <div className="pt-2">
                <span className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-[#FAF9F7] text-[#141413] group-hover:bg-[#8C1D2F] group-hover:text-white text-sm font-semibold tracking-wider uppercase transition-colors">
                  <span>{selecting === 'Mens' ? 'OPENING MEN’S FASHION...' : boyCta}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1 shrink-0" />
                </span>
              </div>
            </div>
          </motion.div>

          {/* CARD 2 – GIRLS (WOMEN'S FASHION) */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.5, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => handleSelect('Womens')}
            role="button"
            tabIndex={0}
            aria-label={`${girlLabel} — ${girlHeading}. ${girlCta}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleSelect('Womens');
              }
            }}
            className={`group relative flex flex-col md:block w-full overflow-hidden rounded-xl md:rounded-2xl border bg-[#FFFFFF] md:bg-[#141413] dark:bg-[#16161A] md:dark:bg-[#141413] text-[#141413] md:text-white dark:text-[#F5F3EE] shadow-md md:shadow-xl cursor-pointer select-none transition-all duration-200 ease-out active:scale-[0.98] hover:-translate-y-0.5 hover:shadow-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8C1D2F] md:min-h-[420px] lg:min-h-[480px] md:aspect-[4/5] md:max-h-[680px] ${
              savedStyle === 'Womens'
                ? 'border-[#8C1D2F] dark:border-[#E06D7E] ring-1 ring-[#8C1D2F]/25'
                : 'border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]/50 md:hover:border-[#C8A46B]'
            }`}
          >
            <div className="relative aspect-[4/5] md:aspect-auto w-full md:h-full overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0">
              <SmartImage
                src={fashionConfig.girlImage}
                alt={`${girlLabel} — ${girlHeading}`}
                className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.04]"
              />
              <div className="hidden md:block absolute inset-0 bg-gradient-to-t from-[#0E0E10] via-[#0E0E10]/45 to-transparent" />
              {savedStyle === 'Womens' && (
                <span className="md:hidden absolute top-2 right-2 inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#8C1D2F] text-white shadow">
                  <Check className="w-3.5 h-3.5" aria-label="Selected" />
                </span>
              )}
            </div>

            {/* Compact Mobile Card Label */}
            <div className="md:hidden flex-1 flex flex-col justify-between p-2 min-[360px]:p-2.5 sm:p-4 gap-1.5 text-center bg-[#FFFFFF] dark:bg-[#16161A]">
              <h2 className="font-display text-sm min-[360px]:text-base sm:text-xl font-bold uppercase tracking-[0.08em] min-[360px]:tracking-[0.12em] sm:tracking-[0.14em] text-[#141413] dark:text-[#F5F3EE] leading-tight">
                {girlLabel}
              </h2>
              <div className="inline-flex items-center justify-center gap-1 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.1em] sm:tracking-[0.12em] text-[#8C1D2F] dark:text-[#E06D7E]">
                <span className="truncate">{selecting === 'Womens' ? 'Opening...' : 'Explore'}</span>
                <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </div>
            </div>

            {/* Existing Desktop Full-Bleed Overlay */}
            <div className="hidden md:block absolute inset-x-0 bottom-0 p-7 lg:p-10 space-y-3">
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
              <h2 className="font-display text-3xl lg:text-4xl font-semibold text-white">
                {girlHeading}
              </h2>
              <p className="text-sm lg:text-base text-[#D6D1C7] max-w-md leading-relaxed line-clamp-3">
                {girlSubtitle}
              </p>
              <div className="pt-2">
                <span className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-[#FAF9F7] text-[#141413] group-hover:bg-[#8C1D2F] group-hover:text-white text-sm font-semibold tracking-wider uppercase transition-colors">
                  <span>{selecting === 'Womens' ? 'OPENING WOMEN’S FASHION...' : girlCta}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1 shrink-0" />
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      </div>

      {/* Subtle Collection & Video Browse Links */}
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto w-full pt-3 sm:pt-6 md:pt-8 flex flex-wrap items-center justify-center gap-4 text-center">
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="min-h-[38px] sm:min-h-[40px] px-3 text-xs font-medium text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] underline underline-offset-4 cursor-pointer"
        >
          Explore All Collections
        </button>
        <button
          type="button"
          onClick={() => navigate('/videos')}
          className="min-h-[38px] sm:min-h-[40px] px-3 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline underline-offset-4 cursor-pointer"
        >
          ZENZE Videos
        </button>
      </div>

      {/* Storefront ZENZE Videos Preview (only shows when published videos exist) */}
      <div className="w-full">
        <ZenzeVideosSection compact hideWhenEmpty />
      </div>
    </motion.section>
  );
}
