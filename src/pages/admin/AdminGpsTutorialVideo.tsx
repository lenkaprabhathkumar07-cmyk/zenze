import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  EyeOff,
  Globe,
  Loader2,
  MapPin,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import {
  MAX_UPLOAD_FILE_BYTES,
  MAX_UPLOAD_SIZE_ERROR,
  formatUploadFileSize,
} from '../../shared/mediaUpload';

interface AdminGpsVideoPayload {
  available: boolean;
  isPublished: boolean;
  title: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  updatedAt: string | null;
  updatedBy: string;
  storageProvider: 'supabase' | 'local';
  storageNotice: string | null;
  previewUrl: string | null;
  videoUrl: string | null;
}

interface Props {
  token: string;
  onRefresh?: () => Promise<void> | void;
}

const DEFAULT_VIDEO_TITLE = 'How to Find & Copy Your Latitude and Longitude?';

export function AdminGpsTutorialVideo({ token, onRefresh }: Props) {
  const [video, setVideo] = useState<AdminGpsVideoPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [videoTitle, setVideoTitle] = useState(DEFAULT_VIDEO_TITLE);
  const [savingTitle, setSavingTitle] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);
  const [togglingPublish, setTogglingPublish] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewEnded, setPreviewEnded] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const clearPendingFile = useCallback(() => {
    setPendingFile(null);
    setPendingPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (pendingPreviewUrl) {
        URL.revokeObjectURL(pendingPreviewUrl);
      }
    };
  }, [pendingPreviewUrl]);

  const loadVideo = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ video: AdminGpsVideoPayload }>(
        '/api/admin/gps-tutorial-video',
        { token }
      );
      setVideo(res.video);
      setVideoTitle(res.video.title || DEFAULT_VIDEO_TITLE);
      setPreviewPlaying(false);
      setPreviewEnded(false);
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to load GPS Location Tutorial Video settings.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadVideo().catch(() => {});
  }, [loadVideo]);

  const uploadVideoFile = async (file: File, publishNow: boolean, titleToSave: string) => {
    const result = await uploadMediaFile<{ video?: AdminGpsVideoPayload }>({
      file,
      token,
      endpoint: '/api/admin/gps-tutorial-video',
      purpose: 'gps_tutorial_video',
      allowedKind: 'video',
      extraHeaders: {
        'X-Video-Title': encodeURIComponent(titleToSave),
        'X-Publish-State': publishNow ? 'true' : 'false',
      },
      metadata: {
        title: titleToSave,
        publishNow,
      },
      onProgress: (state) => {
        setUploadProgress(state.percent);
        setUploadState(state);
      },
    });
    if (!result.raw.video) {
      throw new Error('Upload completed, but server did not return video details.');
    }
    return result.raw.video;
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotice(null);
    setConfirmDeleteOpen(false);

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const validType =
      ['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type.toLowerCase()) ||
      ['mp4', 'webm', 'mov'].includes(ext);
    if (!validType) {
      setNotice({
        type: 'err',
        text: 'Unsupported video format. Please select an MP4, WebM, or MOV video file.',
      });
      return;
    }
    if (file.size <= 0) {
      setNotice({ type: 'err', text: 'Selected video file is empty.' });
      return;
    }
    if (file.size > MAX_UPLOAD_FILE_BYTES) {
      setNotice({ type: 'err', text: MAX_UPLOAD_SIZE_ERROR });
      return;
    }

    setPendingPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setPendingFile(file);
  };

  const handleSaveTitle = async () => {
    if (!video?.available) return;
    const cleaned = videoTitle.trim();
    if (!cleaned) {
      setNotice({ type: 'err', text: 'Please enter a video title.' });
      return;
    }
    setSavingTitle(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ video: AdminGpsVideoPayload }>(
        '/api/admin/gps-tutorial-video/title',
        {
          method: 'PUT',
          token,
          body: { title: cleaned },
        }
      );
      setVideo(res.video);
      setVideoTitle(res.video.title || cleaned);
      setNotice({ type: 'ok', text: `Saved video title: "${res.video.title}".` });
      if (onRefresh) await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save video title.',
      });
    } finally {
      setSavingTitle(false);
    }
  };

  const handleUpload = async (publishNow: boolean) => {
    if (!pendingFile) {
      setNotice({ type: 'err', text: 'Please select a video file first.' });
      return;
    }
    const cleanTitle = videoTitle.trim() || DEFAULT_VIDEO_TITLE;
    const hadExisting = Boolean(video?.available);
    setNotice(null);
    setUploading(true);
    setUploadProgress(0);
    try {
      const saved = await uploadVideoFile(pendingFile, publishNow, cleanTitle);
      setVideo(saved);
      setVideoTitle(saved.title || cleanTitle);
      clearPendingFile();
      setPreviewPlaying(false);
      setPreviewEnded(false);
      setNotice({
        type: 'ok',
        text: publishNow
          ? `${hadExisting ? 'Replaced' : 'Uploaded'} and published "${saved.title}". It is now live under the Latitude & Longitude field.`
          : `${hadExisting ? 'Replaced' : 'Uploaded'} "${saved.title}" as Unpublished Draft. Click Publish when ready.`,
      });
      if (onRefresh) await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to upload video file.',
      });
    } finally {
      setUploading(false);
      setUploadProgress(0);
      setUploadState(null);
    }
  };

  const handleTogglePublish = async () => {
    if (!video?.available) return;
    const nextPublished = !video.isPublished;
    setTogglingPublish(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ video: AdminGpsVideoPayload }>(
        '/api/admin/gps-tutorial-video/publish',
        {
          method: 'PUT',
          token,
          body: { isPublished: nextPublished },
        }
      );
      setVideo(res.video);
      setNotice({
        type: 'ok',
        text: nextPublished
          ? 'Video published. Customers can now watch it under the Latitude & Longitude field.'
          : 'Video unpublished. It is now hidden from customers.',
      });
      if (onRefresh) await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update publish status.',
      });
    } finally {
      setTogglingPublish(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ deleted: boolean; video: AdminGpsVideoPayload }>(
        '/api/admin/gps-tutorial-video',
        {
          method: 'DELETE',
          token,
        }
      );
      setVideo(res.video);
      setVideoTitle(DEFAULT_VIDEO_TITLE);
      setConfirmDeleteOpen(false);
      setPreviewPlaying(false);
      setPreviewEnded(false);
      setNotice({
        type: 'ok',
        text: 'Deleted the GPS Location Tutorial Video. Customers will see a helpful placeholder message until a new video is published.',
      });
      if (onRefresh) await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to delete video.',
      });
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] flex items-center justify-center gap-2 text-xs text-[#6B6862]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading GPS Location Tutorial Video settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>Customer Address Form Tutorial</span>
            {video && (
              <span
                className={`normal-case tracking-normal font-medium px-2 py-0.5 rounded border ${
                  video.storageProvider === 'supabase'
                    ? 'border-[#BBF7D0] bg-[#DCFCE7]/70 text-[#166534] dark:border-[#14532D] dark:bg-[#14532D]/30 dark:text-[#86EFAC]'
                    : 'border-[#E8E4DC] bg-[#FAF9F7] text-[#57544F] dark:border-[#27272C] dark:bg-[#0E0E10] dark:text-[#A39F97]'
                }`}
              >
                {video.storageProvider === 'supabase' ? 'Supabase Storage' : 'Local Server Storage'}
              </span>
            )}
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            GPS Location Tutorial Video
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97] max-w-2xl">
            Upload, preview, replace, delete, and publish the step-by-step Google Maps coordinates video shown directly beneath the <strong>Latitude &amp; Longitude</strong> field on the customer address form.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadVideo()}
          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs font-medium cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {video?.storageNotice && (
        <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[11px] text-[#57544F] dark:text-[#A39F97]">
          {video.storageNotice}
        </div>
      )}

      {notice && (
        <div
          className={`p-3 rounded-lg text-xs flex items-start justify-between gap-2 ${
            notice.type === 'ok'
              ? 'bg-[#DCFCE7] dark:bg-[#14532D]/40 text-[#166534] dark:text-[#BBF7D0]'
              : 'bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5]'
          }`}
        >
          <span className="inline-flex items-start gap-2">
            {notice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{notice.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
            className="text-[11px] underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Upload / Replace Card */}
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
              {video?.available ? 'Replace Tutorial Video' : 'Upload Tutorial Video'}
            </h3>
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Supported formats: MP4, WebM, MOV · Max 50 MB for Supabase Storage direct upload.
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
              onChange={handleFileSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{pendingFile ? 'Choose Another File' : 'Select Video File'}</span>
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="gps-tutorial-video-title"
            className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8]"
          >
            Video Heading / Title
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="gps-tutorial-video-title"
              type="text"
              maxLength={140}
              value={videoTitle}
              onChange={(e) => setVideoTitle(e.target.value)}
              placeholder={DEFAULT_VIDEO_TITLE}
              className="flex-1 min-w-[220px] px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]"
            />
            {video?.available && (
              <button
                type="button"
                disabled={savingTitle}
                onClick={() => void handleSaveTitle()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1B1B20] text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingTitle ? 'Saving...' : 'Save Title'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Pending File Preview before Upload */}
        {pendingFile && pendingPreviewUrl && (
          <div className="p-3.5 rounded-xl border border-[#8C1D2F]/30 bg-[#FAF7F5] dark:bg-[#1E1417] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                  Selected: {pendingFile.name}
                </p>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                  {formatUploadFileSize(pendingFile.size)} · Ready to upload
                </p>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={clearPendingFile}
                aria-label="Remove selected file"
                className="p-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="w-full max-w-2xl aspect-video rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-black">
              <video
                src={pendingPreviewUrl}
                controls
                playsInline
                preload="metadata"
                className="w-full h-full object-contain"
              />
            </div>

            {uploading && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                  <span>
                    {uploadState?.phase === 'processing'
                      ? 'Saving & publishing video...'
                      : 'Uploading video...'}
                  </span>
                  <span className="font-mono-tabular font-semibold">{uploadProgress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#E8E4DC] dark:bg-[#27272C] overflow-hidden">
                  <div
                    className="h-full bg-[#8C1D2F] transition-all duration-200"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => void handleUpload(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )}
                <span>{video?.available ? 'Replace & Publish' : 'Upload & Publish'}</span>
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => void handleUpload(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Save as Draft</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Currently Uploaded Video Preview & Publish Controls */}
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Current Uploaded Video
            </h3>
            {video?.available ? (
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                {video.originalName} · {formatUploadFileSize(video.fileSize)} ·{' '}
                <strong className={video.isPublished ? 'text-[#15803D] dark:text-[#86EFAC]' : 'text-[#B45309] dark:text-[#FCD34D]'}>
                  {video.isPublished ? 'Published (Live on Checkout & Address Form)' : 'Unpublished Draft'}
                </strong>
              </p>
            ) : (
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                No GPS Location tutorial video uploaded yet.
              </p>
            )}
          </div>

          {video?.available && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={togglingPublish}
                onClick={() => void handleTogglePublish()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                  video.isPublished
                    ? 'border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1B1B20] text-[#141413] dark:text-[#F5F3EE]'
                    : 'bg-[#15803D] hover:bg-[#166534] text-white'
                }`}
              >
                {video.isPublished ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Unpublish</span>
                  </>
                ) : (
                  <>
                    <Globe className="w-3.5 h-3.5" />
                    <span>Publish to Customers</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#FECACA] dark:border-[#7F1D1D] text-[#DC2626] dark:text-[#FCA5A5] text-xs font-medium cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Video</span>
              </button>
            </div>
          )}
        </div>

        {video?.available && video.previewUrl ? (
          <div className="relative w-full max-w-2xl aspect-video rounded-xl overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-black">
            <video
              ref={previewVideoRef}
              key={video.previewUrl}
              src={video.previewUrl}
              controls
              playsInline
              preload="metadata"
              onPlay={() => {
                setPreviewPlaying(true);
                setPreviewEnded(false);
              }}
              onPause={() => setPreviewPlaying(false)}
              onEnded={() => {
                setPreviewPlaying(false);
                setPreviewEnded(true);
              }}
              className="w-full h-full object-contain"
            />
            {!previewPlaying && (
              <button
                type="button"
                onClick={() => {
                  const vid = previewVideoRef.current;
                  if (!vid) return;
                  if (previewEnded) vid.currentTime = 0;
                  vid.play().catch(() => {});
                }}
                aria-label={previewEnded ? 'Replay tutorial video' : 'Preview tutorial video'}
                className="absolute inset-0 flex items-center justify-center bg-black/30 hover:bg-black/40 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 rounded-full bg-[#8C1D2F] text-white px-4 py-2 text-xs font-semibold shadow-lg">
                  {previewEnded ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Replay Preview</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Preview Video</span>
                    </>
                  )}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#D8D1C5] dark:border-[#303038] bg-[#FAF9F7] dark:bg-[#0E0E10] p-8 text-center space-y-2">
            <Video className="w-8 h-8 mx-auto text-[#8C1D2F]/60 dark:text-[#E06D7E]/60" />
            <p className="text-xs font-medium text-[#141413] dark:text-[#F5F3EE]">
              No tutorial video uploaded yet
            </p>
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Customers currently see the step-by-step Google Maps instructions and a message saying the video will be available soon.
            </p>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {confirmDeleteOpen && video?.available && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Delete Tutorial Video?
              </h3>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                aria-label="Cancel delete"
                className="p-1 rounded hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
              Permanently delete <strong>{video.title || video.originalName}</strong>? Customers will see a placeholder message until you upload and publish another video.
            </p>
            <div className="flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-3.5 py-2 rounded-md border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="px-4 py-2 rounded-md bg-[#DC2626] text-white font-semibold cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
