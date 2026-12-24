import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { type Express, type Request, type Response } from 'express';
import {
  requireAdmin,
  requireAdminStream,
  type AuthenticatedRequest,
} from './auth.ts';
import { db, UPLOAD_ROOT } from './db.ts';
import { logBusinessAudit } from './business.ts';
import { MAX_UPLOAD_FILE_BYTES, MAX_UPLOAD_SIZE_ERROR } from '../shared/mediaUpload.ts';
import {
  handleDirectBinaryUpload,
  recordMediaAttachmentSafe,
  registerMultipartFinalizer,
  type SavedMediaFileInfo,
} from './mediaUploadEngine.ts';

const IP_TUTORIAL_VIDEO_SETTING_KEY = 'ip_tutorial_video';
const MAX_IP_TUTORIAL_VIDEO_BYTES = MAX_UPLOAD_FILE_BYTES; // 500 MB

const DEFAULT_IP_TUTORIAL_VIDEO_TITLE = 'How to Copy & Paste Your IP Address';

interface IpTutorialVideoConfig {
  title: string;
  storedFilename: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  isPublished: boolean;
  updatedAt: string;
  updatedBy: string;
}

function sanitizeVideoTitle(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\t\0]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || DEFAULT_IP_TUTORIAL_VIDEO_TITLE;
}

function resolveSafeUploadFile(storedFilename: string): string | null {
  const base = path.basename(String(storedFilename || '').trim());
  if (!base || base === '.' || base === '..') return null;
  const resolved = path.resolve(UPLOAD_ROOT, base);
  if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) return null;
  try {
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      return resolved;
    }
  } catch {
    return null;
  }
  return null;
}

function getIpTutorialVideoConfig(): {
  config: IpTutorialVideoConfig;
  filePath: string;
} | null {
  const row = db
    .prepare(`SELECT value_json FROM admin_settings WHERE key = ?`)
    .get(IP_TUTORIAL_VIDEO_SETTING_KEY) as { value_json?: string } | undefined;
  if (!row?.value_json) return null;
  try {
    const parsed = JSON.parse(row.value_json) as Partial<IpTutorialVideoConfig>;
    if (!parsed.storedFilename || !parsed.mimeType) return null;
    const filePath = resolveSafeUploadFile(parsed.storedFilename);
    if (!filePath) return null;
    return {
      config: {
        title: sanitizeVideoTitle(parsed.title),
        storedFilename: path.basename(parsed.storedFilename),
        originalName: String(parsed.originalName || parsed.storedFilename),
        mimeType: String(parsed.mimeType),
        fileSize: Number(parsed.fileSize) || fs.statSync(filePath).size,
        isPublished: parsed.isPublished === true,
        updatedAt: String(parsed.updatedAt || new Date().toISOString()),
        updatedBy: String(parsed.updatedBy || ''),
      },
      filePath,
    };
  } catch {
    return null;
  }
}

function detectValidatedVideoUpload(
  buffer: Buffer,
  rawFileName: string,
  rawContentType: string
):
  | { ext: 'mp4' | 'webm' | 'mov'; mimeType: string; originalName: string }
  | { error: string } {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { error: 'Please select a non-empty video file to upload.' };
  }
  if (buffer.length > MAX_IP_TUTORIAL_VIDEO_BYTES) {
    return { error: MAX_UPLOAD_SIZE_ERROR };
  }

  let decodedName = 'ip-tutorial.mp4';
  try {
    decodedName = decodeURIComponent(String(rawFileName || 'ip-tutorial.mp4'));
  } catch {
    decodedName = String(rawFileName || 'ip-tutorial.mp4');
  }
  const cleanOriginalName =
    path
      .basename(decodedName)
      .replace(/[\r\n\0]/g, '')
      .slice(0, 140) || 'ip-tutorial.mp4';
  const extLower = path.extname(cleanOriginalName).toLowerCase().replace('.', '');
  const contentMime = String(rawContentType || '').split(';')[0].trim().toLowerCase();

  const allowedExts = ['mp4', 'webm', 'mov'] as const;
  let resolvedExt: 'mp4' | 'webm' | 'mov' | null = allowedExts.includes(
    extLower as 'mp4' | 'webm' | 'mov'
  )
    ? (extLower as 'mp4' | 'webm' | 'mov')
    : null;
  if (!resolvedExt) {
    if (contentMime === 'video/mp4') resolvedExt = 'mp4';
    else if (contentMime === 'video/webm') resolvedExt = 'webm';
    else if (contentMime === 'video/quicktime') resolvedExt = 'mov';
  }
  if (!resolvedExt) {
    return { error: 'Only MP4, WebM, or MOV video files are supported.' };
  }

  const allowedMimes = new Set([
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'application/octet-stream',
    '',
  ]);
  if (!allowedMimes.has(contentMime)) {
    return { error: 'Invalid video content type. Upload an MP4, WebM, or MOV file.' };
  }

  if (resolvedExt === 'webm') {
    const isWebmMagic =
      buffer.length >= 4 &&
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3;
    if (!isWebmMagic) {
      return { error: 'Uploaded WebM file header is invalid or corrupted.' };
    }
    return { ext: 'webm', mimeType: 'video/webm', originalName: cleanOriginalName };
  }

  const boxType = buffer.length >= 12 ? buffer.subarray(4, 8).toString('ascii') : '';
  const validIsoBmffBoxes = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot']);
  if (!validIsoBmffBoxes.has(boxType)) {
    return { error: 'Uploaded video file does not have a valid MP4/MOV header.' };
  }
  return {
    ext: resolvedExt,
    mimeType: resolvedExt === 'mov' ? 'video/quicktime' : 'video/mp4',
    originalName: cleanOriginalName,
  };
}

function buildPublicPayload(
  resolved: { config: IpTutorialVideoConfig; filePath: string } | null
) {
  if (!resolved || !resolved.config.isPublished) {
    return {
      available: false,
      title: '',
      originalName: '',
      mimeType: '',
      fileSize: 0,
      updatedAt: null as string | null,
      videoUrl: null as string | null,
    };
  }
  return {
    available: true,
    title: resolved.config.title,
    originalName: resolved.config.originalName,
    mimeType: resolved.config.mimeType,
    fileSize: resolved.config.fileSize,
    updatedAt: resolved.config.updatedAt,
    videoUrl: `/api/checkout/ip-tutorial-video?v=${encodeURIComponent(resolved.config.updatedAt)}`,
  };
}

function buildAdminPayload(
  resolved: { config: IpTutorialVideoConfig; filePath: string } | null
) {
  if (!resolved) {
    return {
      available: false,
      isPublished: false,
      title: '',
      originalName: '',
      mimeType: '',
      fileSize: 0,
      updatedAt: null as string | null,
      updatedBy: '',
      previewUrl: null as string | null,
      videoUrl: null as string | null,
    };
  }
  const versionParam = encodeURIComponent(resolved.config.updatedAt);
  return {
    available: true,
    isPublished: resolved.config.isPublished,
    title: resolved.config.title,
    originalName: resolved.config.originalName,
    mimeType: resolved.config.mimeType,
    fileSize: resolved.config.fileSize,
    updatedAt: resolved.config.updatedAt,
    updatedBy: resolved.config.updatedBy,
    previewUrl: `/api/admin/ip-tutorial-video/stream?v=${versionParam}`,
    videoUrl: resolved.config.isPublished
      ? `/api/checkout/ip-tutorial-video?v=${versionParam}`
      : null,
  };
}

function streamVideoFile(req: Request, res: Response, filePath: string, mimeType: string) {
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;
  const baseHeaders = {
    'Accept-Ranges': 'bytes',
    'Content-Type': mimeType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const rawStart = parseInt(parts[0] || '0', 10);
    const start = Number.isFinite(rawStart) && rawStart >= 0 ? rawStart : 0;
    const rawEnd = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const end = Number.isFinite(rawEnd) ? Math.min(fileSize - 1, rawEnd) : fileSize - 1;
    if (start >= fileSize || end < start) {
      res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': chunkSize,
    });
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    stream.pipe(res);
    return;
  }

  res.writeHead(200, {
    ...baseHeaders,
    'Content-Length': fileSize,
  });
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
  });
  stream.pipe(res);
}

function parsePublishFlag(req: Request): boolean {
  const headerVal = String(req.headers['x-publish-state'] ?? '').trim().toLowerCase();
  if (headerVal === 'true' || headerVal === '1') return true;
  if (headerVal === 'false' || headerVal === '0') return false;
  const queryVal = String(req.query.publish ?? '').trim().toLowerCase();
  if (queryVal === 'true' || queryVal === '1') return true;
  return false;
}

export function registerIpTutorialVideoRoutes(app: Express): void {
  // Public status (only reveals metadata when explicitly published)
  app.get('/api/checkout/ip-tutorial-video/status', (_req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const resolved = getIpTutorialVideoConfig();
    res.json(buildPublicPayload(resolved));
  });

  // Public video stream (strictly blocked when unpublished/disabled)
  app.get('/api/checkout/ip-tutorial-video', (req: Request, res: Response) => {
    const resolved = getIpTutorialVideoConfig();
    if (!resolved || !resolved.config.isPublished) {
      res.status(404).json({ error: 'IP Address tutorial video will be available soon.' });
      return;
    }
    streamVideoFile(req, res, resolved.filePath, resolved.config.mimeType);
  });

  // Admin: inspect current video (including draft)
  app.get(
    '/api/admin/ip-tutorial-video',
    requireAdmin,
    (_req: AuthenticatedRequest, res: Response) => {
      res.set('Cache-Control', 'no-store');
      const resolved = getIpTutorialVideoConfig();
      res.json({ video: buildAdminPayload(resolved) });
    }
  );

  // Admin: preview stream (works for both draft and published videos)
  app.get(
    '/api/admin/ip-tutorial-video/stream',
    requireAdminStream,
    (req: AuthenticatedRequest, res: Response) => {
      const resolved = getIpTutorialVideoConfig();
      if (!resolved) {
        res.status(404).json({ error: 'No IP Address tutorial video uploaded yet.' });
        return;
      }
      streamVideoFile(req, res, resolved.filePath, resolved.config.mimeType);
    }
  );

  const commitIpTutorialVideo = (
    saved: SavedMediaFileInfo,
    options: { publishNow: boolean; rawTitle?: unknown; actorEmail: string }
  ) => {
    let decodedTitle = '';
    if (options.rawTitle !== undefined && options.rawTitle !== null) {
      try {
        decodedTitle = decodeURIComponent(String(options.rawTitle));
      } catch {
        decodedTitle = String(options.rawTitle);
      }
    }
    const previous = getIpTutorialVideoConfig();
    const resolvedTitle = decodedTitle.trim()
      ? sanitizeVideoTitle(decodedTitle)
      : previous?.config.title || DEFAULT_IP_TUTORIAL_VIDEO_TITLE;

    const newConfig: IpTutorialVideoConfig = {
      title: resolvedTitle,
      storedFilename: saved.storedFilename,
      originalName: saved.originalName,
      mimeType: saved.mimeType,
      fileSize: saved.fileSize,
      isPublished: options.publishNow,
      updatedAt: new Date().toISOString(),
      updatedBy: options.actorEmail,
    };

    try {
      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`
      ).run(IP_TUTORIAL_VIDEO_SETTING_KEY, JSON.stringify(newConfig));
    } catch (err) {
      try {
        if (fs.existsSync(saved.targetPath)) fs.unlinkSync(saved.targetPath);
      } catch {
        // ignore cleanup failure
      }
      throw err;
    }

    // Delete replaced video file only AFTER DB commit succeeds
    if (previous && previous.config.storedFilename !== saved.storedFilename) {
      const oldPath = resolveSafeUploadFile(previous.config.storedFilename);
      if (oldPath) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup failure on replaced file
        }
      }
    }

    logBusinessAudit({
      entityType: 'ip_tutorial_video',
      entityId: IP_TUTORIAL_VIDEO_SETTING_KEY,
      action: previous ? 'replace' : 'upload',
      summary: `${previous ? 'Replaced' : 'Uploaded'} IP Address Tutorial Video (${newConfig.originalName}, ${(newConfig.fileSize / (1024 * 1024)).toFixed(2)} MB, ${options.publishNow ? 'Published' : 'Draft'})`,
      after: {
        originalName: newConfig.originalName,
        mimeType: newConfig.mimeType,
        fileSize: newConfig.fileSize,
        isPublished: newConfig.isPublished,
        updatedAt: newConfig.updatedAt,
      },
      actorEmail: options.actorEmail,
    });

    const resolved = getIpTutorialVideoConfig();
    return { video: buildAdminPayload(resolved) };
  };

  registerMultipartFinalizer('ip_tutorial_video', ({ saved, metadata, user }) => {
    const publishNow = metadata.publishNow === true || metadata.publishNow === 'true' || metadata.publishNow === '1';
    return commitIpTutorialVideo(saved, {
      publishNow,
      rawTitle: metadata.title,
      actorEmail: user.email,
    });
  });

  // Admin: upload or replace video (streaming disk write up to 500 MB — zero RAM buffering)
  app.post(
    '/api/admin/ip-tutorial-video',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const saved = await handleDirectBinaryUpload(req, res, {
        allowedKind: 'video',
        prefix: `ip-tutorial-${Date.now()}`,
        defaultFileName: 'ip-tutorial.mp4',
        maxBytes: MAX_IP_TUTORIAL_VIDEO_BYTES,
      });
      if (!saved) return;

      try {
        const publishNow = parsePublishFlag(req);
        const payload = commitIpTutorialVideo(saved, {
          publishNow,
          rawTitle: req.headers['x-video-title'],
          actorEmail: req.user!.email,
        });
        recordMediaAttachmentSafe({
          userId: req.user!.id,
          uploaderRole: req.user!.role,
          category: 'ip_tutorial_video',
          storageBucket: 'tutorial-videos',
          storagePath: saved.storedFilename,
          url: saved.url,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          mediaType: saved.mediaType,
          fileSize: saved.fileSize,
        });
        res.status(201).json(payload);
      } catch (err) {
        try {
          if (fs.existsSync(saved.targetPath)) fs.unlinkSync(saved.targetPath);
        } catch {
          // ignore
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to save IP Address tutorial video.',
        });
      }
    }
  );

  // Admin: publish or disable current video
  app.put(
    '/api/admin/ip-tutorial-video/publish',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as { isPublished?: unknown } | undefined;
      if (typeof body?.isPublished !== 'boolean') {
        res.status(400).json({ error: 'isPublished boolean value is required.' });
        return;
      }

      const previous = getIpTutorialVideoConfig();
      if (!previous) {
        res.status(400).json({ error: 'Upload a tutorial video before changing publish status.' });
        return;
      }

      const updatedConfig: IpTutorialVideoConfig = {
        ...previous.config,
        isPublished: body.isPublished,
        updatedAt: new Date().toISOString(),
        updatedBy: req.user!.email,
      };

      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`
      ).run(IP_TUTORIAL_VIDEO_SETTING_KEY, JSON.stringify(updatedConfig));

      logBusinessAudit({
        entityType: 'ip_tutorial_video',
        entityId: IP_TUTORIAL_VIDEO_SETTING_KEY,
        action: body.isPublished ? 'publish' : 'disable',
        summary: `${body.isPublished ? 'Published' : 'Disabled'} IP Address Tutorial Video (${updatedConfig.originalName})`,
        before: { isPublished: previous.config.isPublished },
        after: { isPublished: updatedConfig.isPublished },
        actorEmail: req.user!.email,
      });

      const resolved = getIpTutorialVideoConfig();
      res.json({ video: buildAdminPayload(resolved) });
    }
  );

  // Admin: update Video Title without re-uploading the video file
  app.put(
    '/api/admin/ip-tutorial-video/title',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as { title?: unknown } | undefined;
      const cleaned = String(body?.title ?? '')
        .replace(/[\r\n\t\0]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned) {
        res.status(400).json({ error: 'Please enter a video title.' });
        return;
      }
      if (cleaned.length > 120) {
        res.status(400).json({ error: 'Video title must be 120 characters or fewer.' });
        return;
      }

      const previous = getIpTutorialVideoConfig();
      if (!previous) {
        res.status(400).json({ error: 'Upload a tutorial video before saving a title.' });
        return;
      }

      const updatedConfig: IpTutorialVideoConfig = {
        ...previous.config,
        title: cleaned,
        updatedAt: new Date().toISOString(),
        updatedBy: req.user!.email,
      };

      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`
      ).run(IP_TUTORIAL_VIDEO_SETTING_KEY, JSON.stringify(updatedConfig));

      logBusinessAudit({
        entityType: 'ip_tutorial_video',
        entityId: IP_TUTORIAL_VIDEO_SETTING_KEY,
        action: 'update',
        summary: `Updated IP Address Tutorial Video title to "${cleaned}"`,
        before: { title: previous.config.title },
        after: { title: updatedConfig.title },
        actorEmail: req.user!.email,
      });

      const resolved = getIpTutorialVideoConfig();
      res.json({ video: buildAdminPayload(resolved) });
    }
  );

  // Admin: delete video and metadata
  app.delete(
    '/api/admin/ip-tutorial-video',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const previous = getIpTutorialVideoConfig();
      db.prepare(`DELETE FROM admin_settings WHERE key = ?`).run(IP_TUTORIAL_VIDEO_SETTING_KEY);
      if (previous) {
        const oldPath = resolveSafeUploadFile(previous.config.storedFilename);
        if (oldPath) {
          try {
            fs.unlinkSync(oldPath);
          } catch {
            // ignore unlink errors
          }
        }
        logBusinessAudit({
          entityType: 'ip_tutorial_video',
          entityId: IP_TUTORIAL_VIDEO_SETTING_KEY,
          action: 'delete',
          summary: `Deleted IP Address Tutorial Video (${previous.config.originalName})`,
          before: {
            originalName: previous.config.originalName,
            mimeType: previous.config.mimeType,
            fileSize: previous.config.fileSize,
            isPublished: previous.config.isPublished,
          },
          actorEmail: req.user!.email,
        });
      }
      res.json({ deleted: true, video: buildAdminPayload(null) });
    }
  );
}
