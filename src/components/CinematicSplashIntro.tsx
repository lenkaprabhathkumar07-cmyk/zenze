import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

const WORDMARK_LETTERS = ['Z', 'E', 'N', 'Z', 'E'] as const;

interface CinematicSplashIntroProps {
  onComplete: () => void;
}

export function CinematicSplashIntro({ onComplete }: CinematicSplashIntroProps) {
  const prefersReducedMotion = useReducedMotion();
  const [exiting, setExiting] = useState(false);
  const completedRef = useRef(false);

  const triggerExit = React.useCallback(() => {
    if (completedRef.current) return;
    setExiting(true);
    window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onComplete();
    }, prefersReducedMotion ? 220 : 520);
  }, [onComplete, prefersReducedMotion]);

  useEffect(() => {
    const holdDurationMs = prefersReducedMotion ? 900 : 3900;
    const timer = window.setTimeout(() => {
      triggerExit();
    }, holdDurationMs);
    return () => window.clearTimeout(timer);
  }, [prefersReducedMotion, triggerExit]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="ZENZE brand introduction"
      initial={{ opacity: 1 }}
      animate={{ opacity: exiting ? 0 : 1 }}
      transition={{ duration: prefersReducedMotion ? 0.2 : 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-[70] bg-[#000000] text-[#FAF9F7] flex flex-col items-center justify-center px-4 sm:px-6 py-8 pb-[calc(3.75rem+env(safe-area-inset-bottom))] overflow-y-auto overflow-x-hidden select-none"
    >
      {/* Subtle radial editorial light reveal behind the center mark */}
      <motion.div
        aria-hidden="true"
        initial={prefersReducedMotion ? { opacity: 0.55, scale: 1 } : { opacity: 0, scale: 0.7 }}
        animate={
          prefersReducedMotion
            ? { opacity: 0.55, scale: 1 }
            : { opacity: [0, 0.72, 0.42], scale: [0.7, 1.06, 1] }
        }
        transition={{ duration: prefersReducedMotion ? 0.2 : 2.6, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-none absolute w-[260px] h-[260px] sm:w-[440px] sm:h-[440px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(250,249,247,0.16) 0%, rgba(140,29,47,0.10) 38%, rgba(0,0,0,0) 72%)',
        }}
      />

      {/* Centered Logo + Wordmark + Tagline stack */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-full my-auto">
        {/* Existing ZENZE Submark Logo */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.82 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{
            duration: prefersReducedMotion ? 0.2 : 1.55,
            delay: prefersReducedMotion ? 0 : 0.2,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="relative flex items-center justify-center"
        >
          <BrandLogo
            variant="submark"
            tone="dark"
            imgClassName="w-20 sm:w-28 md:w-32 h-auto"
            alt="ZENZE Logo"
          />
        </motion.div>

        {/* Subtle luminous hairline divider */}
        <motion.div
          aria-hidden="true"
          initial={prefersReducedMotion ? { scaleX: 1, opacity: 0.35 } : { scaleX: 0, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 0.35 }}
          transition={{
            duration: prefersReducedMotion ? 0.15 : 0.9,
            delay: prefersReducedMotion ? 0 : 1.25,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="mt-4 sm:mt-7 mb-3.5 sm:mb-5 h-px w-16 sm:w-24 origin-center bg-gradient-to-r from-transparent via-[#FAF9F7] to-transparent"
        />

        {/* Letter-by-letter ZENZE wordmark reveal */}
        <h1
          aria-label="ZENZE"
          className="font-display text-[clamp(2rem,8vw,3.75rem)] font-semibold text-[#FAF9F7] tracking-[0.28em] sm:tracking-[0.42em] pl-[0.28em] sm:pl-[0.42em] leading-none flex items-center justify-center"
        >
          {WORDMARK_LETTERS.map((letter, idx) => (
            <motion.span
              key={`${letter}-${idx}`}
              initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: prefersReducedMotion ? 0.15 : 0.68,
                delay: prefersReducedMotion ? 0 : 1.5 + idx * 0.17,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="inline-block"
            >
              {letter}
            </motion.span>
          ))}
        </h1>

        {/* Optional Brand Tagline */}
        <motion.p
          initial={prefersReducedMotion ? { opacity: 0.82, y: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 0.82, y: 0 }}
          transition={{
            duration: prefersReducedMotion ? 0.15 : 0.8,
            delay: prefersReducedMotion ? 0 : 2.6,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="mt-3 sm:mt-4 text-[10px] sm:text-xs font-medium uppercase tracking-[0.24em] sm:tracking-[0.34em] pl-[0.24em] sm:pl-[0.34em] text-[#C9C2B6] max-w-xs sm:max-w-none"
        >
          YOUR STYLE. YOUR IDENTITY.
        </motion.p>
      </div>

      {/* Discreet accessibility / skip control */}
      <button
        type="button"
        onClick={triggerExit}
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 sm:bottom-6 sm:right-6 z-20 inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-[11px] font-medium uppercase tracking-[0.2em] text-[#9E978C] hover:text-[#FAF9F7] transition-colors cursor-pointer"
      >
        <span>Skip Intro</span>
        <ArrowRight className="w-3 h-3" />
      </button>
    </motion.div>
  );
}
