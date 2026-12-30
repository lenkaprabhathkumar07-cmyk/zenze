import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { CustomerAuthForm } from '../components/CustomerAuthForm';
import { useStore } from '../context/StoreContext';
import { isVideoMediaUrl } from '../shared/mediaUpload';

const SLIDE_INTERVAL_MS = 4000;

const FEATURE_HIGHLIGHTS = [
  {
    number: '01',
    title: 'Affordable Fashion',
    description: "Trendy styles at prices you'll love.",
  },
  {
    number: '02',
    title: 'Custom Stitching',
    description: 'Your design, your measurements, your style.',
  },
  {
    number: '03',
    title: 'Play Games. Unlock Savings.',
    description: 'Enjoy mystery games and unlock exclusive shopping benefits.',
  },
  {
    number: '04',
    title: 'Opportunities for Independent Tailors',
    description: 'Showcase your creativity and connect with customers through ZENZE.',
  },
] as const;

export function IntroLandingPage() {
  const {
    completeIntro,
    navigate,
    brandIdentity,
    landingAdvertisements: ads,
    refreshLandingAdvertisements,
  } = useStore();
  const prefersReducedMotion = useReducedMotion();
  const brandName = brandIdentity.brandName || 'ZENZE';

  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  // Always load the latest active advertisements directly from Supabase
  useEffect(() => {
    void refreshLandingAdvertisements();
  }, [refreshLandingAdvertisements]);

  // Clamp index if ads count shrinks
  useEffect(() => {
    if (ads.length === 0) {
      setActiveIndex(0);
    } else if (activeIndex >= ads.length) {
      setActiveIndex(0);
    }
  }, [ads.length, activeIndex]);

  // Automatic 4-second slide rotation (only when >1 active ad and not hovered on desktop)
  useEffect(() => {
    if (ads.length <= 1 || isHovered) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % ads.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [ads.length, isHovered, activeIndex]);

  const handlePrev = useCallback(() => {
    if (ads.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + ads.length) % ads.length);
  }, [ads.length]);

  const handleNext = useCallback(() => {
    if (ads.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % ads.length);
  }, [ads.length]);

  const scrollToAuth = useCallback((targetId = 'auth-section') => {
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }, [prefersReducedMotion]);

  const handleAuthSuccess = useCallback(() => {
    completeIntro();
    navigate('/style-select', { replace: true });
  }, [completeIntro, navigate]);

  const currentAd = ads[activeIndex] || null;

  return (
    <div className="min-h-[100dvh] bg-[#0B0B0D] text-[#FAF9F7] flex flex-col overflow-x-clip">
      {/* Minimal Single-Row Header */}
      <header className="w-full max-w-7xl 2xl:max-w-[1440px] mx-auto px-3.5 sm:px-8 py-4 sm:py-6 flex items-center justify-between gap-2 sm:gap-4 border-b border-[#FAF9F7]/10">
        <div className="inline-flex flex-1 items-center gap-2 sm:gap-3 min-w-0 max-w-full overflow-hidden">
          <BrandLogo variant="submark" tone="dark" className="shrink-0" imgClassName="h-7 sm:h-9 w-auto max-w-full shrink-0" alt={`${brandName} Logo`} />
          <div className="flex flex-col leading-none min-w-0">
            <span className="font-display text-lg min-[360px]:text-xl sm:text-2xl font-semibold tracking-[0.16em] min-[360px]:tracking-[0.22em] sm:tracking-[0.26em] text-[#FAF9F7] truncate">
              {brandName}
            </span>
            <span className="mt-1 text-[6.5px] min-[360px]:text-[7.5px] sm:text-[8.5px] font-medium uppercase tracking-[0.13em] sm:tracking-[0.2em] text-[#C9C2B6] truncate">
              STYLE WITHOUT LIMITS.
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => scrollToAuth('auth-section')}
          className="min-h-[40px] px-3 sm:px-4 py-2 text-xs font-medium tracking-[0.1em] sm:tracking-[0.12em] uppercase text-[#D6D1C7] hover:text-[#FFFFFF] border border-[#FAF9F7]/20 hover:border-[#FAF9F7]/50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Login
        </button>
      </header>

      {/* Main Editorial Hero Split */}
      <main className="w-full max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-8 py-8 sm:py-14 lg:py-16">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Identity & Feature Highlights Column */}
          <motion.section
            initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 xl:col-span-6 flex flex-col justify-center space-y-5 sm:space-y-7 min-w-0"
          >
            {/* Brand Identity */}
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <div className="w-12 h-12 sm:w-16 sm:h-16 flex items-center justify-center rounded-xl bg-[#151519] border border-[#27272C] shrink-0">
                <BrandLogo
                  variant="submark"
                  tone="dark"
                  imgClassName="w-7 h-7 sm:w-10 sm:h-10"
                  alt={`${brandName} Emblem`}
                />
              </div>
              <div className="min-w-0">
                <p className="font-display text-2xl min-[360px]:text-3xl sm:text-4xl font-semibold tracking-[0.16em] sm:tracking-[0.22em] leading-none text-[#FFFFFF]">
                  {brandName}
                </p>
                <p className="mt-1.5 text-[9.5px] sm:text-[11px] font-semibold tracking-[0.18em] sm:tracking-[0.28em] uppercase text-[#C9C2B6]">
                  STYLE WITHOUT LIMITS.
                </p>
              </div>
            </div>

            <div className="h-px w-full bg-[#FAF9F7]/12" />

            {/* Main Heading & Description */}
            <div className="space-y-3.5 max-w-xl">
              <h1 className="font-display text-[clamp(2.15rem,4.6vw,3.75rem)] leading-[1.06] font-medium tracking-[-0.01em] text-[#FFFFFF] text-balance">
                Your Style. Your Choice. Your Savings.
              </h1>
              <p className="text-sm sm:text-base leading-relaxed text-[#B5B0A8]">
                Discover affordable fashion, create your own custom outfits, and enjoy exciting games that make shopping more rewarding.
              </p>
            </div>

            {/* Four Numbered Feature Highlights */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5 pt-2">
              {FEATURE_HIGHLIGHTS.map((item, idx) => (
                <motion.div
                  key={item.number}
                  initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.1 : 0.35,
                    delay: prefersReducedMotion ? 0 : 0.08 + idx * 0.05,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="border-t border-[#FAF9F7]/12 pt-3 space-y-1"
                >
                  <p className="text-[11px] font-mono-tabular font-semibold tracking-[0.18em] text-[#C9C2B6]">
                    {item.number}
                  </p>
                  <h2 className="text-sm font-semibold text-[#FAF9F7] leading-snug">
                    {item.title}
                  </h2>
                  <p className="text-xs leading-relaxed text-[#9A958C]">
                    {item.description}
                  </p>
                </motion.div>
              ))}
            </div>

            {/* Smooth-scroll CTAs */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => scrollToAuth('auth-section')}
                className="w-full sm:w-auto min-h-[46px] px-5 sm:px-7 py-3 inline-flex items-center justify-center gap-2 rounded-lg bg-[#FAF9F7] text-[#141413] hover:bg-[#FFFFFF] text-xs font-semibold tracking-[0.12em] sm:tracking-[0.16em] uppercase transition-colors cursor-pointer"
              >
                <span>Login / Create Account</span>
                <ArrowDown className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </motion.section>

          {/* Right Side: Image-Only Admin-Controlled Advertisement Slider */}
          <motion.aside
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 xl:col-span-6 flex flex-col"
          >
            <div
              onMouseEnter={() => setIsHovered(true)}
              onMouseLeave={() => setIsHovered(false)}
              className="relative w-full aspect-[4/5] sm:aspect-[16/11] lg:aspect-[5/6] max-h-[600px] rounded-2xl overflow-hidden border border-[#27272C] bg-[#121216] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.85)]"
              aria-label="Advertisement showcase"
            >
              {currentAd ? (
                <>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={currentAd.id}
                      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
                      transition={{ duration: prefersReducedMotion ? 0.05 : 0.45, ease: 'easeInOut' }}
                      className="w-full h-full flex items-center justify-center bg-[#121216]"
                    >
                      {isVideoMediaUrl(currentAd.imageUrl) ? (
                        <video
                          src={currentAd.imageUrl}
                          autoPlay
                          muted
                          loop
                          playsInline
                          className="w-full h-full object-contain select-none"
                        />
                      ) : (
                        <img
                          src={currentAd.imageUrl}
                          alt={`ZENZE advertisement ${activeIndex + 1}`}
                          className="w-full h-full object-contain select-none"
                          draggable={false}
                        />
                      )}
                    </motion.div>
                  </AnimatePresence>

                  {/* Subtle Prev/Next Controls — strictly visible ONLY when more than 1 active ad exists */}
                  {ads.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={handlePrev}
                        aria-label="Previous advertisement"
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#0B0B0D]/65 hover:bg-[#0B0B0D]/90 border border-[#FAF9F7]/20 text-[#FAF9F7] flex items-center justify-center transition-colors backdrop-blur-sm cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleNext}
                        aria-label="Next advertisement"
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#0B0B0D]/65 hover:bg-[#0B0B0D]/90 border border-[#FAF9F7]/20 text-[#FAF9F7] flex items-center justify-center transition-colors backdrop-blur-sm cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </>
              ) : (
                /* Clean empty advertisement frame — NO text, NO labels, NO sample/fake images */
                <div
                  aria-hidden="true"
                  className="w-full h-full bg-gradient-to-br from-[#19191E] via-[#121216] to-[#0B0B0D] relative"
                >
                  <div className="absolute inset-4 sm:inset-6 rounded-xl border border-[#FAF9F7]/[0.07]" />
                </div>
              )}
            </div>

            {/* Minimal Dot Indicators below the image frame — strictly visible ONLY when >1 active ad */}
            {ads.length > 1 && (
              <div className="mt-3.5 flex items-center justify-center gap-2" role="tablist" aria-label="Advertisement slides">
                {ads.map((ad, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={ad.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Show advertisement ${idx + 1}`}
                      onClick={() => setActiveIndex(idx)}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        isActive ? 'w-6 bg-[#FAF9F7]' : 'w-1.5 bg-[#FAF9F7]/30 hover:bg-[#FAF9F7]/60'
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </motion.aside>
        </div>
      </main>

      {/* Below-Hero Login & Registration Section */}
      <section
        id="auth-section"
        className="w-full border-t border-[#FAF9F7]/10 bg-[#0F0F13] py-14 sm:py-20 scroll-mt-4"
      >
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-8 space-y-8 sm:space-y-10">
          <div className="text-center max-w-xl mx-auto space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#C9C2B6]">
              Account Access
            </p>
            <h2 className="font-display text-2xl min-[360px]:text-3xl sm:text-4xl font-medium text-[#FFFFFF]">
              Sign In or Create Your Account
            </h2>
            <p className="text-xs sm:text-sm text-[#A39F97] leading-relaxed">
              Continue with your existing {brandName} account or register below to start shopping, commissioning custom outfits, and unlocking game savings.
            </p>
          </div>

          <div className="dark grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-8 items-start">
            {/* Login Card */}
            <div className="rounded-2xl border border-[#27272C] bg-[#16161A] p-4 min-[360px]:p-5 sm:p-8 space-y-5 min-w-0">
              <div className="space-y-1 pb-4 border-b border-[#27272C]">
                <h3 className="font-display text-2xl font-semibold text-[#FAF9F7]">
                  Login
                </h3>
                <p className="text-xs text-[#A39F97]">
                  Sign in with your phone number or email address and password.
                </p>
              </div>
              <CustomerAuthForm
                variant="page"
                initialMode="login"
                lockedMode
                idPrefix="landing-login"
                hideBrandHeader
                hideModeSwitch
                onSuccess={handleAuthSuccess}
              />
            </div>

            {/* Create Account Card */}
            <div className="rounded-2xl border border-[#27272C] bg-[#16161A] p-4 min-[360px]:p-5 sm:p-8 space-y-5 min-w-0">
              <div className="space-y-1 pb-4 border-b border-[#27272C]">
                <h3 className="font-display text-2xl font-semibold text-[#FAF9F7]">
                  Create Account
                </h3>
                <p className="text-xs text-[#A39F97]">
                  Create your {brandName} account to get started.
                </p>
              </div>
              <CustomerAuthForm
                variant="page"
                initialMode="register"
                lockedMode
                idPrefix="landing-register"
                hideBrandHeader
                hideModeSwitch
                onSuccess={handleAuthSuccess}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="w-full max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-8 py-5 border-t border-[#FAF9F7]/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8E8980]">
        <span>{brandName} · Fashion Shopping Platform</span>
        <span className="uppercase tracking-[0.2em] text-[#C9C2B6]">STYLE WITHOUT LIMITS.</span>
      </footer>
    </div>
  );
}
