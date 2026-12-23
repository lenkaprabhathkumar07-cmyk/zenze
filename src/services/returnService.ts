import { apiRequest } from '../lib/api';
import type { CreateReturnRequestPayload, ReturnRequestDetail } from './types';

/**
 * Customer returns service.
 *
 * Business rule enforced server-side:
 * - Returns are allowed only within 3 calendar days after actual delivery
 *   (evaluated in Asia/Kolkata timezone on the backend / Edge Function).
 */
export const returnService = {
  createReturnRequest(
    token: string,
    payload: CreateReturnRequestPayload
  ): Promise<{ request: ReturnRequestDetail }> {
    return apiRequest<{ request: ReturnRequestDetail }>('/api/returns', {
      method: 'POST',
      token,
      body: payload,
    });
  },
};
