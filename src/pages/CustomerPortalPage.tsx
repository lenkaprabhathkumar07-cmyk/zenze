import React, { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Headphones,
  Heart,
  LogOut,
  Package,
  Send,
  ShoppingBag,
  User,
} from 'lucide-react';
import { CustomerAuthForm } from '../components/CustomerAuthForm';
import { useStore } from '../context/StoreContext';
import { isSupabaseConfigured } from '../config/supabaseConfig';
import { apiRequest } from '../lib/api';
import {
  createCustomerSupportTicketInSupabase,
  fetchCustomerPortalSummaryFromSupabase,
} from '../lib/supabaseAuth';
import { formatDate } from '../lib/format';
import type {
  SupportTicketCategory,
  SupportTicketRecord,
} from '../shared/types';
import { CustomerAccountOrdersPage } from './CustomerAccountOrdersPage';

type CustomerPortalTab = 'overview' | 'orders' | 'account' | 'wishlist' | 'support';

function resolveSafeRedirect(routeStr: string): string {
  const [pathOnly = ''] = (routeStr || '').split('?');
  const normalizedPath = pathOnly.replace(/\/+$/, '') || '/';
  try {
    const search = routeStr.includes('?') ? routeStr.split('?')[1] : window.location.search;
    const raw = new URLSearchParams(search || '').get('redirect') || '';
    if (
      raw.startsWith('/') &&
      !raw.startsWith('//') &&
      !raw.startsWith('/admin') &&
      !raw.startsWith('/login') &&
      !raw.startsWith('/register') &&
      !raw.startsWith('/customer/login') &&
      !raw.startsWith('/customer/register')
    ) {
      return raw;
    }
  } catch {
    // ignore malformed query
  }
  if (
    normalizedPath === '/customer' ||
    normalizedPath === '/customer/login' ||
    normalizedPath === '/customer/register'
  ) {
    return '/customer';
  }
  return '/style-select';
}

export function CustomerPortalPage({ initialAuthMode = 'register' }: { initialAuthMode?: 'login' | 'register' }) {
  const { route, customerUser, customerToken, setCustomerAuth, navigate, goBack, showToast, wishlistIds } = useStore();
  const prefersReducedMotion = useReducedMotion();

  // Dashboard state synced with URL query ?tab= for Back/Forward support
  const tabFromUrl = React.useMemo<CustomerPortalTab>(() => {
    const queryPart = (route || '').split('?')[1] || '';
    const raw = new URLSearchParams(queryPart).get('tab') || '';
    const allowed: CustomerPortalTab[] = ['overview', 'orders', 'account', 'wishlist', 'support'];
    return allowed.includes(raw as CustomerPortalTab) ? (raw as CustomerPortalTab) : 'overview';
  }, [route]);
  const tab = tabFromUrl;
  const setTab = useCallback(
    (nextTab: CustomerPortalTab) => {
      navigate(nextTab === 'overview' ? '/customer' : `/customer?tab=${nextTab}`);
    },
    [navigate]
  );
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [ordersCount, setOrdersCount] = useState<number>(0);
  const [activeOrderNumbers, setActiveOrderNumbers] = useState<string[]>([]);

  // Quick Support Ticket composer
  const [category, setCategory] = useState<SupportTicketCategory>('query');
  const [orderNumber, setOrderNumber] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);

  const loadCustomerSummary = useCallback(async () => {
    if (!customerToken) return;
    if (isSupabaseConfigured() && customerUser?.authUid) {
      try {
        const summary = await fetchCustomerPortalSummaryFromSupabase(customerUser.authUid);
        setTickets(summary.tickets);
        setOrdersCount(summary.ordersCount);
        setActiveOrderNumbers(summary.activeOrderNumbers);
      } catch {
        // handled silently
      }
      return;
    }
    try {
      const [ticketsRes, ordersRes] = await Promise.all([
        apiRequest<{ tickets: SupportTicketRecord[] }>('/api/customer/support-tickets', {
          token: customerToken,
        }),
        apiRequest<{ orders: Array<{ order_number: string; order_status: string }> }>('/api/orders', {
          token: customerToken,
        }),
      ]);
      setTickets(ticketsRes.tickets || []);
      const list = ordersRes.orders || [];
      setOrdersCount(list.length);
      setActiveOrderNumbers(list.map((o) => o.order_number));
    } catch {
      // handled silently
    }
  }, [customerToken, customerUser?.authUid]);

  useEffect(() => {
    if (customerToken) {
      loadCustomerSummary();
    }
  }, [customerToken, loadCustomerSummary]);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken || !customerUser) return;
    setSubmittingTicket(true);
    try {
      if (isSupabaseConfigured() && customerUser.authUid) {
        await createCustomerSupportTicketInSupabase({
          user: customerUser,
          orderNumber: orderNumber.trim() || undefined,
          category,
          subject: subject.trim(),
          message: message.trim(),
        });
      } else {
        await apiRequest<{ ticket: SupportTicketRecord }>('/api/customer/support-tickets', {
          method: 'POST',
          token: customerToken,
          body: {
            orderNumber: orderNumber.trim() || undefined,
            category,
            subject: subject.trim(),
            message: message.trim(),
          },
        });
      }
      setOrderNumber('');
      setSubject('');
      setMessage('');
      showToast('Support ticket submitted. Our team will respond shortly.');
      loadCustomerSummary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit support ticket.');
    } finally {
      setSubmittingTicket(false);
    }
  };

  if (!customerUser || !customerToken) {
    const targetAfterAuth = resolveSafeRedirect(route);
    return (
      <div className="min-h-[100dvh] bg-[#0B0B0D] text-[#FAF9F7] flex flex-col overflow-x-clip">
        <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3 border-b border-[#FAF9F7]/10">
          <button
            type="button"
            onClick={() => goBack('/')}
            className="inline-flex items-center gap-2 min-h-[40px] px-2 py-1 text-xs font-medium text-[#C9C2B6] hover:text-[#FFFFFF] shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back</span>
          </button>
          <span className="text-[10px] font-semibold uppercase tracking-[0.18em] sm:tracking-[0.24em] text-[#C9C2B6] truncate min-w-0 text-right">
            STYLE WITHOUT LIMITS.
          </span>
        </header>

        <motion.div
          initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.12 : 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="flex-1 flex flex-col items-center justify-center px-4 py-8 sm:py-12"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7] p-5 sm:p-8 shadow-2xl">
            <CustomerAuthForm
              variant="page"
              initialMode={initialAuthMode}
              onSuccess={() => navigate(targetAfterAuth, { replace: true })}
            />
          </div>
        </motion.div>

        <footer className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 border-t border-[#FAF9F7]/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8E8980]">
          <span>ZENZE · STYLE WITHOUT LIMITS.</span>
          <span>Secure Customer Access</span>
        </footer>
      </div>
    );
  }

  return (
    <div className="max-w-6xl 2xl:max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Customer Portal Hub Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
            ZENZE Customer Dashboard
          </div>
          <h1 className="font-display text-[clamp(1.5rem,3vw,1.875rem)] leading-[1.15] font-semibold break-words">
            Welcome, {customerUser.name}
          </h1>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97] break-all sm:break-normal">
            {customerUser.email} {customerUser.phone ? `· ${customerUser.phone}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/style-select')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] rounded-lg cursor-pointer"
          >
            <span>
              Style:{' '}
              {customerUser.preferredFashionSection === 'Mens'
                ? "Men's (Switch)"
                : customerUser.preferredFashionSection === 'Womens'
                  ? "Women's (Switch)"
                  : 'Boy / Girl'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Continue Shopping</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCustomerAuth(null, null);
              showToast('Signed out from ZENZE.');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#DC2626] border border-[#DC2626]/30 rounded-lg hover:bg-[#DC2626]/10 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Portal Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pb-1 sm:pb-0">
        {(
          [
            { id: 'overview', label: 'Dashboard Overview', icon: User },
            { id: 'orders', label: `My Orders (${ordersCount})`, icon: Package },
            { id: 'support', label: `Support & Cancellations (${tickets.length})`, icon: Headphones },
            { id: 'wishlist', label: `Wishlist (${wishlistIds.length})`, icon: Heart },
            { id: 'account', label: 'Account & Addresses', icon: User },
          ] as Array<{ id: CustomerPortalTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`shrink-0 min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#8C1D2F] text-white'
                  : 'bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className="p-5 text-left rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] transition-colors cursor-pointer space-y-1.5"
          >
            <div className="text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E] flex items-center gap-1.5">
              <Package className="w-4 h-4" />
              <span>Orders &amp; Returns</span>
            </div>
            <div className="font-mono-tabular text-2xl font-bold">{ordersCount}</div>
            <p className="text-xs text-[#6B6862]">
              Track shipments, submit custom stitching measurements, or request 3-day returns &amp; exchanges.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTab('support')}
            className="p-5 text-left rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] transition-colors cursor-pointer space-y-1.5"
          >
            <div className="text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E] flex items-center gap-1.5">
              <Headphones className="w-4 h-4" />
              <span>Support Tickets</span>
            </div>
            <div className="font-mono-tabular text-2xl font-bold">{tickets.length}</div>
            <p className="text-xs text-[#6B6862]">
              Raise order queries, undelivered cancellations, or return assistance and read support replies.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTab('wishlist')}
            className="p-5 text-left rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] transition-colors cursor-pointer space-y-1.5"
          >
            <div className="text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E] flex items-center gap-1.5">
              <Heart className="w-4 h-4" />
              <span>Saved Wishlist</span>
            </div>
            <div className="font-mono-tabular text-2xl font-bold">{wishlistIds.length}</div>
            <p className="text-xs text-[#6B6862]">
              Revisit couture silhouettes saved for upcoming occasions or bespoke commissioning.
            </p>
          </button>
        </div>
      )}

      {tab === 'orders' && <CustomerAccountOrdersPage view="orders" />}
      {tab === 'account' && <CustomerAccountOrdersPage view="account" />}
      {tab === 'wishlist' && <CustomerAccountOrdersPage view="wishlist" />}

      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <form
            onSubmit={handleSubmitTicket}
            className="lg:col-span-2 p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4 h-fit text-xs"
          >
            <div>
              <h2 className="font-display text-lg font-semibold">Raise Support Ticket</h2>
              <p className="text-[#6B6862]">
                Our Customer Support team responds directly inside your account.
              </p>
            </div>

            <div>
              <label className="block font-medium mb-1">Request Type</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="query">General Order / Product Query</option>
                <option value="cancellation">Request Order Cancellation (Before Delivery)</option>
                <option value="return_help">Return / Exchange Assistance</option>
                <option value="complaint">Service / Delivery Complaint</option>
              </select>
            </div>

            <div>
              <label className="block font-medium mb-1">Related Order Number (Optional)</label>
              <input
                type="text"
                list="customer-order-numbers"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="e.g. 5831047"
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
              <datalist id="customer-order-numbers">
                {activeOrderNumbers.map((num) => (
                  <option key={num} value={num} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block font-medium mb-1">Subject *</label>
              <input
                type="text"
                required
                minLength={3}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Summary of your question or request"
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            <div>
              <label className="block font-medium mb-1">Message *</label>
              <textarea
                rows={4}
                required
                minLength={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Share clear details so our support desk can resolve this fast..."
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            <button
              type="submit"
              disabled={submittingTicket}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submittingTicket ? 'Submitting...' : 'Submit Ticket'}</span>
            </button>
          </form>

          <div className="lg:col-span-3 space-y-3">
            <h2 className="font-display text-lg font-semibold">
              Your Support History ({tickets.length})
            </h2>
            {tickets.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
                You haven't submitted any support tickets yet.
              </div>
            ) : (
              tickets.map((t) => (
                <div
                  key={t.id}
                  className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-bold">{t.ticketNumber}</span>
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#EFECE6] dark:bg-[#222228]">
                        {t.status}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#6B6862]">{formatDate(t.createdAt)}</span>
                  </div>
                  <div className="font-semibold text-sm break-words">{t.subject}</div>
                  {t.orderNumber && (
                    <div className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] font-mono-tabular break-words">
                      Order {t.orderNumber}
                    </div>
                  )}
                  <p className="text-[#57544F] dark:text-[#B5B0A8] break-words">{t.message}</p>
                  {t.staffReply && (
                    <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] break-words">
                      <div className="font-semibold text-[#15803D] mb-0.5">ZENZE Support Reply</div>
                      <div>{t.staffReply}</div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
