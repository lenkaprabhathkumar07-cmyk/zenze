import { getSupabasePublicConfig } from '../config/supabaseConfig';
import { apiRequest, BACKEND_CONNECTED } from '../lib/api';
import { uploadMediaFile } from '../lib/mediaUploadClient';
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
    if (!BACKEND_CONNECTED) {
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

  async adminUploadIpTutorialVideo(
    token: string,
    file: File,
    options: { title: string; publishNow: boolean; onProgress?: (percent: number) => void }
  ): Promise<AdminIpTutorialVideoPayload> {
    const result = await uploadMediaFile<{ video?: AdminIpTutorialVideoPayload }>({
      file,
      token,
      endpoint: '/api/admin/ip-tutorial-video',
      purpose: 'ip_tutorial_video',
      allowedKind: 'video',
      extraHeaders: {
        'X-Video-Title': encodeURIComponent(options.title),
        'X-Publish-State': options.publishNow ? 'true' : 'false',
      },
      metadata: {
        title: options.title,
        publishNow: options.publishNow,
      },
      onProgress: (state) => {
        if (options.onProgress) options.onProgress(state.percent);
      },
    });
    if (!result.raw.video) {
      throw new Error('Server did not return uploaded tutorial video details.');
    }
    return result.raw.video;
  },
};
