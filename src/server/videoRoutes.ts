import fs from 'node:fs';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { requireAdmin, type AuthenticatedRequest } from './auth.ts';
import { logBusinessAudit } from './business.ts';
import { db } from './db.ts';
import {
  decodeAndValidateThumbnailDataUrl,
  detectSafeVideoFormat,
  generateSafeMediaFilename,
  getMaxVideoUploadBytes,
  getMaxVideoUploadMb,
  getVideoRowById,
  listAdminVideos,
  listPublicVideos,
  mapAdminVideoRow,
  mapPublicVideoRow,
  resolveSafeFileInDir,
  safeUnlinkInDir,
  streamVideoWithRange,
  verifyVideoPreviewToken,
  VIDEO_THUMBS_DIR,
  VIDEOS_DIR,
  writePrivateFile,
} from './videos.ts';
import { isValidVideoCategory, VIDEO_CATEGORIES, type VideoStatus } from '../shared/videos.ts';

function parsePositiveId(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function authorizeAdminOrPreviewToken(resource: 'stream' | 'thumb') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const id = parsePositiveId(String(req.params.id || ''));
    const previewToken = String(req.query.previewToken || '').trim();
    if (id && previewToken && verifyVideoPreviewToken(previewToken, id, resource)) {
      next();
      return;
    }
    requireAdmin(req, res, next);
  };
}

export function registerVideoRoutes(app: Express): void {
  // ==================== PUBLIC CUSTOMER VIDEO ROUTES ====================

  // List only published & enabled videos that have an uploaded video file
  app.get('/api/videos', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const category = String(req.query.category || '').trim();
    if (category && category !== 'All' && !isValidVideoCategory(category)) {
      res.status(400).json({ error: 'Invalid video category.' });
      return;
    }
    const rows = listPublicVideos(category);
    res.json({
      categories: VIDEO_CATEGORIES,
      videos: rows.map(mapPublicVideoRow),
    });
  });

  // Public HTTP Range video stream — strictly published & enabled only
  app.get('/api/videos/:id/stream', (req: Request, res: Response) => {
    const id = parsePositiveId(String(req.params.id || ''));
    if (!id) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }
    const row = getVideoRowById(id);
    if (!row || row.status !== 'published' || !row.is_enabled || !row.stored_video_filename) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }
    const filePath = resolveSafeFileInDir(VIDEOS_DIR, row.stored_video_filename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Video file not found.' });
      return;
    }
    streamVideoWithRange(req, res, filePath, row.video_mime_type || 'video/mp4', 'public, max-age=3600');
  });

  // Public thumbnail image — strictly published & enabled only
  app.get('/api/videos/:id/thumbnail', (req: Request, res: Response) => {
    const id = parsePositiveId(String(req.params.id || ''));
    if (!id) {
      res.status(404).json({ error: 'Thumbnail not found.' });
      return;
    }
    const row = getVideoRowById(id);
    if (!row || row.status !== 'published' || !row.is_enabled || !row.stored_thumbnail_filename) {
      res.status(404).json({ error: 'Thumbnail not found.' });
      return;
    }
    const filePath = resolveSafeFileInDir(VIDEO_THUMBS_DIR, row.stored_thumbnail_filename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Thumbnail file not found.' });
      return;
    }
    res.setHeader('Content-Type', row.thumbnail_mime_type || 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(filePath);
  });

  // ==================== ADMIN VIDEO MANAGEMENT ROUTES ====================

  app.get('/api/admin/videos', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const category = String(req.query.category || '').trim();
    const query = String(req.query.q || '').trim();
    const rows = listAdminVideos({ category, query });
    res.json({
      categories: VIDEO_CATEGORIES,
      maxUploadMb: getMaxVideoUploadMb(),
      videos: rows.map(mapAdminVideoRow),
    });
  });

  app.post('/api/admin/videos', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      title?: string;
      description?: string;
      category?: string;
      status?: string;
      isEnabled?: boolean;
      sortOrder?: number;
      thumbnailDataUrl?: string;
    };

    const title = String(body.title || '').trim();
    const description = String(body.description || '').trim();
    const category = String(body.category || '').trim();
    const requestedStatus: VideoStatus = body.status === 'published' ? 'published' : 'draft';
    const isEnabled = body.isEnabled === false ? 0 : 1;
    const sortOrder = Number.isFinite(Number(body.sortOrder))
      ? Math.max(0, Math.min(10000, Math.round(Number(body.sortOrder))))
      : 0;

    if (!title || title.length < 2) {
      res.status(400).json({ error: 'Video title must be at least 2 characters.' });
      return;
    }
    if (title.length > 140) {
      res.status(400).json({ error: 'Video title must be 140 characters or fewer.' });
      return;
    }
    if (description.length > 800) {
      res.status(400).json({ error: 'Video description must be 800 characters or fewer.' });
      return;
    }
    if (!isValidVideoCategory(category)) {
      res.status(400).json({ error: 'Please select a valid video category.' });
      return;
    }

    // Cannot publish a video record before its video file is uploaded
    const initialStatus: VideoStatus = requestedStatus === 'published' ? 'draft' : 'draft';

    let storedThumb = '';
    let thumbMime = '';
    if (body.thumbnailDataUrl && String(body.thumbnailDataUrl).trim()) {
      const thumbResult = decodeAndValidateThumbnailDataUrl(body.thumbnailDataUrl);
      if ('error' in thumbResult) {
        res.status(400).json({ error: thumbResult.error });
        return;
      }
      storedThumb = generateSafeMediaFilename('vthumb', thumbResult.ext);
      thumbMime = thumbResult.mimeType;
      try {
        writePrivateFile(VIDEO_THUMBS_DIR, storedThumb, thumbResult.buffer);
      } catch {
        res.status(500).json({ error: 'Failed to store thumbnail image.' });
        return;
      }
    }

    const result = db
      .prepare(
        `INSERT INTO zenze_videos (
          title, description, category,
          stored_thumbnail_filename, thumbnail_mime_type,
          status, is_enabled, sort_order, uploaded_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(title, description, category, storedThumb, thumbMime, initialStatus, isEnabled, sortOrder, req.user!.email);

    const created = getVideoRowById(Number(result.lastInsertRowid));
    if (!created) {
      if (storedThumb) safeUnlinkInDir(VIDEO_THUMBS_DIR, storedThumb);
      res.status(500).json({ error: 'Failed to save video metadata.' });
      return;
    }

    logBusinessAudit({
      entityType: 'zenze_video',
      entityId: String(created.id),
      action: 'create',
      summary: `Created video entry "${created.title}" (${created.category})`,
      after: { id: created.id, title: created.title, category: created.category, status: created.status },
      actorEmail: req.user!.email,
    });

    res.status(201).json({ video: mapAdminVideoRow(created) });
  });

  // Upload or replace the actual MP4/WebM binary video file for a video entry
  app.put(
    '/api/admin/videos/:id/file',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const parser = express.raw({
        type: ['video/mp4', 'video/webm', 'application/octet-stream'],
        limit: getMaxVideoUploadBytes(),
      });
      parser(req, res, next);
    },
    (req: AuthenticatedRequest, res: Response) => {
      const id = parsePositiveId(String(req.params.id || ''));
      if (!id) {
        res.status(400).json({ error: 'Invalid video ID.' });
        return;
      }
      const existing = getVideoRowById(id);
      if (!existing) {
        res.status(404).json({ error: 'Video entry not found.' });
        return;
      }

      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const rawFileName = String(req.headers['x-file-name'] || 'video.mp4');
      const rawContentType = String(req.headers['content-type'] || '');
      const validated = detectSafeVideoFormat(buffer, rawFileName, rawContentType);
      if ('error' in validated) {
        res.status(400).json({ error: validated.error });
        return;
      }

      const newStoredFilename = generateSafeMediaFilename('video', validated.ext);
      try {
        writePrivateFile(VIDEOS_DIR, newStoredFilename, buffer);
      } catch {
        res.status(500).json({ error: 'Failed to store video file securely.' });
        return;
      }

      const publishAfterUpload =
        String(req.headers['x-publish-after-upload'] || req.query.publish || '').toLowerCase() === 'true';
      const nextStatus: VideoStatus = publishAfterUpload ? 'published' : existing.status;

      db.prepare(
        `UPDATE zenze_videos
         SET stored_video_filename = ?,
             original_video_filename = ?,
             video_mime_type = ?,
             video_size_bytes = ?,
             status = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(newStoredFilename, validated.originalName, validated.mimeType, buffer.length, nextStatus, id);

      if (existing.stored_video_filename && existing.stored_video_filename !== newStoredFilename) {
        safeUnlinkInDir(VIDEOS_DIR, existing.stored_video_filename);
      }

      const updated = getVideoRowById(id)!;
      logBusinessAudit({
        entityType: 'zenze_video',
        entityId: String(id),
        action: existing.stored_video_filename ? 'replace_file' : 'upload_file',
        summary: `${existing.stored_video_filename ? 'Replaced' : 'Uploaded'} video file for "${updated.title}" (${validated.mimeType}, ${(buffer.length / (1024 * 1024)).toFixed(2)} MB)`,
        after: { id, originalName: validated.originalName, mimeType: validated.mimeType, sizeBytes: buffer.length, status: updated.status },
        actorEmail: req.user!.email,
      });

      res.json({ video: mapAdminVideoRow(updated) });
    }
  );

  // Upload or replace custom thumbnail image for a video entry
  app.put('/api/admin/videos/:id/thumbnail', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = parsePositiveId(String(req.params.id || ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid video ID.' });
      return;
    }
    const existing = getVideoRowById(id);
    if (!existing) {
      res.status(404).json({ error: 'Video entry not found.' });
      return;
    }

    const body = (req.body || {}) as { thumbnailDataUrl?: string; remove?: boolean };
    if (body.remove) {
      db.prepare(
        `UPDATE zenze_videos
         SET stored_thumbnail_filename = '', thumbnail_mime_type = '', updated_at = datetime('now')
         WHERE id = ?`
      ).run(id);
      if (existing.stored_thumbnail_filename) {
        safeUnlinkInDir(VIDEO_THUMBS_DIR, existing.stored_thumbnail_filename);
      }
      res.json({ video: mapAdminVideoRow(getVideoRowById(id)!) });
      return;
    }

    const validated = decodeAndValidateThumbnailDataUrl(String(body.thumbnailDataUrl || ''));
    if ('error' in validated) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const newThumbFilename = generateSafeMediaFilename('vthumb', validated.ext);
    try {
      writePrivateFile(VIDEO_THUMBS_DIR, newThumbFilename, validated.buffer);
    } catch {
      res.status(500).json({ error: 'Failed to store thumbnail image.' });
      return;
    }

    db.prepare(
      `UPDATE zenze_videos
       SET stored_thumbnail_filename = ?, thumbnail_mime_type = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(newThumbFilename, validated.mimeType, id);

    if (existing.stored_thumbnail_filename && existing.stored_thumbnail_filename !== newThumbFilename) {
      safeUnlinkInDir(VIDEO_THUMBS_DIR, existing.stored_thumbnail_filename);
    }

    res.json({ video: mapAdminVideoRow(getVideoRowById(id)!) });
  });

  // Update metadata, publishing status, or visibility
  app.patch('/api/admin/videos/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = parsePositiveId(String(req.params.id || ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid video ID.' });
      return;
    }
    const existing = getVideoRowById(id);
    if (!existing) {
      res.status(404).json({ error: 'Video entry not found.' });
      return;
    }

    const body = (req.body || {}) as {
      title?: string;
      description?: string;
      category?: string;
      status?: string;
      isEnabled?: boolean;
      sortOrder?: number;
    };

    const nextTitle = body.title !== undefined ? String(body.title).trim() : existing.title;
    const nextDescription =
      body.description !== undefined ? String(body.description).trim() : existing.description;
    const nextCategory = body.category !== undefined ? String(body.category).trim() : existing.category;
    const nextStatus: VideoStatus =
      body.status !== undefined
        ? body.status === 'published'
          ? 'published'
          : 'draft'
        : existing.status;
    const nextEnabled =
      body.isEnabled !== undefined ? (body.isEnabled ? 1 : 0) : existing.is_enabled;
    const nextSortOrder =
      body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
        ? Math.max(0, Math.min(10000, Math.round(Number(body.sortOrder))))
        : existing.sort_order;

    if (!nextTitle || nextTitle.length < 2) {
      res.status(400).json({ error: 'Video title must be at least 2 characters.' });
      return;
    }
    if (nextTitle.length > 140) {
      res.status(400).json({ error: 'Video title must be 140 characters or fewer.' });
      return;
    }
    if (nextDescription.length > 800) {
      res.status(400).json({ error: 'Video description must be 800 characters or fewer.' });
      return;
    }
    if (!isValidVideoCategory(nextCategory)) {
      res.status(400).json({ error: 'Please select a valid video category.' });
      return;
    }
    if (nextStatus === 'published' && !existing.stored_video_filename) {
      res.status(400).json({ error: 'Upload a video file before publishing.' });
      return;
    }

    db.prepare(
      `UPDATE zenze_videos
       SET title = ?, description = ?, category = ?, status = ?, is_enabled = ?, sort_order = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextTitle, nextDescription, nextCategory, nextStatus, nextEnabled, nextSortOrder, id);

    const updated = getVideoRowById(id)!;
    logBusinessAudit({
      entityType: 'zenze_video',
      entityId: String(id),
      action: 'update',
      summary: `Updated video "${updated.title}" (status=${updated.status}, enabled=${Boolean(updated.is_enabled)})`,
      after: { id, title: updated.title, category: updated.category, status: updated.status, isEnabled: Boolean(updated.is_enabled) },
      actorEmail: req.user!.email,
    });

    res.json({ video: mapAdminVideoRow(updated) });
  });

  // Delete video record and clean up files on disk
  app.delete('/api/admin/videos/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = parsePositiveId(String(req.params.id || ''));
    if (!id) {
      res.status(400).json({ error: 'Invalid video ID.' });
      return;
    }
    const existing = getVideoRowById(id);
    if (!existing) {
      res.status(404).json({ error: 'Video entry not found.' });
      return;
    }

    db.prepare(`DELETE FROM zenze_videos WHERE id = ?`).run(id);

    if (existing.stored_video_filename) {
      safeUnlinkInDir(VIDEOS_DIR, existing.stored_video_filename);
    }
    if (existing.stored_thumbnail_filename) {
      safeUnlinkInDir(VIDEO_THUMBS_DIR, existing.stored_thumbnail_filename);
    }

    logBusinessAudit({
      entityType: 'zenze_video',
      entityId: String(id),
      action: 'delete',
      summary: `Deleted video "${existing.title}" (${existing.category})`,
      before: { id: existing.id, title: existing.title, category: existing.category },
      actorEmail: req.user!.email,
    });

    res.json({ deleted: true, id });
  });

  // Admin preview stream (supports drafts & disabled videos via requireAdmin or signed short-lived previewToken)
  app.get('/api/admin/videos/:id/stream', authorizeAdminOrPreviewToken('stream'), (req: Request, res: Response) => {
    const id = parsePositiveId(String(req.params.id || ''));
    if (!id) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }
    const row = getVideoRowById(id);
    if (!row || !row.stored_video_filename) {
      res.status(404).json({ error: 'Video file not found.' });
      return;
    }
    const filePath = resolveSafeFileInDir(VIDEOS_DIR, row.stored_video_filename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Video file not found.' });
      return;
    }
    streamVideoWithRange(req, res, filePath, row.video_mime_type || 'video/mp4', 'no-store');
  });

  // Admin thumbnail preview (supports drafts & disabled videos)
  app.get('/api/admin/videos/:id/thumbnail', authorizeAdminOrPreviewToken('thumb'), (req: Request, res: Response) => {
    const id = parsePositiveId(String(req.params.id || ''));
    if (!id) {
      res.status(404).json({ error: 'Thumbnail not found.' });
      return;
    }
    const row = getVideoRowById(id);
    if (!row || !row.stored_thumbnail_filename) {
      res.status(404).json({ error: 'Thumbnail not found.' });
      return;
    }
    const filePath = resolveSafeFileInDir(VIDEO_THUMBS_DIR, row.stored_thumbnail_filename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Thumbnail file not found.' });
      return;
    }
    res.setHeader('Content-Type', row.thumbnail_mime_type || 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(filePath);
  });
}
