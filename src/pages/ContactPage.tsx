import React from 'react';
import { Clock, Mail, MapPin, MessageSquare, Phone } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useStore } from '../context/StoreContext';

export function ContactPage() {
  const { navigate, settings, brandIdentity, customerUser, setAuthModalOpen } = useStore();
  const brandName = brandIdentity.brandName || settings.brandName || 'ZENZE';
  const supportEmail = brandIdentity.supportEmail || settings.supportEmail || 'concierge@zenze.fashion';

  return (
    <div className="max-w-5xl 2xl:max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-16 space-y-8 sm:space-y-12">
      <section className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141418] p-5 sm:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6 sm:gap-8">
        <div className="space-y-3 max-w-xl min-w-0">
          <BrandLogo variant="simplified" imgClassName="h-8" />
          <h1 className="font-display text-[clamp(1.75rem,3.6vw,2.5rem)] leading-[1.12] font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Contact {brandName} Atelier Concierge
          </h1>
          <p className="text-sm text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
            Questions on fabric sourcing, body measurements, bespoke bridal timelines, or active order deliveries? Reach our client concierge desk directly.
          </p>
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
              <div>
                <div className="font-medium text-[#141413] dark:text-[#F5F3EE]">Atelier Telephone &amp; WhatsApp Desk</div>
                <div>{settings.supportPhone || '+91 98201 44500'}</div>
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
                <div className="font-medium text-[#141413] dark:text-[#F5F3EE]">Concierge Hours</div>
                <div>Monday – Saturday · 10:00 AM to 8:00 PM IST</div>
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
              onClick={() => (customerUser ? navigate('/customer') : setAuthModalOpen(true))}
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
