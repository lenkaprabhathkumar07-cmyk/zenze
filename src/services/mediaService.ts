import { getSupabasePublicConfig } from '../config/supabaseConfig';
import { apiRequest } from '../lib/api';
import type { AdminIpTutorialVideoPayload, IpTutorialVideoStatus } from './types';

/**
 * Media & Storage service (product images, review photos, return evidence,
 * and admin-uploaded IP Address Tutorial Video).
 *
 * Supabase swap point:
 * - Upload validated media via signed server/Edge Function URLs or authenticated
 *   Supabase Storage bucket policies (`product-media`, `tutorial-videos`,
 *   `return-evidence`, `review-photos`).
 * - Keep unpublished tutorial videos strictly inaccessible to public users.
 */
export const mediaService = {
  getStorageBuckets() {
    return getSupabasePublicConfig().buckets;
  },

  async getIpTutorialVideoStatus(): Promise<IpTutorialVideoStatus> {
    const res = await fetch('/api/checkout/ip-tutorial-video/status', {
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        available: false,
        title: '',
        originalName: '',
        mimeType: '',
        fileSize: 0,
        updatedAt: null,
        videoUrl: null,
      };
    }
    const data = (await res.json()) as Partial<IpTutorialVideoStatus>;
    return {
      available: Boolean(data.available && data.videoUrl),
      title: typeof data.title === 'string' ? data.title.trim() : '',
      originalName: typeof data.originalName === 'string' ? data.originalName : '',
      mimeType: typeof data.mimeType === 'string' ? data.mimeType : '',
      fileSize: Number(data.fileSize) || 0,
      updatedAt: data.updatedAt ?? null,
      videoUrl: data.available && data.videoUrl ? data.videoUrl : null,
    };
  },

  uploadReviewPhoto(token: string, payload: Record<string, unknown>): Promise<{ url: string }> {
    return apiRequest<{ url: string }>('/api/reviews/upload-photo', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  uploadReturnImage(token: string, payload: Record<string, unknown>): Promise<{ url: string }> {
    return apiRequest<{ url: string }>('/api/returns/upload-image', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  uploadCustomDesignImage(
    token: string,
    payload: Record<string, unknown>
  ): Promise<{ url: string }> {
    return apiRequest<{ url: string }>('/api/customer/custom-designs/upload-image', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  // --- Admin IP Address Tutorial Video Management ---
  adminGetIpTutorialVideo(token: string): Promise<{ video: AdminIpTutorialVideoPayload }> {
    return apiRequest<{ video: AdminIpTutorialVideoPayload }>('/api/admin/ip-tutorial-video', {
      token,
    });
  },

  adminUpdateIpTutorialVideoTitle(
    token: string,
    title: string
  ): Promise<{ video: AdminIpTutorialVideoPayload }> {
    return apiRequest<{ video: AdminIpTutorialVideoPayload }>(
      '/api/admin/ip-tutorial-video/title',
      {
        method: 'PUT',
        token,
        body: { title },
      }
    );
  },

  adminSetIpTutorialVideoPublished(
    token: string,
    isPublished: boolean
  ): Promise<{ video: AdminIpTutorialVideoPayload }> {
    return apiRequest<{ video: AdminIpTutorialVideoPayload }>(
      '/api/admin/ip-tutorial-video/publish',
      {
        method: 'PUT',
        token,
        body: { isPublished },
      }
    );
  },

  adminDeleteIpTutorialVideo(
    token: string
  ): Promise<{ deleted: boolean; video: AdminIpTutorialVideoPayload }> {
    return apiRequest<{ deleted: boolean; video: AdminIpTutorialVideoPayload }>(
      '/api/admin/ip-tutorial-video',
      {
        method: 'DELETE',
        token,
      }
    );
  },

  adminUploadIpTutorialVideo(
    token: string,
    file: File,
    options: { title: string; publishNow: boolean; onProgress?: (percent: number) => void }
  ): Promise<AdminIpTutorialVideoPayload> {
    return new Promise<AdminIpTutorialVideoPayload>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/admin/ip-tutorial-video', true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'fetch');
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
      xhr.setRequestHeader('X-Video-Title', encodeURIComponent(options.title));
      xhr.setRequestHeader('X-Publish-State', options.publishNow ? 'true' : 'false');

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0 && options.onProgress) {
          options.onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}') as {
            video?: AdminIpTutorialVideoPayload;
            error?: string;
          };
          if (xhr.status >= 200 && xhr.status < 300 && data.video) {
            resolve(data.video);
          } else {
            reject(new Error(data.error || `Upload failed with status ${xhr.status}.`));
          }
        } catch {
          reject(new Error(`Upload failed with status ${xhr.status}.`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading video.'));
      xhr.send(file);
    });
  },
};
