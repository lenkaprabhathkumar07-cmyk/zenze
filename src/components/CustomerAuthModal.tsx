import React, { useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import type { UserProfile } from '../shared/types';
import { BrandLogo } from './BrandLogo';

export function CustomerAuthModal() {
  const { authModalOpen, setAuthModalOpen, setCustomerAuth, showToast, navigate, brandIdentity } = useStore();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCodeInput, setReferralCodeInput] = useState(() => {
    try {
      return (window.sessionStorage.getItem('zenze_pending_ref') || '').trim().toUpperCase();
    } catch {
      return '';
    }
  });
  const [showPassword, setShowPassword] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!authModalOpen) return null;

  const switchMode = (nextMode: 'login' | 'register' | 'forgot') => {
    setMode(nextMode);
    setError(null);
    setNotice(null);
    setResetToken(null);
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === 'forgot') {
      setLoading(true);
      try {
        if (!resetToken) {
          const res = await apiRequest<{ resetToken: string; accountName: string }>('/api/auth/forgot-password', {
            method: 'POST',
            body: { email: email.trim(), phone: phone.trim() },
          });
          setResetToken(res.resetToken);
          setPassword('');
          setConfirmPassword('');
          setNotice(`Verified account for ${res.accountName}. Set a new password below.`);
        } else {
          if (password.length < 6) {
            setError('New password must be at least 6 characters.');
            setLoading(false);
            return;
          }
          if (password !== confirmPassword) {
            setError('Passwords do not match.');
            setLoading(false);
            return;
          }
          const res = await apiRequest<{ email: string }>('/api/auth/reset-password', {
            method: 'POST',
            body: { resetToken, newPassword: password },
          });
          setResetToken(null);
          setPassword('');
          setConfirmPassword('');
          setEmail(res.email);
          setMode('login');
          setNotice('Password updated. Sign in with your new password.');
          showToast('Password updated. Sign in to continue.');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to recover account password.');
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      let visitorKey = '';
      let pendingReferralCode = '';
      try {
        visitorKey = (
          window.localStorage.getItem('zenze_task_session_id') ||
          window.sessionStorage.getItem('zenze_task_session_id') ||
          ''
        ).trim();
        pendingReferralCode = (window.sessionStorage.getItem('zenze_pending_ref') || '').trim().toUpperCase();
      } catch {
        // ignore storage errors
      }
      if (mode === 'login') {
        const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: { email: email.trim(), password, visitorKey: visitorKey || undefined },
        });
        setCustomerAuth(res.user, res.token);
        showToast(`Welcome back, ${res.user.name}.`);
      } else {
        const submittedRef = referralCodeInput.trim().toUpperCase() || pendingReferralCode;
        const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
          method: 'POST',
          body: {
            name: name.trim(),
            email: email.trim(),
            phone: phone.trim(),
            password,
            referralCode: submittedRef || undefined,
            visitorKey: visitorKey || undefined,
          },
        });
        try {
          window.sessionStorage.removeItem('zenze_pending_ref');
        } catch {
          // ignore
        }
        setCustomerAuth(res.user, res.token);
        showToast(`Welcome to ${brandIdentity.brandName || 'ZENZE'}, ${res.user.name}.`);
      }
      setAuthModalOpen(false);
      const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
      if (currentPath === '/') {
        navigate('/style-select');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-md my-auto max-h-[92dvh] overflow-y-auto bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] rounded-xl p-5 sm:p-8 shadow-2xl relative">
        <button
          type="button"
          onClick={() => setAuthModalOpen(false)}
          aria-label="Close sign in dialog"
          className="absolute top-3.5 right-3.5 min-h-[40px] min-w-[40px] flex items-center justify-center p-2 text-[#6B6862] hover:text-[#141413] dark:text-[#A39F97] dark:hover:text-[#F5F3EE] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="mb-6">
          <BrandLogo variant="simplified" imgClassName="h-7" className="mb-3" />
          <p className="text-xs text-[#8C1D2F] dark:text-[#E06D7E] font-medium mb-1">
            {brandIdentity.brandName || 'ZENZE'} Client Account
          </p>
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            {mode === 'login'
              ? 'Sign in to your wardrobe'
              : mode === 'register'
                ? `Create your ${brandIdentity.brandName || 'ZENZE'} account`
                : 'Reset your password'}
          </h2>
        </div>

        <div className="flex gap-1 p-1 bg-[#F2EFE9] dark:bg-[#1E1E24] rounded-lg mb-6">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-[#FFFFFF] dark:bg-[#141413] text-[#141413] dark:text-[#F5F3EE] shadow-sm'
                : 'text-[#6B6862] dark:text-[#A39F97]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-[#FFFFFF] dark:bg-[#141413] text-[#141413] dark:text-[#F5F3EE] shadow-sm'
                : 'text-[#6B6862] dark:text-[#A39F97]'
            }`}
          >
            Create Account
          </button>
        </div>

        {notice && (
          <div className="mb-4 p-3 rounded-lg bg-[#ECFDF5] dark:bg-[#122B20] text-[#065F46] dark:text-[#6EE7B7] text-xs">
            {notice}
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Mehta"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:border-[#8C1D2F]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  WhatsApp / Mobile Number
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98200 11223"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:border-[#8C1D2F]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  Referral Code (Optional)
                </label>
                <input
                  type="text"
                  value={referralCodeInput}
                  onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                  placeholder="e.g. ZK0001A2B3"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:border-[#8C1D2F] uppercase font-mono-tabular"
                />
              </div>
            </>
          )}

          {!(mode === 'forgot' && resetToken) && (
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@example.com"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:border-[#8C1D2F]"
              />
            </div>
          )}

          {mode === 'forgot' && !resetToken && (
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Registered Mobile Number
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98200 11223"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:border-[#8C1D2F]"
              />
            </div>
          )}

          {(mode !== 'forgot' || Boolean(resetToken)) && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8]">
                  {mode === 'forgot' ? 'New Password' : 'Password'}
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-[11px] font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:border-[#8C1D2F]"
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
            </div>
          )}

          {mode === 'forgot' && Boolean(resetToken) && (
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Confirm New Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:border-[#8C1D2F]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 text-sm font-medium bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                  ? 'Create Account'
                  : resetToken
                    ? 'Update Password'
                    : 'Verify Account'}
          </button>

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="w-full py-1.5 text-xs font-medium text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
            >
              Back to Sign In
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
