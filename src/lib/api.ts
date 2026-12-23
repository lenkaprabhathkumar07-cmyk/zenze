import { getApiBaseUrl } from '../config/supabaseConfig';

export interface ApiRequestError extends Error {
  status?: number;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
    headers?: Record<string, string>;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'fetch',
    ...(options.headers || {}),
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  try {
    if (typeof window !== 'undefined') {
      const taskSessionKey = window.localStorage.getItem('zenze_task_session_id');
      if (taskSessionKey && taskSessionKey.trim().length >= 8) {
        headers['X-Zenze-Task-Session'] = taskSessionKey.trim();
      }
    }
  } catch {
    // ignore storage access issues
  }

  const baseUrl = path.startsWith('http') ? '' : getApiBaseUrl();
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    credentials: 'same-origin',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const err = new Error(data.error || `Request failed with status ${res.status}`) as ApiRequestError;
    err.status = res.status;
    throw err;
  }
  return data;
}
