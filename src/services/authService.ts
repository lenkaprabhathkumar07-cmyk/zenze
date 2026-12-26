import { apiRequest } from '../lib/api';
import type { AdminSetupStatusResponse, AuthSessionResponse, UserProfile } from './types';

/**
 * Authentication service interface.
 *
 * SECURITY:
 * - Never store plaintext passwords in frontend storage or logs.
 * - Never rely on frontend-only flags for admin authorization; every privileged
 *   operation must be verified server-side (or via Supabase Auth + strict RLS).
 * - Supabase swap point: replace REST calls with supabase.auth.* + server role checks.
 */
export const authService = {
  // --- Customer Auth ---
  loginCustomer(email: string, password: string): Promise<AuthSessionResponse> {
    return apiRequest<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
  },

  registerCustomer(payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
  }): Promise<AuthSessionResponse> {
    return apiRequest<AuthSessionResponse>('/api/auth/register', {
      method: 'POST',
      body: payload,
    });
  },

  getCustomerSession(): Promise<{ token: string; user: UserProfile }> {
    return apiRequest<{ token: string; user: UserProfile }>('/api/auth/session');
  },

  logoutCustomer(): Promise<void> {
    return apiRequest<void>('/api/auth/logout', { method: 'POST' });
  },

  // --- Admin Auth (verified server-side; never trust client-only role flags) ---
  getAdminSetupStatus(): Promise<AdminSetupStatusResponse> {
    return apiRequest<AdminSetupStatusResponse>('/api/auth/admin/status');
  },

  getAdminSession(): Promise<{ token: string; user: UserProfile }> {
    return apiRequest<{ token: string; user: UserProfile }>('/api/auth/admin/session');
  },

  loginAdmin(email: string, password: string): Promise<AuthSessionResponse> {
    return apiRequest<AuthSessionResponse>('/api/auth/admin/login', {
      method: 'POST',
      body: { email, password },
    });
  },

  claimInitialAdmin(payload: {
    name: string;
    email: string;
    password: string;
  }): Promise<AuthSessionResponse> {
    return apiRequest<AuthSessionResponse>('/api/auth/admin/claim', {
      method: 'POST',
      body: payload,
    });
  },

  verifyAdminMfa(challengeToken: string, code: string): Promise<AuthSessionResponse> {
    return apiRequest<AuthSessionResponse>('/api/auth/admin/mfa/verify', {
      method: 'POST',
      body: { challengeToken, code },
    });
  },

  changeAdminPassword(
    token: string,
    payload: { currentPassword: string; newPassword: string }
  ): Promise<{ updated: boolean }> {
    return apiRequest<{ updated: boolean }>('/api/auth/admin/change-password', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  forgotAdminPassword(email: string): Promise<{ ok: boolean; emailConfigured?: boolean; message: string }> {
    return apiRequest<{ ok: boolean; emailConfigured?: boolean; message: string }>(
      '/api/auth/admin/forgot-password',
      {
        method: 'POST',
        body: { email },
      }
    );
  },

  resetAdminPassword(payload: {
    token: string;
    newPassword: string;
  }): Promise<{ reset: boolean; message: string }> {
    return apiRequest<{ reset: boolean; message: string }>('/api/auth/admin/reset-password', {
      method: 'POST',
      body: payload,
    });
  },

  logoutAdmin(token: string): Promise<void> {
    return apiRequest<void>('/api/auth/admin/logout', {
      method: 'POST',
      token,
    });
  },
};
