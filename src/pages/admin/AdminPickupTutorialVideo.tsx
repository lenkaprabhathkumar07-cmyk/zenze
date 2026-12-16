import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';

interface PickupVideoPayload {
  available: boolean;
  originalName: string;
  mimeType: string;
  fileSize: number;
  updatedAt: string | null;
  updatedBy: string;
  videoUrl: string | null;
}

interface Props {
  token: string;
  onRefresh?: () => Promise<void> | void;
}

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function AdminPickupTutorialVideo({ token, onRefresh }: Props) {
  const [video, setVideo] = useState<PickupVideoPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewEnded, setPreviewEnded] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const loadVideo = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ video: PickupVideoPayload }>('/api/admin/pickup-tutorial-video', {
        token,
      });
      setVideo(res.video);
      setPreviewPlaying(false);
      setPreviewEnded(false);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load Pickup Location Tutorial Video setting.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadVideo().catch(() => {});
  }, [loadVideo]);

  const uploadVideoFile = (file: File) =>
    new Promise<PickupVideoPayload>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/admin/pickup-tutorial-video', true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'fetch');
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          setUploadProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}') as { video?: PickupVideoPayload; error?: string };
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

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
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

    const hadExisting = Boolean(video?.available);
    setUploading(true);
    setUploadProgress(0);
    try {
      const saved = await uploadVideoFile(file);
      setVideo(saved);
      setPreviewPlaying(false);
      setPreviewEnded(false);
      setNotice({
        type: 'ok',
        text: hadExisting
          ? `Replaced global tutorial video with "${saved.originalName}". It is now live on every product checkout.`
          : `Saved "${saved.originalName}" permanently. It is now live on every product checkout.`,
      });
      if (onRefresh) {
        await onRefresh();
      }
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

  const handleDeleteVideo = async () => {
    setDeleting(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ deleted: boolean; video: PickupVideoPayload }>(
        '/api/admin/pickup-tutorial-video',
        {
          method: 'DELETE',
          token,
        }
      );
      setVideo(res.video);
      setConfirmDeleteOpen(false);
      setPreviewPlaying(false);
      setPreviewEnded(false);
      setNotice({
        type: 'ok',
        text: 'Deleted the global Pickup Location Tutorial Video. Checkout now displays: "Pickup location tutorial video will be available soon."',
      });
      if (onRefresh) {
        await onRefresh();
      }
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
        <span>Loading Pickup Location Tutorial Video settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
          <ShieldCheck className="w-4 h-4" />
          <span>Admin Only Global Checkout Setting</span>
        </div>
        <h2 className="font-display text-2xl font-semibold mt-0.5">
          Pickup Location Tutorial Video
        </h2>
        <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-1 leading-relaxed">
          Upload one global instructional video showing customers how to copy their Google Maps pickup location coordinates. This single video automatically appears below the Pickup Location Coordinates input across all Men and Girls checkouts and every future order.
        </p>
      </div>

      {notice && (
        <div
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

      <input
        ref={fileInputRef}
        type="file"
        accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
        onChange={handleFileSelected}
        className="hidden"
      />

      <div className="p-5 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
          <div className="flex items-center gap-2.5">
            <Video className="w-5 h-5 text-[#8C1D2F]" />
            <div>
              <div className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                {video?.available ? 'Global Tutorial Video Active' : 'No Tutorial Video Uploaded Yet'}
              </div>
              <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Supported formats: MP4, WebM, MOV (up to 100 MB). Saved permanently to server storage.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={uploading || deleting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Uploading ({uploadProgress}%)...</span>
                </>
              ) : video?.available ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Replace Video</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Video from Device</span>
                </>
              )}
            </button>

            {video?.available && (
              <button
                type="button"
                disabled={uploading || deleting}
                onClick={() => setConfirmDeleteOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#DC2626]/40 text-[#DC2626] hover:bg-[#FEE2E2]/60 dark:hover:bg-[#451A1A]/50 font-semibold cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Video</span>
              </button>
            )}
          </div>
        </div>

        {uploading && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] font-medium text-[#57544F] dark:text-[#B5B0A8]">
              <span>Uploading and verifying video file...</span>
              <span className="font-mono-tabular">{uploadProgress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#EFECE6] dark:bg-[#27272C] overflow-hidden">
              <div
                className="h-full bg-[#8C1D2F] transition-all duration-150"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {confirmDeleteOpen && video?.available && (
          <div className="p-3.5 rounded-lg border border-[#DC2626]/40 bg-[#FEE2E2]/50 dark:bg-[#451A1A]/40 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              Remove <strong>{video.originalName}</strong> from all customer checkout pages?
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
                onClick={handleDeleteVideo}
                className="px-3.5 py-1.5 rounded-md bg-[#DC2626] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        )}

        {video?.available && video.videoUrl ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]">
              <div className="space-y-0.5 min-w-0">
                <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                  {video.originalName}
                </div>
                <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] font-mono-tabular">
                  {formatFileSize(video.fileSize)} · {video.mimeType}
                  {video.updatedAt ? ` · Updated ${new Date(video.updatedAt).toLocaleString()}` : ''}
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0] text-[11px] font-semibold">
                Live Across All Checkouts
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Admin Preview — How to Find Location Coordinates &amp; Copy-Paste in ZENZE
              </div>
              <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-black">
                <video
                  ref={previewVideoRef}
                  key={video.videoUrl}
                  src={video.videoUrl}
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
                      vid.muted = false;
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
            </div>
          </div>
        ) : (
          <div className="p-6 rounded-lg border border-dashed border-[#D8D1C5] dark:border-[#303038] bg-[#FAF9F7] dark:bg-[#0E0E10] text-center space-y-2">
            <Video className="w-7 h-7 mx-auto text-[#8C1D2F]" />
            <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Customer Checkout State: Empty
            </div>
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] max-w-md mx-auto">
              Until you upload a video here, customers on the checkout page will see the clean notice:{' '}
              <strong>&ldquo;Pickup location tutorial video will be available soon.&rdquo;</strong>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
