export const VIDEO_CATEGORIES = [
  'ZENZE Brand Videos',
  'Boys Fashion',
  'Girls Fashion',
  'Ready-Made Collection',
  'Stitching Designs',
  'New Arrivals',
  'Offers and Promotions',
] as const;

export type VideoCategory = (typeof VIDEO_CATEGORIES)[number];

export type VideoStatus = 'draft' | 'published';

export const DEFAULT_VIDEO_UPLOAD_MAX_MB = 50;

export const ALLOWED_VIDEO_MIME_TYPES = ['video/mp4', 'video/webm'] as const;

export const ALLOWED_VIDEO_EXTENSIONS = ['mp4', 'webm'] as const;

export interface ZenzeVideoItem {
  id: number;
  title: string;
  description: string;
  category: VideoCategory;
  status: VideoStatus;
  isEnabled: boolean;
  hasVideo: boolean;
  hasThumbnail: boolean;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  videoFileName: string;
  videoMimeType: string;
  videoSizeBytes: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ZenzeAdminVideoItem extends ZenzeVideoItem {
  uploadedBy: string;
  adminStreamUrl: string | null;
  adminThumbnailUrl: string | null;
}

export function isValidVideoCategory(value: string): value is VideoCategory {
  return (VIDEO_CATEGORIES as readonly string[]).includes(value);
}

export function formatVideoFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
