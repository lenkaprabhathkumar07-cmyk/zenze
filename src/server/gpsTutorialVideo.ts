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
import { MAX_UPLOAD_FILE_BYTES } from '../shared/mediaUpload.ts';
import {
  handleDirectBinaryUpload,
  recordMediaAttachmentSafe,
  registerMultipartFinalizer,
  type SavedMediaFileInfo,
} from './mediaUploadEngine.ts';
import { getSupabaseServerClient, getSupabaseServerConfigInfo } from './supabaseClient.ts';

const GPS_TUTORIAL_VIDEO_SETTING_KEY = 'gps_tutorial_video';
const SUPABASE_VIDEO_BUCKET = 'tutorial-videos';
const SUPABASE_OBJECT_PREFIX = 'gps-tutorial';
const SUPABASE_SINGLE_UPLOAD_LIMIT_BYTES = 50 * 1024 * 1024; // 50 MB standard bucket limit
const DEFAULT_GPS_TUTORIAL_VIDEO_TITLE = 'How to Find & Copy Your Latitude and Longitude?';

interface GpsTutorialVideoConfig {
  title: string;
  storedFilename: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  isPublished: boolean;
  updatedAt: string;
  updatedBy: string;
  storageProvider: 'supabase' | 'local';
  supabaseStoragePath?: string;
  supabasePublicUrl?: string;
}

function sanitizeVideoTitle(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\t\0]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return cleaned || DEFAULT_GPS_TUTORIAL_VIDEO_TITLE;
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

function getStorageStatus() {
  const info = getSupabaseServerConfigInfo();
  if (info.configured && info.keyMode === 'service_role') {
    return {
      supabaseReady: true,
      storageNotice: null as string | null,
    };
  }
  return {
    supabaseReady: false,
    storageNotice: !info.configured
      ? 'Supabase Storage is not configured in server environment yet. Videos are saved securely on local server storage and will switch to Supabase Storage automatically once credentials are set.'
      : 'SUPABASE_SERVICE_ROLE_KEY is required on the server to upload to Supabase Storage. Using local server storage until configured.',
  };
}

function getGpsTutorialVideoConfig(): {
  config: GpsTutorialVideoConfig;
  filePath: string | null;
} | null {
  const row = db
    .prepare(`SELECT value_json FROM admin_settings WHERE key = ?`)
    .get(GPS_TUTORIAL_VIDEO_SETTING_KEY) as { value_json?: string } | undefined;
  if (!row?.value_json) return null;
  try {
    const parsed = JSON.parse(row.value_json) as Partial<GpsTutorialVideoConfig>;
    if (!parsed.mimeType) return null;

    const storedFilename = parsed.storedFilename ? path.basename(String(parsed.storedFilename)) : '';
    const filePath = storedFilename ? resolveSafeUploadFile(storedFilename) : null;
    const hasSupabaseUrl = Boolean(
      parsed.storageProvider === 'supabase' && parsed.supabasePublicUrl
    );
    if (!hasSupabaseUrl && !filePath) return null;

    return {
      config: {
        title: sanitizeVideoTitle(parsed.title),
        storedFilename,
        originalName: String(parsed.originalName || storedFilename || 'gps-tutorial.mp4'),
        mimeType: String(parsed.mimeType),
        fileSize:
          Number(parsed.fileSize) ||
          (filePath ? fs.statSync(filePath).size : 0),
        isPublished: parsed.isPublished === true,
        updatedAt: String(parsed.updatedAt || new Date().toISOString()),
        updatedBy: String(parsed.updatedBy || ''),
        storageProvider: hasSupabaseUrl ? 'supabase' : 'local',
        ...(parsed.supabaseStoragePath ? { supabaseStoragePath: String(parsed.supabaseStoragePath) } : {}),
        ...(parsed.supabasePublicUrl ? { supabasePublicUrl: String(parsed.supabasePublicUrl) } : {}),
      },
      filePath,
    };
  } catch {
    return null;
  }
}

async function mirrorMetadataToSupabase(config: GpsTutorialVideoConfig | null): Promise<void> {
  const info = getSupabaseServerConfigInfo();
  if (!info.configured || info.keyMode !== 'service_role') return;
  const client = getSupabaseServerClient();
  if (!client) return;
  try {
    if (!config) {
      await client.from('app_settings').delete().eq('key', GPS_TUTORIAL_VIDEO_SETTING_KEY);
      return;
    }
    await client.from('app_settings').upsert(
      {
        key: GPS_TUTORIAL_VIDEO_SETTING_KEY,
        value_json: config,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
  } catch {
    // Non-blocking mirror: local admin_settings remains authoritative when offline/unmigrated
  }
}

async function tryUploadToSupabaseStorage(
  saved: SavedMediaFileInfo
): Promise<{ storagePath: string; publicUrl: string } | { error: string } | null> {
  const status = getStorageStatus();
  if (!status.supabaseReady) return null;
  if (saved.fileSize > SUPABASE_SINGLE_UPLOAD_LIMIT_BYTES) {
    return {
      error: 'Video exceeds the 50 MB Supabase Storage single-file limit; kept on local server storage.',
    };
  }

  const client = getSupabaseServerClient();
  if (!client) return null;

  try {
    // Ensure bucket exists (idempotent)
    const { data: buckets } = await client.storage.listBuckets();
    if (!buckets?.some((b) => b.name === SUPABASE_VIDEO_BUCKET)) {
      await client.storage.createBucket(SUPABASE_VIDEO_BUCKET, {
        public: true,
        allowedMimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
        fileSizeLimit: SUPABASE_SINGLE_UPLOAD_LIMIT_BYTES,
      });
    }

    const storagePath = `${SUPABASE_OBJECT_PREFIX}/${path.basename(saved.storedFilename)}`;
    const buffer = fs.readFileSync(saved.targetPath);
    const { error: uploadError } = await client.storage
      .from(SUPABASE_VIDEO_BUCKET)
      .upload(storagePath, buffer, {
        contentType: saved.mimeType,
        upsert: true,
      });

    if (uploadError) {
      return { error: uploadError.message || 'Supabase Storage upload failed.' };
    }

    const { data: publicData } = client.storage
      .from(SUPABASE_VIDEO_BUCKET)
      .getPublicUrl(storagePath);

    if (!publicData?.publicUrl) {
      return { error: 'Supabase Storage did not return a public playback URL.' };
    }

    return {
      storagePath,
      publicUrl: publicData.publicUrl,
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Supabase Storage upload failed.',
    };
  }
}

async function tryDeleteFromSupabaseStorage(storagePath: string | undefined): Promise<void> {
  if (!storagePath) return;
  const status = getStorageStatus();
  if (!status.supabaseReady) return;
  const client = getSupabaseServerClient();
  if (!client) return;
  try {
    await client.storage.from(SUPABASE_VIDEO_BUCKET).remove([storagePath]);
  } catch {
    // Non-blocking cleanup
  }
}

function buildPublicPayload(
  resolved: { config: GpsTutorialVideoConfig; filePath: string | null } | null
) {
  if (!resolved || !resolved.config.isPublished) {
    return {
      available: false,
      title: '',
      originalName: '',
      mimeType: '',
      fileSize: 0,
      updatedAt: null as string | null,
      storageProvider: null as 'supabase' | 'local' | null,
      videoUrl: null as string | null,
    };
  }
  const versionParam = encodeURIComponent(resolved.config.updatedAt);
  const directSupabaseUrl =
    resolved.config.storageProvider === 'supabase' && resolved.config.supabasePublicUrl
      ? `${resolved.config.supabasePublicUrl}${resolved.config.supabasePublicUrl.includes('?') ? '&' : '?'}v=${versionParam}`
      : null;

  return {
    available: true,
    title: resolved.config.title,
    originalName: resolved.config.originalName,
    mimeType: resolved.config.mimeType,
    fileSize: resolved.config.fileSize,
    updatedAt: resolved.config.updatedAt,
    storageProvider: resolved.config.storageProvider,
    videoUrl: directSupabaseUrl || `/api/checkout/gps-tutorial-video?v=${versionParam}`,
  };
}

function buildAdminPayload(
  resolved: { config: GpsTutorialVideoConfig; filePath: string | null } | null,
  extraNotice?: string | null
) {
  const storage = getStorageStatus();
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
      storageProvider: storage.supabaseReady ? ('supabase' as const) : ('local' as const),
      storageNotice: extraNotice || storage.storageNotice,
      previewUrl: null as string | null,
      videoUrl: null as string | null,
    };
  }
  const versionParam = encodeURIComponent(resolved.config.updatedAt);
  const directSupabaseUrl =
    resolved.config.storageProvider === 'supabase' && resolved.config.supabasePublicUrl
      ? `${resolved.config.supabasePublicUrl}${resolved.config.supabasePublicUrl.includes('?') ? '&' : '?'}v=${versionParam}`
      : null;

  return {
    available: true,
    isPublished: resolved.config.isPublished,
    title: resolved.config.title,
    originalName: resolved.config.originalName,
    mimeType: resolved.config.mimeType,
    fileSize: resolved.config.fileSize,
    updatedAt: resolved.config.updatedAt,
    updatedBy: resolved.config.updatedBy,
    storageProvider: resolved.config.storageProvider,
    storageNotice: extraNotice || storage.storageNotice,
    previewUrl: directSupabaseUrl || `/api/admin/gps-tutorial-video/stream?v=${versionParam}`,
    videoUrl: resolved.config.isPublished
      ? directSupabaseUrl || `/api/checkout/gps-tutorial-video?v=${versionParam}`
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

export function registerGpsTutorialVideoRoutes(app: Express): void {
  // Public status (only reveals metadata when explicitly published)
  app.get('/api/checkout/gps-tutorial-video/status', (_req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const resolved = getGpsTutorialVideoConfig();
    res.json(buildPublicPayload(resolved));
  });

  // Public video stream (strictly blocked when unpublished)
  app.get('/api/checkout/gps-tutorial-video', (req: Request, res: Response) => {
    const resolved = getGpsTutorialVideoConfig();
    if (!resolved || !resolved.config.isPublished) {
      res.status(404).json({ error: 'GPS coordinates tutorial video will be available soon.' });
      return;
    }
    if (resolved.config.storageProvider === 'supabase' && resolved.config.supabasePublicUrl) {
      res.redirect(302, resolved.config.supabasePublicUrl);
      return;
    }
    if (!resolved.filePath) {
      res.status(404).json({ error: 'Tutorial video file not found.' });
      return;
    }
    streamVideoFile(req, res, resolved.filePath, resolved.config.mimeType);
  });

  // Admin: inspect current video (including draft)
  app.get(
    '/api/admin/gps-tutorial-video',
    requireAdmin,
    (_req: AuthenticatedRequest, res: Response) => {
      res.set('Cache-Control', 'no-store');
      const resolved = getGpsTutorialVideoConfig();
      res.json({ video: buildAdminPayload(resolved) });
    }
  );

  // Admin: preview stream (works for both draft and published videos)
  app.get(
    '/api/admin/gps-tutorial-video/stream',
    requireAdminStream,
    (req: AuthenticatedRequest, res: Response) => {
      const resolved = getGpsTutorialVideoConfig();
      if (!resolved) {
        res.status(404).json({ error: 'No GPS Location tutorial video uploaded yet.' });
        return;
      }
      if (resolved.config.storageProvider === 'supabase' && resolved.config.supabasePublicUrl) {
        res.redirect(302, resolved.config.supabasePublicUrl);
        return;
      }
      if (!resolved.filePath) {
        res.status(404).json({ error: 'Tutorial video file not found.' });
        return;
      }
      streamVideoFile(req, res, resolved.filePath, resolved.config.mimeType);
    }
  );

  const commitGpsTutorialVideo = async (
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
    const previous = getGpsTutorialVideoConfig();
    const resolvedTitle = decodedTitle.trim()
      ? sanitizeVideoTitle(decodedTitle)
      : previous?.config.title || DEFAULT_GPS_TUTORIAL_VIDEO_TITLE;

    const supabaseResult = await tryUploadToSupabaseStorage(saved);
    const uploadedToSupabase =
      supabaseResult !== null && 'publicUrl' in supabaseResult && Boolean(supabaseResult.publicUrl);
    const fallbackNotice =
      supabaseResult !== null && 'error' in supabaseResult
        ? `${supabaseResult.error} Saved safely on local storage instead.`
        : null;

    const newConfig: GpsTutorialVideoConfig = {
      title: resolvedTitle,
      storedFilename: saved.storedFilename,
      originalName: saved.originalName,
      mimeType: saved.mimeType,
      fileSize: saved.fileSize,
      isPublished: options.publishNow,
      updatedAt: new Date().toISOString(),
      updatedBy: options.actorEmail,
      storageProvider: uploadedToSupabase ? 'supabase' : 'local',
      ...(uploadedToSupabase && supabaseResult && 'publicUrl' in supabaseResult
        ? {
            supabaseStoragePath: supabaseResult.storagePath,
            supabasePublicUrl: supabaseResult.publicUrl,
          }
        : {}),
    };

    try {
      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`
      ).run(GPS_TUTORIAL_VIDEO_SETTING_KEY, JSON.stringify(newConfig));
    } catch (err) {
      if (uploadedToSupabase && supabaseResult && 'storagePath' in supabaseResult) {
        await tryDeleteFromSupabaseStorage(supabaseResult.storagePath);
      }
      try {
        if (fs.existsSync(saved.targetPath)) fs.unlinkSync(saved.targetPath);
      } catch {
        // ignore cleanup failure
      }
      throw err;
    }

    // Mirror metadata to Supabase app_settings (non-blocking)
    await mirrorMetadataToSupabase(newConfig);

    // If stored in Supabase Storage, remove local temp copy after successful DB commit
    if (uploadedToSupabase) {
      try {
        if (fs.existsSync(saved.targetPath)) fs.unlinkSync(saved.targetPath);
      } catch {
        // ignore
      }
    }

    // Delete replaced video only AFTER new metadata commits cleanly
    if (previous) {
      if (
        previous.config.supabaseStoragePath &&
        previous.config.supabaseStoragePath !== newConfig.supabaseStoragePath
      ) {
        await tryDeleteFromSupabaseStorage(previous.config.supabaseStoragePath);
      }
      if (previous.config.storedFilename && previous.config.storedFilename !== saved.storedFilename) {
        const oldPath = resolveSafeUploadFile(previous.config.storedFilename);
        if (oldPath) {
          try {
            fs.unlinkSync(oldPath);
          } catch {
            // ignore
          }
        }
      }
    }

    logBusinessAudit({
      entityType: 'gps_tutorial_video',
      entityId: GPS_TUTORIAL_VIDEO_SETTING_KEY,
      action: previous ? 'replace' : 'upload',
      summary: `${previous ? 'Replaced' : 'Uploaded'} GPS Location Tutorial Video (${newConfig.originalName}, ${(newConfig.fileSize / (1024 * 1024)).toFixed(2)} MB, ${newConfig.storageProvider}, ${options.publishNow ? 'Published' : 'Draft'})`,
      after: {
        originalName: newConfig.originalName,
        mimeType: newConfig.mimeType,
        fileSize: newConfig.fileSize,
        storageProvider: newConfig.storageProvider,
        isPublished: newConfig.isPublished,
        updatedAt: newConfig.updatedAt,
      },
      actorEmail: options.actorEmail,
    });

    const resolved = getGpsTutorialVideoConfig();
    return { video: buildAdminPayload(resolved, fallbackNotice) };
  };

  registerMultipartFinalizer('gps_tutorial_video', async ({ saved, metadata, user }) => {
    const publishNow =
      metadata.publishNow === true ||
      metadata.publishNow === 'true' ||
      metadata.publishNow === '1';
    return await commitGpsTutorialVideo(saved, {
      publishNow,
      rawTitle: metadata.title,
      actorEmail: user.email,
    });
  });

  // Admin: upload or replace video
  app.post(
    '/api/admin/gps-tutorial-video',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const saved = await handleDirectBinaryUpload(req, res, {
        allowedKind: 'video',
        prefix: `gps-tutorial-${Date.now()}`,
        defaultFileName: 'gps-tutorial.mp4',
        maxBytes: MAX_UPLOAD_FILE_BYTES,
      });
      if (!saved) return;

      try {
        const publishNow = parsePublishFlag(req);
        const payload = await commitGpsTutorialVideo(saved, {
          publishNow,
          rawTitle: req.headers['x-video-title'],
          actorEmail: req.user!.email,
        });
        recordMediaAttachmentSafe({
          userId: req.user!.id,
          uploaderRole: req.user!.role,
          category: 'gps_tutorial_video',
          storageBucket: SUPABASE_VIDEO_BUCKET,
          storagePath: payload.video.available ? saved.storedFilename : saved.storedFilename,
          url: payload.video.videoUrl || saved.url,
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
          error:
            err instanceof Error
              ? err.message
              : 'Unable to save GPS Location tutorial video.',
        });
      }
    }
  );

  // Admin: publish or unpublish current video
  app.put(
    '/api/admin/gps-tutorial-video/publish',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as { isPublished?: unknown } | undefined;
      if (typeof body?.isPublished !== 'boolean') {
        res.status(400).json({ error: 'isPublished boolean value is required.' });
        return;
      }

      const previous = getGpsTutorialVideoConfig();
      if (!previous) {
        res.status(400).json({ error: 'Upload a tutorial video before changing publish status.' });
        return;
      }

      const updatedConfig: GpsTutorialVideoConfig = {
        ...previous.config,
        isPublished: body.isPublished,
        updatedAt: new Date().toISOString(),
        updatedBy: req.user!.email,
      };

      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`
      ).run(GPS_TUTORIAL_VIDEO_SETTING_KEY, JSON.stringify(updatedConfig));
      await mirrorMetadataToSupabase(updatedConfig);

      logBusinessAudit({
        entityType: 'gps_tutorial_video',
        entityId: GPS_TUTORIAL_VIDEO_SETTING_KEY,
        action: body.isPublished ? 'publish' : 'disable',
        summary: `${body.isPublished ? 'Published' : 'Unpublished'} GPS Location Tutorial Video (${updatedConfig.originalName})`,
        before: { isPublished: previous.config.isPublished },
        after: { isPublished: updatedConfig.isPublished },
        actorEmail: req.user!.email,
      });

      const resolved = getGpsTutorialVideoConfig();
      res.json({ video: buildAdminPayload(resolved) });
    }
  );

  // Admin: update Video Title without re-uploading
  app.put(
    '/api/admin/gps-tutorial-video/title',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as { title?: unknown } | undefined;
      const cleaned = String(body?.title ?? '')
        .replace(/[\r\n\t\0]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned) {
        res.status(400).json({ error: 'Please enter a video title.' });
        return;
      }
      if (cleaned.length > 140) {
        res.status(400).json({ error: 'Video title must be 140 characters or fewer.' });
        return;
      }

      const previous = getGpsTutorialVideoConfig();
      if (!previous) {
        res.status(400).json({ error: 'Upload a tutorial video before saving a title.' });
        return;
      }

      const updatedConfig: GpsTutorialVideoConfig = {
        ...previous.config,
        title: cleaned,
        updatedAt: new Date().toISOString(),
        updatedBy: req.user!.email,
      };

      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`
      ).run(GPS_TUTORIAL_VIDEO_SETTING_KEY, JSON.stringify(updatedConfig));
      await mirrorMetadataToSupabase(updatedConfig);

      logBusinessAudit({
        entityType: 'gps_tutorial_video',
        entityId: GPS_TUTORIAL_VIDEO_SETTING_KEY,
        action: 'update',
        summary: `Updated GPS Location Tutorial Video title to "${cleaned}"`,
        before: { title: previous.config.title },
        after: { title: updatedConfig.title },
        actorEmail: req.user!.email,
      });

      const resolved = getGpsTutorialVideoConfig();
      res.json({ video: buildAdminPayload(resolved) });
    }
  );

  // Admin: delete video and metadata
  app.delete(
    '/api/admin/gps-tutorial-video',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const previous = getGpsTutorialVideoConfig();
      db.prepare(`DELETE FROM admin_settings WHERE key = ?`).run(GPS_TUTORIAL_VIDEO_SETTING_KEY);
      await mirrorMetadataToSupabase(null);

      if (previous) {
        if (previous.config.supabaseStoragePath) {
          await tryDeleteFromSupabaseStorage(previous.config.supabaseStoragePath);
        }
        if (previous.config.storedFilename) {
          const oldPath = resolveSafeUploadFile(previous.config.storedFilename);
          if (oldPath) {
            try {
              fs.unlinkSync(oldPath);
            } catch {
              // ignore unlink errors
            }
          }
        }
        logBusinessAudit({
          entityType: 'gps_tutorial_video',
          entityId: GPS_TUTORIAL_VIDEO_SETTING_KEY,
          action: 'delete',
          summary: `Deleted GPS Location Tutorial Video (${previous.config.originalName})`,
          before: {
            originalName: previous.config.originalName,
            mimeType: previous.config.mimeType,
            fileSize: previous.config.fileSize,
            storageProvider: previous.config.storageProvider,
            isPublished: previous.config.isPublished,
          },
          actorEmail: req.user!.email,
        });
      }

      res.json({ deleted: true, video: buildAdminPayload(null) });
    }
  );
}
