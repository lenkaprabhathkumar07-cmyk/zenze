import React from 'react';
import { ArrowRight, CheckCircle2, Ruler, Scissors, ShieldCheck, Sparkles } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useStore } from '../context/StoreContext';

export function AboutPage() {
  const { navigate, settings, brandIdentity } = useStore();
  const brandName = brandIdentity.brandName || settings.brandName || 'ZENZE';

  return (
    <div className="max-w-6xl 2xl:max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-16 space-y-10 sm:space-y-16">
      <section className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141418] p-5 sm:p-14 text-center space-y-6">
        <div className="flex justify-center">
          <BrandLogo variant="primary" imgClassName="h-20 sm:h-28" />
        </div>
        <div className="space-y-3 max-w-2xl mx-auto">
          <p className="text-xs tracking-[0.24em] uppercase text-[#8C1D2F] dark:text-[#E06D7E] font-medium">
            Atelier Heritage &amp; Craft
          </p>
          <h1 className="font-display text-[clamp(1.75rem,4vw,3rem)] font-semibold text-[#141413] dark:text-[#F5F3EE] leading-[1.12]">
            Modern Silhouettes, Tailored to Your Measure
          </h1>
          <p className="text-sm sm:text-base text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
            {brandName} unites contemporary black-and-white couture discipline with artisanal Indian handloom silks, precision tailoring, and transparent garment craftsmanship across Mumbai, Bengaluru, and New Delhi.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/womens')}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white text-xs font-semibold tracking-wider uppercase transition-colors cursor-pointer"
          >
            <span>Explore Women&apos;s Collection</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => navigate('/mens')}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg border border-[#141413] dark:border-[#F5F3EE] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] text-xs font-semibold tracking-wider uppercase transition-colors cursor-pointer"
          >
            <span>Explore Men&apos;s Edit</span>
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#2C2C33] flex items-center justify-center">
            <Scissors className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" />
          </div>
          <h2 className="font-display text-xl font-semibold">Bespoke Master Tailoring</h2>
          <p className="text-sm text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
            Every custom-stitched piece is drafted to your exact measurements with direct tailor oversight, fit adjustments, and multi-stage atelier quality inspection.
          </p>
        </div>

        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#2C2C33] flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" />
          </div>
          <h2 className="font-display text-xl font-semibold">Instant Ready-to-Ship</h2>
          <p className="text-sm text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
            Signature ready-made silhouettes crafted in small batch runs from pure Chanderi, mulberry silk, and Japanese crepe, dispatched rapidly in protective keepsake packaging.
          </p>
        </div>

        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#2C2C33] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" />
          </div>
          <h2 className="font-display text-xl font-semibold">3-Day Easy Returns &amp; Care</h2>
          <p className="text-sm text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
            Ready-to-Ship pieces include doorstep reverse pickup via the {brandName} fleet and clear, itemized refund transparency on every order.
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] text-[#FAF9F7] p-5 sm:p-10 grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 items-center">
        <div className="space-y-3">
          <BrandLogo variant="secondary" tone="dark" imgClassName="h-12" />
          <h3 className="font-display text-2xl sm:text-3xl font-semibold">
            Studio Bespoke Commission
          </h3>
          <p className="text-sm text-[#C9C4BA] leading-relaxed">
            Upload your inspiration sketches or choose a silhouette crafted by {brandName} master tailors and collaborate end-to-end.
          </p>
        </div>
        <div className="space-y-3 md:justify-self-end">
          <div className="flex items-center gap-2.5 text-xs text-[#E8E4DC]">
            <Ruler className="w-4 h-4 text-[#E06D7E]" />
            <span>Exact body-measurement drafting &amp; WhatsApp concierge updates</span>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-[#E8E4DC]">
            <CheckCircle2 className="w-4 h-4 text-[#E06D7E]" />
            <span>Flexible 20%–40% atelier advance booking on bespoke orders</span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/womens/stitch')}
            className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#FAF9F7] text-[#141413] hover:bg-[#E06D7E] hover:text-white text-xs font-semibold tracking-wider uppercase transition-colors cursor-pointer"
          >
            <span>Open Stitch My Dress Studio</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>
    </div>
  );
}
