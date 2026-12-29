export const BACKEND_CONNECTED = false;

export const BACKEND_DISCONNECTED_MESSAGE =
  'This feature is temporarily unavailable because the backend is disconnected.';

export interface ApiRequestError extends Error {
  status?: number;
  code?: string;
}

function createDisconnectedError(): ApiRequestError {
  const err = new Error(BACKEND_DISCONNECTED_MESSAGE) as ApiRequestError;
  err.code = 'BACKEND_DISCONNECTED';
  return err;
}

export async function apiRequest<T>(
  _path: string,
  _options: {
    method?: string;
    body?: unknown;
    token?: string | null;
    headers?: Record<string, string>;
  } = {}
): Promise<T> {
  throw createDisconnectedError();
}
