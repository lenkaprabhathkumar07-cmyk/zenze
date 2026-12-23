import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  EyeOff,
  Globe,
  Loader2,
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

interface AdminIpVideoPayload {
  available: boolean;
  isPublished: boolean;
  title: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  updatedAt: string | null;
  updatedBy: string;
  previewUrl: string | null;
  videoUrl: string | null;
}

interface Props {
  token: string;
  onRefresh?: () => Promise<void> | void;
}

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const DEFAULT_VIDEO_TITLE = 'How to Copy & Paste Your IP Address';

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function AdminIpTutorialVideo({ token, onRefresh }: Props) {
  const [video, setVideo] = useState<AdminIpVideoPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [videoTitle, setVideoTitle] = useState(DEFAULT_VIDEO_TITLE);
  const [savingTitle, setSavingTitle] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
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
      const res = await apiRequest<{ video: AdminIpVideoPayload }>('/api/admin/ip-tutorial-video', {
        token,
      });
      setVideo(res.video);
      setVideoTitle(res.video.title || DEFAULT_VIDEO_TITLE);
      setPreviewPlaying(false);
      setPreviewEnded(false);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load IP Address Tutorial Video settings.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadVideo().catch(() => {});
  }, [loadVideo]);

  const uploadVideoFile = (file: File, publishNow: boolean, titleToSave: string) =>
    new Promise<AdminIpVideoPayload>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/admin/ip-tutorial-video', true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'fetch');
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
      xhr.setRequestHeader('X-Video-Title', encodeURIComponent(titleToSave));
      xhr.setRequestHeader('X-Publish-State', publishNow ? 'true' : 'false');

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          setUploadProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}') as {
            video?: AdminIpVideoPayload;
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
    if (file.size > MAX_VIDEO_BYTES) {
      setNotice({ type: 'err', text: 'Video exceeds the 100 MB maximum file size limit.' });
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
      const res = await apiRequest<{ video: AdminIpVideoPayload }>(
        '/api/admin/ip-tutorial-video/title',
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
          ? `${hadExisting ? 'Replaced' : 'Uploaded'} and published "${saved.title}". It is now live below the mandatory IP Address field.`
          : `${hadExisting ? 'Replaced' : 'Uploaded'} "${saved.title}" as Unpublished Draft. Click Publish when you want customers to see it.`,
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
    }
  };

  const handleTogglePublish = async () => {
    if (!video?.available) return;
    const nextPublished = !video.isPublished;
    setTogglingPublish(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ video: AdminIpVideoPayload }>(
        '/api/admin/ip-tutorial-video/publish',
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
          ? 'Video published. Customers can now watch it below the mandatory IP Address field.'
          : 'Video unpublished. It is now hidden from customers.',
      });
      if (onRefresh) await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update publish status.',
      });
    } finally {
      setTogglingPublish(false);
    }
  };

  const handleDeleteVideo = async () => {
    setDeleting(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ deleted: boolean; video: AdminIpVideoPayload }>(
        '/api/admin/ip-tutorial-video',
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
        text: 'Deleted the IP Address Tutorial Video. Checkout now displays: "IP Address tutorial video will be available soon."',
      });
      if (onRefresh) await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete tutorial video.',
      });
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !video) {
    return (
      <div className="p-8 text-center text-xs text-[#6B6862] flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading IP Address Tutorial Video settings...</span>
      </div>
    );
  }

  const busy = uploading || deleting || togglingPublish || savingTitle;
  const titleDirty =
    Boolean(video?.available) &&
    videoTitle.trim().length > 0 &&
    videoTitle.trim() !== (video?.title || '');

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
          <ShieldCheck className="w-4 h-4" />
          <span>Website Content Management · Admin Only</span>
        </div>
        <h2 className="font-display text-2xl font-semibold mt-0.5">
          IP Address Tutorial Video
        </h2>
        <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-1 leading-relaxed">
          Upload and manage the tutorial video shown immediately below the mandatory IP Address input on the customer checkout and order address forms.
        </p>
      </div>

      {notice && (
        <div
          role="status"
          className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
              : 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Current Video Status Summary */}
      <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#8C1D2F]/10 dark:bg-[#8C1D2F]/20 text-[#8C1D2F] dark:text-[#E06D7E] flex items-center justify-center shrink-0">
            <Video className="w-4 h-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
              Current Video Status
            </div>
            <div className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
              {!video?.available
                ? 'No Video Uploaded'
                : video.isPublished
                  ? 'Published — Live to Customers'
                  : 'Unpublished Draft — Hidden from Customers'}
            </div>
            {video?.available && (
              <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] truncate">
                {video.originalName} · {formatFileSize(video.fileSize)}
                {video.updatedAt ? ` · Updated ${new Date(video.updatedAt).toLocaleString()}` : ''}
              </div>
            )}
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-semibold shrink-0 ${
            !video?.available
              ? 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]'
              : video.isPublished
                ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03] dark:text-[#FCD34D]'
          }`}
        >
          {!video?.available
            ? 'Not Uploaded'
            : video.isPublished
              ? 'Published'
              : 'Unpublished'}
        </span>
      </div>

      {/* Upload / Title Form Card */}
      <div className="p-5 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-5 text-xs">
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
          onChange={handleFileSelected}
          className="hidden"
        />

        {/* Video Title Field */}
        <div className="space-y-1.5">
          <label
            htmlFor="ip-tutorial-video-title"
            className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]"
          >
            Video Title
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="ip-tutorial-video-title"
              type="text"
              maxLength={120}
              value={videoTitle}
              onChange={(e) => setVideoTitle(e.target.value)}
              placeholder="e.g. How to Copy & Paste Your IP Address"
              disabled={busy}
              className="flex-1 min-w-0 px-3.5 py-2.5 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]"
            />
            {video?.available && (
              <button
                type="button"
                disabled={busy || !titleDirty}
                onClick={() => void handleSaveTitle()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#141413] dark:border-[#F5F3EE] text-[#141413] dark:text-[#F5F3EE] font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
              >
                {savingTitle ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save Title</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            Give your tutorial video a clear name (up to 120 characters).
          </p>
        </div>

        {/* Action Controls: Select Video File / Replace Video / Publish / Unpublish / Delete Video */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E8E4DC] dark:border-[#27272C]">
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            {video?.available ? (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Replace Video</span>
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                <span>Select Video File</span>
              </>
            )}
          </button>

          {video?.available && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleTogglePublish()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border font-semibold cursor-pointer disabled:opacity-50 ${
                video.isPublished
                  ? 'border-[#D97706]/50 text-[#92400E] dark:text-[#FCD34D] hover:bg-[#FEF3C7]/60 dark:hover:bg-[#451A03]/40'
                  : 'border-[#16A34A]/50 text-[#166534] dark:text-[#86EFAC] hover:bg-[#DCFCE7]/60 dark:hover:bg-[#14532D]/40'
              }`}
            >
              {togglingPublish ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : video.isPublished ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Globe className="w-3.5 h-3.5" />
              )}
              <span>{video.isPublished ? 'Unpublish' : 'Publish'}</span>
            </button>
          )}

          {video?.available && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDeleteOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#DC2626]/40 text-[#DC2626] hover:bg-[#FEE2E2]/60 dark:hover:bg-[#451A1A]/50 font-semibold cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Video</span>
            </button>
          )}

          <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97] sm:ml-auto">
            MP4, WebM, or MOV · Max 100 MB
          </span>
        </div>

        {/* Pending local file preview before upload */}
        {pendingFile && pendingPreviewUrl && (
          <div className="p-4 rounded-xl border border-[#8C1D2F]/30 bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                  Video Preview (Ready to Upload): {pendingFile.name}
                </div>
                <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] font-mono-tabular">
                  {formatFileSize(pendingFile.size)} · {pendingFile.type || 'video'}
                </div>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={clearPendingFile}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] cursor-pointer disabled:opacity-50"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>

            <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-black">
              <video
                src={pendingPreviewUrl}
                controls
                playsInline
                preload="metadata"
                className="w-full h-full object-contain"
              />
            </div>

            {uploading ? (
              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] font-medium text-[#57544F] dark:text-[#B5B0A8]">
                  <span>Uploading and validating video file...</span>
                  <span className="font-mono-tabular">{uploadProgress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#EFECE6] dark:bg-[#27272C] overflow-hidden">
                  <div
                    className="h-full bg-[#8C1D2F] transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleUpload(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#141413] dark:border-[#F5F3EE] text-[#141413] dark:text-[#F5F3EE] font-semibold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Video (Draft)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleUpload(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white font-semibold cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Upload &amp; Publish</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Delete confirmation */}
        {confirmDeleteOpen && video?.available && (
          <div className="p-3.5 rounded-lg border border-[#DC2626]/40 bg-[#FEE2E2]/50 dark:bg-[#451A1A]/40 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              Permanently delete <strong>{video.title || video.originalName}</strong>? Customers will see &ldquo;IP Address tutorial video will be available soon.&rdquo;
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-3 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteVideo()}
                className="px-3.5 py-1.5 rounded-md bg-[#DC2626] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        )}

        {/* Saved Video Preview */}
        {video?.available && video.previewUrl ? (
          <div className="space-y-2 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Video Preview — {video.title || DEFAULT_VIDEO_TITLE}
              </div>
              <span className="text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                {video.mimeType} · {formatFileSize(video.fileSize)}
              </span>
            </div>
            <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-black">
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
                  aria-label={previewEnded ? 'Replay preview video' : 'Play preview video'}
                  className="absolute inset-0 flex items-center justify-center bg-black/35 hover:bg-black/45 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#8C1D2F] text-white text-xs font-semibold shadow-lg">
                    {previewEnded ? (
                      <>
                        <RotateCcw className="w-4 h-4" />
                        <span>Replay Preview</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" />
                        <span>Play Preview</span>
                      </>
                    )}
                  </span>
                </button>
              )}
            </div>
            {!video.isPublished && (
              <p className="text-[11px] text-[#92400E] dark:text-[#FCD34D]">
                This draft is visible only to authorized administrators. Click <strong>Publish</strong> to make it live for customers.
              </p>
            )}
          </div>
        ) : (
          !pendingFile && (
            <div className="p-6 rounded-lg border border-dashed border-[#D8D1C5] dark:border-[#303038] bg-[#FAF9F7] dark:bg-[#0E0E10] text-center space-y-2">
              <Video className="w-7 h-7 mx-auto text-[#8C1D2F]" />
              <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                No Tutorial Video Uploaded Yet
              </div>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] max-w-md mx-auto">
                Click <strong>Select Video File</strong> to upload and preview your tutorial video. Until a video is published, customers see:{' '}
                <strong>&ldquo;IP Address tutorial video will be available soon.&rdquo;</strong>
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
}
