import { apiRequest } from '../lib/api';
import type { Product } from './types';

/**
 * Customer wishlist service.
 *
 * Supabase swap point:
 * - Maps to `wishlists (user_id, product_id, created_at)` with RLS
 *   restricting read/insert/delete to `auth.uid() = user_id`.
 */
export const wishlistService = {
  getWishlist(token: string): Promise<{ products: Product[] }> {
    return apiRequest<{ products: Product[] }>('/api/wishlist', { token });
  },

  toggleWishlistItem(token: string, productId: number): Promise<{ saved: boolean }> {
    return apiRequest<{ saved: boolean }>('/api/wishlist/toggle', {
      method: 'POST',
      token,
      body: { productId },
    });
  },
};
