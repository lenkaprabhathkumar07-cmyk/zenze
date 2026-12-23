import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Compass, Gamepad2, Layers, Scissors, ShieldCheck, Tag } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';

const DIFFERENTIATORS = [
  {
    index: '01',
    title: 'Affordable Fashion',
    description: 'Modern styles and everyday essentials at budget-friendly prices.',
    Icon: Tag,
  },
  {
    index: '02',
    title: 'Custom Stitching',
    description: 'Choose your design, personalise your outfit and get it tailored to your measurements.',
    Icon: Scissors,
  },
  {
    index: '03',
    title: 'Play, Discover & Save',
    description: 'Enjoy interactive mystery games, complete challenges and unlock exciting shopping savings.',
    Icon: Gamepad2,
  },
] as const;

export function AboutPage() {
  const prefersReducedMotion = Boolean(useReducedMotion());

  const fadeUp = (delay = 0) =>
    prefersReducedMotion
      ? { initial: { opacity: 1, y: 0 }, whileInView: { opacity: 1, y: 0 } }
      : {
          initial: { opacity: 0, y: 18 },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: true, amount: 0.2 },
          transition: { duration: 0.55, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  return (
    <div className="w-full max-w-6xl 2xl:max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-8 sm:py-16 lg:py-20 space-y-8 sm:space-y-14">
      {/* 1. Brand Introduction */}
      <motion.section
        aria-label="Brand Introduction"
        initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0.05 : 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="relative overflow-hidden rounded-2xl bg-[#0B0B0D] text-[#FAF9F7] border border-[#D4B475]/30 px-4 py-10 sm:px-14 sm:py-16 lg:py-20 text-center shadow-[0_28px_80px_-32px_rgba(0,0,0,0.65)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 sm:inset-5 rounded-xl border border-[#D4B475]/15"
        />

        <div className="relative z-10 max-w-3xl mx-auto space-y-6 sm:space-y-7">
          <div className="flex justify-center">
            <BrandLogo variant="primary" tone="dark" imgClassName="h-16 sm:h-24" />
          </div>

          <div className="flex items-center justify-center gap-3.5">
            <span className="h-px w-10 sm:w-14 bg-gradient-to-r from-transparent to-[#D4B475]/80" />
            <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.3em] text-[#D4B475]">
              About ZENZE
            </p>
            <span className="h-px w-10 sm:w-14 bg-gradient-to-l from-transparent to-[#D4B475]/80" />
          </div>

          <h1 className="font-display text-[clamp(2rem,4.6vw,3.5rem)] font-medium leading-[1.08] tracking-[0.04em] text-[#FFFFFF]">
            STYLE WITHOUT LIMITS.
          </h1>

          <p className="max-w-2xl mx-auto text-sm sm:text-base leading-[1.8] text-[#C9C3B8]">
            ZENZE brings together affordable modern fashion, personalised custom stitching and exciting shopping experiences. Our goal is to make fashion more accessible, creative and enjoyable for everyone.
          </p>
        </div>
      </motion.section>

      {/* 2. Our Vision & 3. Our Collection */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
        <motion.article
          {...fadeUp(0)}
          className="group relative rounded-2xl border border-[#E6DFD3] dark:border-[#27272C] hover:border-[#D4B475]/65 dark:hover:border-[#D4B475]/55 bg-[#FFFFFF] dark:bg-[#131317] p-5 sm:p-10 transition-colors duration-300 shadow-[0_12px_40px_-28px_rgba(20,20,19,0.22)]"
        >
          <div className="flex items-center justify-between mb-6">
            <div className="w-11 h-11 rounded-xl border border-[#D4B475]/40 bg-[#FAF7F0] dark:bg-[#1A1A20] flex items-center justify-center transition-transform duration-300 group-hover:scale-105">
              <Compass className="w-5 h-5 text-[#9C7A3C] dark:text-[#D4B475]" />
            </div>
            <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.22em] text-[#B39458] dark:text-[#D4B475]/80">
              02
            </span>
          </div>

          <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#141413] dark:text-[#FAF9F7] tracking-tight">
            Our Vision
          </h2>
          <div className="mt-3 mb-5 h-px w-12 bg-[#D4B475] transition-all duration-300 group-hover:w-20" />
          <p className="text-sm sm:text-[15px] leading-[1.8] text-[#57544F] dark:text-[#B5B0A8]">
            To make stylish and quality fashion accessible to everyone through a simple, convenient and reliable online shopping experience.
          </p>
        </motion.article>

        <motion.article
          {...fadeUp(0.08)}
          className="group relative rounded-2xl border border-[#E6DFD3] dark:border-[#27272C] hover:border-[#D4B475]/65 dark:hover:border-[#D4B475]/55 bg-[#FFFFFF] dark:bg-[#131317] p-5 sm:p-10 transition-colors duration-300 shadow-[0_12px_40px_-28px_rgba(20,20,19,0.22)]"
        >
          <div className="flex items-center justify-between mb-6">
            <div className="w-11 h-11 rounded-xl border border-[#D4B475]/40 bg-[#FAF7F0] dark:bg-[#1A1A20] flex items-center justify-center transition-transform duration-300 group-hover:scale-105">
              <Layers className="w-5 h-5 text-[#9C7A3C] dark:text-[#D4B475]" />
            </div>
            <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.22em] text-[#B39458] dark:text-[#D4B475]/80">
              03
            </span>
          </div>

          <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#141413] dark:text-[#FAF9F7] tracking-tight">
            Our Collection
          </h2>
          <div className="mt-3 mb-5 h-px w-12 bg-[#D4B475] transition-all duration-300 group-hover:w-20" />
          <p className="text-sm sm:text-[15px] leading-[1.8] text-[#57544F] dark:text-[#B5B0A8]">
            Discover carefully selected shirts and pants from our clothing partners, bringing together everyday comfort, modern styles and affordable choices.
          </p>
        </motion.article>
      </section>

      {/* 4. What Makes ZENZE Different */}
      <motion.section
        {...fadeUp(0.05)}
        aria-label="What Makes ZENZE Different"
        className="rounded-2xl border border-[#E6DFD3] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#111115] px-4 py-8 sm:px-12 sm:py-14 space-y-8 sm:space-y-10 shadow-[0_12px_40px_-28px_rgba(20,20,19,0.2)]"
      >
        <div className="max-w-2xl mx-auto text-center space-y-3">
          <div className="flex items-center justify-center gap-3">
            <span className="h-px w-8 bg-[#D4B475]/70" />
            <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.24em] text-[#9C7A3C] dark:text-[#D4B475]">
              04
            </span>
            <span className="h-px w-8 bg-[#D4B475]/70" />
          </div>
          <h2 className="font-display text-[clamp(1.75rem,3.4vw,2.5rem)] font-medium text-[#141413] dark:text-[#FAF9F7] tracking-tight">
            What Makes ZENZE Different
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
          {DIFFERENTIATORS.map((item, idx) => {
            const Icon = item.Icon;
            return (
              <motion.div
                key={item.index}
                {...fadeUp(0.08 + idx * 0.06)}
                className="group relative flex flex-col justify-between rounded-xl border border-[#EDE7DC] dark:border-[#25252B] hover:border-[#D4B475]/70 dark:hover:border-[#D4B475]/55 bg-[#FAF9F6] dark:bg-[#16161B] p-7 transition-all duration-300 hover:-translate-y-0.5"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-lg border border-[#D4B475]/35 bg-[#FFFFFF] dark:bg-[#1D1D24] flex items-center justify-center transition-colors duration-300 group-hover:border-[#D4B475]">
                      <Icon className="w-4 h-4 text-[#9C7A3C] dark:text-[#D4B475]" />
                    </div>
                    <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.2em] text-[#B39458] dark:text-[#D4B475]/75">
                      {item.index}
                    </span>
                  </div>

                  <h3 className="font-display text-xl font-semibold text-[#141413] dark:text-[#FAF9F7] leading-snug">
                    {item.title}
                  </h3>

                  <p className="text-sm leading-[1.75] text-[#57544F] dark:text-[#ABA59C]">
                    {item.description}
                  </p>
                </div>

                <div className="mt-6 h-[1.5px] w-10 bg-[#D4B475]/60 transition-all duration-300 group-hover:w-full group-hover:bg-[#D4B475]" />
              </motion.div>
            );
          })}
        </div>
      </motion.section>

      {/* 5. Our Promise */}
      <motion.section
        {...fadeUp(0.06)}
        aria-label="Our Promise"
        className="relative overflow-hidden rounded-2xl border border-[#D4B475]/35 bg-[#0B0B0D] text-[#FAF9F7] px-6 py-12 sm:px-14 sm:py-16 text-center shadow-[0_28px_80px_-32px_rgba(0,0,0,0.6)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 sm:inset-5 rounded-xl border border-[#D4B475]/15"
        />

        <div className="relative z-10 max-w-2xl mx-auto space-y-5">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full border border-[#D4B475]/45 bg-[#141418]">
            <ShieldCheck className="w-5 h-5 text-[#D4B475]" />
          </div>

          <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.26em] text-[#D4B475]">
            05
          </p>

          <h2 className="font-display text-[clamp(1.8rem,3.6vw,2.6rem)] font-medium text-[#FFFFFF] tracking-tight">
            Our Promise
          </h2>

          <div className="flex items-center justify-center gap-3 py-1">
            <span className="h-px w-14 sm:w-20 bg-gradient-to-r from-transparent to-[#D4B475]/80" />
            <span className="w-1.5 h-1.5 rotate-45 bg-[#D4B475]" />
            <span className="h-px w-14 sm:w-20 bg-gradient-to-l from-transparent to-[#D4B475]/80" />
          </div>

          <p className="text-sm sm:text-base leading-[1.8] text-[#C9C3B8]">
            We aim to provide a reliable shopping experience through transparent product details, responsive customer support and dedicated service.
          </p>
        </div>
      </motion.section>
    </div>
  );
}
