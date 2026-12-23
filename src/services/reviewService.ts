import { apiRequest } from '../lib/api';
import type { CreateReviewPayload } from './types';

/**
 * Product reviews & ratings service.
 *
 * Business rule enforced server-side:
 * - Customers can submit reviews ONLY after their order is actually delivered.
 *
 * Supabase swap point:
 * - Public reads return approved reviews; insert/update RLS must verify a
 *   delivered order item belongs to `auth.uid()`.
 */
export const reviewService = {
  listProductReviews(
    productSlug: string,
    token?: string | null
  ): Promise<{ reviews: unknown[]; summary?: unknown }> {
    return apiRequest(`/api/products/${encodeURIComponent(productSlug)}/reviews`, { token });
  },

  createProductReview(
    token: string,
    productSlug: string,
    payload: CreateReviewPayload
  ): Promise<{ review: unknown }> {
    return apiRequest(`/api/products/${encodeURIComponent(productSlug)}/reviews`, {
      method: 'POST',
      token,
      body: payload,
    });
  },

  updateReview(
    token: string,
    reviewId: number,
    payload: Partial<CreateReviewPayload>
  ): Promise<{ review: unknown }> {
    return apiRequest(`/api/reviews/${reviewId}`, {
      method: 'PUT',
      token,
      body: payload,
    });
  },
};
