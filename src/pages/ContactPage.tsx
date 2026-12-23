import React, { useEffect, useState } from 'react';
import { Headphones, Mail, MessageSquare, PhoneCall } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import type { SupportCenterSettings } from '../shared/types';

export function ContactPage() {
  const { navigate, supportSettings, customerUser, setAuthModalOpen } = useStore();
  const [liveSupport, setLiveSupport] = useState<SupportCenterSettings>(supportSettings);

  useEffect(() => {
    setLiveSupport(supportSettings);
  }, [supportSettings]);

  // Always pull the latest Admin-saved Customer Care contact details directly from the backend.
  useEffect(() => {
    let cancelled = false;
    apiRequest<{ supportSettings?: SupportCenterSettings }>('/api/support-settings')
      .then((res) => {
        if (!cancelled && res.supportSettings) {
          setLiveSupport(res.supportSettings);
        }
      })
      .catch(() => {
        // Keep current context state cleanly without showing fake data.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const hasPhone = Boolean(liveSupport.supportEnabled && liveSupport.isCallable && liveSupport.dialablePhone && liveSupport.supportPhone);
  const supportEmail = String(liveSupport.supportEmail || '').trim();
  const hasEmail = Boolean(supportEmail);

  return (
    <div className="max-w-5xl 2xl:max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-16 space-y-8 sm:space-y-10">
      {/* 1. Page Heading */}
      <section className="relative overflow-hidden rounded-2xl border border-[#D4B475]/30 bg-[#0B0B0D] text-[#FAF9F7] p-6 sm:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6 sm:gap-8 shadow-[0_24px_64px_-32px_rgba(0,0,0,0.6)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 sm:inset-4 rounded-xl border border-[#D4B475]/12"
        />
        <div className="relative z-10 space-y-3 max-w-xl min-w-0">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D4B475]">
            <Headphones className="w-4 h-4 shrink-0" />
            <span>Help &amp; Support Center</span>
          </div>
          <h1 className="font-display text-[clamp(1.85rem,4vw,2.75rem)] leading-[1.1] font-medium text-[#FFFFFF]">
            ZENZE Customer Care
          </h1>
          <p className="text-sm sm:text-base text-[#C9C3B8] leading-relaxed">
            Contact our ZENZE Customer Care team for assistance with your orders and shopping experience.
          </p>
        </div>
        <div className="relative z-10 shrink-0">
          <BrandLogo variant="submark" tone="dark" imgClassName="h-14 sm:h-18 opacity-90" />
        </div>
      </section>

      {/* 2. Customer Care Contact Details & Order Care Tickets */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
        <div className="rounded-2xl border border-[#E6DFD3] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141418] p-6 sm:p-8 space-y-6 flex flex-col justify-between">
          <div className="space-y-6">
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-medium text-[#141413] dark:text-[#FAF9F7]">
                Customer Care
              </h2>
              <div className="h-px w-12 bg-[#D4B475]" />
            </div>

            {/* Customer Care Phone Number */}
            <div className="p-4 sm:p-5 rounded-xl border border-[#EDE7DC] dark:border-[#25252B] bg-[#FAF9F6] dark:bg-[#19191F] space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#8A6D32] dark:text-[#D4B475]">
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span>Customer Care Phone Number</span>
              </div>
              {hasPhone ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono-tabular text-base sm:text-lg font-semibold text-[#141413] dark:text-[#FAF9F7]">
                    {liveSupport.supportPhone}
                  </span>
                  <a
                    href={`tel:${liveSupport.dialablePhone}`}
                    className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-lg bg-[#141413] hover:bg-[#8C1D2F] text-[#FAF9F7] dark:bg-[#D4B475] dark:hover:bg-[#E8CE96] dark:text-[#0B0B0D] text-xs font-semibold tracking-[0.14em] uppercase transition-colors"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Call Now</span>
                  </a>
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97]">
                  Customer Care phone number will be displayed here once updated.
                </p>
              )}
            </div>

            {/* Customer Care Email */}
            <div className="p-4 sm:p-5 rounded-xl border border-[#EDE7DC] dark:border-[#25252B] bg-[#FAF9F6] dark:bg-[#19191F] space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#8A6D32] dark:text-[#D4B475]">
                <Mail className="w-4 h-4 shrink-0" />
                <span>Customer Care Email</span>
              </div>
              {hasEmail ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm sm:text-base font-medium text-[#141413] dark:text-[#FAF9F7] break-all">
                    {supportEmail}
                  </span>
                  <a
                    href={`mailto:${supportEmail}`}
                    className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-lg border border-[#141413] dark:border-[#D4B475]/70 bg-transparent hover:bg-[#141413] hover:text-[#FAF9F7] dark:hover:bg-[#D4B475] dark:hover:text-[#0B0B0D] text-[#141413] dark:text-[#E8CE96] text-xs font-semibold tracking-[0.14em] uppercase transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email Us</span>
                  </a>
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97]">
                  Customer Care email address will be displayed here once updated.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Order Care & Support Tickets (preserved) */}
        <div className="rounded-2xl border border-[#E6DFD3] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141418] p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="w-11 h-11 rounded-xl bg-[#FAF7F0] dark:bg-[#1B1B22] border border-[#D4B475]/35 flex items-center justify-center">
              <MessageSquare className="w-5 h-5 text-[#9C7A3C] dark:text-[#D4B475]" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-medium text-[#141413] dark:text-[#FAF9F7]">
                Order Care &amp; Support Tickets
              </h2>
              <div className="h-px w-12 bg-[#D4B475]" />
            </div>
            <p className="text-sm text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
              Submit order cancellation queries, fitting change requests, return pickup help, or refund assistance directly from your ZENZE Customer Support Desk for tracked responses.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => (customerUser ? navigate('/account?tab=care') : setAuthModalOpen(true))}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#141413] text-[#FAF9F7] dark:bg-[#FAF9F7] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white dark:hover:bg-[#D4B475] dark:hover:text-[#0B0B0D] text-xs font-semibold tracking-[0.14em] uppercase transition-colors cursor-pointer"
            >
              Open Support Desk
            </button>
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="min-h-[44px] px-5 py-2.5 rounded-lg border border-[#E6DFD3] dark:border-[#2C2C33] hover:border-[#D4B475] text-xs font-medium text-[#141413] dark:text-[#FAF9F7] hover:bg-[#FAF9F6] dark:hover:bg-[#1E1E24] transition-colors cursor-pointer"
            >
              Track My Orders
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
