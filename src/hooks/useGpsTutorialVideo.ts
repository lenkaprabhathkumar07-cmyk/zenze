import { useCallback, useEffect, useState } from 'react';
import { apiRequest, BACKEND_CONNECTED } from '../lib/api';

export interface GpsTutorialVideoStatusPayload {
  available: boolean;
  title: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  updatedAt: string | null;
  storageProvider: 'supabase' | 'local' | null;
  videoUrl: string | null;
}

export interface GpsTutorialVideoHookState {
  checked: boolean;
  available: boolean;
  title: string;
  videoUrl: string | null;
  refresh: () => Promise<void>;
}

/**
 * Fetches the latest published GPS Location Tutorial Video.
 * Unpublished drafts are never returned by the backend.
 */
export function useGpsTutorialVideo(): GpsTutorialVideoHookState {
  const [checked, setChecked] = useState(!BACKEND_CONNECTED);
  const [available, setAvailable] = useState(false);
  const [title, setTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!BACKEND_CONNECTED) {
      setAvailable(false);
      setTitle('');
      setVideoUrl(null);
      setChecked(true);
      return;
    }
    try {
      const data = await apiRequest<GpsTutorialVideoStatusPayload>(
        '/api/checkout/gps-tutorial-video/status'
      );
      setAvailable(Boolean(data?.available));
      setTitle(String(data?.title || ''));
      setVideoUrl(data?.videoUrl || null);
    } catch {
      setAvailable(false);
      setTitle('');
      setVideoUrl(null);
    } finally {
      setChecked(true);
    }
  }, []);

  useEffect(() => {
    if (!BACKEND_CONNECTED) return;
    void refresh();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [refresh]);

  return { checked, available, title, videoUrl, refresh };
}
