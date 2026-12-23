import { apiRequest } from '../lib/api';
import type {
  CheckoutOrderPayload,
  CustomerOrderRecord,
  DirectReadyMadeOrderPayload,
} from './types';

/**
 * Cart, checkout & order service.
 *
 * Business rules enforced authoritatively on the backend:
 * - Unique 7-digit Order Number generated server-side.
 * - Delivery restricted to Hyderabad, Telangana with admin-managed serviceable PIN codes.
 * - Mandatory customer-entered IPv4/IPv6 IP Address (never auto-generated).
 * - Never simulate or fake payment success on the frontend.
 */
export const orderService = {
  checkout(
    token: string,
    payload: CheckoutOrderPayload,
    idempotencyKey?: string
  ): Promise<{
    orderNumber: string;
    totalAmount: number;
    dueNow: number;
    remainingBalance: number;
    paymentMethod?: string;
    paymentStatus: string;
  }> {
    return apiRequest('/api/orders/checkout', {
      method: 'POST',
      token,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },

  placeDirectReadyMadeOrder(
    token: string,
    payload: DirectReadyMadeOrderPayload
  ): Promise<{
    orderNumber: string;
    totalAmount: number;
    message?: string;
  }> {
    return apiRequest('/api/orders/ready-made-direct', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  listCustomerOrders(token: string): Promise<{ orders: CustomerOrderRecord[] }> {
    return apiRequest<{ orders: CustomerOrderRecord[] }>('/api/orders', { token });
  },

  getCustomerOrderById(token: string, orderId: number): Promise<{ order: CustomerOrderRecord }> {
    return apiRequest<{ order: CustomerOrderRecord }>(`/api/orders/by-id/${orderId}`, { token });
  },

  // --- Admin Order Operations ---
  adminListOrders(token: string, limit = 50): Promise<{ orders: CustomerOrderRecord[] }> {
    return apiRequest<{ orders: CustomerOrderRecord[] }>(`/api/admin/orders?limit=${limit}`, { token });
  },

  adminUpdateOrderIpAddress(
    token: string,
    orderId: number,
    ipAddress: string
  ): Promise<{ updated: boolean; deliveryIpAddress: string }> {
    return apiRequest<{ updated: boolean; deliveryIpAddress: string }>(
      `/api/admin/orders/${orderId}/ip-address`,
      {
        method: 'PUT',
        token,
        body: { ipAddress },
      }
    );
  },
};
