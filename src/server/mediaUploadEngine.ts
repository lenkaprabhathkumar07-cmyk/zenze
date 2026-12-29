import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { UPLOAD_ROOT } from './db.ts';
import {
  MAX_UPLOAD_FILE_BYTES,
  MAX_UPLOAD_SIZE_ERROR,
  UPLOAD_CHUNK_SIZE_BYTES,
  detectUploadFormat,
  type DetectedMediaType,
  type MultipartUploadPurpose,
  type UploadMediaKind,
} from '../shared/mediaUpload.ts';
import { matchesImageMagicBytesForMime } from './security.ts';
import {
  type AuthenticatedRequest,
  requireAdmin,
  requireAuth,
  requirePermission,
} from './auth.ts';
import { recordSecurityEvent } from './securityEvents.ts';

const UPLOAD_TMP_ROOT = process.env.ZENZE_DATA_DIR
  ? path.resolve(process.env.ZENZE_DATA_DIR, 'upload-tmp')
  : process.env.VERCEL
    ? path.join(os.tmpdir(), 'zenze-data', 'upload-tmp')
    : path.resolve(process.cwd(), 'data', 'upload-tmp');
const MULTIPART_SESSION_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours for slow 1 GB uploads
const MAX_SINGLE_CHUNK_BYTES = UPLOAD_CHUNK_SIZE_BYTES + 1024; // 1 KB guard margin
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function ensureUploadDirs(): void {
  fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
  fs.mkdirSync(UPLOAD_TMP_ROOT, { recursive: true });
}

export interface SavedMediaFileInfo {
  storedFilename: string;
  targetPath: string;
  url: string;
  originalName: string;
  ext: string;
  mimeType: string;
  mediaType: DetectedMediaType;
  fileSize: number;
}

export interface MediaAttachmentRecordInput {
  userId?: number | null;
  uploaderRole?: string;
  category: string;
  entityType?: string;
  entityId?: string | number | null;
  storageProvider?: string;
  storageBucket: string;
  storagePath: string;
  url: string;
  originalName?: string;
  mimeType?: string;
  mediaType?: 'image' | 'video' | 'document' | 'other';
  fileSize?: number;
}

type AttachmentRecorder = (input: MediaAttachmentRecordInput) => void;
let attachmentRecorder: AttachmentRecorder | null = null;

export function registerAttachmentRecorder(recorder: AttachmentRecorder): void {
  attachmentRecorder = recorder;
}

export function recordMediaAttachmentSafe(input: MediaAttachmentRecordInput): void {
  if (!attachmentRecorder) return;
  try {
    attachmentRecorder(input);
  } catch {
    // Non-blocking: never fail or corrupt an upload if metadata logging throws
  }
}

export function bucketForMultipartPurpose(purpose: MultipartUploadPurpose): string {
  switch (purpose) {
    case 'ip_tutorial_video':
    case 'gps_tutorial_video':
    case 'pickup_tutorial_video':
      return 'tutorial-videos';
    case 'advertisement':
    case 'admin_media':
    case 'tailor_media':
    case 'pre_request_admin':
    default:
      return 'product-media';
  }
}

export interface MultipartCompleteContext {
  saved: SavedMediaFileInfo;
  metadata: Record<string, unknown>;
  user: NonNullable<AuthenticatedRequest['user']>;
}

type PurposeFinalizer = (ctx: MultipartCompleteContext) => Promise<Record<string, unknown>> | Record<string, unknown>;

const purposeFinalizers = new Map<MultipartUploadPurpose, PurposeFinalizer>();

export function registerMultipartFinalizer(purpose: MultipartUploadPurpose, finalizer: PurposeFinalizer): void {
  purposeFinalizers.set(purpose, finalizer);
}

interface MultipartSession {
  uploadId: string;
  userId: number;
  userEmail: string;
  purpose: MultipartUploadPurpose;
  mediaKind: UploadMediaKind;
  originalName: string;
  ext: string;
  mimeType: string;
  mediaType: DetectedMediaType;
  fileSize: number;
  chunkSize: number;
  totalChunks: number;
  metadata: Record<string, unknown>;
  sessionDir: string;
  uploadedChunks: Map<number, number>; // index -> bytes
  createdAt: number;
  updatedAt: number;
  finalizing: boolean;
}

const multipartSessions = new Map<string, MultipartSession>();

function persistMultipartSession(session: MultipartSession): void {
  try {
    const metaPath = path.resolve(session.sessionDir, 'session.json');
    if (!metaPath.startsWith(session.sessionDir + path.sep)) return;
    const payload = {
      uploadId: session.uploadId,
      userId: session.userId,
      userEmail: session.userEmail,
      purpose: session.purpose,
      mediaKind: session.mediaKind,
      originalName: session.originalName,
      ext: session.ext,
      mimeType: session.mimeType,
      mediaType: session.mediaType,
      fileSize: session.fileSize,
      chunkSize: session.chunkSize,
      totalChunks: session.totalChunks,
      metadata: session.metadata,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    };
    fs.writeFileSync(metaPath, JSON.stringify(payload), { mode: 0o600 });
  } catch {
    // Non-fatal: in-memory map still tracks active session
  }
}

function getMultipartSession(uploadId: string): MultipartSession | undefined {
  const cached = multipartSessions.get(uploadId);
  if (cached) return cached;
  if (!UUID_RE.test(uploadId)) return undefined;
  const sessionDir = path.resolve(UPLOAD_TMP_ROOT, uploadId);
  if (!sessionDir.startsWith(UPLOAD_TMP_ROOT + path.sep) || !fs.existsSync(sessionDir)) {
    return undefined;
  }
  const metaPath = path.resolve(sessionDir, 'session.json');
  if (!metaPath.startsWith(sessionDir + path.sep) || !fs.existsSync(metaPath)) {
    return undefined;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Partial<MultipartSession>;
    if (
      !raw.uploadId ||
      raw.uploadId !== uploadId ||
      !isValidPurpose(raw.purpose) ||
      !Number.isFinite(Number(raw.fileSize)) ||
      !Number.isFinite(Number(raw.totalChunks))
    ) {
      return undefined;
    }
    if (Date.now() - Number(raw.updatedAt || 0) > MULTIPART_SESSION_TTL_MS) {
      safeRmDir(sessionDir);
      return undefined;
    }
    const uploadedChunks = new Map<number, number>();
    for (const entry of fs.readdirSync(sessionDir)) {
      const m = /^part-(\d+)$/.exec(entry);
      if (!m) continue;
      const idx = Number(m[1]);
      if (!Number.isInteger(idx) || idx < 0 || idx >= Number(raw.totalChunks)) continue;
      try {
        const st = fs.statSync(path.resolve(sessionDir, entry));
        if (st.isFile() && st.size > 0) {
          uploadedChunks.set(idx, st.size);
        }
      } catch {
        // ignore unreadable chunk
      }
    }
    const restored: MultipartSession = {
      uploadId,
      userId: Number(raw.userId),
      userEmail: String(raw.userEmail || ''),
      purpose: raw.purpose,
      mediaKind: raw.mediaKind === 'image' || raw.mediaKind === 'video' ? raw.mediaKind : 'image_or_video',
      originalName: String(raw.originalName || 'media'),
      ext: String(raw.ext || 'bin'),
      mimeType: String(raw.mimeType || 'application/octet-stream'),
      mediaType: raw.mediaType === 'video' ? 'video' : 'image',
      fileSize: Number(raw.fileSize),
      chunkSize: Number(raw.chunkSize) || UPLOAD_CHUNK_SIZE_BYTES,
      totalChunks: Number(raw.totalChunks),
      metadata: raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : {},
      sessionDir,
      uploadedChunks,
      createdAt: Number(raw.createdAt) || Date.now(),
      updatedAt: Number(raw.updatedAt) || Date.now(),
      finalizing: false,
    };
    multipartSessions.set(uploadId, restored);
    return restored;
  } catch {
    return undefined;
  }
}

function safeUnlink(filePath: string): void {
  try {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup failures
  }
}

function safeRmDir(dirPath: string): void {
  try {
    if (
      dirPath &&
      dirPath.startsWith(UPLOAD_TMP_ROOT + path.sep) &&
      fs.existsSync(dirPath)
    ) {
      fs.rmSync(dirPath, { recursive: true, force: true });
    }
  } catch {
    // ignore cleanup failures
  }
}

function sanitizeOriginalFileName(raw: unknown, fallback = 'media'): string {
  let decoded = fallback;
  try {
    decoded = decodeURIComponent(String(raw ?? fallback));
  } catch {
    decoded = String(raw ?? fallback);
  }
  return (
    path
      .basename(decoded)
      .replace(/[\r\n\0]/g, '')
      .slice(0, 140) || fallback
  );
}

function sanitizeFilePrefix(raw: string, fallback = 'media'): string {
  return (
    String(raw || fallback)
      .toLowerCase()
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 20) || fallback
  );
}

function moveFileAtomically(tempPath: string, targetPath: string): void {
  if (!targetPath.startsWith(UPLOAD_ROOT + path.sep)) {
    safeUnlink(tempPath);
    throw new Error('Invalid upload destination path.');
  }
  fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
  try {
    fs.renameSync(tempPath, targetPath);
    try {
      fs.chmodSync(targetPath, 0o640);
    } catch {
      // ignore chmod errors on restricted filesystems
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV') {
      // Cross-device atomic fallback: copy to staging file inside UPLOAD_ROOT, then rename
      const stagingPath = path.resolve(UPLOAD_ROOT, `.tmp-${crypto.randomBytes(8).toString('hex')}`);
      try {
        fs.copyFileSync(tempPath, stagingPath);
        fs.renameSync(stagingPath, targetPath);
        try {
          fs.chmodSync(targetPath, 0o640);
        } catch {
          // ignore
        }
      } finally {
        safeUnlink(stagingPath);
        safeUnlink(tempPath);
      }
    } else {
      safeUnlink(tempPath);
      throw err;
    }
  }
}

export function matchesVideoMagicBytesForExt(buf: Buffer, ext: string): boolean {
  if (ext === 'webm') {
    return (
      buf.length >= 4 &&
      buf[0] === 0x1a &&
      buf[1] === 0x45 &&
      buf[2] === 0xdf &&
      buf[3] === 0xa3
    );
  }
  // MP4 / MOV ISO BMFF container header check
  if (buf.length < 12) return false;
  const boxType = buf.subarray(4, 8).toString('ascii');
  const validIsoBmffBoxes = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot']);
  return validIsoBmffBoxes.has(boxType);
}

export function matchesMediaMagicBytes(header: Buffer, mediaType: DetectedMediaType, mimeType: string, ext: string): boolean {
  if (mediaType === 'image') {
    return matchesImageMagicBytesForMime(header, mimeType);
  }
  return matchesVideoMagicBytesForExt(header, ext);
}

function readHeaderBytes(filePath: string, length = 32): Buffer {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(length);
    const bytesRead = fs.readSync(fd, buf, 0, length, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    fs.closeSync(fd);
  }
}

function prefixForPurpose(purpose: MultipartUploadPurpose, rawFileName: string): string {
  const base = sanitizeFilePrefix(rawFileName, 'media');
  switch (purpose) {
    case 'tailor_media':
      return `td-${base}`;
    case 'advertisement':
      return `ad-${base}`;
    case 'pre_request_admin':
      return `prereq-admin-${base}`;
    case 'ip_tutorial_video':
      return `ip-tutorial-${Date.now()}`;
    case 'gps_tutorial_video':
      return `gps-tutorial-${Date.now()}`;
    case 'pickup_tutorial_video':
      return `pickup-tutorial-${Date.now()}`;
    case 'admin_media':
    default:
      return base;
  }
}

/**
 * Streams a raw HTTP request body directly to a temp file on disk without buffering
 * the entire file in RAM. Strictly enforces maxBytes both via Content-Length and
 * actual streamed byte count. On error/abort/overflow, removes the temp file cleanly.
 */
export function streamRequestToTempFile(
  req: Request,
  options: { maxBytes: number; overflowMessage?: string }
): Promise<{ tempPath: string; size: number; header: Buffer }> {
  const maxBytes = options.maxBytes;
  const overflowMsg = options.overflowMessage || MAX_UPLOAD_SIZE_ERROR;

  const contentLengthHeader = Number(req.headers['content-length']);
  if (Number.isFinite(contentLengthHeader) && contentLengthHeader > maxBytes) {
    return Promise.reject(Object.assign(new Error(overflowMsg), { status: 413 }));
  }

  fs.mkdirSync(UPLOAD_TMP_ROOT, { recursive: true });
  const tempPath = path.resolve(UPLOAD_TMP_ROOT, `stream-${crypto.randomUUID()}.part`);
  if (!tempPath.startsWith(UPLOAD_TMP_ROOT + path.sep)) {
    return Promise.reject(Object.assign(new Error('Invalid temporary upload path.'), { status: 500 }));
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let totalBytes = 0;
    const headerChunks: Buffer[] = [];
    let headerLen = 0;
    const writeStream = fs.createWriteStream(tempPath, { mode: 0o600 });

    const fail = (err: Error & { status?: number }) => {
      if (settled) return;
      settled = true;
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('aborted', onAborted);
      req.removeListener('error', onError);
      try {
        writeStream.destroy();
      } catch {
        // ignore
      }
      safeUnlink(tempPath);
      reject(err);
    };

    const onData = (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        req.pause();
        fail(Object.assign(new Error(overflowMsg), { status: 413 }));
        return;
      }
      if (headerLen < 32) {
        const needed = 32 - headerLen;
        const slice = chunk.subarray(0, needed);
        headerChunks.push(Buffer.from(slice));
        headerLen += slice.length;
      }
      if (!writeStream.write(chunk)) {
        req.pause();
        writeStream.once('drain', () => {
          if (!settled) req.resume();
        });
      }
    };

    const onEnd = () => {
      if (settled) return;
      writeStream.end(() => {
        if (settled) return;
        settled = true;
        resolve({
          tempPath,
          size: totalBytes,
          header: Buffer.concat(headerChunks),
        });
      });
    };

    const onAborted = () => {
      fail(Object.assign(new Error('Upload was cancelled or interrupted before completion.'), { status: 499 }));
    };

    const onError = (err: Error) => {
      fail(Object.assign(new Error(err?.message || 'Upload stream error.'), { status: 400 }));
    };

    writeStream.on('error', (err) => {
      fail(Object.assign(new Error(`Storage write error: ${err.message}`), { status: 500 }));
    });

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('aborted', onAborted);
    req.on('error', onError);
  });
}

/**
 * Handles a direct streaming binary upload (image or video up to 1 GB).
 * Validates format, actual byte count, and file magic bytes before atomically
 * moving the file into UPLOAD_ROOT.
 */
export async function handleDirectBinaryUpload(
  req: AuthenticatedRequest,
  res: Response,
  options: {
    allowedKind: UploadMediaKind;
    prefix?: string;
    defaultFileName?: string;
    maxBytes?: number;
  }
): Promise<SavedMediaFileInfo | null> {
  const maxBytes = options.maxBytes ?? MAX_UPLOAD_FILE_BYTES;
  const rawFileName = sanitizeOriginalFileName(
    req.headers['x-file-name'],
    options.defaultFileName || 'upload.bin'
  );
  const rawContentType = String(req.headers['content-type'] || '');

  const format = detectUploadFormat(rawFileName, rawContentType, options.allowedKind);
  if (!format.ok) {
    res.status(400).json({ error: format.error });
    return null;
  }

  let tempPath = '';
  try {
    const streamed = await streamRequestToTempFile(req, {
      maxBytes,
      overflowMessage: MAX_UPLOAD_SIZE_ERROR,
    });
    tempPath = streamed.tempPath;

    if (streamed.size <= 0) {
      safeUnlink(tempPath);
      res.status(400).json({ error: 'Uploaded file is empty.' });
      return null;
    }

    if (!matchesMediaMagicBytes(streamed.header, format.mediaType, format.mimeType, format.ext)) {
      safeUnlink(tempPath);
      recordSecurityEvent({
        eventType: 'invalid_upload_blocked',
        severity: 'warn',
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        ip: req.ip || req.socket.remoteAddress,
        userAgent: String(req.headers['user-agent'] || ''),
        path: req.path,
        detail: `Blocked ${format.mediaType} upload with mismatched file signature (${format.mimeType}).`,
      });
      res.status(400).json({
        error:
          format.mediaType === 'video'
            ? 'Uploaded video file does not have a valid MP4, WebM, or MOV header.'
            : 'Uploaded file content does not match a valid image format (JPG, PNG, WebP, GIF, AVIF, BMP, or TIFF).',
      });
      return null;
    }

    const prefix = options.prefix || sanitizeFilePrefix(rawFileName, 'media');
    const storedFilename = `${prefix}-${crypto.randomBytes(6).toString('hex')}.${format.ext}`;
    const targetPath = path.resolve(UPLOAD_ROOT, storedFilename);
    moveFileAtomically(tempPath, targetPath);
    tempPath = '';

    return {
      storedFilename,
      targetPath,
      url: `/uploads/${storedFilename}`,
      originalName: rawFileName,
      ext: format.ext,
      mimeType: format.mimeType,
      mediaType: format.mediaType,
      fileSize: streamed.size,
    };
  } catch (err) {
    if (tempPath) safeUnlink(tempPath);
    const status = typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
    const message = err instanceof Error ? err.message : 'Upload failed.';
    if (!res.headersSent) {
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
    return null;
  }
}

/**
 * Handles legacy JSON base64 upload requests while honoring the 500 MB limit,
 * strict MIME + magic-byte validation, and atomic temp-file writes.
 */
export function handleLegacyBase64ImageUpload(
  req: AuthenticatedRequest,
  res: Response,
  options: {
    prefix?: string;
    defaultFileName?: string;
    allowedKind?: UploadMediaKind;
  } = {}
): SavedMediaFileInfo | null {
  const { dataUrl, fileName } = (req.body || {}) as { dataUrl?: string; fileName?: string };
  if (!dataUrl || typeof dataUrl !== 'string') {
    res.status(400).json({ error: 'File data is required.' });
    return null;
  }

  const allowedKind = options.allowedKind || 'image';
  const match =
    allowedKind === 'image'
      ? /^data:(image\/(?:jpeg|jpg|png|webp|gif|avif|bmp|x-ms-bmp|tiff));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
      : /^data:((?:image\/(?:jpeg|jpg|png|webp|gif|avif|bmp|x-ms-bmp|tiff))|(?:video\/(?:mp4|webm|quicktime)));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    res.status(400).json({
      error:
        allowedKind === 'image'
          ? 'Only JPG, PNG, WebP, GIF, AVIF, BMP, and TIFF images are permitted.'
          : 'Only JPG, PNG, WebP, GIF, AVIF, BMP, TIFF images or MP4, MOV, WebM videos are permitted.',
    });
    return null;
  }

  const mime = match[1].toLowerCase();
  const base64Payload = match[2];
  // Quick pre-decode size estimate to reject >1 GB before allocating buffer
  const estimatedBytes = Math.floor((base64Payload.length * 3) / 4);
  if (estimatedBytes > MAX_UPLOAD_FILE_BYTES + 1024) {
    res.status(413).json({ error: MAX_UPLOAD_SIZE_ERROR });
    return null;
  }

  const buffer = Buffer.from(base64Payload, 'base64');
  if (buffer.length === 0) {
    res.status(400).json({ error: 'Uploaded file is empty.' });
    return null;
  }
  if (buffer.length > MAX_UPLOAD_FILE_BYTES) {
    res.status(413).json({ error: MAX_UPLOAD_SIZE_ERROR });
    return null;
  }

  const originalName = sanitizeOriginalFileName(fileName, options.defaultFileName || 'upload');
  const format = detectUploadFormat(originalName, mime, allowedKind);
  if (!format.ok) {
    res.status(400).json({ error: format.error });
    return null;
  }

  if (!matchesMediaMagicBytes(buffer.subarray(0, 32), format.mediaType, format.mimeType, format.ext)) {
    recordSecurityEvent({
      eventType: 'invalid_upload_blocked',
      severity: 'warn',
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      ip: req.ip || req.socket.remoteAddress,
      userAgent: String(req.headers['user-agent'] || ''),
      path: req.path,
      detail: `Blocked base64 ${format.mediaType} upload with mismatched signature (${format.mimeType}).`,
    });
    res.status(400).json({
      error:
        format.mediaType === 'video'
          ? 'Uploaded video file does not have a valid MP4, WebM, or MOV header.'
          : 'Uploaded file content does not match a valid JPEG, PNG, WebP, or GIF image.',
    });
    return null;
  }

  const prefix = options.prefix || sanitizeFilePrefix(originalName, 'media');
  const storedFilename = `${prefix}-${crypto.randomBytes(6).toString('hex')}.${format.ext}`;
  const targetPath = path.resolve(UPLOAD_ROOT, storedFilename);
  const tempPath = path.resolve(UPLOAD_TMP_ROOT, `b64-${crypto.randomUUID()}.part`);

  fs.mkdirSync(UPLOAD_TMP_ROOT, { recursive: true });
  fs.writeFileSync(tempPath, buffer, { mode: 0o600 });
  moveFileAtomically(tempPath, targetPath);

  return {
    storedFilename,
    targetPath,
    url: `/uploads/${storedFilename}`,
    originalName,
    ext: format.ext,
    mimeType: format.mimeType,
    mediaType: format.mediaType,
    fileSize: buffer.length,
  };
}

type ExpressGuard = (req: AuthenticatedRequest, res: Response, next: () => void) => void;

function getMiddlewareForPurpose(
  purpose: MultipartUploadPurpose,
  tailorGuard?: ExpressGuard
): ExpressGuard {
  switch (purpose) {
    case 'admin_media':
      return requirePermission(['products.create', 'products.edit']);
    case 'tailor_media':
      return tailorGuard || requirePermission(['tailor.manage_own_designs', 'products.create', 'products.edit', 'stitching.view', 'stitching.update_progress']);
    case 'advertisement':
    case 'pre_request_admin':
    case 'ip_tutorial_video':
    case 'gps_tutorial_video':
    case 'pickup_tutorial_video':
    default:
      return requireAdmin;
  }
}

function getAllowedKindForPurpose(purpose: MultipartUploadPurpose): UploadMediaKind {
  switch (purpose) {
    case 'ip_tutorial_video':
    case 'gps_tutorial_video':
    case 'pickup_tutorial_video':
      return 'video';
    case 'admin_media':
    case 'tailor_media':
    case 'advertisement':
    case 'pre_request_admin':
    default:
      return 'image_or_video';
  }
}

function isValidPurpose(raw: unknown): raw is MultipartUploadPurpose {
  return (
    raw === 'admin_media' ||
    raw === 'tailor_media' ||
    raw === 'advertisement' ||
    raw === 'pre_request_admin' ||
    raw === 'ip_tutorial_video' ||
    raw === 'gps_tutorial_video' ||
    raw === 'pickup_tutorial_video'
  );
}

function cleanupExpiredMultipartSessions(): void {
  const now = Date.now();
  for (const [id, session] of multipartSessions.entries()) {
    if (!session.finalizing && now - session.updatedAt > MULTIPART_SESSION_TTL_MS) {
      safeRmDir(session.sessionDir);
      multipartSessions.delete(id);
    }
  }
  // Sweep orphaned temp files older than TTL
  try {
    if (!fs.existsSync(UPLOAD_TMP_ROOT)) return;
    for (const entry of fs.readdirSync(UPLOAD_TMP_ROOT)) {
      const fullPath = path.resolve(UPLOAD_TMP_ROOT, entry);
      if (!fullPath.startsWith(UPLOAD_TMP_ROOT + path.sep)) continue;
      if (multipartSessions.has(entry)) continue;
      try {
        const st = fs.statSync(fullPath);
        if (now - st.mtimeMs > MULTIPART_SESSION_TTL_MS) {
          fs.rmSync(fullPath, { recursive: true, force: true });
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

async function assembleChunksToTempFile(session: MultipartSession): Promise<{ tempPath: string; totalSize: number }> {
  const mergedPath = path.resolve(UPLOAD_TMP_ROOT, `merged-${session.uploadId}.part`);
  if (!mergedPath.startsWith(UPLOAD_TMP_ROOT + path.sep)) {
    throw new Error('Invalid merge path.');
  }

  const writeStream = fs.createWriteStream(mergedPath, { mode: 0o600 });
  let totalWritten = 0;

  try {
    for (let i = 0; i < session.totalChunks; i++) {
      const chunkPath = path.resolve(session.sessionDir, `part-${i}`);
      if (!chunkPath.startsWith(session.sessionDir + path.sep) || !fs.existsSync(chunkPath)) {
        throw Object.assign(new Error(`Missing upload chunk ${i + 1} of ${session.totalChunks}.`), { status: 400 });
      }
      await new Promise<void>((resolve, reject) => {
        const readStream = fs.createReadStream(chunkPath);
        readStream.on('data', (buf) => {
          const chunkBuf = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
          totalWritten += chunkBuf.length;
          if (totalWritten > MAX_UPLOAD_FILE_BYTES) {
            readStream.destroy(Object.assign(new Error(MAX_UPLOAD_SIZE_ERROR), { status: 413 }));
          }
        });
        readStream.on('error', reject);
        readStream.on('end', () => resolve());
        readStream.pipe(writeStream, { end: false });
      });
    }

    await new Promise<void>((resolve, reject) => {
      writeStream.end((err?: Error | null) => {
        if (err) reject(err);
        else resolve();
      });
    });

    if (totalWritten <= 0) {
      safeUnlink(mergedPath);
      throw Object.assign(new Error('Uploaded file is empty.'), { status: 400 });
    }
    if (totalWritten > MAX_UPLOAD_FILE_BYTES) {
      safeUnlink(mergedPath);
      throw Object.assign(new Error(MAX_UPLOAD_SIZE_ERROR), { status: 413 });
    }

    return { tempPath: mergedPath, totalSize: totalWritten };
  } catch (err) {
    try {
      writeStream.destroy();
    } catch {
      // ignore
    }
    safeUnlink(mergedPath);
    throw err;
  }
}

export function registerMultipartUploadRoutes(
  app: Express,
  options?: { tailorGuard?: ExpressGuard }
): void {
  ensureUploadDirs();
  // Periodic orphan cleanup (unref so it never blocks shutdown)
  const cleanupTimer = setInterval(cleanupExpiredMultipartSessions, 15 * 60 * 1000);
  cleanupTimer.unref?.();

  // Initialize a resumable multipart upload session
  app.post('/api/uploads/multipart/init', requireAuth, (req: AuthenticatedRequest, res: Response, next) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const purpose = body.purpose;
    if (!isValidPurpose(purpose)) {
      res.status(400).json({ error: 'Invalid upload purpose.' });
      return;
    }

    // Enforce purpose-specific authorization
    const authGuard = getMiddlewareForPurpose(purpose, options?.tailorGuard);
    authGuard(req, res, () => {
      try {
        cleanupExpiredMultipartSessions();

        const rawFileSize = Number(body.fileSize);
        if (!Number.isFinite(rawFileSize) || rawFileSize <= 0) {
          res.status(400).json({ error: 'Please select a non-empty file to upload.' });
          return;
        }
        if (rawFileSize > MAX_UPLOAD_FILE_BYTES) {
          res.status(413).json({ error: MAX_UPLOAD_SIZE_ERROR });
          return;
        }

        const originalName = sanitizeOriginalFileName(body.fileName, 'media');
        const contentType = String(body.contentType || '');
        const allowedKind = getAllowedKindForPurpose(purpose);
        const format = detectUploadFormat(originalName, contentType, allowedKind);
        if (!format.ok) {
          res.status(400).json({ error: format.error });
          return;
        }

        const uploadId = crypto.randomUUID();
        const sessionDir = path.resolve(UPLOAD_TMP_ROOT, uploadId);
        if (!sessionDir.startsWith(UPLOAD_TMP_ROOT + path.sep)) {
          res.status(500).json({ error: 'Unable to initialize upload session.' });
          return;
        }
        fs.mkdirSync(sessionDir, { recursive: true, mode: 0o700 });

        const chunkSize = UPLOAD_CHUNK_SIZE_BYTES;
        const totalChunks = Math.max(1, Math.ceil(rawFileSize / chunkSize));
        const metadata =
          body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
            ? (body.metadata as Record<string, unknown>)
            : {};

        const session: MultipartSession = {
          uploadId,
          userId: req.user!.id,
          userEmail: req.user!.email,
          purpose,
          mediaKind: allowedKind,
          originalName,
          ext: format.ext,
          mimeType: format.mimeType,
          mediaType: format.mediaType,
          fileSize: rawFileSize,
          chunkSize,
          totalChunks,
          metadata,
          sessionDir,
          uploadedChunks: new Map(),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          finalizing: false,
        };
        multipartSessions.set(uploadId, session);
        persistMultipartSession(session);

        res.status(201).json({
          uploadId,
          chunkSize,
          totalChunks,
          maxBytes: MAX_UPLOAD_FILE_BYTES,
          uploadedChunks: [],
        });
      } catch (err) {
        next(err);
      }
    });
  });

  // Check uploaded chunks (supports resuming interrupted uploads)
  app.get('/api/uploads/multipart/:uploadId/status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uploadId = String(req.params.uploadId || '');
    if (!UUID_RE.test(uploadId)) {
      res.status(400).json({ error: 'Invalid upload session ID.' });
      return;
    }
    const session = getMultipartSession(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session expired or not found.' });
      return;
    }
    if (session.userId !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'You do not have permission to access this upload session.' });
      return;
    }
    res.json({
      uploadId: session.uploadId,
      chunkSize: session.chunkSize,
      totalChunks: session.totalChunks,
      uploadedChunks: Array.from(session.uploadedChunks.keys()).sort((a, b) => a - b),
      uploadedBytes: Array.from(session.uploadedChunks.values()).reduce((sum, n) => sum + n, 0),
      fileSize: session.fileSize,
    });
  });

  // Upload a single raw binary chunk (<= 8 MB)
  app.put('/api/uploads/multipart/:uploadId/chunk', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uploadId = String(req.params.uploadId || '');
    if (!UUID_RE.test(uploadId)) {
      res.status(400).json({ error: 'Invalid upload session ID.' });
      return;
    }
    const session = getMultipartSession(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session expired or not found.' });
      return;
    }
    if (session.userId !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'You do not have permission to upload to this session.' });
      return;
    }
    if (session.finalizing) {
      res.status(409).json({ error: 'Upload is already being finalized.' });
      return;
    }

    const index = Number(req.query.index);
    if (!Number.isInteger(index) || index < 0 || index >= session.totalChunks) {
      res.status(400).json({ error: 'Invalid chunk index.' });
      return;
    }

    let tempPath = '';
    try {
      const streamed = await streamRequestToTempFile(req, {
        maxBytes: MAX_SINGLE_CHUNK_BYTES,
        overflowMessage: MAX_UPLOAD_SIZE_ERROR,
      });
      tempPath = streamed.tempPath;

      if (streamed.size <= 0) {
        safeUnlink(tempPath);
        res.status(400).json({ error: 'Uploaded chunk is empty.' });
        return;
      }

      // Compute projected total size across all chunks
      let existingTotal = 0;
      for (const [k, v] of session.uploadedChunks.entries()) {
        if (k !== index) existingTotal += v;
      }
      if (existingTotal + streamed.size > MAX_UPLOAD_FILE_BYTES) {
        safeUnlink(tempPath);
        res.status(413).json({ error: MAX_UPLOAD_SIZE_ERROR });
        return;
      }

      // Validate file magic bytes early on chunk 0 so invalid files fail immediately!
      if (index === 0) {
        const header = streamed.header;
        if (!matchesMediaMagicBytes(header, session.mediaType, session.mimeType, session.ext)) {
          safeUnlink(tempPath);
          safeRmDir(session.sessionDir);
          multipartSessions.delete(uploadId);
          recordSecurityEvent({
            eventType: 'invalid_upload_blocked',
            severity: 'warn',
            actorUserId: req.user?.id,
            actorEmail: req.user?.email,
            ip: req.ip || req.socket.remoteAddress,
            userAgent: String(req.headers['user-agent'] || ''),
            path: req.path,
            detail: `Blocked multipart ${session.mediaType} upload with mismatched file signature (${session.mimeType}).`,
          });
          res.status(400).json({
            error:
              session.mediaType === 'video'
                ? 'Uploaded video file does not have a valid MP4, WebM, or MOV header.'
                : 'Uploaded file content does not match a valid image format (JPG, PNG, WebP, GIF, AVIF, BMP, or TIFF).',
          });
          return;
        }
      }

      const chunkPath = path.resolve(session.sessionDir, `part-${index}`);
      if (!chunkPath.startsWith(session.sessionDir + path.sep)) {
        safeUnlink(tempPath);
        res.status(400).json({ error: 'Invalid chunk storage path.' });
        return;
      }

      fs.renameSync(tempPath, chunkPath);
      tempPath = '';
      session.uploadedChunks.set(index, streamed.size);
      session.updatedAt = Date.now();
      persistMultipartSession(session);

      res.json({
        uploadId: session.uploadId,
        index,
        receivedBytes: streamed.size,
        uploadedCount: session.uploadedChunks.size,
        totalChunks: session.totalChunks,
      });
    } catch (err) {
      if (tempPath) safeUnlink(tempPath);
      const status = typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
      const message = err instanceof Error ? err.message : 'Chunk upload failed.';
      if (!res.headersSent) {
        res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
      }
    }
  });

  // Finalize & atomically commit assembled upload
  app.post('/api/uploads/multipart/:uploadId/complete', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uploadId = String(req.params.uploadId || '');
    if (!UUID_RE.test(uploadId)) {
      res.status(400).json({ error: 'Invalid upload session ID.' });
      return;
    }
    const session = getMultipartSession(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session expired or not found.' });
      return;
    }
    if (session.userId !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'You do not have permission to complete this upload.' });
      return;
    }
    if (session.finalizing) {
      res.status(409).json({ error: 'Upload is already being finalized.' });
      return;
    }
    if (session.uploadedChunks.size !== session.totalChunks) {
      res.status(400).json({
        error: `Upload is incomplete (${session.uploadedChunks.size}/${session.totalChunks} parts uploaded).`,
      });
      return;
    }

    session.finalizing = true;
    let mergedPath = '';
    let finalTargetPath = '';
    try {
      const assembled = await assembleChunksToTempFile(session);
      mergedPath = assembled.tempPath;

      const header = readHeaderBytes(mergedPath, 32);
      if (!matchesMediaMagicBytes(header, session.mediaType, session.mimeType, session.ext)) {
        safeUnlink(mergedPath);
        res.status(400).json({
          error:
            session.mediaType === 'video'
              ? 'Uploaded video file does not have a valid MP4, WebM, or MOV header.'
              : 'Uploaded file content does not match a valid JPEG, PNG, WebP, or GIF image.',
        });
        return;
      }

      const prefix = prefixForPurpose(session.purpose, session.originalName);
      const storedFilename = `${prefix}-${crypto.randomBytes(6).toString('hex')}.${session.ext}`;
      const targetPath = path.resolve(UPLOAD_ROOT, storedFilename);
      moveFileAtomically(mergedPath, targetPath);
      mergedPath = '';
      finalTargetPath = targetPath;

      const saved: SavedMediaFileInfo = {
        storedFilename,
        targetPath,
        url: `/uploads/${storedFilename}`,
        originalName: session.originalName,
        ext: session.ext,
        mimeType: session.mimeType,
        mediaType: session.mediaType,
        fileSize: assembled.totalSize,
      };

      const finalizer = purposeFinalizers.get(session.purpose);
      if (finalizer) {
        const resultPayload = await finalizer({
          saved,
          metadata: session.metadata,
          user: req.user!,
        });
        const rawEntityId = session.metadata?.productId ?? session.metadata?.entityId ?? null;
        recordMediaAttachmentSafe({
          userId: req.user!.id,
          uploaderRole: req.user!.role,
          category: session.purpose === 'admin_media' ? 'product_media' : session.purpose,
          entityType: session.purpose === 'admin_media' ? 'product' : undefined,
          entityId: rawEntityId != null ? String(rawEntityId) : null,
          storageBucket: bucketForMultipartPurpose(session.purpose),
          storagePath: saved.storedFilename,
          url: saved.url,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          mediaType: saved.mediaType,
          fileSize: saved.fileSize,
        });
        // Cleanup session temp chunks ONLY after successful finalizer commit
        safeRmDir(session.sessionDir);
        multipartSessions.delete(uploadId);
        res.status(201).json(resultPayload);
        return;
      }

      const rawEntityId = session.metadata?.productId ?? session.metadata?.entityId ?? null;
      recordMediaAttachmentSafe({
        userId: req.user!.id,
        uploaderRole: req.user!.role,
        category: session.purpose === 'admin_media' ? 'product_media' : session.purpose,
        entityType: session.purpose === 'admin_media' ? 'product' : undefined,
        entityId: rawEntityId != null ? String(rawEntityId) : null,
        storageBucket: bucketForMultipartPurpose(session.purpose),
        storagePath: saved.storedFilename,
        url: saved.url,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        mediaType: saved.mediaType,
        fileSize: saved.fileSize,
      });

      safeRmDir(session.sessionDir);
      multipartSessions.delete(uploadId);
      res.status(201).json({
        url: saved.url,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        mediaType: saved.mediaType,
        fileSize: saved.fileSize,
      });
    } catch (err) {
      if (mergedPath) safeUnlink(mergedPath);
      // Remove newly committed file if finalizer threw so we never leak orphan files or corrupt existing ones
      if (finalTargetPath) safeUnlink(finalTargetPath);
      session.finalizing = false;
      const status = typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
      const message = err instanceof Error ? err.message : 'Unable to finalize upload.';
      if (!res.headersSent) {
        res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
      }
    }
  });

  // Cancel and clean up an in-progress multipart upload
  app.delete('/api/uploads/multipart/:uploadId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uploadId = String(req.params.uploadId || '');
    if (!UUID_RE.test(uploadId)) {
      res.status(400).json({ error: 'Invalid upload session ID.' });
      return;
    }
    const session = getMultipartSession(uploadId);
    if (!session) {
      res.json({ cancelled: true });
      return;
    }
    if (session.userId !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'You do not have permission to cancel this upload.' });
      return;
    }
    if (session.finalizing) {
      res.status(409).json({ error: 'Upload is finalizing and cannot be cancelled.' });
      return;
    }
    safeRmDir(session.sessionDir);
    multipartSessions.delete(uploadId);
    res.json({ cancelled: true });
  });
}
