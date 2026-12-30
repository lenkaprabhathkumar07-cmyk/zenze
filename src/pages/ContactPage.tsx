import React, { useEffect, useState } from 'react';
import { CheckCircle2, Headphones, Mail, MessageSquare, PhoneCall, Send } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import type { SupportTicketCategory } from '../shared/types';

export function ContactPage() {
  const {
    navigate,
    supportSettings,
    supportSettingsLoading,
    supportSettingsError,
    refreshSupportSettings,
    customerUser,
    customerToken,
    setAuthModalOpen,
  } = useStore();
  const [name, setName] = useState(customerUser?.name || '');
  const [email, setEmail] = useState(customerUser?.email || '');
  const [phone, setPhone] = useState(customerUser?.phone || '');
  const [orderNumber, setOrderNumber] = useState('');
  const [category, setCategory] = useState<SupportTicketCategory>('query');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<{ ticketNumber: string; createdAt: string } | null>(null);

  useEffect(() => {
    if (customerUser) {
      setName((prev) => prev || customerUser.name || '');
      setEmail((prev) => prev || customerUser.email || '');
      setPhone((prev) => prev || customerUser.phone || '');
    }
  }, [customerUser]);

  // Always pull the latest Admin-saved Customer Care contact details directly from Supabase (app_settings key = 'support_settings').
  useEffect(() => {
    void refreshSupportSettings();
  }, [refreshSupportSettings]);

  const hasPhone = Boolean(
    supportSettings.supportEnabled &&
      supportSettings.isCallable &&
      supportSettings.dialablePhone &&
      supportSettings.supportPhone
  );
  const supportEmail = String(supportSettings.supportEmail || '').trim();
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

            {supportSettingsError && (
              <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-200">
                Unable to load live Customer Care details: {supportSettingsError}
              </div>
            )}

            {/* Customer Care Phone Number */}
            <div className="p-4 sm:p-5 rounded-xl border border-[#EDE7DC] dark:border-[#25252B] bg-[#FAF9F6] dark:bg-[#19191F] space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#8A6D32] dark:text-[#D4B475]">
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span>Customer Care Phone Number</span>
              </div>
              {hasPhone ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono-tabular text-base sm:text-lg font-semibold text-[#141413] dark:text-[#FAF9F7]">
                    {supportSettings.supportPhone}
                  </span>
                  <a
                    href={`tel:${supportSettings.dialablePhone}`}
                    className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-lg bg-[#141413] hover:bg-[#8C1D2F] text-[#FAF9F7] dark:bg-[#D4B475] dark:hover:bg-[#E8CE96] dark:text-[#0B0B0D] text-xs font-semibold tracking-[0.14em] uppercase transition-colors"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Call Now</span>
                  </a>
                </div>
              ) : supportSettingsLoading ? (
                <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97]">
                  Loading Customer Care phone number...
                </p>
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
              ) : supportSettingsLoading ? (
                <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97]">
                  Loading Customer Care email address...
                </p>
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

      {/* 3. Direct Enquiry / Support Message Form (Saved to Backend Database) */}
      <section className="rounded-2xl border border-[#E6DFD3] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141418] p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8A6D32] dark:text-[#D4B475]">
            <Send className="w-3.5 h-3.5 shrink-0" />
            <span>Direct Message</span>
          </div>
          <h2 className="font-display text-2xl font-medium text-[#141413] dark:text-[#FAF9F7]">
            Send an Enquiry to ZENZE
          </h2>
          <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97]">
            Your message is saved directly to our Customer Care desk so our team can assist you promptly.
          </p>
        </div>

        {submittedTicket && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/30 p-4 flex items-start gap-3 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <div className="space-y-1">
              <p className="font-semibold">Enquiry received and saved.</p>
              <p className="text-xs">
                Reference Ticket: <span className="font-mono-tabular font-semibold">{submittedTicket.ticketNumber}</span>
              </p>
            </div>
          </div>
        )}

        {formError && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-200">
            {formError}
          </div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setFormError(null);
            setSubmittedTicket(null);
            setSubmitting(true);
            try {
              const res = await apiRequest<{ ticketNumber: string; createdAt: string }>('/api/support/enquiry', {
                method: 'POST',
                token: customerToken || undefined,
                body: { name, email, phone, orderNumber, category, subject, message },
              });
              setSubmittedTicket({ ticketNumber: res.ticketNumber, createdAt: res.createdAt });
              setOrderNumber('');
              setSubject('');
              setMessage('');
            } catch (err) {
              setFormError(err instanceof Error ? err.message : 'Unable to send your enquiry. Please try again.');
            } finally {
              setSubmitting(false);
            }
          }}
          className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm"
        >
          <div className="space-y-1.5">
            <label htmlFor="contact-name" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#57544F] dark:text-[#B5B0A8]">
              Full Name *
            </label>
            <input
              id="contact-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your full name"
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#E6DFD3] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#19191F] text-[#141413] dark:text-[#FAF9F7] focus:outline-none focus:border-[#8C1D2F] dark:focus:border-[#D4B475]"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="contact-email" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#57544F] dark:text-[#B5B0A8]">
              Email Address *
            </label>
            <input
              id="contact-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#E6DFD3] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#19191F] text-[#141413] dark:text-[#FAF9F7] focus:outline-none focus:border-[#8C1D2F] dark:focus:border-[#D4B475]"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="contact-phone" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#57544F] dark:text-[#B5B0A8]">
              Phone Number
            </label>
            <input
              id="contact-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#E6DFD3] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#19191F] text-[#141413] dark:text-[#FAF9F7] focus:outline-none focus:border-[#8C1D2F] dark:focus:border-[#D4B475]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="contact-category" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#57544F] dark:text-[#B5B0A8]">
                Enquiry Type
              </label>
              <select
                id="contact-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                className="w-full min-h-[42px] px-3 rounded-lg border border-[#E6DFD3] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#19191F] text-[#141413] dark:text-[#FAF9F7] focus:outline-none focus:border-[#8C1D2F] dark:focus:border-[#D4B475]"
              >
                <option value="query">General Query</option>
                <option value="complaint">Complaint</option>
                <option value="cancellation">Order Cancellation</option>
                <option value="return_help">Return Help</option>
                <option value="refund_escalation">Refund Assistance</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="contact-order" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#57544F] dark:text-[#B5B0A8]">
                Order Number (Optional)
              </label>
              <input
                id="contact-order"
                type="text"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="7-digit order number"
                className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#E6DFD3] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#19191F] text-[#141413] dark:text-[#FAF9F7] focus:outline-none focus:border-[#8C1D2F] dark:focus:border-[#D4B475]"
              />
            </div>
          </div>
          <div className="md:col-span-2 space-y-1.5">
            <label htmlFor="contact-subject" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#57544F] dark:text-[#B5B0A8]">
              Subject *
            </label>
            <input
              id="contact-subject"
              type="text"
              required
              minLength={3}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of how we can help"
              className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#E6DFD3] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#19191F] text-[#141413] dark:text-[#FAF9F7] focus:outline-none focus:border-[#8C1D2F] dark:focus:border-[#D4B475]"
            />
          </div>
          <div className="md:col-span-2 space-y-1.5">
            <label htmlFor="contact-message" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#57544F] dark:text-[#B5B0A8]">
              Message *
            </label>
            <textarea
              id="contact-message"
              required
              minLength={10}
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share details of your question, fitting request, or order enquiry..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#E6DFD3] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#19191F] text-[#141413] dark:text-[#FAF9F7] focus:outline-none focus:border-[#8C1D2F] dark:focus:border-[#D4B475]"
            />
          </div>
          <div className="md:col-span-2 flex justify-end pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 min-h-[44px] px-6 py-2.5 rounded-lg bg-[#141413] text-[#FAF9F7] dark:bg-[#D4B475] dark:text-[#0B0B0D] hover:bg-[#8C1D2F] hover:text-white dark:hover:bg-[#E8CE96] text-xs font-semibold tracking-[0.14em] uppercase transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Sending...' : 'Send Message'}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
