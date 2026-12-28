export const MAX_UPLOAD_FILE_MB = 1024;
export const MAX_UPLOAD_FILE_BYTES = MAX_UPLOAD_FILE_MB * 1024 * 1024; // 1,073,741,824 bytes (1 GB)
export const MAX_UPLOAD_SIZE_ERROR = 'Maximum file size allowed is 1 GB.';

export const UPLOAD_CHUNK_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB per chunk
export const MULTIPART_THRESHOLD_BYTES = 8 * 1024 * 1024; // Use resumable multipart above 8 MB

export const SUPPORTED_IMAGE_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'avif',
  'bmp',
  'tif',
  'tiff',
] as const;
export const SUPPORTED_VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov'] as const;

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
  'image/x-ms-bmp',
  'image/tiff',
] as const;

export const SUPPORTED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

export const ALLOWED_IMAGE_ACCEPT =
  'image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp,image/tiff,.jpg,.jpeg,.png,.webp,.gif,.avif,.bmp,.tif,.tiff';
export const ALLOWED_VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm';
export const ALLOWED_MEDIA_ACCEPT = `${ALLOWED_IMAGE_ACCEPT},${ALLOWED_VIDEO_ACCEPT}`;

export type UploadMediaKind = 'image' | 'video' | 'image_or_video';
export type DetectedMediaType = 'image' | 'video';

export type MultipartUploadPurpose =
  | 'admin_media'
  | 'tailor_media'
  | 'advertisement'
  | 'pre_request_admin'
  | 'ip_tutorial_video'
  | 'gps_tutorial_video'
  | 'pickup_tutorial_video';

const IMAGE_EXT_SET = new Set<string>(SUPPORTED_IMAGE_EXTENSIONS);
const VIDEO_EXT_SET = new Set<string>(SUPPORTED_VIDEO_EXTENSIONS);
const IMAGE_MIME_SET = new Set<string>(SUPPORTED_IMAGE_MIME_TYPES);
const VIDEO_MIME_SET = new Set<string>(SUPPORTED_VIDEO_MIME_TYPES);

export function formatUploadFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${Math.round(bytes)} B`;
}

export function getFileExtension(fileName: string): string {
  const clean = String(fileName || '').split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  if (idx < 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase();
}

export function isVideoMediaUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const ext = getFileExtension(trimmed);
  return VIDEO_EXT_SET.has(ext);
}

export function detectUploadFormat(
  fileName: string,
  rawMimeType: string,
  allowedKind: UploadMediaKind = 'image_or_video'
): { ok: true; ext: string; mimeType: string; mediaType: DetectedMediaType } | { ok: false; error: string } {
  const ext = getFileExtension(fileName);
  const mime = String(rawMimeType || '').split(';')[0].trim().toLowerCase();

  let mediaType: DetectedMediaType | null = null;
  let resolvedExt = '';
  let resolvedMime = '';

  const extIsImage = IMAGE_EXT_SET.has(ext);
  const extIsVideo = VIDEO_EXT_SET.has(ext);
  const mimeIsImage = IMAGE_MIME_SET.has(mime);
  const mimeIsVideo = VIDEO_MIME_SET.has(mime);

  if (extIsImage || mimeIsImage) {
    mediaType = 'image';
    if (ext === 'png' || mime === 'image/png') {
      resolvedExt = 'png';
      resolvedMime = 'image/png';
    } else if (ext === 'webp' || mime === 'image/webp') {
      resolvedExt = 'webp';
      resolvedMime = 'image/webp';
    } else if (ext === 'gif' || mime === 'image/gif') {
      resolvedExt = 'gif';
      resolvedMime = 'image/gif';
    } else if (ext === 'avif' || mime === 'image/avif') {
      resolvedExt = 'avif';
      resolvedMime = 'image/avif';
    } else if (ext === 'bmp' || mime === 'image/bmp' || mime === 'image/x-ms-bmp') {
      resolvedExt = 'bmp';
      resolvedMime = 'image/bmp';
    } else if (ext === 'tif' || ext === 'tiff' || mime === 'image/tiff') {
      resolvedExt = 'tiff';
      resolvedMime = 'image/tiff';
    } else {
      resolvedExt = 'jpg';
      resolvedMime = 'image/jpeg';
    }
  } else if (extIsVideo || mimeIsVideo) {
    mediaType = 'video';
    if (ext === 'webm' || mime === 'video/webm') {
      resolvedExt = 'webm';
      resolvedMime = 'video/webm';
    } else if (ext === 'mov' || mime === 'video/quicktime') {
      resolvedExt = 'mov';
      resolvedMime = 'video/quicktime';
    } else {
      resolvedExt = 'mp4';
      resolvedMime = 'video/mp4';
    }
  }

  if (!mediaType) {
    if (allowedKind === 'video') {
      return { ok: false, error: 'Unsupported video format. Please upload an MP4, MOV, or WebM video file.' };
    }
    if (allowedKind === 'image') {
      return {
        ok: false,
        error: 'Unsupported image format. Please upload a JPG, JPEG, PNG, WebP, GIF, AVIF, BMP, or TIFF image.',
      };
    }
    return {
      ok: false,
      error:
        'Unsupported file format. Please upload a JPG, PNG, WebP, GIF, AVIF, BMP, TIFF image or MP4, MOV, WebM video.',
    };
  }

  if (mime && mime !== 'application/octet-stream') {
    if (mediaType === 'image' && !mimeIsImage) {
      return {
        ok: false,
        error: 'Invalid image content type. Upload a JPG, JPEG, PNG, WebP, GIF, AVIF, BMP, or TIFF image.',
      };
    }
    if (mediaType === 'video' && !mimeIsVideo) {
      return { ok: false, error: 'Invalid video content type. Upload an MP4, MOV, or WebM video.' };
    }
  }

  if (allowedKind === 'image' && mediaType !== 'image') {
    return {
      ok: false,
      error: 'Unsupported image format. Please upload a JPG, JPEG, PNG, WebP, GIF, AVIF, BMP, or TIFF image.',
    };
  }
  if (allowedKind === 'video' && mediaType !== 'video') {
    return { ok: false, error: 'Unsupported video format. Please upload an MP4, MOV, or WebM video.' };
  }

  return { ok: true, ext: resolvedExt, mimeType: resolvedMime, mediaType };
}

export function validateUploadFileClient(
  file: Pick<File, 'name' | 'type' | 'size'>,
  allowedKind: UploadMediaKind = 'image_or_video'
): { ok: true; ext: string; mimeType: string; mediaType: DetectedMediaType } | { ok: false; error: string } {
  if (!file || !Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'Please select a non-empty file to upload.' };
  }
  if (file.size > MAX_UPLOAD_FILE_BYTES) {
    return { ok: false, error: MAX_UPLOAD_SIZE_ERROR };
  }
  return detectUploadFormat(file.name, file.type, allowedKind);
}
