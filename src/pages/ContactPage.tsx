import React from 'react';
import { Clock, Headphones, Mail, MapPin, MessageSquare, Phone, PhoneCall, PhoneOff } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useStore } from '../context/StoreContext';

export function ContactPage() {
  const { navigate, settings, supportSettings, brandIdentity, customerUser, setAuthModalOpen } = useStore();
  const brandName = brandIdentity.brandName || settings.brandName || 'ZENZE';
  const supportEmail = brandIdentity.supportEmail || settings.supportEmail || 'concierge@zenze.fashion';
  const canCallSupport = Boolean(
    supportSettings.supportEnabled && supportSettings.isCallable && supportSettings.dialablePhone
  );

  return (
    <div className="max-w-5xl 2xl:max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-16 space-y-8 sm:space-y-12">
      <section className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141418] p-5 sm:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6 sm:gap-8">
        <div className="space-y-3 max-w-xl min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#8C1D2F] dark:text-[#E06D7E]">
            <Headphones className="w-4 h-4" />
            <span>Help &amp; Support Center</span>
          </div>
          <h1 className="font-display text-[clamp(1.75rem,3.6vw,2.5rem)] leading-[1.12] font-semibold text-[#141413] dark:text-[#F5F3EE]">
            {brandName} Client Care &amp; Atelier Support
          </h1>
          <p className="text-sm text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
            {supportSettings.supportNote ||
              'Questions on fabric sourcing, body measurements, bespoke bridal timelines, or active order deliveries? Reach our client support desk directly.'}
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            {canCallSupport ? (
              <a
                href={`tel:${supportSettings.dialablePhone}`}
                className="inline-flex items-center gap-2 min-h-[44px] px-6 py-3 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white text-xs font-semibold tracking-wider uppercase transition-colors"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Call Support · {supportSettings.supportPhone}</span>
              </a>
            ) : (
              <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#1B1B20] text-xs text-[#6B6862] dark:text-[#A39F97]">
                <PhoneOff className="w-4 h-4 shrink-0" />
                <span>Phone support is currently unavailable. Please use email or support tickets below.</span>
              </div>
            )}
          </div>
        </div>
        <div className="shrink-0">
          <BrandLogo variant="submark" imgClassName="h-16 sm:h-20 opacity-90" />
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 space-y-5">
          <h2 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Direct Atelier Channels
          </h2>
          <div className="space-y-4 text-sm text-[#57544F] dark:text-[#B5B0A8]">
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 mt-1 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
              <div className="min-w-0">
                <div className="font-medium text-[#141413] dark:text-[#F5F3EE]">Client Concierge Email</div>
                <a href={`mailto:${supportEmail}`} className="hover:underline break-all sm:break-normal">
                  {supportEmail}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Phone className="w-4 h-4 mt-1 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
              <div className="space-y-1">
                <div className="font-medium text-[#141413] dark:text-[#F5F3EE]">Customer Support Phone</div>
                {canCallSupport ? (
                  <div className="space-y-1.5">
                    <div className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE] font-medium">
                      {supportSettings.supportPhone}
                    </div>
                    <a
                      href={`tel:${supportSettings.dialablePhone}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E] hover:underline"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Call Support Now</span>
                    </a>
                  </div>
                ) : (
                  <div className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                    Telephone support is currently offline.
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 mt-1 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
              <div>
                <div className="font-medium text-[#141413] dark:text-[#F5F3EE]">Atelier Studios</div>
                <div>{settings.atelierCity || 'Mumbai · Bengaluru · New Delhi'}</div>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 mt-1 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
              <div>
                <div className="font-medium text-[#141413] dark:text-[#F5F3EE]">Support Hours</div>
                <div>{supportSettings.supportHours || 'Monday – Saturday · 10:00 AM to 7:00 PM IST'}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-lg bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#2C2C33] flex items-center justify-center">
              <MessageSquare className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" />
            </div>
            <h2 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Order Care &amp; Support Tickets
            </h2>
            <p className="text-sm text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
              Submit order cancellation queries, fitting change requests, return pickup help, or refund assistance directly from your {brandName} Customer Support Desk for tracked responses.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => (customerUser ? navigate('/account?tab=care') : setAuthModalOpen(true))}
              className="min-h-[42px] px-5 py-2.5 rounded-lg bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white text-xs font-semibold tracking-wider uppercase transition-colors cursor-pointer"
            >
              {customerUser ? 'Open Support Desk' : 'Sign In for Support'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="min-h-[42px] px-5 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#2C2C33] text-xs font-medium hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24] transition-colors cursor-pointer"
            >
              Track My Orders
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
