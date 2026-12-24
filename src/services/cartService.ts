import { apiRequest } from '../lib/api';

export interface CartItemPayload {
  productId: number;
  variantId: number;
  sizeCode: string;
  quantity: number;
  fabricSelected?: string;
  urgentStitching?: boolean;
  premiumPackaging?: boolean;
  customizationNotes?: string;
  taskSessionKey?: string;
}

/**
 * Customer persistent shopping cart service.
 *
 * Supabase swap point:
 * - Maps to `public.cart_items` with RLS restricting SELECT/INSERT/UPDATE/DELETE
 *   strictly to `auth.uid() = user_id` (and admins via `public.is_admin()`).
 * - Never use localStorage as the permanent cart database for signed-in customers.
 */
export const cartService = {
  getCart(token: string) {
    return apiRequest<{ items: unknown[] }>('/api/cart', { token });
  },

  addItem(token: string, item: CartItemPayload) {
    return apiRequest<{ items: unknown[] }>('/api/cart/items', {
      method: 'POST',
      token,
      body: item,
    });
  },

  updateQuantity(token: string, cartItemId: number, quantity: number) {
    return apiRequest<{ items: unknown[] }>(`/api/cart/items/${cartItemId}`, {
      method: 'PUT',
      token,
      body: { quantity },
    });
  },

  removeItem(token: string, cartItemId: number) {
    return apiRequest<{ items: unknown[] }>(`/api/cart/items/${cartItemId}`, {
      method: 'DELETE',
      token,
    });
  },

  clearCart(token: string) {
    return apiRequest<{ items: unknown[] }>('/api/cart', {
      method: 'DELETE',
      token,
    });
  },

  syncGuestItems(token: string, items: CartItemPayload[]) {
    return apiRequest<{ items: unknown[] }>('/api/cart/sync', {
      method: 'POST',
      token,
      body: { items },
    });
  },
};
