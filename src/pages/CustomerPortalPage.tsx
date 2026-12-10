import React, { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Headphones,
  Heart,
  KeyRound,
  Lock,
  LogOut,
  Package,
  Send,
  ShoppingBag,
  User,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type {
  SupportTicketCategory,
  SupportTicketRecord,
  UserProfile,
} from '../shared/types';
import { CustomerAccountOrdersPage } from './CustomerAccountOrdersPage';

type CustomerPortalTab = 'overview' | 'orders' | 'account' | 'wishlist' | 'support';

export function CustomerPortalPage() {
  const { customerUser, customerToken, setCustomerAuth, navigate, showToast, wishlistIds } = useStore();
  const prefersReducedMotion = useReducedMotion();

  // Standalone customer sign in / registration / forgot-password state when signed out
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [resetAccountName, setResetAccountName] = useState('');
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Dashboard state
  const [tab, setTab] = useState<CustomerPortalTab>('overview');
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
  }, [customerToken]);

  useEffect(() => {
    if (customerToken) {
      loadCustomerSummary();
    }
  }, [customerToken, loadCustomerSummary]);

  const switchAuthMode = (nextMode: 'login' | 'register' | 'forgot') => {
    setAuthMode(nextMode);
    setAuthError(null);
    setAuthNotice(null);
    setResetToken(null);
    setResetAccountName('');
    setPassword('');
    setConfirmPassword('');
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    if (authMode === 'register' && password.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }

    if (authMode === 'forgot') {
      setAuthBusy(true);
      try {
        if (!resetToken) {
          const res = await apiRequest<{
            verified: boolean;
            resetToken: string;
            accountName: string;
            email: string;
          }>('/api/auth/forgot-password', {
            method: 'POST',
            body: { email: email.trim(), phone: phone.trim() },
          });
          setResetToken(res.resetToken);
          setResetAccountName(res.accountName);
          setPassword('');
          setConfirmPassword('');
          setAuthNotice(`Verified account for ${res.accountName}. Set your new password below.`);
        } else {
          if (password.length < 6) {
            setAuthError('New password must be at least 6 characters.');
            setAuthBusy(false);
            return;
          }
          if (password !== confirmPassword) {
            setAuthError('Passwords do not match.');
            setAuthBusy(false);
            return;
          }
          const res = await apiRequest<{ reset: boolean; email: string }>('/api/auth/reset-password', {
            method: 'POST',
            body: { resetToken, newPassword: password },
          });
          setResetToken(null);
          setPassword('');
          setConfirmPassword('');
          setEmail(res.email);
          setAuthMode('login');
          setAuthNotice('Your password has been updated. Sign in with your new password.');
          showToast('Password updated. Sign in to continue.');
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to recover account password.');
      } finally {
        setAuthBusy(false);
      }
      return;
    }

    setAuthBusy(true);
    try {
      let visitorKey = '';
      try {
        visitorKey = (
          window.localStorage.getItem('zenze_task_session_id') ||
          window.sessionStorage.getItem('zenze_task_session_id') ||
          ''
        ).trim();
      } catch {
        // ignore
      }
      if (authMode === 'login') {
        const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: { email: email.trim(), password, visitorKey: visitorKey || undefined },
        });
        setCustomerAuth(res.user, res.token);
        setPassword('');
        showToast(`Welcome back, ${res.user.name}.`);
        navigate('/style-select');
      } else {
        const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
          method: 'POST',
          body: { name: name.trim(), email: email.trim(), phone: phone.trim(), password, visitorKey: visitorKey || undefined },
        });
        setCustomerAuth(res.user, res.token);
        setPassword('');
        showToast(`Welcome to ZENZE, ${res.user.name}.`);
        navigate('/style-select');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to authenticate customer account.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    setSubmittingTicket(true);
    try {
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
    return (
      <motion.div
        initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0.15 : 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="min-h-[calc(100dvh-4rem)] flex flex-col items-center justify-center px-4 py-8 sm:py-14"
      >
        <div className="w-full max-w-md rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 sm:p-8 shadow-sm space-y-5">
          <div className="space-y-1.5 text-center">
            <div className="flex justify-center pb-1">
              <BrandLogo variant="simplified" imgClassName="h-7" />
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
              ZENZE Customer Portal
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold">
              {authMode === 'login'
                ? 'Sign In to Your Wardrobe'
                : authMode === 'register'
                  ? 'Create Customer Account'
                  : 'Reset Your Password'}
            </h1>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              {authMode === 'forgot'
                ? 'Verify your registered email and mobile number to set a new password.'
                : 'Track orders, manage returns, submit custom measurements, and unlock tailored recommendations.'}
            </p>
          </div>

          <div className="flex gap-1 p-1 bg-[#F2EFE9] dark:bg-[#1E1E24] rounded-lg">
            <button
              type="button"
              onClick={() => switchAuthMode('login')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                authMode === 'login'
                  ? 'bg-[#FFFFFF] dark:bg-[#141413] text-[#141413] dark:text-[#F5F3EE] shadow-xs'
                  : 'text-[#6B6862] dark:text-[#A39F97]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchAuthMode('register')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                authMode === 'register'
                  ? 'bg-[#FFFFFF] dark:bg-[#141413] text-[#141413] dark:text-[#F5F3EE] shadow-xs'
                  : 'text-[#6B6862] dark:text-[#A39F97]'
              }`}
            >
              Create Account
            </button>
          </div>

          {authNotice && (
            <div className="p-3 rounded-lg bg-[#ECFDF5] dark:bg-[#122B20] text-[#065F46] dark:text-[#6EE7B7] text-xs">
              {authNotice}
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-3.5 text-xs">
            {authMode === 'register' && (
              <>
                <div>
                  <label className="block font-medium mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aarav Mehta"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Mobile / WhatsApp Number</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98200 11223"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
              </>
            )}

            {!(authMode === 'forgot' && resetToken) && (
              <div>
                <label className="block font-medium mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            )}

            {authMode === 'forgot' && !resetToken && (
              <div>
                <label className="block font-medium mb-1">Registered Mobile Number</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98200 11223"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            )}

            {(authMode !== 'forgot' || Boolean(resetToken)) && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-medium">
                    {authMode === 'forgot' ? `New Password${resetAccountName ? ` (${resetAccountName})` : ''}` : 'Password'}
                  </label>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchAuthMode('forgot')}
                      className="text-[11px] font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-[#8E8980] absolute left-3.5 top-3" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-2.5 text-[#8E8980] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {(authMode === 'register' || (authMode === 'forgot' && Boolean(resetToken))) && (
                  <p
                    className={`mt-1 text-[11px] ${
                      password.length === 0
                        ? 'text-[#6B6862] dark:text-[#A39F97]'
                        : password.length >= 6
                          ? 'text-[#15803D] dark:text-[#4ADE80]'
                          : 'text-[#B45309] dark:text-[#FBBF24]'
                    }`}
                  >
                    {password.length >= 6
                      ? 'Password length meets minimum security requirement.'
                      : 'Password must contain at least 6 characters.'}
                  </p>
                )}
              </div>
            )}

            {authMode === 'forgot' && Boolean(resetToken) && (
              <div>
                <label className="block font-medium mb-1">Confirm New Password</label>
                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 text-[#8E8980] absolute left-3.5 top-3" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-2.5 px-4 text-sm font-semibold bg-[#8C1D2F] hover:bg-[#731625] text-white rounded-lg cursor-pointer disabled:opacity-50 transition-colors"
            >
              {authBusy
                ? 'Please wait...'
                : authMode === 'login'
                  ? 'Sign In'
                  : authMode === 'register'
                    ? 'Create Account'
                    : resetToken
                      ? 'Update Password'
                      : 'Verify Account'}
            </button>

            {authMode === 'forgot' && (
              <button
                type="button"
                onClick={() => switchAuthMode('login')}
                className="w-full py-2 text-xs font-medium text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
              >
                Back to Sign In
              </button>
            )}
          </form>

          <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] text-center">
            <button
              type="button"
              onClick={() => navigate('/style-select')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
            >
              <span>Explore Men&apos;s &amp; Women&apos;s Style Selection as Guest</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </motion.div>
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
                placeholder="e.g. ZK-2026-123456"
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
