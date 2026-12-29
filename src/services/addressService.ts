import { apiRequest, BACKEND_CONNECTED, BACKEND_DISCONNECTED_MESSAGE } from '../lib/api';
import type {
  CustomerPreferences,
  SavedAddressRecord,
  ServiceAreasResponse,
  ServiceablePinCodeOption,
  SupportTicketRecord,
  UserProfile,
} from './types';

/**
 * Customer profile, saved delivery addresses & Hyderabad-only PIN code service.
 *
 * Supabase swap point:
 * - `profiles`, `customer_addresses` (RLS: `auth.uid() = user_id`),
 *   `serviceable_pincodes` (public read of active rows, admin-only write).
 */
export const addressService = {
  // --- Public Hyderabad-Only Serviceable PIN Codes ---
  async getServiceablePinCodes(): Promise<ServiceAreasResponse> {
    if (!BACKEND_CONNECTED) {
      throw new Error(BACKEND_DISCONNECTED_MESSAGE);
    }
    const res = await fetch('/api/delivery/service-areas', {
      cache: 'no-store',
      headers: { 'X-Requested-With': 'fetch' },
    });
    if (!res.ok) {
      throw new Error('Unable to load delivery service areas.');
    }
    return (await res.json()) as ServiceAreasResponse;
  },

  // --- Customer Profile & Preferences ---
  getProfile(token: string): Promise<{ user?: UserProfile; preferences?: CustomerPreferences }> {
    return apiRequest('/api/account/profile', { token });
  },

  updateProfile(
    token: string,
    payload: { name: string; phone: string; email?: string }
  ): Promise<{ user: UserProfile; token?: string }> {
    return apiRequest<{ user: UserProfile; token?: string }>('/api/account/profile', {
      method: 'PUT',
      token,
      body: payload,
    });
  },

  updatePreferences(
    token: string,
    payload: Partial<CustomerPreferences>
  ): Promise<{ preferences: CustomerPreferences }> {
    return apiRequest('/api/account/preferences', {
      method: 'PUT',
      token,
      body: payload,
    });
  },

  updateFashionPreference(
    token: string,
    preferredFashionSection: '' | 'Mens' | 'Womens'
  ): Promise<{ ok: boolean }> {
    return apiRequest('/api/account/fashion-preference', {
      method: 'PUT',
      token,
      body: { preferredFashionSection },
    });
  },

  changePassword(
    token: string,
    payload: { currentPassword: string; newPassword: string }
  ): Promise<{ updated: boolean }> {
    return apiRequest('/api/account/password', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  // --- Saved Delivery Addresses ---
  createAddress(
    token: string,
    payload: Omit<SavedAddressRecord, 'id'>
  ): Promise<{ address: SavedAddressRecord }> {
    return apiRequest('/api/account/addresses', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  updateAddress(
    token: string,
    addressId: number,
    payload: Partial<Omit<SavedAddressRecord, 'id'>>
  ): Promise<{ address: SavedAddressRecord }> {
    return apiRequest(`/api/account/addresses/${addressId}`, {
      method: 'PUT',
      token,
      body: payload,
    });
  },

  deleteAddress(token: string, addressId: number): Promise<{ deleted: boolean }> {
    return apiRequest(`/api/account/addresses/${addressId}`, {
      method: 'DELETE',
      token,
    });
  },

  // --- Customer Support Tickets ---
  listSupportTickets(token: string): Promise<{ tickets: SupportTicketRecord[] }> {
    return apiRequest('/api/customer/support-tickets', { token });
  },

  createSupportTicket(
    token: string,
    payload: Record<string, unknown>
  ): Promise<{ ticket: SupportTicketRecord }> {
    return apiRequest('/api/customer/support-tickets', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  // --- Admin Hyderabad Serviceable PIN Codes ---
  adminListServiceablePinCodes(
    token: string
  ): Promise<{ pincodes: ServiceablePinCodeOption[] }> {
    return apiRequest('/api/admin/delivery/service-areas', { token });
  },

  adminUpsertServiceablePinCode(
    token: string,
    payload: { pincode: string; areaName: string; isEnabled?: boolean; notes?: string }
  ): Promise<{ pincode: ServiceablePinCodeOption }> {
    return apiRequest('/api/admin/delivery/service-areas', {
      method: 'POST',
      token,
      body: payload,
    });
  },
};
