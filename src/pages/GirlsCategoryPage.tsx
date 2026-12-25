import React, { useEffect, useMemo } from 'react';
import { StitchingDressesCatalog } from '../components/StitchingDressesCatalog';
import { useStore } from '../context/StoreContext';
import { WomensInstantPage } from './WomensInstantPage';

/**
 * Girls Custom Stitching remains at `/girls/category/stitching-dresses`.
 * All legacy Girls Ready-Made category URLs (Kurtis, Kurta Sets, Co-ord Sets,
 * Western Dresses, Party Wear, Tops & Bottom Wear, Maxi Dresses, Lehengas,
 * Sarees, Jumpsuits, etc.) bypass category selection and open the direct
 * Girls Ready-Made dress gallery immediately.
 */
export function GirlsCategoryPage({ slug }: { slug: string }) {
  const { categories, tailorDesigns, navigate } = useStore();
  const normalizedSlug = slug.trim().toLowerCase();
  const isStitchingCategory = normalizedSlug === 'stitching-dresses';

  useEffect(() => {
    if (!isStitchingCategory) {
      navigate('/womens/instant', { replace: true });
    }
  }, [isStitchingCategory, navigate]);

  const stitchingCategory = useMemo(
    () => categories.find((c) => c.slug.toLowerCase() === 'stitching-dresses') || null,
    [categories]
  );

  const approvedGirlsDesignsCount = useMemo(
    () =>
      tailorDesigns.filter(
        (d) => d.department === 'Womens' && d.approvalStatus === 'approved' && d.isActive !== false
      ).length,
    [tailorDesigns]
  );

  if (!isStitchingCategory) {
    return <WomensInstantPage />;
  }

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] pb-16">
      <section className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 pt-6 sm:pt-8 pb-6 border-b border-[#E8E4DC] dark:border-[#27272C]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8C1D2F] dark:text-[#E06D7E]">
              <span>ZENZE · Girls&apos; Bespoke Stitching</span>
            </div>
            <h1 className="font-display text-[clamp(1.75rem,4vw,2.65rem)] font-semibold leading-[1.1]">
              {stitchingCategory?.name || 'Stitching Dresses'}
            </h1>
            {stitchingCategory?.description && (
              <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] max-w-2xl">
                {stitchingCategory.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span className="text-xs font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
              {`${approvedGirlsDesignsCount} ${approvedGirlsDesignsCount === 1 ? 'Design' : 'Designs'}`}
            </span>
          </div>
        </div>
      </section>

      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 pt-8 sm:pt-10">
        <StitchingDressesCatalog />
      </div>
    </div>
  );
}
