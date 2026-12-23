import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';

interface FooterNavItem {
  index: string;
  label: string;
  to: string;
}

const EXPLORE_COLLECTIONS: readonly FooterNavItem[] = [
  { index: '01', label: 'Ready to Wear', to: '/shop?type=ready_to_ship' },
  { index: '02', label: 'Custom Stitching', to: '/shop?type=custom_stitching' },
  { index: '03', label: "Women's Fashion", to: '/womens' },
  { index: '04', label: "Men's Fashion", to: '/mens' },
  { index: '05', label: 'ZENZE Videos', to: '/videos' },
  { index: '06', label: 'ZENZE UNLOCK', to: '/zenze-unlock' },
] as const;

export function CustomerFooter() {
  const { navigate, settings, brandIdentity } = useStore();
  const brandName = brandIdentity.brandName || settings.brandName || 'ZENZE';

  const customerServiceItems: readonly FooterNavItem[] = [
    { index: '01', label: `About ${brandName}`, to: '/about' },
    { index: '02', label: 'Help & Support', to: '/contact' },
  ];

  return (
    <footer className="relative mt-16 sm:mt-24 bg-[#08080A] text-[#F5F3EE] overflow-hidden">
      {/* Fine Champagne-Gold Top Accent Rule */}
      <div
        aria-hidden="true"
        className="h-px w-full bg-gradient-to-r from-transparent via-[#D4B475]/75 to-transparent"
      />

      {/* Ultra-subtle Ambient Champagne Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[min(90vw,780px)] h-56 rounded-full bg-[#D4B475]/[0.045] blur-3xl"
      />

      <div className="relative max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 pt-12 sm:pt-20 pb-10 sm:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-10 items-start">
          {/* Refined Brand Identity Column */}
          <div className="lg:col-span-4 flex flex-col items-start space-y-6">
            <button
              type="button"
              onClick={() => navigate('/style-select')}
              aria-label={brandName}
              className="group inline-flex items-center cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#D4B475] transition-opacity duration-300 hover:opacity-90 motion-reduce:transition-none"
            >
              <BrandLogo
                variant="primary"
                tone="dark"
                imgClassName="h-14 sm:h-[68px]"
                alt={`${brandName} logo`}
              />
            </button>

            <div className="flex items-center gap-3 w-full max-w-[200px]" aria-hidden="true">
              <span className="h-px flex-1 bg-gradient-to-r from-[#D4B475]/70 to-[#D4B475]/15" />
              <span className="w-1.5 h-1.5 rotate-45 bg-[#D4B475]/80 shrink-0" />
            </div>

            <p className="text-xs sm:text-[13px] leading-relaxed tracking-[0.02em] text-[#B5B0A6] max-w-[260px]">
              Curated ready-to-wear silhouettes and bespoke custom stitching, designed with restraint.
            </p>
          </div>

          {/* Exactly Two Main Footer Sections — Side by Side on Desktop, Vertical on Mobile */}
          <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-12 md:gap-10 lg:gap-14">
            {/* Section 1: EXPLORE COLLECTIONS */}
            <section aria-labelledby="footer-explore-heading" className="min-w-0">
              <div className="flex items-end justify-between gap-4 pb-4 border-b border-[#D4B475]/25">
                <div className="space-y-1.5">
                  <p className="text-[10px] font-mono-tabular uppercase tracking-[0.32em] text-[#D4B475]">
                    I
                  </p>
                  <h3
                    id="footer-explore-heading"
                    className="font-display text-[19px] min-[360px]:text-[22px] sm:text-2xl font-medium tracking-[0.08em] sm:tracking-[0.14em] uppercase text-[#FFFFFF] leading-tight"
                  >
                    Explore Collections
                  </h3>
                </div>
                <span aria-hidden="true" className="w-1.5 h-1.5 rotate-45 bg-[#D4B475]/75 mb-1 shrink-0" />
              </div>

              <ul className="mt-2 divide-y divide-[#FAF9F7]/[0.07]">
                {EXPLORE_COLLECTIONS.map((item) => (
                  <li key={item.to}>
                    <button
                      type="button"
                      onClick={() => navigate(item.to)}
                      className="group relative w-full py-3.5 sm:py-4 flex items-center justify-between gap-4 text-left cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#D4B475] transition-colors duration-300 hover:bg-[#D4B475]/[0.035] px-0 sm:px-1.5 sm:-mx-1.5 motion-reduce:transition-none"
                    >
                      <span className="flex items-baseline gap-4 min-w-0">
                        <span className="font-mono-tabular text-[10px] tracking-[0.18em] text-[#D4B475]/70 group-hover:text-[#E5C98B] transition-colors duration-300 shrink-0 motion-reduce:transition-none">
                          {item.index}
                        </span>
                        <span className="text-sm sm:text-[15px] font-light tracking-[0.06em] text-[#EAE7E0] group-hover:text-[#FFFFFF] group-hover:translate-x-1 transition-all duration-300 truncate motion-reduce:transition-none">
                          {item.label}
                        </span>
                      </span>

                      <ArrowUpRight className="w-4 h-4 text-[#D4B475]/55 group-hover:text-[#E5C98B] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-300 shrink-0 motion-reduce:transition-none" />

                      {/* Animated Champagne-Gold Underline */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-1.5 right-1.5 bottom-0 h-px bg-gradient-to-r from-[#D4B475] via-[#E8CE96] to-transparent origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out motion-reduce:transition-none"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            {/* Section 2: CUSTOMER SERVICE */}
            <section aria-labelledby="footer-service-heading" className="min-w-0 flex flex-col">
              <div className="flex items-end justify-between gap-4 pb-4 border-b border-[#D4B475]/25">
                <div className="space-y-1.5">
                  <p className="text-[10px] font-mono-tabular uppercase tracking-[0.32em] text-[#D4B475]">
                    II
                  </p>
                  <h3
                    id="footer-service-heading"
                    className="font-display text-[19px] min-[360px]:text-[22px] sm:text-2xl font-medium tracking-[0.08em] sm:tracking-[0.14em] uppercase text-[#FFFFFF] leading-tight"
                  >
                    Customer Service
                  </h3>
                </div>
                <span aria-hidden="true" className="w-1.5 h-1.5 rotate-45 bg-[#D4B475]/75 mb-1 shrink-0" />
              </div>

              <ul className="mt-4 space-y-3.5">
                {customerServiceItems.map((item) => (
                  <li key={item.to}>
                    <button
                      type="button"
                      onClick={() => navigate(item.to)}
                      className="group relative w-full px-4 sm:px-5 py-4 sm:py-6 rounded-lg border border-[#FAF9F7]/[0.09] hover:border-[#D4B475]/55 bg-[#0F0F13] hover:bg-[#141310] flex items-center justify-between gap-3 sm:gap-4 text-left cursor-pointer overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#D4B475] transition-all duration-300 motion-reduce:transition-none"
                    >
                      <span className="flex items-baseline gap-3 sm:gap-4 min-w-0">
                        <span className="font-mono-tabular text-[10px] tracking-[0.18em] text-[#D4B475]/75 group-hover:text-[#E5C98B] transition-colors duration-300 shrink-0 motion-reduce:transition-none">
                          {item.index}
                        </span>
                        <span className="font-display text-lg min-[360px]:text-xl sm:text-[22px] font-medium tracking-[0.05em] sm:tracking-[0.06em] text-[#F5F3EE] group-hover:text-[#FFFFFF] group-hover:translate-x-1 transition-all duration-300 truncate motion-reduce:transition-none">
                          {item.label}
                        </span>
                      </span>

                      <span className="w-8 h-8 rounded-full border border-[#D4B475]/30 group-hover:border-[#E5C98B] group-hover:bg-[#D4B475]/15 flex items-center justify-center shrink-0 transition-all duration-300 motion-reduce:transition-none">
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#D4B475] group-hover:text-[#E8CE96] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-300 motion-reduce:transition-none" />
                      </span>

                      {/* Animated Champagne-Gold Bottom Hairline */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#D4B475] to-transparent origin-center scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out motion-reduce:transition-none"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </div>

      {/* Minimal Copyright Baseline */}
      <div className="border-t border-[#FAF9F7]/[0.08]">
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left text-[11px] tracking-[0.06em] sm:tracking-[0.08em] text-[#8E8A82]">
          <span>© {new Date().getFullYear()} {brandName}. All rights reserved.</span>
          <span className="inline-flex items-center gap-2 uppercase tracking-[0.26em] text-[#D4B475]/80">
            <span aria-hidden="true" className="w-1 h-1 rotate-45 bg-[#D4B475]/80" />
            <span>{brandName}</span>
            <span aria-hidden="true" className="w-1 h-1 rotate-45 bg-[#D4B475]/80" />
          </span>
        </div>
      </div>
    </footer>
  );
}
