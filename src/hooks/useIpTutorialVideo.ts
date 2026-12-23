import { useCallback, useEffect, useState } from 'react';
import { mediaService } from '../services/mediaService';

export interface IpTutorialVideoHookState {
  checked: boolean;
  available: boolean;
  title: string;
  videoUrl: string | null;
  refresh: () => Promise<void>;
}

/**
 * Reusable hook fetching the currently published IP Address Tutorial Video.
 * Unpublished drafts are never returned by the backend.
 */
export function useIpTutorialVideo(): IpTutorialVideoHookState {
  const [checked, setChecked] = useState(false);
  const [available, setAvailable] = useState(false);
  const [title, setTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await mediaService.getIpTutorialVideoStatus();
      setAvailable(data.available);
      setTitle(data.title);
      setVideoUrl(data.videoUrl);
    } catch {
      setAvailable(false);
      setTitle('');
      setVideoUrl(null);
    } finally {
      setChecked(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { checked, available, title, videoUrl, refresh };
}
