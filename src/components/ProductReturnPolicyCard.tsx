import React from 'react';
import { Ban, Headphones, PackageCheck, RotateCcw } from 'lucide-react';
import { useStore } from '../context/StoreContext';

interface ProductReturnPolicyCardProps {
  compact?: boolean;
}

export function ProductReturnPolicyCard({ compact = false }: ProductReturnPolicyCardProps) {
  const { navigate } = useStore();

  return (
    <section
      aria-label="Return Policy"
      className={`rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 sm:p-5 space-y-3.5'
      }`}
    >
      <div className="flex items-center gap-2 pb-2.5 border-b border-[#E8E4DC] dark:border-[#27272C]">
        <RotateCcw className="w-4 h-4 text-[#8C1D2F] dark:text-[#E5C98B] shrink-0" />
        <h2 className="text-xs sm:text-[13px] font-semibold uppercase tracking-[0.14em] text-[#141413] dark:text-[#F5F3EE]">
          Return Policy
        </h2>
      </div>

      <div className={`grid grid-cols-1 ${compact ? 'gap-2.5' : 'sm:grid-cols-2 gap-3'} text-xs leading-relaxed`}>
        {/* 1. 3-Day Return Policy */}
        <div className="sm:col-span-2 p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC]/80 dark:border-[#27272C]/80 flex items-start gap-2.5">
          <Headphones className="w-4 h-4 text-[#8C1D2F] dark:text-[#E5C98B] shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <h3 className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
              3-Day Return Policy
            </h3>
            <p className="text-[#57544F] dark:text-[#B5B0A8]">
              Customers can request a return within 3 days from the date of delivery. Return requests submitted after 3 days will not be accepted.
            </p>
            <p className="text-[#57544F] dark:text-[#B5B0A8]">
              The return period starts from the actual delivery date and applies only to Delivered orders. Submit a return request directly from your{' '}
              <button
                type="button"
                onClick={() => navigate('/orders')}
                className="font-semibold text-[#8C1D2F] dark:text-[#E5C98B] underline underline-offset-2 hover:opacity-80 cursor-pointer"
              >
                My Orders
              </button>{' '}
              section.
            </p>
          </div>
        </div>

        {/* 2. No Exchange Policy */}
        <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC]/80 dark:border-[#27272C]/80 flex items-start gap-2.5">
          <Ban className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0 mt-0.5" />
          <div className="space-y-0.5 min-w-0">
            <h3 className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
              No Exchange Policy
            </h3>
            <p className="text-[#57544F] dark:text-[#B5B0A8]">
              ZENZE does not provide product exchanges.
            </p>
          </div>
        </div>

        {/* 3. No Order Cancellation Policy */}
        <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC]/80 dark:border-[#27272C]/80 flex items-start gap-2.5">
          <Ban className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0 mt-0.5" />
          <div className="space-y-0.5 min-w-0">
            <h3 className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
              No Order Cancellation Policy
            </h3>
            <p className="text-[#57544F] dark:text-[#B5B0A8]">
              Once an order is placed, it cannot be cancelled.
            </p>
          </div>
        </div>

        {/* 4. Important Packaging Box Policy */}
        <div className="sm:col-span-2 p-3 rounded-lg bg-[#FEF3C7]/45 dark:bg-[#451A03]/25 border border-[#D97706]/30 flex items-start gap-2.5">
          <PackageCheck className="w-4 h-4 text-[#B45309] dark:text-[#FCD34D] shrink-0 mt-0.5" />
          <div className="space-y-0.5 min-w-0">
            <h3 className="font-semibold text-[#92400E] dark:text-[#FDE68A]">
              Important Packaging Box Policy
            </h3>
            <p className="text-[#78350F] dark:text-[#FCD34D]/90">
              The original ZENZE packaging box is important for returns. Customers must keep the original packaging box and return the dress with its original packaging.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
