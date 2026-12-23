import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Phone, User } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import type { UserProfile } from '../shared/types';
import { BrandLogo } from './BrandLogo';

export type CustomerAuthMode = 'login' | 'register';

interface CustomerAuthFormProps {
  variant?: 'modal' | 'page';
  initialMode?: 'login' | 'register';
  onSuccess?: (user: UserProfile) => void;
  idPrefix?: string;
  hideBrandHeader?: boolean;
  hideModeSwitch?: boolean;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getVisitorTaskKey(): string {
  try {
    return (
      window.localStorage.getItem('zenze_task_session_id') ||
      window.sessionStorage.getItem('zenze_task_session_id') ||
      ''
    ).trim();
  } catch {
    return '';
  }
}

function getPendingReferralCode(): string {
  try {
    return (window.sessionStorage.getItem('zenze_pending_ref') || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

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

  useEffect(() => {
    setMode(initialMode);
    setError(null);
  }, [initialMode]);

  const navigateAuthMode = (nextMode: CustomerAuthMode) => {
    setMode(nextMode);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);

    if (variant === 'page') {
      const searchPart = route.includes('?') ? `?${route.split('?')[1]}` : '';
      const targetPath = nextMode === 'register' ? '/register' : '/login';
      const currentPath = route.split('?')[0];
      if (currentPath === '/login' || currentPath === '/register') {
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
      setError('Enter your phone number or email address and password.');
      return;
    }

    if (cleanIdentifier.includes('@') && !EMAIL_PATTERN.test(cleanIdentifier)) {
      setError('Please enter a valid email address or registered phone number.');
      return;
    }

    setSubmitting(true);
    try {
      const visitorKey = getVisitorTaskKey();
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: {
          identifier: cleanIdentifier,
          password,
          visitorKey: visitorKey || undefined,
        },
      });
      setCustomerAuth(res.user, res.token);
      setPassword('');
      showToast(`Welcome back, ${res.user.name}.`);
      onSuccess?.(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid phone number/email or password.');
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

    setSubmitting(true);
    try {
      const visitorKey = getVisitorTaskKey();
      const pendingRef = getPendingReferralCode();
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: {
          fullName: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          password,
          confirmPassword,
          referralCode: pendingRef || undefined,
          visitorKey: visitorKey || undefined,
        },
      });

      try {
        window.sessionStorage.removeItem('zenze_pending_ref');
      } catch {
        // ignore storage error
      }

      setCustomerAuth(res.user, res.token);
      setPassword('');
      setConfirmPassword('');
      showToast(`Welcome to ${brandName}, ${res.user.name}.`);
      onSuccess?.(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create your account.');
    } finally {
      setSubmitting(false);
    }
  };

  const passwordIssue = password ? validateStrongPassword(password) : null;
  const passwordsMatch = Boolean(password && confirmPassword && password === confirmPassword);

  const headingTitle = mode === 'login' ? 'Sign In to ZENZE' : 'Create Account';
  const headingSubtitle =
    mode === 'login'
      ? 'Access your wardrobe, bespoke orders, and member account.'
      : 'Join ZENZE with your contact details to start shopping.';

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
