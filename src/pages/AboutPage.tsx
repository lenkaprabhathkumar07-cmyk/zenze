import React from 'react';
import { Compass, Layers, MapPin, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';

export function AboutPage() {
  return (
    <div className="max-w-6xl 2xl:max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-16 space-y-10 sm:space-y-16">
      {/* Main Hero Section */}
      <section className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141418] p-5 sm:p-14 text-center space-y-6">
        <div className="flex justify-center">
          <BrandLogo variant="primary" imgClassName="h-20 sm:h-28" />
        </div>
        <div className="space-y-3 max-w-2xl mx-auto">
          <p className="text-xs tracking-[0.24em] uppercase text-[#8C1D2F] dark:text-[#E06D7E] font-medium">
            ABOUT ZENZE
          </p>
          <h1 className="font-display text-[clamp(1.75rem,4vw,3rem)] font-semibold text-[#141413] dark:text-[#F5F3EE] leading-[1.12] tracking-tight">
            STYLE WITHOUT LIMITS.
          </h1>
          <p className="text-sm sm:text-base text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
            ZENZE is a modern fashion brand focused on bringing stylish shirts and pants to the next generation. We believe that personal style is more than clothing — it&apos;s an expression of identity.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <span className="inline-flex items-center px-5 py-2.5 rounded-md border border-[#141413]/15 dark:border-[#F5F3EE]/20 bg-[#FAF9F7] dark:bg-[#1B1B20] text-[11px] sm:text-xs font-semibold tracking-[0.2em] uppercase text-[#141413] dark:text-[#F5F3EE]">
            MEN&apos;S SHIRTS
          </span>
          <span className="inline-flex items-center px-5 py-2.5 rounded-md border border-[#141413]/15 dark:border-[#F5F3EE]/20 bg-[#FAF9F7] dark:bg-[#1B1B20] text-[11px] sm:text-xs font-semibold tracking-[0.2em] uppercase text-[#141413] dark:text-[#F5F3EE]">
            MEN&apos;S PANTS
          </span>
        </div>
      </section>

      {/* Sections 1–3: Our Vision, Our Collection, Our Promise */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#2C2C33] flex items-center justify-center">
            <Compass className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" />
          </div>
          <h2 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Our Vision
          </h2>
          <p className="text-sm text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
            To make stylish and quality fashion accessible to everyone through a simple and convenient online shopping experience.
          </p>
        </div>

        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#2C2C33] flex items-center justify-center">
            <Layers className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" />
          </div>
          <h2 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Our Collection
          </h2>
          <p className="text-sm text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
            Discover carefully selected shirts and pants from available clothing suppliers, bringing together everyday comfort, modern styles and affordable choices.
          </p>
        </div>

        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#2C2C33] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" />
          </div>
          <h2 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Our Promise
          </h2>
          <p className="text-sm text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
            We aim to provide a reliable shopping experience through transparent product details, customer support and dedicated service.
          </p>
        </div>
      </section>

      {/* Section 4: Our Journey */}
      <section className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] text-[#FAF9F7] p-6 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6 sm:gap-8">
        <div className="space-y-3 max-w-2xl">
          <BrandLogo variant="secondary" tone="dark" imgClassName="h-12" showTagline taglineClassName="mt-1.5 text-[9px] sm:text-[10px] font-semibold tracking-[0.26em]" />
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Our Journey
          </h2>
          <p className="text-sm sm:text-base text-[#C9C4BA] leading-relaxed">
            Starting in Hyderabad, ZENZE aims to grow into a trusted online fashion destination.
          </p>
        </div>
        <div className="inline-flex items-center gap-2.5 text-xs uppercase tracking-[0.2em] text-[#E8E4DC] md:shrink-0">
          <MapPin className="w-4 h-4 text-[#E06D7E] shrink-0" />
          <span>Hyderabad</span>
        </div>
      </section>
    </div>
  );
}
