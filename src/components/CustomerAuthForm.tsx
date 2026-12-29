import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Lock, Mail, Phone, User } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  getSupabaseConfigDiagnostic,
  getSupabaseConfigurationErrorMessage,
} from '../config/supabaseConfig';
import {
  sendPasswordResetWithSupabase,
  signInCustomerWithSupabase,
  signUpCustomerWithSupabase,
  updatePasswordWithSupabase,
} from '../lib/supabaseAuth';
import { getSupabaseClient } from '../lib/supabase';
import type { UserProfile } from '../shared/types';
import { BrandLogo } from './BrandLogo';

export type CustomerAuthMode = 'login' | 'register' | 'forgot' | 'reset';

interface CustomerAuthFormProps {
  variant?: 'modal' | 'page';
  initialMode?: 'login' | 'register';
  onSuccess?: (user: UserProfile) => void;
  idPrefix?: string;
  hideBrandHeader?: boolean;
  hideModeSwitch?: boolean;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validatePhoneInput(rawPhone: string): string | null {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return 'Please enter your phone number.';
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return 'Please enter a valid 10-to-15 digit phone number.';
  }
  return null;
}

function validateStrongPassword(pw: string): string | null {
  if (pw.length < 8) {
    return 'Password must be at least 8 characters.';
  }
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    return 'Password must include both letters and numbers.';
  }
  return null;
}

export function CustomerAuthForm({
  variant = 'page',
  initialMode = 'login',
  onSuccess,
  idPrefix = 'zenze',
  hideBrandHeader = false,
  hideModeSwitch = false,
}: CustomerAuthFormProps) {
  const { setCustomerAuth, showToast, navigate, route, brandIdentity } = useStore();
  const brandName = brandIdentity.brandName || 'ZENZE';

  const [mode, setMode] = useState<CustomerAuthMode>(initialMode);

  // Login fields (Phone Number or Email + Password)
  const [identifier, setIdentifier] = useState('');

  // Registration fields (Full Name, Phone Number, Email Address, Password, Confirm Password)
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Forgot Password / Reset Password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [forgotEmailConfigured, setForgotEmailConfigured] = useState<boolean | null>(null);
  const [resetToken, setResetToken] = useState(() => {
    if (variant !== 'page' || typeof window === 'undefined') return '';
    try {
      return new URLSearchParams(window.location.search).get('customerResetToken') || '';
    } catch {
      return '';
    }
  });
  const [tokenVerifyState, setTokenVerifyState] = useState<'idle' | 'checking' | 'valid' | 'invalid'>('idle');
  const [tokenVerifyError, setTokenVerifyError] = useState<string | null>(null);
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (variant === 'page') {
      const searchPart = route.includes('?') ? route.split('?')[1] : typeof window !== 'undefined' ? window.location.search : '';
      let incomingToken = '';
      try {
        incomingToken = new URLSearchParams(searchPart || '').get('customerResetToken') || '';
      } catch {
        incomingToken = '';
      }
      if (incomingToken) {
        setResetToken(incomingToken);
        setMode('reset');
        setError(null);
        setResetSuccessMessage(null);
        return;
      }
    }
    setMode(initialMode);
    setError(null);
  }, [initialMode, route, variant]);

  const supabaseDiagnostic = getSupabaseConfigDiagnostic();
  const supabaseReady = supabaseDiagnostic.isConfigured;
  const supabaseConfigError = getSupabaseConfigurationErrorMessage(supabaseDiagnostic);

  useEffect(() => {
    if (variant !== 'page' || !supabaseReady) return;
    const client = getSupabaseClient();
    if (!client) return;
    const hash = typeof window !== 'undefined' ? window.location.hash : '';
    if (hash.includes('type=recovery')) {
      setMode('reset');
      setTokenVerifyState('valid');
      setError(null);
      setResetSuccessMessage(null);
    }
    const { data: sub } = client.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setMode('reset');
        setTokenVerifyState('valid');
        setError(null);
        setResetSuccessMessage(null);
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [supabaseReady, variant]);

  useEffect(() => {
    if (mode !== 'reset' || !resetToken) {
      return;
    }
    if (supabaseReady) {
      setTokenVerifyState('valid');
      setTokenVerifyError(null);
      return;
    }
    setTokenVerifyState('invalid');
    setTokenVerifyError(
      'Customer password reset requires Supabase to be configured.'
    );
  }, [mode, resetToken, supabaseReady]);

  const navigateAuthMode = (nextMode: CustomerAuthMode) => {
    setMode(nextMode);
    setError(null);
    setForgotMessage(null);
    setForgotEmailConfigured(null);
    setResetSuccessMessage(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);

    if (nextMode !== 'reset' && resetToken) {
      setResetToken('');
      setTokenVerifyState('idle');
      setTokenVerifyError(null);
      if (typeof window !== 'undefined' && window.location.search.includes('customerResetToken')) {
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, '', cleanUrl);
      }
    }

    if (variant === 'page' && (nextMode === 'login' || nextMode === 'register')) {
      const searchPart =
        route.includes('?') && !route.includes('customerResetToken')
          ? `?${route.split('?')[1]}`
          : '';
      const currentPath = route.split('?')[0].replace(/\/+$/, '') || '/';
      if (currentPath === '/login' || currentPath === '/register') {
        const targetPath = nextMode === 'register' ? '/register' : '/login';
        navigate(`${targetPath}${searchPart}`);
      } else if (currentPath === '/customer/login' || currentPath === '/customer/register') {
        const targetPath = nextMode === 'register' ? '/customer/register' : '/customer/login';
        navigate(`${targetPath}${searchPart}`);
      }
    }
  };

  // ==================== NORMAL LOGIN ====================
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier || !password) {
      setError('Enter your email address and password.');
      return;
    }

    if (!EMAIL_PATTERN.test(cleanIdentifier)) {
      setError('Please enter a valid email address to sign in.');
      return;
    }

    if (!supabaseReady) {
      setError(supabaseConfigError);
      return;
    }

    setSubmitting(true);
    try {
      const res = await signInCustomerWithSupabase(cleanIdentifier, password);
      setCustomerAuth(res.user, res.token);
      setPassword('');
      showToast(`Welcome back, ${res.user.name}.`);
      onSuccess?.(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email address or password.');
    } finally {
      setSubmitting(false);
    }
  };

  // ==================== NORMAL REGISTRATION (DIRECT ACCOUNT CREATION + AUTO LOGIN) ====================
  const handleCreateAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    const phoneErr = validatePhoneInput(cleanPhone);
    if (phoneErr) {
      setError(phoneErr);
      return;
    }
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    const pwErr = validateStrongPassword(password);
    if (pwErr) {
      setError(pwErr);
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    if (!supabaseReady) {
      setError(supabaseConfigError);
      return;
    }

    setSubmitting(true);
    try {
      const res = await signUpCustomerWithSupabase({
        fullName: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        password,
      });

      setPassword('');
      setConfirmPassword('');
      if (res.needsEmailVerification || !res.user || !res.token) {
        setForgotMessage(
          'Account created! Please check your email inbox to verify your address before signing in.'
        );
        setForgotEmailConfigured(true);
        setMode('login');
        showToast('Verification email sent. Please check your inbox.');
        return;
      }

      setCustomerAuth(res.user, res.token);
      showToast(`Welcome to ${brandName}, ${res.user.name}.`);
      onSuccess?.(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create your account.');
    } finally {
      setSubmitting(false);
    }
  };

  // ==================== FORGOT PASSWORD REQUEST ====================
  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotMessage(null);
    setForgotEmailConfigured(null);

    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (!supabaseReady) {
      setError(supabaseConfigError);
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordResetWithSupabase(cleanEmail, '/login');
      setForgotMessage(
        'If an account exists for that email, a password reset link has been sent. Please check your inbox.'
      );
      setForgotEmailConfigured(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process your password reset request.');
    } finally {
      setSubmitting(false);
    }
  };

  // ==================== PASSWORD RESET COMPLETION ====================
  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const pwErr = validateStrongPassword(password);
    if (pwErr) {
      setError(pwErr);
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    if (!supabaseReady) {
      setError(supabaseConfigError);
      return;
    }

    setSubmitting(true);
    try {
      await updatePasswordWithSupabase(password);
      setPassword('');
      setConfirmPassword('');
      setResetToken('');
      setResetSuccessMessage(
        'Your password has been updated. Please sign in with your new password.'
      );
      if (typeof window !== 'undefined' && (window.location.search.includes('customerResetToken') || window.location.hash.includes('type=recovery'))) {
        window.history.replaceState({}, '', window.location.pathname);
      }
      showToast('Password updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset your password.');
    } finally {
      setSubmitting(false);
    }
  };

  const passwordIssue = password ? validateStrongPassword(password) : null;
  const passwordsMatch = Boolean(password && confirmPassword && password === confirmPassword);

  const headingTitle =
    mode === 'login'
      ? 'Sign In to ZENZE'
      : mode === 'register'
        ? 'Create Account'
        : mode === 'forgot'
          ? 'Forgot Password?'
          : 'Reset Your Password';
  const headingSubtitle =
    mode === 'login'
      ? 'Access your wardrobe, bespoke orders, and member account.'
      : mode === 'register'
        ? 'Join ZENZE with your contact details to start shopping.'
        : mode === 'forgot'
          ? 'Enter your registered email address and we will send a secure, time-limited reset link.'
          : 'Create a strong new password for your ZENZE account.';

  return (
    <div className="space-y-6">
      {/* Brand Header */}
      {!hideBrandHeader && (
        <div className={variant === 'page' ? 'text-center space-y-2' : 'space-y-1.5'}>
          <div className={variant === 'page' ? 'flex flex-col items-center pb-1' : 'mb-3'}>
            <BrandLogo
              variant="secondary"
              imgClassName="h-7 sm:h-8"
              showTagline
              align={variant === 'page' ? 'center' : 'start'}
              taglineClassName="mt-1.5 text-[9px] sm:text-[10px] font-semibold tracking-[0.24em]"
            />
          </div>
          <div className="pt-1 space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#141413] dark:text-[#FAF9F7]">
              {headingTitle}
            </h1>
            <p className="text-xs sm:text-sm text-[#57544F] dark:text-[#A39F97] leading-relaxed">
              {headingSubtitle}
            </p>
          </div>
        </div>
      )}

      {!supabaseReady && (
        <div
          role="status"
          className="p-3.5 rounded-lg bg-[#FEF3C7] dark:bg-[#3B2F13] border border-[#FCD34D] dark:border-[#92400E] text-[#92400E] dark:text-[#FDE68A] text-xs leading-relaxed space-y-1"
        >
          <p>{supabaseConfigError}</p>
          <p className="text-[11px] opacity-90">
            Config check — URL:{' '}
            {supabaseDiagnostic.urlValid
              ? `present (${supabaseDiagnostic.urlSource})`
              : supabaseDiagnostic.hasUrl
                ? 'invalid format'
                : 'missing'}{' '}
            · Public key:{' '}
            {supabaseDiagnostic.keyRejectedAsSecret
              ? 'blocked (secret key detected)'
              : supabaseDiagnostic.publicKeyValid
                ? `present (${supabaseDiagnostic.publicKeySource})`
                : supabaseDiagnostic.hasPublicKey
                  ? 'invalid format'
                  : 'missing'}
          </p>
        </div>
      )}

      {mode === 'login' && forgotMessage && (
        <div
          role="status"
          className="p-3.5 rounded-lg bg-[#ECFDF5] dark:bg-[#052E16] border border-[#A7F3D0] dark:border-[#14532D] text-[#065F46] dark:text-[#86EFAC] text-xs leading-relaxed flex items-start gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{forgotMessage}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] border border-[#FECACA] dark:border-[#7F1D1D] text-[#991B1B] dark:text-[#FCA5A5] text-xs leading-relaxed">
          {error}
        </div>
      )}

      {/* ==================== 1. LOGIN VIEW (PHONE NUMBER OR EMAIL + PASSWORD) ==================== */}
      {mode === 'login' && (
        <form onSubmit={handleLoginSubmit} className="space-y-4">
          <div>
            <label
              htmlFor={`${idPrefix}-login-identifier`}
              className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
            >
              Phone Number or Email
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
              <input
                id={`${idPrefix}-login-identifier`}
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Phone number or email address"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-login-password`}
              className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
              <input
                id={`${idPrefix}-login-password`}
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center text-[#8E8980] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] py-3 px-4 text-xs font-semibold uppercase tracking-[0.18em] bg-[#141413] text-[#FAF9F7] hover:bg-[#27272C] dark:bg-[#FAF9F7] dark:text-[#141413] dark:hover:bg-[#E8E4DC] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Logging in...' : 'LOGIN'}
          </button>

          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                if (identifier.trim().includes('@')) {
                  setForgotEmail(identifier.trim().toLowerCase());
                }
                navigateAuthMode('forgot');
              }}
              className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline underline-offset-4 cursor-pointer"
            >
              Forgot Password?
            </button>
          </div>

          {!hideModeSwitch && (
            <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-center">
              <button
                type="button"
                onClick={() => navigateAuthMode('register')}
                className="text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] hover:text-[#141413] dark:hover:text-[#FAF9F7] cursor-pointer"
              >
                New to ZENZE?{' '}
                <span className="font-semibold text-[#141413] dark:text-[#FAF9F7] underline underline-offset-4">
                  Create Account
                </span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* ==================== FORGOT PASSWORD VIEW ==================== */}
      {mode === 'forgot' && (
        <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
          {forgotMessage && (
            <div className="p-3.5 rounded-lg bg-[#ECFDF5] dark:bg-[#052E16] border border-[#A7F3D0] dark:border-[#14532D] text-[#065F46] dark:text-[#86EFAC] text-xs leading-relaxed space-y-1.5">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{forgotMessage}</span>
              </div>
              {forgotEmailConfigured === false && (
                <p className="text-[11px] opacity-90 pl-6">
                  Note: Outbound email delivery is not configured on this server yet. Please contact store support or configure email delivery settings in the server environment.
                </p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor={`${idPrefix}-forgot-email`}
              className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
            >
              Registered Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
              <input
                id={`${idPrefix}-forgot-email`}
                type="email"
                required
                autoComplete="email"
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] py-3 px-4 text-xs font-semibold uppercase tracking-[0.18em] bg-[#141413] text-[#FAF9F7] hover:bg-[#27272C] dark:bg-[#FAF9F7] dark:text-[#141413] dark:hover:bg-[#E8E4DC] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Sending Reset Link...' : 'Send Reset Link'}
          </button>

          <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-center">
            <button
              type="button"
              onClick={() => navigateAuthMode('login')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] hover:text-[#141413] dark:hover:text-[#FAF9F7] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sign In</span>
            </button>
          </div>
        </form>
      )}

      {/* ==================== PASSWORD RESET COMPLETION VIEW ==================== */}
      {mode === 'reset' && (
        <div className="space-y-4">
          {resetSuccessMessage ? (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-[#ECFDF5] dark:bg-[#052E16] border border-[#A7F3D0] dark:border-[#14532D] text-[#065F46] dark:text-[#86EFAC] text-xs leading-relaxed flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{resetSuccessMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => navigateAuthMode('login')}
                className="w-full min-h-[46px] py-3 px-4 text-xs font-semibold uppercase tracking-[0.18em] bg-[#141413] text-[#FAF9F7] hover:bg-[#27272C] dark:bg-[#FAF9F7] dark:text-[#141413] dark:hover:bg-[#E8E4DC] rounded-lg transition-colors cursor-pointer"
              >
                Sign In With New Password
              </button>
            </div>
          ) : tokenVerifyState === 'checking' ? (
            <div className="p-5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-center text-xs text-[#6B6862]">
              Verifying your password reset link...
            </div>
          ) : tokenVerifyState === 'invalid' ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] border border-[#FECACA] dark:border-[#7F1D1D] text-[#991B1B] dark:text-[#FCA5A5] text-xs leading-relaxed">
                {tokenVerifyError || 'This password reset link is invalid or has expired.'}
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => navigateAuthMode('forgot')}
                  className="w-full min-h-[44px] py-2.5 px-4 text-xs font-semibold uppercase tracking-[0.14em] bg-[#141413] text-[#FAF9F7] dark:bg-[#FAF9F7] dark:text-[#141413] rounded-lg cursor-pointer"
                >
                  Request a New Reset Link
                </button>
                <button
                  type="button"
                  onClick={() => navigateAuthMode('login')}
                  className="text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] hover:text-[#141413] dark:hover:text-[#FAF9F7] py-1.5 cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor={`${idPrefix}-reset-password`}
                  className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
                >
                  New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
                  <input
                    id={`${idPrefix}-reset-password`}
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars with letters & numbers"
                    className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center text-[#8E8980] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {password && (
                  <p
                    className={`mt-1 text-[11px] ${
                      !passwordIssue ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#B45309] dark:text-[#FBBF24]'
                    }`}
                  >
                    {passwordIssue || 'Strong password ready.'}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${idPrefix}-reset-confirm-password`}
                  className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
                >
                  Confirm New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
                  <input
                    id={`${idPrefix}-reset-confirm-password`}
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
                  />
                </div>
                {confirmPassword && (
                  <p
                    className={`mt-1 text-[11px] ${
                      passwordsMatch ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#991B1B] dark:text-[#FCA5A5]'
                    }`}
                  >
                    {passwordsMatch ? 'Passwords match.' : 'Passwords do not match.'}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] py-3 px-4 text-xs font-semibold uppercase tracking-[0.18em] bg-[#141413] text-[#FAF9F7] hover:bg-[#27272C] dark:bg-[#FAF9F7] dark:text-[#141413] dark:hover:bg-[#E8E4DC] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Updating Password...' : 'Update Password'}
              </button>

              <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-center">
                <button
                  type="button"
                  onClick={() => navigateAuthMode('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] hover:text-[#141413] dark:hover:text-[#FAF9F7] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ==================== 2. REGISTRATION VIEW (5 FIELDS -> DIRECT ACCOUNT CREATION) ==================== */}
      {mode === 'register' && (
        <form onSubmit={handleCreateAccountSubmit} className="space-y-4">
          <div>
            <label
              htmlFor={`${idPrefix}-reg-name`}
              className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
            >
              Full Name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
              <input
                id={`${idPrefix}-reg-name`}
                type="text"
                required
                minLength={2}
                maxLength={80}
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-reg-phone`}
              className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
            >
              Phone Number
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
              <input
                id={`${idPrefix}-reg-phone`}
                type="tel"
                required
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98200 11223"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-reg-email`}
              className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
              <input
                id={`${idPrefix}-reg-email`}
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-reg-password`}
              className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
              <input
                id={`${idPrefix}-reg-password`}
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars with letters & numbers"
                className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center text-[#8E8980] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {password && (
              <p
                className={`mt-1 text-[11px] ${
                  !passwordIssue ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#B45309] dark:text-[#FBBF24]'
                }`}
              >
                {passwordIssue || 'Strong password ready.'}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-reg-confirm-password`}
              className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
            >
              Confirm Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
              <input
                id={`${idPrefix}-reg-confirm-password`}
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
            </div>
            {confirmPassword && (
              <p
                className={`mt-1 text-[11px] ${
                  passwordsMatch ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#991B1B] dark:text-[#FCA5A5]'
                }`}
              >
                {passwordsMatch ? 'Passwords match.' : 'Passwords do not match.'}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] py-3 px-4 text-xs font-semibold uppercase tracking-[0.18em] bg-[#141413] text-[#FAF9F7] hover:bg-[#27272C] dark:bg-[#FAF9F7] dark:text-[#141413] dark:hover:bg-[#E8E4DC] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Creating Account...' : 'CREATE ACCOUNT'}
          </button>

          {!hideModeSwitch && (
            <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-center">
              <button
                type="button"
                onClick={() => navigateAuthMode('login')}
                className="text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] hover:text-[#141413] dark:hover:text-[#FAF9F7] cursor-pointer"
              >
                Already have an account?{' '}
                <span className="font-semibold text-[#141413] dark:text-[#FAF9F7] underline underline-offset-4">
                  Login
                </span>
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
