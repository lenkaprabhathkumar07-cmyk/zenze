import React from 'react';
import { GitCompareArrows, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { SmartImage } from './SmartImage';

export function CompareTray() {
  const { route, compareProducts, removeCompare, clearCompare, navigate } = useStore();
  const path = route.split('?')[0] || '/';

  if (
    compareProducts.length === 0 ||
    path === '/compare' ||
    path.startsWith('/admin') ||
    path.startsWith('/staff') ||
    path.startsWith('/driver')
  ) {
    return null;
  }

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-6 z-40 sm:max-w-lg bg-[#FFFFFF] dark:bg-[#16161A] border border-[#141413]/20 dark:border-[#3A3A44] rounded-xl shadow-2xl px-3.5 py-2.5 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 min-w-0 overflow-x-auto">
        {compareProducts.map((p) => {
          const thumb = p.variants[0]?.images?.[0] || p.primaryImages?.[0] || '';
          return (
            <div
              key={p.id}
              className="relative flex items-center gap-1.5 pr-1.5 pl-1 py-1 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#27272C] shrink-0"
            >
              <SmartImage
                src={thumb}
                alt={p.name}
                className="w-7 h-9 object-cover rounded"
              />
              <span className="text-[11px] font-medium text-[#141413] dark:text-[#F5F3EE] max-w-[78px] truncate">
                {p.name}
              </span>
              <button
                type="button"
                onClick={() => removeCompare(p.id)}
                aria-label={`Remove ${p.name} from comparison`}
                className="w-5 h-5 rounded-full flex items-center justify-center text-[#6B6862] hover:text-[#8C1D2F] dark:text-[#A39F97] dark:hover:text-[#E06D7E] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => navigate('/compare')}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white text-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
        >
          <GitCompareArrows className="w-3.5 h-3.5" />
          Compare ({compareProducts.length}/3)
        </button>
        <button
          type="button"
          onClick={clearCompare}
          aria-label="Clear compare list"
          className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] text-[11px] text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
        >
          Clear
        </button>
      </div>
    </div>
  );
}
