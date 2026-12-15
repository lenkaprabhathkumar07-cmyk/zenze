import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export function isHomeRoute(fullRoute: string): boolean {
  const path = (fullRoute || '/').split('?')[0] || '/';
  return path === '/' || path === '/style-select';
}

export function InnerPageBackBar() {
  const { route, goBack } = useStore();

  if (isHomeRoute(route)) {
    return null;
  }

  return (
    <div
      data-testid="zenze-back-bar"
      className="bg-[#FAF9F7] dark:bg-[#0E0E10] border-b border-[#E8E4DC]/80 dark:border-[#27272C]/80"
    >
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 min-[360px]:px-4 sm:px-6 py-2 flex items-center justify-start">
        <button
          type="button"
          onClick={() => goBack()}
          data-testid="zenze-back-button"
          aria-label="Back to previous page"
          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#141413] hover:text-[#FAF9F7] hover:border-[#141413] dark:hover:bg-[#F5F3EE] dark:hover:text-[#141413] dark:hover:border-[#F5F3EE] text-xs font-semibold tracking-wide transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413] dark:focus-visible:ring-[#F5F3EE]"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Back</span>
        </button>
      </div>
    </div>
  );
}
