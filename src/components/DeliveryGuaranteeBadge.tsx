import React from 'react';
import { Truck } from 'lucide-react';
import {
  DELIVERY_GUARANTEE_SUBTEXT,
  DELIVERY_GUARANTEE_TITLE,
  DELIVERY_PROMISE_SHORT,
  formatGuaranteeDate,
} from '../shared/deliveryGuarantee';

interface DeliveryGuaranteeBadgeProps {
  eligible?: boolean;
  variant?: 'compact' | 'detailed' | 'inline';
  expectedDeliveryDate?: string | null;
  className?: string;
}

export function DeliveryGuaranteeBadge({
  eligible = true,
  variant = 'compact',
  expectedDeliveryDate,
  className = '',
}: DeliveryGuaranteeBadgeProps) {
  if (!eligible) {
    return null;
  }

  if (variant === 'compact') {
    return (
      <div
        className={`rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] px-2.5 py-2 space-y-0.5 ${className}`}
      >
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#141413] dark:text-[#F5F3EE]">
          <Truck className="w-3.5 h-3.5 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
          <span className="truncate">{DELIVERY_PROMISE_SHORT}</span>
        </div>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
          {DELIVERY_GUARANTEE_TITLE}
        </div>
        <div className="text-[10px] font-medium text-[#15803D] dark:text-[#86EFAC] leading-snug">
          {DELIVERY_GUARANTEE_SUBTEXT}
        </div>
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <div
        className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#57544F] dark:text-[#B5B0A8] ${className}`}
      >
        <span className="inline-flex items-center gap-1 font-semibold text-[#141413] dark:text-[#F5F3EE]">
          <Truck className="w-3.5 h-3.5 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
          <span>{DELIVERY_PROMISE_SHORT}</span>
        </span>
        <span className="text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">· {DELIVERY_GUARANTEE_TITLE}</span>
        <span className="text-[#15803D] dark:text-[#86EFAC] font-medium">
          ({DELIVERY_GUARANTEE_SUBTEXT})
        </span>
      </div>
    );
  }

  return (
    <div
      className={`p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-1.5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
          <Truck className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
          <span className="break-words">{DELIVERY_PROMISE_SHORT}</span>
        </div>
        <span className="px-2 py-0.5 rounded bg-[#8C1D2F]/10 text-[#8C1D2F] dark:text-[#E06D7E] text-[10px] font-semibold uppercase tracking-wider max-w-full">
          {DELIVERY_GUARANTEE_TITLE}
        </span>
      </div>
      <p className="text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">
        {DELIVERY_GUARANTEE_SUBTEXT}
      </p>
      {expectedDeliveryDate && (
        <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
          Expected Delivery By:{' '}
          <strong className="text-[#141413] dark:text-[#F5F3EE]">
            {formatGuaranteeDate(expectedDeliveryDate)}
          </strong>
        </p>
      )}
    </div>
  );
}
