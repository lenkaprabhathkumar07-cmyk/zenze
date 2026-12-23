import React, { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { isGirlsParentSection } from '../shared/gender';

export function WomensFashionLandingPage() {
  const { fashionConfig, products, tailorDesigns, navigate } = useStore();

  const readyMadeImage = useMemo(() => {
    if (fashionConfig.instantImage) return fashionConfig.instantImage;
    const firstReady = products.find(
      (p) =>
        p.isPublished !== false &&
        p.productType === 'ready_to_ship' &&
        isGirlsParentSection(p.parentSection)
    );
    return (
      firstReady?.variants.find((v) => v.isEnabled && v.images?.length > 0)?.images?.[0] ||
      firstReady?.primaryImages?.[0] ||
      ''
    );
  }, [fashionConfig.instantImage, products]);

  const stitchingImage = useMemo(() => {
    if (fashionConfig.stitchImage) return fashionConfig.stitchImage;
    const firstDesign = tailorDesigns.find(
      (d) =>
        d.department === 'Womens' &&
        d.approvalStatus === 'approved' &&
        d.isActive !== false &&
        d.images?.length > 0
    );
    return firstDesign?.images?.[0] || '';
  }, [fashionConfig.stitchImage, tailorDesigns]);

  return (
    <section className="min-h-[calc(100dvh-7.75rem)] md:min-h-[calc(100dvh-4rem)] w-full bg-[#FCF9F6] dark:bg-[#0F0E10] text-[#141413] dark:text-[#F5F3EE] px-3 sm:px-6 lg:px-8 py-5 sm:py-10 md:py-14 flex items-center overflow-x-clip">
      <div className="max-w-6xl 2xl:max-w-[1360px] mx-auto w-full">
        <div className="grid grid-cols-2 gap-3 sm:gap-5 md:gap-6 lg:gap-8 items-stretch">
          {/* Card 1: READY-MADE */}
          <button
            type="button"
            onClick={() => navigate('/womens/instant')}
            aria-label="READY-MADE — Shop ready-made girls' dresses"
            className="group relative flex flex-col md:block w-full overflow-hidden rounded-xl md:rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] md:bg-[#141413] dark:bg-[#16161A] md:dark:bg-[#141413] text-center md:text-left shadow-md md:shadow-xl cursor-pointer transition-all duration-200 ease-out active:scale-[0.98] hover:-translate-y-0.5 hover:border-[#C8A46B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A46B] md:aspect-[4/5] md:max-h-[680px] md:min-h-[420px]"
          >
            <div className="relative aspect-[4/5] md:aspect-auto w-full md:h-full overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0">
              <SmartImage
                src={readyMadeImage}
                alt="READY-MADE"
                className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.04]"
              />
              <div className="hidden md:block absolute inset-0 bg-gradient-to-t from-[#0E0E10]/90 via-[#0E0E10]/30 to-transparent" />
            </div>
            <div className="md:hidden flex-1 flex flex-col justify-between p-2 min-[360px]:p-2.5 sm:p-4 gap-1.5 bg-[#FFFFFF] dark:bg-[#16161A]">
              <h2 className="font-display text-[13px] min-[360px]:text-sm sm:text-xl font-bold tracking-[0.04em] min-[360px]:tracking-[0.08em] text-[#141413] dark:text-[#F5F3EE] uppercase leading-tight">
                READY-MADE
              </h2>
              <span className="inline-flex items-center justify-center gap-1 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.1em] sm:tracking-[0.12em] text-[#8C1D2F] dark:text-[#E06D7E]">
                <span>Explore</span>
                <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </span>
            </div>
            <div className="hidden md:block absolute inset-x-0 bottom-0 p-8 lg:p-10 space-y-3">
              <h2 className="font-display text-4xl lg:text-5xl font-semibold tracking-wide text-white uppercase">
                READY-MADE
              </h2>
              <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#FAF9F7] text-[#141413] group-hover:bg-[#C8A46B] group-hover:text-[#141413] text-sm font-semibold tracking-wider uppercase transition-colors">
                <span>Explore</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1 shrink-0" />
              </span>
            </div>
          </button>

          {/* Card 2: STITCHING */}
          <button
            type="button"
            onClick={() => navigate('/girls/category/stitching-dresses')}
            aria-label="STITCHING — Explore custom stitching designs"
            className="group relative flex flex-col md:block w-full overflow-hidden rounded-xl md:rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] md:bg-[#141413] dark:bg-[#16161A] md:dark:bg-[#141413] text-center md:text-left shadow-md md:shadow-xl cursor-pointer transition-all duration-200 ease-out active:scale-[0.98] hover:-translate-y-0.5 hover:border-[#C8A46B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A46B] md:aspect-[4/5] md:max-h-[680px] md:min-h-[420px]"
          >
            <div className="relative aspect-[4/5] md:aspect-auto w-full md:h-full overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0">
              <SmartImage
                src={stitchingImage}
                alt="STITCHING"
                className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.04]"
              />
              <div className="hidden md:block absolute inset-0 bg-gradient-to-t from-[#0E0E10]/90 via-[#0E0E10]/30 to-transparent" />
            </div>
            <div className="md:hidden flex-1 flex flex-col justify-between p-2 min-[360px]:p-2.5 sm:p-4 gap-1.5 bg-[#FFFFFF] dark:bg-[#16161A]">
              <h2 className="font-display text-[13px] min-[360px]:text-sm sm:text-xl font-bold tracking-[0.04em] min-[360px]:tracking-[0.08em] text-[#141413] dark:text-[#F5F3EE] uppercase leading-tight">
                STITCHING
              </h2>
              <span className="inline-flex items-center justify-center gap-1 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.1em] sm:tracking-[0.12em] text-[#8C1D2F] dark:text-[#E06D7E]">
                <span>Explore</span>
                <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </span>
            </div>
            <div className="hidden md:block absolute inset-x-0 bottom-0 p-8 lg:p-10 space-y-3">
              <h2 className="font-display text-4xl lg:text-5xl font-semibold tracking-wide text-white uppercase">
                STITCHING
              </h2>
              <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#FAF9F7] text-[#141413] group-hover:bg-[#C8A46B] group-hover:text-[#141413] text-sm font-semibold tracking-wider uppercase transition-colors">
                <span>Explore</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1 shrink-0" />
              </span>
            </div>
          </button>
        </div>
      </div>
    </section>
  );
}
