import { apiRequest } from '../lib/api';
import type { SupportTicketCategory } from '../shared/types';

export interface CustomerEnquiryInput {
  name: string;
  email: string;
  phone?: string;
  orderNumber?: string;
  category?: SupportTicketCategory;
  subject: string;
  message: string;
}

/**
 * Customer dossier, enquiry submission & uploaded attachment metadata service.
 *
 * Supabase swap point:
 * - Enquiries insert into `public.customer_support_tickets`.
 * - Admin directory queries `public.profiles` + `public.customers` and linked tables
 *   protected by `public.is_admin()` RLS policies.
 * - Attachments map to `public.media_attachments` referencing Supabase Storage buckets
 *   (`product-media`, `tutorial-videos`, `return-evidence`, `review-photos`, `customer-attachments`).
 */
export const customerService = {
  submitEnquiry(payload: CustomerEnquiryInput, token?: string) {
    return apiRequest<{ ticketNumber: string; status: string; createdAt: string }>(
      '/api/support/enquiry',
      {
        method: 'POST',
        token,
        body: payload,
      }
    );
  },

  listAdminCustomers(token: string, params?: { search?: string; filter?: string }) {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.filter && params.filter !== 'all') qs.set('filter', params.filter);
    return apiRequest<{ customers: unknown[]; guestSupportTicketsCount?: number }>(
      `/api/admin/customers${qs.toString() ? `?${qs.toString()}` : ''}`,
      { token }
    );
  },

  getAdminCustomerDossier(token: string, customerId: number) {
    return apiRequest<Record<string, unknown>>(`/api/admin/customers/${customerId}`, { token });
  },

  updateCustomerNotes(token: string, customerId: number, notes: string) {
    return apiRequest<{ ok: boolean; notes: string }>(`/api/admin/customers/${customerId}/notes`, {
      method: 'PUT',
      token,
      body: { notes },
    });
  },

  listAdminAttachments(
    token: string,
    params?: { search?: string; category?: string; mediaType?: string; userId?: number }
  ) {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.mediaType && params.mediaType !== 'all') qs.set('mediaType', params.mediaType);
    if (params?.userId) qs.set('userId', String(params.userId));
    return apiRequest<{ attachments: unknown[] }>(
      `/api/admin/attachments${qs.toString() ? `?${qs.toString()}` : ''}`,
      { token }
    );
  },
};
