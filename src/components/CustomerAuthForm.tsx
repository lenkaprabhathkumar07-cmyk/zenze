import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, Phone, User } from 'lucide-react';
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
  lockedMode?: boolean;
  onSuccess?: (user: UserProfile) => void;
  idPrefix?: string;
  hideBrandHeader?: boolean;
  hideModeSwitch?: boolean;
  logoTone?: 'auto' | 'dark' | 'light';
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

function validatePassword(pw: string): string | null {
  if (pw.length < 6) {
    return 'Password must be at least 6 characters.';
  }
  return null;
}

export function CustomerAuthForm({
  variant = 'page',
  initialMode = 'register',
  lockedMode = false,
  onSuccess,
  idPrefix = 'zenze',
  hideBrandHeader = false,
  hideModeSwitch = false,
  logoTone = 'auto',
}: CustomerAuthFormProps) {
  const { setCustomerAuth, brandIdentity } = useStore();
  const prefersReducedMotion = useReducedMotion();
  const brandName = brandIdentity.brandName || 'ZENZE';

  const isLockedRegister = lockedMode && initialMode === 'register';
  const isLockedLogin = lockedMode && initialMode === 'login';

  const [mode, setMode] = useState<CustomerAuthMode>(initialMode);

  // Login state (2 fields only)
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginShowPassword, setLoginShowPassword] = useState(false);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Registration state (4 fields only)
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regShowPassword, setRegShowPassword] = useState(false);
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // Forgot / Reset Password state (accessed only from Login panel)
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSent, setForgotSent] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetShowPassword, setResetShowPassword] = useState(false);
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetDone, setResetDone] = useState(false);

  const supabaseDiagnostic = getSupabaseConfigDiagnostic();
  const supabaseReady = supabaseDiagnostic.isConfigured;
  const supabaseConfigError = getSupabaseConfigurationErrorMessage(supabaseDiagnostic);

  useEffect(() => {
    if (isLockedRegister) {
      setMode('register');
      return;
    }
    if (variant === 'page') {
      const hash = typeof window !== 'undefined' ? window.location.hash : '';
      if (hash.includes('type=recovery')) {
        setMode('reset');
        setResetError(null);
        setResetDone(false);
        return;
      }
    }
    setMode(initialMode);
  }, [initialMode, isLockedRegister, variant]);

  useEffect(() => {
    if (isLockedRegister || variant !== 'page' || !supabaseReady) return;
    const client = getSupabaseClient();
    if (!client) return;
    const { data: sub } = client.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setMode('reset');
        setResetError(null);
        setResetDone(false);
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [isLockedRegister, supabaseReady, variant]);

  const navigateAuthMode = (nextMode: CustomerAuthMode) => {
    if (isLockedRegister && nextMode !== 'register') return;
    if (isLockedLogin && nextMode === 'register') return;
    setMode(nextMode);
    if (nextMode === 'login') setLoginError(null);
    if (nextMode === 'register') setRegError(null);
    if (nextMode === 'forgot') {
      setForgotError(null);
      setForgotSent(false);
    }
    if (nextMode === 'reset') {
      setResetError(null);
      setResetDone(false);
    }
  };

  // ==================== 1. LOGIN ====================
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    const cleanIdentifier = loginIdentifier.trim();
    if (!cleanIdentifier || !loginPassword) {
      setLoginError('Enter your phone number or email address and password.');
      return;
    }
    if (cleanIdentifier.includes('@') && !EMAIL_PATTERN.test(cleanIdentifier)) {
      setLoginError('Please enter a valid email address.');
      return;
    }
    if (!supabaseReady) {
      setLoginError(supabaseConfigError);
      return;
    }

    setLoginSubmitting(true);
    try {
      const res = await signInCustomerWithSupabase(cleanIdentifier, loginPassword);
      setCustomerAuth(res.user, res.token);
      setLoginPassword('');
      onSuccess?.(res.user);
    } catch (err) {
      setLoginError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to sign in. Please try again.'
      );
    } finally {
      setLoginSubmitting(false);
    }
  };

  // ==================== 2. REGISTRATION ====================
  const handleCreateAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);

    const cleanName = regFullName.trim();
    const cleanPhone = regPhone.trim();
    const cleanEmail = regEmail.trim().toLowerCase();

    if (cleanName.length < 2) {
      setRegError('Please enter your full name.');
      return;
    }
    const phoneErr = validatePhoneInput(cleanPhone);
    if (phoneErr) {
      setRegError(phoneErr);
      return;
    }
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setRegError('Please enter a valid email address.');
      return;
    }
    const pwErr = validatePassword(regPassword);
    if (pwErr) {
      setRegError(pwErr);
      return;
    }
    if (!supabaseReady) {
      setRegError(supabaseConfigError);
      return;
    }

    setRegSubmitting(true);
    try {
      const res = await signUpCustomerWithSupabase({
        fullName: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        password: regPassword,
      });

      setRegPassword('');
      if (!res.sessionCreated || !res.user || !res.token) {
        setRegError(
          'Account created, but automatic sign-in is blocked because email confirmation is still enabled in Supabase Auth settings.'
        );
        return;
      }

      setCustomerAuth(res.user, res.token);
      onSuccess?.(res.user);
    } catch (err) {
      setRegError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to create your account. Please try again.'
      );
    } finally {
      setRegSubmitting(false);
    }
  };

  // ==================== 3. FORGOT PASSWORD ====================
  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSent(false);

    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setForgotError('Please enter a valid email address.');
      return;
    }
    if (!supabaseReady) {
      setForgotError(supabaseConfigError);
      return;
    }

    setForgotSubmitting(true);
    try {
      await sendPasswordResetWithSupabase(cleanEmail, '/login');
      setForgotSent(true);
    } catch (err) {
      setForgotError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to send reset link.'
      );
    } finally {
      setForgotSubmitting(false);
    }
  };

  // ==================== 4. RESET PASSWORD ====================
  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);

    const pwErr = validatePassword(resetPassword);
    if (pwErr) {
      setResetError(pwErr);
      return;
    }
    if (!supabaseReady) {
      setResetError(supabaseConfigError);
      return;
    }

    setResetSubmitting(true);
    try {
      await updatePasswordWithSupabase(resetPassword);
      setResetPassword('');
      setResetDone(true);
      if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch (err) {
      setResetError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to update password.'
      );
    } finally {
      setResetSubmitting(false);
    }
  };

  const activeMode: CustomerAuthMode = isLockedRegister ? 'register' : mode;
  const headingTitle =
    activeMode === 'login'
      ? 'Login'
      : activeMode === 'register'
        ? 'Create Account'
        : activeMode === 'forgot'
          ? 'Forgot Password'
          : 'Reset Password';

  return (
    <div className="space-y-5">
      {!hideBrandHeader && (
        <div className={variant === 'page' ? 'text-center space-y-2' : 'space-y-1.5'}>
          <div className={variant === 'page' ? 'flex flex-col items-center pb-1' : 'mb-3'}>
            <BrandLogo
              variant="secondary"
              tone={logoTone}
              imgClassName="h-7 sm:h-8"
              showTagline
              align={variant === 'page' ? 'center' : 'start'}
              taglineClassName="mt-1.5 text-[9px] sm:text-[10px] font-semibold tracking-[0.24em]"
            />
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#141413] dark:text-[#FAF9F7]">
            {headingTitle}
          </h1>
          <p className="text-xs text-[#57544F] dark:text-[#A39F97]">
            {activeMode === 'register'
              ? `Create your ${brandName} account`
              : activeMode === 'login'
                ? `Sign in to your ${brandName} account`
                : activeMode === 'forgot'
                  ? 'Reset your password via email'
                  : 'Choose a new password for your account'}
          </p>
        </div>
      )}

      {!supabaseReady && (
        <div
          role="status"
          className="p-3 rounded-lg bg-[#FEF3C7] dark:bg-[#3B2F13] border border-[#FCD34D] dark:border-[#92400E] text-[#92400E] dark:text-[#FDE68A] text-xs leading-relaxed"
        >
          {supabaseConfigError}
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeMode}
          initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: -6 }}
          transition={{ duration: prefersReducedMotion ? 0.05 : 0.22, ease: [0.16, 1, 0.3, 1] }}
        >
      {/* ==================== 1. LOGIN PANEL (2 FIELDS) ==================== */}
      {activeMode === 'login' && (
        <form onSubmit={handleLoginSubmit} className="space-y-4">
          {loginError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] border border-[#FECACA] dark:border-[#7F1D1D] text-[#991B1B] dark:text-[#FCA5A5] text-xs leading-relaxed"
            >
              {loginError}
            </div>
          )}

          <div>
            <label
              htmlFor={`${idPrefix}-login-identifier`}
              className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
            >
              Phone Number or Email Address
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
              <input
                id={`${idPrefix}-login-identifier`}
                type="text"
                required
                autoComplete="username"
                value={loginIdentifier}
                onChange={(e) => {
                  setLoginIdentifier(e.target.value);
                  if (loginError) setLoginError(null);
                }}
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
                type={loginShowPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => {
                  setLoginPassword(e.target.value);
                  if (loginError) setLoginError(null);
                }}
                placeholder="Enter your password"
                className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
              <button
                type="button"
                onClick={() => setLoginShowPassword((prev) => !prev)}
                aria-label={loginShowPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center text-[#8E8980] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
              >
                {loginShowPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loginSubmitting}
            className="w-full min-h-[46px] py-3 px-4 text-xs font-semibold uppercase tracking-[0.18em] bg-[#141413] text-[#FAF9F7] hover:bg-[#27272C] dark:bg-[#FAF9F7] dark:text-[#141413] dark:hover:bg-[#E8E4DC] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            {loginSubmitting ? 'Logging in...' : 'LOGIN'}
          </button>

          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                if (loginIdentifier.trim().includes('@')) {
                  setForgotEmail(loginIdentifier.trim().toLowerCase());
                }
                navigateAuthMode('forgot');
              }}
              className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline underline-offset-4 cursor-pointer"
            >
              Forgot Password?
            </button>
          </div>

          {!hideModeSwitch && !isLockedLogin && (
            <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-center">
              <button
                type="button"
                onClick={() => navigateAuthMode('register')}
                className="text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] hover:text-[#141413] dark:hover:text-[#FAF9F7] cursor-pointer"
              >
                New to {brandName}?{' '}
                <span className="font-semibold text-[#141413] dark:text-[#FAF9F7] underline underline-offset-4">
                  Create Account
                </span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* ==================== 2. FORGOT PASSWORD ==================== */}
      {activeMode === 'forgot' && (
        <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
          {forgotSent && (
            <div
              role="status"
              className="p-3 rounded-lg bg-[#ECFDF5] dark:bg-[#052E16] border border-[#A7F3D0] dark:border-[#14532D] text-[#065F46] dark:text-[#86EFAC] text-xs"
            >
              Password reset link sent to your email.
            </div>
          )}

          {forgotError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] border border-[#FECACA] dark:border-[#7F1D1D] text-[#991B1B] dark:text-[#FCA5A5] text-xs"
            >
              {forgotError}
            </div>
          )}

          <div>
            <label
              htmlFor={`${idPrefix}-forgot-email`}
              className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#3F3D39] dark:text-[#C9C2B6] mb-1.5"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#8E8980] absolute left-3.5 top-3.5" />
              <input
                id={`${idPrefix}-forgot-email`}
                type="email"
                required
                autoComplete="email"
                value={forgotEmail}
                onChange={(e) => {
                  setForgotEmail(e.target.value);
                  if (forgotError) setForgotError(null);
                }}
                placeholder="you@example.com"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={forgotSubmitting}
            className="w-full min-h-[46px] py-3 px-4 text-xs font-semibold uppercase tracking-[0.18em] bg-[#141413] text-[#FAF9F7] hover:bg-[#27272C] dark:bg-[#FAF9F7] dark:text-[#141413] dark:hover:bg-[#E8E4DC] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            {forgotSubmitting ? 'Sending...' : 'SEND RESET LINK'}
          </button>

          <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-center">
            <button
              type="button"
              onClick={() => navigateAuthMode('login')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] hover:text-[#141413] dark:hover:text-[#FAF9F7] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Login</span>
            </button>
          </div>
        </form>
      )}

      {/* ==================== 3. RESET PASSWORD ==================== */}
      {activeMode === 'reset' && (
        <div className="space-y-4">
          {resetError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] border border-[#FECACA] dark:border-[#7F1D1D] text-[#991B1B] dark:text-[#FCA5A5] text-xs"
            >
              {resetError}
            </div>
          )}

          {resetDone ? (
            <div className="space-y-4">
              <div
                role="status"
                className="p-3 rounded-lg bg-[#ECFDF5] dark:bg-[#052E16] border border-[#A7F3D0] dark:border-[#14532D] text-[#065F46] dark:text-[#86EFAC] text-xs"
              >
                Password updated. You can now log in.
              </div>
              <button
                type="button"
                onClick={() => navigateAuthMode('login')}
                className="w-full min-h-[46px] py-3 px-4 text-xs font-semibold uppercase tracking-[0.18em] bg-[#141413] text-[#FAF9F7] hover:bg-[#27272C] dark:bg-[#FAF9F7] dark:text-[#141413] dark:hover:bg-[#E8E4DC] rounded-lg transition-colors cursor-pointer"
              >
                LOGIN
              </button>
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
                    type={resetShowPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
                  />
                  <button
                    type="button"
                    onClick={() => setResetShowPassword((prev) => !prev)}
                    aria-label={resetShowPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center text-[#8E8980] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
                  >
                    {resetShowPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={resetSubmitting}
                className="w-full min-h-[46px] py-3 px-4 text-xs font-semibold uppercase tracking-[0.18em] bg-[#141413] text-[#FAF9F7] hover:bg-[#27272C] dark:bg-[#FAF9F7] dark:text-[#141413] dark:hover:bg-[#E8E4DC] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
              >
                {resetSubmitting ? 'Updating...' : 'UPDATE PASSWORD'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* ==================== 4. REGISTRATION PANEL (4 FIELDS) ==================== */}
      {activeMode === 'register' && (
        <form onSubmit={handleCreateAccountSubmit} className="space-y-4">
          {regError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] border border-[#FECACA] dark:border-[#7F1D1D] text-[#991B1B] dark:text-[#FCA5A5] text-xs leading-relaxed"
            >
              {regError}
            </div>
          )}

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
                value={regFullName}
                onChange={(e) => {
                  setRegFullName(e.target.value);
                  if (regError) setRegError(null);
                }}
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
                value={regPhone}
                onChange={(e) => {
                  setRegPhone(e.target.value);
                  if (regError) setRegError(null);
                }}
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
                value={regEmail}
                onChange={(e) => {
                  setRegEmail(e.target.value);
                  if (regError) setRegError(null);
                }}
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
                type={regShowPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={regPassword}
                onChange={(e) => {
                  setRegPassword(e.target.value);
                  if (regError) setRegError(null);
                }}
                placeholder="Create a password"
                className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#F5F3EE]"
              />
              <button
                type="button"
                onClick={() => setRegShowPassword((prev) => !prev)}
                aria-label={regShowPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center text-[#8E8980] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
              >
                {regShowPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={regSubmitting}
            className="w-full min-h-[46px] py-3 px-4 text-xs font-semibold uppercase tracking-[0.18em] bg-[#141413] text-[#FAF9F7] hover:bg-[#27272C] dark:bg-[#FAF9F7] dark:text-[#141413] dark:hover:bg-[#E8E4DC] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            {regSubmitting ? 'Creating Account...' : 'CREATE ACCOUNT'}
          </button>

          {!hideModeSwitch && !isLockedRegister && (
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
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
