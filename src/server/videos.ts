import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { getSessionSecret } from './auth.ts';
import { db } from './db.ts';
import { matchesImageMagicBytesForMime } from './security.ts';
import {
  DEFAULT_VIDEO_UPLOAD_MAX_MB,
  isValidVideoCategory,
  type VideoCategory,
  type VideoStatus,
  type ZenzeAdminVideoItem,
  type ZenzeVideoItem,
} from '../shared/videos.ts';

export const VIDEOS_DIR = path.resolve(process.cwd(), 'data', 'videos');
export const VIDEO_THUMBS_DIR = path.resolve(process.cwd(), 'data', 'video-thumbs');

const PREVIEW_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ZenzeVideoRow {
  id: number;
  title: string;
  description: string;
  category: string;
  stored_video_filename: string;
  original_video_filename: string;
  video_mime_type: string;
  video_size_bytes: number;
  stored_thumbnail_filename: string;
  thumbnail_mime_type: string;
  status: VideoStatus;
  is_enabled: number;
  sort_order: number;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
}

export function ensureVideoDirs(): void {
  for (const dir of [VIDEOS_DIR, VIDEO_THUMBS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    try {
      fs.chmodSync(dir, 0o700);
    } catch {
      // ignore chmod failures on restricted filesystems
    }
  }
}

export function getMaxVideoUploadMb(): number {
  const raw = Number(process.env.VIDEO_UPLOAD_MAX_MB || DEFAULT_VIDEO_UPLOAD_MAX_MB);
  if (!Number.isFinite(raw)) return DEFAULT_VIDEO_UPLOAD_MAX_MB;
  return Math.max(5, Math.min(200, Math.round(raw)));
}

export function getMaxVideoUploadBytes(): number {
  return getMaxVideoUploadMb() * 1024 * 1024;
}

export function resolveSafeFileInDir(baseDir: string, filename: string): string | null {
  const raw = String(filename || '').trim();
  if (!raw || raw.includes('\0') || raw.includes('..') || raw.includes('/') || raw.includes('\\')) {
    return null;
  }
  const cleanName = path.basename(raw);
  if (cleanName !== raw) return null;
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

export function safeUnlinkInDir(baseDir: string, filename: string): void {
  const fullPath = resolveSafeFileInDir(baseDir, filename);
  if (!fullPath) return;
  try {
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // ignore unlink failure on cleanup
  }
}

export function detectSafeVideoFormat(
  buffer: Buffer,
  rawFileName: string,
  rawContentType: string
): { ext: 'mp4' | 'webm'; mimeType: 'video/mp4' | 'video/webm'; originalName: string } | { error: string } {
  if (!buffer || buffer.length < 12) {
    return { error: 'Video file is empty or too small to be a valid MP4/WebM video.' };
  }
  if (buffer.length > getMaxVideoUploadBytes()) {
    return { error: `Video exceeds the maximum upload size of ${getMaxVideoUploadMb()} MB.` };
  }

  let decodedName = 'video.mp4';
  try {
    decodedName = decodeURIComponent(String(rawFileName || 'video.mp4'));
  } catch {
    decodedName = String(rawFileName || 'video.mp4');
  }
  const cleanOriginalName =
    path.basename(decodedName).replace(/[\r\n\0<>:"|?*]/g, '').slice(0, 140) || 'video.mp4';
  const extLower = path.extname(cleanOriginalName).toLowerCase().replace('.', '');
  const contentMime = String(rawContentType || '').split(';')[0].trim().toLowerCase();

  // Reject dangerous or unsupported extensions immediately
  if (extLower && extLower !== 'mp4' && extLower !== 'webm') {
    return { error: 'Only MP4 and WebM video files are supported.' };
  }

  const allowedMimes = new Set(['video/mp4', 'video/webm', 'application/octet-stream', '']);
  if (!allowedMimes.has(contentMime)) {
    return { error: 'Invalid video content type. Only MP4 and WebM are allowed.' };
  }

  // Real magic-byte check for WebM (EBML header: 1A 45 DF A3)
  const isWebmMagic =
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3;

  if (isWebmMagic) {
    if (extLower === 'mp4' || contentMime === 'video/mp4') {
      return { error: 'File content is WebM but extension or MIME type claims MP4.' };
    }
    return { ext: 'webm', mimeType: 'video/webm', originalName: cleanOriginalName };
  }

  // Real magic-byte check for MP4 / ISOBMFF box header
  const boxType = buffer.subarray(4, 8).toString('ascii');
  const validIsoBmffBoxes = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot']);
  if (validIsoBmffBoxes.has(boxType)) {
    if (extLower === 'webm' || contentMime === 'video/webm') {
      return { error: 'File content is MP4 but extension or MIME type claims WebM.' };
    }
    return { ext: 'mp4', mimeType: 'video/mp4', originalName: cleanOriginalName };
  }

  return { error: 'Uploaded file does not have a valid MP4 or WebM video header.' };
}

export function decodeAndValidateThumbnailDataUrl(
  dataUrl: string
): { buffer: Buffer; ext: 'jpg' | 'png' | 'webp'; mimeType: string } | { error: string } {
  const raw = String(dataUrl || '').trim();
  const match = raw.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    return { error: 'Thumbnail must be a valid JPEG, PNG, or WebP image.' };
  }
  const declaredMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const b64 = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(b64, 'base64');
  if (buffer.length === 0) {
    return { error: 'Thumbnail image is empty.' };
  }
  if (buffer.length > MAX_THUMBNAIL_BYTES) {
    return { error: 'Thumbnail image must be 5 MB or smaller.' };
  }
  if (!matchesImageMagicBytesForMime(buffer, declaredMime)) {
    return { error: 'Thumbnail file content does not match its image format.' };
  }
  const ext: 'jpg' | 'png' | 'webp' =
    declaredMime === 'image/png' ? 'png' : declaredMime === 'image/webp' ? 'webp' : 'jpg';
  return { buffer, ext, mimeType: declaredMime };
}

export function generateSafeMediaFilename(prefix: string, ext: string): string {
  const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, '').slice(0, 16) || 'media';
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase();
  return `${safePrefix}-${crypto.randomUUID()}-${crypto.randomBytes(4).toString('hex')}.${safeExt}`;
}

export function writePrivateFile(baseDir: string, filename: string, buffer: Buffer): string {
  ensureVideoDirs();
  const targetPath = resolveSafeFileInDir(baseDir, filename);
  if (!targetPath) {
    throw new Error('Invalid storage filename.');
  }
  fs.writeFileSync(targetPath, buffer, { mode: 0o600 });
  try {
    fs.chmodSync(targetPath, 0o600);
  } catch {
    // ignore chmod failures
  }
  return targetPath;
}

export function createVideoPreviewToken(videoId: number, resource: 'stream' | 'thumb'): string {
  const exp = Date.now() + PREVIEW_TOKEN_TTL_MS;
  const payload = `${videoId}.${resource}.${exp}`;
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`zenze-video-preview:${payload}`)
    .digest('base64url');
  return `${exp}.${sig}`;
}

export function verifyVideoPreviewToken(
  token: string,
  videoId: number,
  resource: 'stream' | 'thumb'
): boolean {
  const raw = String(token || '').trim();
  const parts = raw.split('.');
  if (parts.length !== 2) return false;
  const [expStr, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now() || !sig) return false;
  const payload = `${videoId}.${resource}.${expStr}`;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`zenze-video-preview:${payload}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

export function mapPublicVideoRow(row: ZenzeVideoRow): ZenzeVideoItem {
  const hasVideo = Boolean(row.stored_video_filename);
  const hasThumbnail = Boolean(row.stored_thumbnail_filename);
  const versionTag = encodeURIComponent(row.updated_at || row.created_at || '1');
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: (isValidVideoCategory(row.category) ? row.category : 'ZENZE Brand Videos') as VideoCategory,
    status: row.status,
    isEnabled: Boolean(row.is_enabled),
    hasVideo,
    hasThumbnail,
    videoUrl: hasVideo ? `/api/videos/${row.id}/stream?v=${versionTag}` : null,
    thumbnailUrl: hasThumbnail ? `/api/videos/${row.id}/thumbnail?v=${versionTag}` : null,
    videoFileName: row.original_video_filename || '',
    videoMimeType: row.video_mime_type || '',
    videoSizeBytes: Number(row.video_size_bytes || 0),
    sortOrder: Number(row.sort_order || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapAdminVideoRow(row: ZenzeVideoRow): ZenzeAdminVideoItem {
  const base = mapPublicVideoRow(row);
  const versionTag = encodeURIComponent(row.updated_at || row.created_at || '1');
  const streamToken = base.hasVideo ? createVideoPreviewToken(row.id, 'stream') : '';
  const thumbToken = base.hasThumbnail ? createVideoPreviewToken(row.id, 'thumb') : '';
  return {
    ...base,
    uploadedBy: row.uploaded_by || '',
    adminStreamUrl: base.hasVideo
      ? `/api/admin/videos/${row.id}/stream?previewToken=${encodeURIComponent(streamToken)}&v=${versionTag}`
      : null,
    adminThumbnailUrl: base.hasThumbnail
      ? `/api/admin/videos/${row.id}/thumbnail?previewToken=${encodeURIComponent(thumbToken)}&v=${versionTag}`
      : null,
  };
}

export function getVideoRowById(id: number): ZenzeVideoRow | undefined {
  return db
    .prepare(`SELECT * FROM zenze_videos WHERE id = ?`)
    .get(id) as ZenzeVideoRow | undefined;
}

export function listPublicVideos(category?: string): ZenzeVideoRow[] {
  if (category && category !== 'All' && isValidVideoCategory(category)) {
    return db
      .prepare(
        `SELECT * FROM zenze_videos
         WHERE status = 'published' AND is_enabled = 1 AND stored_video_filename != '' AND category = ?
         ORDER BY sort_order ASC, datetime(created_at) DESC, id DESC`
      )
      .all(category) as unknown as ZenzeVideoRow[];
  }
  return db
    .prepare(
      `SELECT * FROM zenze_videos
       WHERE status = 'published' AND is_enabled = 1 AND stored_video_filename != ''
       ORDER BY sort_order ASC, datetime(created_at) DESC, id DESC`
    )
    .all() as unknown as ZenzeVideoRow[];
}

export function listAdminVideos(filters?: { category?: string; query?: string }): ZenzeVideoRow[] {
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.category && filters.category !== 'All' && isValidVideoCategory(filters.category)) {
    clauses.push('category = ?');
    params.push(filters.category);
  }
  const q = String(filters?.query || '').trim();
  if (q) {
    clauses.push('(title LIKE ? OR description LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  return db
    .prepare(`SELECT * FROM zenze_videos ${whereSql} ORDER BY sort_order ASC, datetime(created_at) DESC, id DESC`)
    .all(...params) as unknown as ZenzeVideoRow[];
}

export function streamVideoWithRange(
  req: Request,
  res: Response,
  filePath: string,
  mimeType: string,
  cacheControl: string
): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    res.status(404).json({ error: 'Video file not found.' });
    return;
  }
  const fileSize = stat.size;
  if (fileSize <= 0) {
    res.status(404).json({ error: 'Video file is empty.' });
    return;
  }

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (!match) {
      res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    let start = match[1] ? parseInt(match[1], 10) : 0;
    let end = match[2] ? parseInt(match[2], 10) : fileSize - 1;
    if (!match[1] && match[2]) {
      const suffix = parseInt(match[2], 10);
      start = Math.max(0, fileSize - suffix);
      end = fileSize - 1;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= fileSize || end < start) {
      res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    end = Math.min(end, fileSize - 1);
    const chunkSize = end - start + 1;

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': mimeType || 'video/mp4',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': cacheControl,
    });
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Length': fileSize,
    'Content-Type': mimeType || 'video/mp4',
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': cacheControl,
  });
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
  });
  res.on('close', () => {
    if (!stream.destroyed) stream.destroy();
  });
  stream.pipe(res);
}
