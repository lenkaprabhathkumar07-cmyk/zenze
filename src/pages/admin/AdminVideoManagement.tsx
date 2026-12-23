import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ZenzeVideoPlayer } from '../../components/ZenzeVideoPlayer';
import { apiRequest } from '../../lib/api';
import {
  DEFAULT_VIDEO_UPLOAD_MAX_MB,
  formatVideoFileSize,
  VIDEO_CATEGORIES,
  type VideoCategory,
  type VideoStatus,
  type ZenzeAdminVideoItem,
} from '../../shared/videos';

interface Props {
  token: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function uploadRawVideoFile(params: {
  videoId: number;
  file: File;
  token: string;
  publishAfterUpload?: boolean;
  onProgress?: (pct: number) => void;
}): Promise<ZenzeAdminVideoItem> {
  return new Promise((resolve, reject) => {
    const { videoId, file, token, publishAfterUpload, onProgress } = params;
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const resolvedMime =
      file.type === 'video/webm' || ext === 'webm' ? 'video/webm' : 'video/mp4';

    const xhr = new XMLHttpRequest();
    xhr.open('PUT', `/api/admin/videos/${videoId}/file`, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'fetch');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', resolvedMime);
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    if (publishAfterUpload) {
      xhr.setRequestHeader('X-Publish-After-Upload', 'true');
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0 && onProgress) {
        onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}') as {
          video?: ZenzeAdminVideoItem;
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

    xhr.onerror = () => reject(new Error('Network error during video upload. Please retry.'));
    xhr.onabort = () => reject(new Error('Video upload was cancelled or interrupted.'));
    xhr.send(file);
  });
}

function validateSelectedVideoFile(file: File, maxUploadMb: number): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const mime = file.type.toLowerCase();
  const validExt = ext === 'mp4' || ext === 'webm';
  const validMime = mime === 'video/mp4' || mime === 'video/webm' || mime === '';
  if (!validExt || !validMime) {
    return 'Only MP4 and WebM video files are supported.';
  }
  if (file.size <= 0) {
    return 'Selected video file is empty.';
  }
  if (file.size > maxUploadMb * 1024 * 1024) {
    return `Video exceeds the maximum upload limit of ${maxUploadMb} MB.`;
  }
  return null;
}

function validateSelectedThumbnail(file: File): string | null {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type.toLowerCase())) {
    return 'Thumbnail must be a JPEG, PNG, or WebP image.';
  }
  if (file.size <= 0) {
    return 'Selected thumbnail image is empty.';
  }
  if (file.size > 5 * 1024 * 1024) {
    return 'Thumbnail image must be 5 MB or smaller.';
  }
  return null;
}

export function AdminVideoManagement({ token }: Props) {
  const [videos, setVideos] = useState<ZenzeAdminVideoItem[]>([]);
  const [maxUploadMb, setMaxUploadMb] = useState(DEFAULT_VIDEO_UPLOAD_MAX_MB);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Upload Form State
  const [showUploadForm, setShowUploadForm] = useState(true);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<VideoCategory>('ZENZE Brand Videos');
  const [status, setStatus] = useState<VideoStatus>('draft');
  const [isEnabled, setIsEnabled] = useState(true);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [thumbDataUrl, setThumbDataUrl] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Preview, Edit & Delete Modals
  const [previewVideo, setPreviewVideo] = useState<ZenzeAdminVideoItem | null>(null);
  const [editingVideo, setEditingVideo] = useState<ZenzeAdminVideoItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState<VideoCategory>('ZENZE Brand Videos');
  const [editStatus, setEditStatus] = useState<VideoStatus>('draft');
  const [editEnabled, setEditEnabled] = useState(true);
  const [editVideoFile, setEditVideoFile] = useState<File | null>(null);
  const [editThumbDataUrl, setEditThumbDataUrl] = useState<string | null>(null);
  const [editRemoveThumb, setEditRemoveThumb] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editUploadProgress, setEditUploadProgress] = useState(0);

  const [deletingTarget, setDeletingTarget] = useState<ZenzeAdminVideoItem | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const thumbInputRef = useRef<HTMLInputElement | null>(null);
  const editVideoInputRef = useRef<HTMLInputElement | null>(null);
  const editThumbInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [videoPreviewUrl]);

  const loadVideos = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        maxUploadMb?: number;
        videos: ZenzeAdminVideoItem[];
      }>('/api/admin/videos', { token });
      setVideos(res.videos || []);
      if (res.maxUploadMb) setMaxUploadMb(res.maxUploadMb);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load videos.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadVideos().catch(() => {});
  }, [loadVideos]);

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return videos.filter((v) => {
      if (filterCategory !== 'All' && v.category !== filterCategory) return false;
      if (q && !v.title.toLowerCase().includes(q) && !v.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [videos, filterCategory, searchQuery]);

  const resetUploadForm = () => {
    setTitle('');
    setDescription('');
    setCategory('ZENZE Brand Videos');
    setStatus('draft');
    setIsEnabled(true);
    setVideoFile(null);
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoPreviewUrl(null);
    setThumbFile(null);
    setThumbDataUrl('');
    setUploadProgress(0);
    if (videoInputRef.current) videoInputRef.current.value = '';
    if (thumbInputRef.current) thumbInputRef.current.value = '';
  };

  const handleVideoFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);
    const err = validateSelectedVideoFile(file, maxUploadMb);
    if (err) {
      setNotice({ type: 'err', text: err });
      e.target.value = '';
      return;
    }
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoFile(file);
    setVideoPreviewUrl(URL.createObjectURL(file));
    if (!title.trim()) {
      const baseName = file.name.replace(/\.(mp4|webm)$/i, '').replace(/[_-]+/g, ' ').trim();
      if (baseName.length >= 2) setTitle(baseName.slice(0, 120));
    }
  };

  const handleThumbFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);
    const err = validateSelectedThumbnail(file);
    if (err) {
      setNotice({ type: 'err', text: err });
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setThumbFile(file);
      setThumbDataUrl(dataUrl);
    } catch {
      setNotice({ type: 'err', text: 'Could not read thumbnail image.' });
    }
  };

  const handleCreateAndUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2) {
      setNotice({ type: 'err', text: 'Please enter a video title (at least 2 characters).' });
      return;
    }
    if (!videoFile) {
      setNotice({ type: 'err', text: 'Please select an MP4 or WebM video file to upload.' });
      return;
    }
    const fileErr = validateSelectedVideoFile(videoFile, maxUploadMb);
    if (fileErr) {
      setNotice({ type: 'err', text: fileErr });
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    let createdId: number | null = null;
    try {
      const createdRes = await apiRequest<{ video: ZenzeAdminVideoItem }>('/api/admin/videos', {
        method: 'POST',
        token,
        body: {
          title: trimmedTitle,
          description: description.trim(),
          category,
          status: 'draft',
          isEnabled,
          thumbnailDataUrl: thumbDataUrl || undefined,
        },
      });
      createdId = createdRes.video.id;

      const uploaded = await uploadRawVideoFile({
        videoId: createdId,
        file: videoFile,
        token,
        publishAfterUpload: status === 'published',
        onProgress: setUploadProgress,
      });

      resetUploadForm();
      await loadVideos();
      setNotice({
        type: 'ok',
        text:
          uploaded.status === 'published'
            ? `"${uploaded.title}" uploaded and published to ZENZE Videos.`
            : `"${uploaded.title}" uploaded and saved as a draft. Preview it anytime before publishing.`,
      });
    } catch (err) {
      // Clean up orphaned draft metadata if binary upload failed immediately
      if (createdId) {
        await apiRequest(`/api/admin/videos/${createdId}`, { method: 'DELETE', token }).catch(() => {});
      }
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to upload video. Please try again.',
      });
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const openEditModal = (video: ZenzeAdminVideoItem) => {
    setEditingVideo(video);
    setEditTitle(video.title);
    setEditDescription(video.description);
    setEditCategory(video.category);
    setEditStatus(video.status);
    setEditEnabled(video.isEnabled);
    setEditVideoFile(null);
    setEditThumbDataUrl(null);
    setEditRemoveThumb(false);
    setEditUploadProgress(0);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVideo) return;
    setNotice(null);

    if (editTitle.trim().length < 2) {
      setNotice({ type: 'err', text: 'Video title must be at least 2 characters.' });
      return;
    }

    setEditSaving(true);
    try {
      if (editVideoFile) {
        const err = validateSelectedVideoFile(editVideoFile, maxUploadMb);
        if (err) throw new Error(err);
        await uploadRawVideoFile({
          videoId: editingVideo.id,
          file: editVideoFile,
          token,
          onProgress: setEditUploadProgress,
        });
      }

      if (editRemoveThumb) {
        await apiRequest(`/api/admin/videos/${editingVideo.id}/thumbnail`, {
          method: 'PUT',
          token,
          body: { remove: true },
        });
      } else if (editThumbDataUrl) {
        await apiRequest(`/api/admin/videos/${editingVideo.id}/thumbnail`, {
          method: 'PUT',
          token,
          body: { thumbnailDataUrl: editThumbDataUrl },
        });
      }

      await apiRequest(`/api/admin/videos/${editingVideo.id}`, {
        method: 'PATCH',
        token,
        body: {
          title: editTitle.trim(),
          description: editDescription.trim(),
          category: editCategory,
          status: editStatus,
          isEnabled: editEnabled,
        },
      });

      setEditingVideo(null);
      await loadVideos();
      setNotice({ type: 'ok', text: `Updated "${editTitle.trim()}".` });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save video changes.',
      });
    } finally {
      setEditSaving(false);
      setEditUploadProgress(0);
    }
  };

  const handleQuickToggle = async (
    video: ZenzeAdminVideoItem,
    patch: { status?: VideoStatus; isEnabled?: boolean }
  ) => {
    setNotice(null);
    try {
      await apiRequest(`/api/admin/videos/${video.id}`, {
        method: 'PATCH',
        token,
        body: patch,
      });
      await loadVideos();
      if (patch.status) {
        setNotice({
          type: 'ok',
          text:
            patch.status === 'published'
              ? `"${video.title}" is now published.`
              : `"${video.title}" moved to draft.`,
        });
      } else if (patch.isEnabled !== undefined) {
        setNotice({
          type: 'ok',
          text: patch.isEnabled
            ? `"${video.title}" visibility enabled.`
            : `"${video.title}" hidden from customers.`,
        });
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update video status.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget) return;
    setDeletingBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/videos/${deletingTarget.id}`, {
        method: 'DELETE',
        token,
      });
      const removedTitle = deletingTarget.title;
      setDeletingTarget(null);
      await loadVideos();
      setNotice({ type: 'ok', text: `Deleted "${removedTitle}" and removed its stored media files.` });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete video.',
      });
    } finally {
      setDeletingBusy(false);
    }
  };

  const publishedCount = videos.filter((v) => v.status === 'published' && v.isEnabled).length;
  const draftCount = videos.filter((v) => v.status === 'draft').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
            <Film className="w-5 h-5 text-[#8C1D2F]" />
            <span>Video Management</span>
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-1">
            Upload MP4 or WebM videos (up to {maxUploadMb} MB each), preview drafts privately, and publish to ZENZE Videos.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-md bg-[#EFECE6] dark:bg-[#1E1E24] font-medium">
            {videos.length} Total · {publishedCount} Live · {draftCount} Draft
          </span>
          <button
            type="button"
            onClick={() => setShowUploadForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white font-semibold cursor-pointer"
          >
            {showUploadForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showUploadForm ? 'Hide Upload Form' : 'Upload New Video'}</span>
          </button>
        </div>
      </div>

      {/* Notice */}
      {notice && (
        <div
          className={`p-3 rounded-lg text-xs flex items-center justify-between gap-2 ${
            notice.type === 'ok'
              ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
              : 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {notice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-1 rounded hover:bg-black/10 cursor-pointer shrink-0"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Upload Form */}
      {showUploadForm && (
        <form
          onSubmit={handleCreateAndUpload}
          className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-5 text-xs"
        >
          <div className="flex items-center justify-between border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
            <h3 className="text-sm font-semibold">Upload a New Video</h3>
            <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              MP4 / WebM only · Max {maxUploadMb} MB
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Form fields */}
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1">
                  <span className="font-medium">Video Title *</span>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Festive Silk Collection Film"
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-medium">Category *</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as VideoCategory)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  >
                    {VIDEO_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-medium">Short Description</span>
                <textarea
                  rows={2}
                  maxLength={800}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the outfits, fabric, or promotion featured in this video..."
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <span className="font-medium block">Video File (MP4 / WebM) *</span>
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept=".mp4,.webm,video/mp4,video/webm"
                    onChange={handleVideoFilePicked}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    disabled={uploading}
                    className="w-full px-3 py-2.5 rounded-lg border border-dashed border-[#C9C2B6] dark:border-[#3A3A42] hover:border-[#8C1D2F] bg-[#FAF9F7] dark:bg-[#0E0E10] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-[#8C1D2F] shrink-0" />
                    <span className="truncate">
                      {videoFile ? `${videoFile.name} (${formatVideoFileSize(videoFile.size)})` : 'Select Video File'}
                    </span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <span className="font-medium block">Custom Thumbnail (Optional)</span>
                  <input
                    ref={thumbInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleThumbFilePicked}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => thumbInputRef.current?.click()}
                    disabled={uploading}
                    className="w-full px-3 py-2.5 rounded-lg border border-dashed border-[#C9C2B6] dark:border-[#3A3A42] hover:border-[#8C1D2F] bg-[#FAF9F7] dark:bg-[#0E0E10] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-[#8C1D2F] shrink-0" />
                    <span className="truncate">
                      {thumbFile ? thumbFile.name : 'Upload Thumbnail (JPG/PNG/WebP)'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <span className="font-medium">Save As:</span>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as VideoStatus)}
                    className="px-2.5 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  >
                    <option value="draft">Draft (Admin Only)</option>
                    <option value="published">Published (Live)</option>
                  </select>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isEnabled}
                    onChange={(e) => setIsEnabled(e.target.checked)}
                    className="accent-[#8C1D2F]"
                  />
                  <span>Visibility Enabled</span>
                </label>
              </div>
            </div>

            {/* Right: Live Local Preview Before Uploading */}
            <div className="lg:col-span-5 space-y-2">
              <div className="font-medium text-[#141413] dark:text-[#F5F3EE]">
                Preview Before Publishing
              </div>
              {videoPreviewUrl ? (
                <div className="space-y-2">
                  <div className="relative aspect-video rounded-lg overflow-hidden bg-black border border-[#E8E4DC] dark:border-[#27272C]">
                    <video
                      src={videoPreviewUrl}
                      poster={thumbDataUrl || undefined}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                    Local preview ready. Nothing is visible to customers until published and enabled.
                  </p>
                </div>
              ) : (
                <div className="aspect-video rounded-lg border border-dashed border-[#D8D1C5] dark:border-[#303038] bg-[#FAF9F7] dark:bg-[#0E0E10] flex flex-col items-center justify-center p-4 text-center gap-2">
                  {thumbDataUrl ? (
                    <img
                      src={thumbDataUrl}
                      alt="Selected thumbnail preview"
                      className="w-full h-full object-cover rounded-md"
                    />
                  ) : (
                    <>
                      <Film className="w-7 h-7 text-[#8C1D2F]/70" />
                      <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                        Select an MP4 or WebM video to preview it here before uploading.
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-medium">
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
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
            <button
              type="button"
              disabled={uploading}
              onClick={resetUploadForm}
              className="px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer disabled:opacity-50"
            >
              Reset
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Uploading ({uploadProgress}%)...</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>{status === 'published' ? 'Upload & Publish' : 'Upload as Draft'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search videos by title or description..."
            className="w-full pl-8 pr-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
          />
        </div>

        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
        >
          <option value="All">All Categories</option>
          {VIDEO_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => loadVideos()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Video Library Grid */}
      {loading ? (
        <div className="p-10 text-center text-xs text-[#6B6862] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading uploaded videos...</span>
        </div>
      ) : filteredVideos.length === 0 ? (
        <div className="p-10 rounded-xl border border-dashed border-[#D8D1C5] dark:border-[#303038] bg-white dark:bg-[#16161A] text-center space-y-2">
          <Film className="w-8 h-8 mx-auto text-[#8C1D2F]/60" />
          <p className="text-sm font-semibold">
            {videos.length === 0 ? 'No videos uploaded yet' : 'No videos match your filter'}
          </p>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            {videos.length === 0
              ? 'Use the upload form above to add your first ZENZE video.'
              : 'Try clearing your search or selecting All Categories.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredVideos.map((v) => {
            const isLive = v.status === 'published' && v.isEnabled;
            return (
              <div
                key={v.id}
                className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-hidden flex flex-col text-xs"
              >
                {/* Thumbnail */}
                <button
                  type="button"
                  onClick={() => v.hasVideo && setPreviewVideo(v)}
                  className="relative aspect-video bg-[#121215] overflow-hidden group cursor-pointer"
                  aria-label={`Preview ${v.title}`}
                >
                  {v.adminThumbnailUrl ? (
                    <img
                      src={v.adminThumbnailUrl}
                      alt={v.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#1C1917] to-[#2B1218] flex items-center justify-center">
                      <Film className="w-8 h-8 text-[#D4B475]/60" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/30 group-hover:bg-black/45 flex items-center justify-center transition-colors">
                    <span className="w-11 h-11 rounded-full bg-[#8C1D2F]/90 text-white flex items-center justify-center shadow-lg">
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </span>
                  </div>
                  <div className="absolute top-2 left-2 flex flex-wrap gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                        isLive
                          ? 'bg-[#166534] text-white'
                          : v.status === 'published' && !v.isEnabled
                            ? 'bg-[#92400E] text-white'
                            : 'bg-[#141413]/85 text-[#F5F3EE]'
                      }`}
                    >
                      {isLive ? 'Published' : v.status === 'published' ? 'Hidden' : 'Draft'}
                    </span>
                  </div>
                </button>

                {/* Info */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[10px] uppercase tracking-wider font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                      {v.category}
                    </div>
                    <h4 className="font-semibold text-sm text-[#141413] dark:text-[#F5F3EE] line-clamp-1">
                      {v.title}
                    </h4>
                    {v.description && (
                      <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] line-clamp-2">
                        {v.description}
                      </p>
                    )}
                    <div className="text-[11px] text-[#8E8980] font-mono-tabular pt-1">
                      {formatVideoFileSize(v.videoSizeBytes)} ·{' '}
                      {new Date(v.createdAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-[#E8E4DC] dark:border-[#27272C]">
                    <button
                      type="button"
                      onClick={() => setPreviewVideo(v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>Preview</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleQuickToggle(v, {
                          status: v.status === 'published' ? 'draft' : 'published',
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
                    >
                      <span>{v.status === 'published' ? 'Unpublish' : 'Publish'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickToggle(v, { isEnabled: !v.isEnabled })}
                      title={v.isEnabled ? 'Disable visibility' : 'Enable visibility'}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
                    >
                      {v.isEnabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeletingTarget(v)}
                      title="Delete video"
                      className="ml-auto inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-[#DC2626]/40 text-[#DC2626] hover:bg-[#FEE2E2]/60 dark:hover:bg-[#451A1A]/50 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Admin Preview Modal */}
      {previewVideo && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-4xl rounded-xl bg-[#111113] border border-[#27272C] overflow-hidden text-white">
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-[#D4B475] font-semibold">
                  {previewVideo.category} · {previewVideo.status.toUpperCase()}
                  {!previewVideo.isEnabled ? ' · HIDDEN' : ''}
                </p>
                <h3 className="font-display text-lg font-semibold truncate">{previewVideo.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewVideo(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-md hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4">
              {previewVideo.adminStreamUrl ? (
                <ZenzeVideoPlayer
                  src={previewVideo.adminStreamUrl}
                  poster={previewVideo.adminThumbnailUrl}
                  title={previewVideo.title}
                />
              ) : (
                <p className="text-xs text-white/70 p-8 text-center">No video file uploaded.</p>
              )}
              {previewVideo.description && (
                <p className="mt-3 text-xs text-white/75 leading-relaxed">{previewVideo.description}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit / Replace Modal */}
      {editingVideo && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-5 sm:p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
              <h3 className="font-display text-xl font-semibold">Edit Video</h3>
              <button
                type="button"
                onClick={() => setEditingVideo(null)}
                className="p-1.5 rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="font-medium">Title *</span>
              <input
                type="text"
                required
                maxLength={140}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-medium">Category *</span>
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value as VideoCategory)}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                {VIDEO_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-medium">Description</span>
              <textarea
                rows={3}
                maxLength={800}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium">Status</span>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as VideoStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </label>

              <label className="flex items-center gap-2 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editEnabled}
                  onChange={(e) => setEditEnabled(e.target.checked)}
                  className="accent-[#8C1D2F]"
                />
                <span>Visible to customers</span>
              </label>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <span className="font-medium block">Replace Video File (Optional)</span>
              <input
                ref={editVideoInputRef}
                type="file"
                accept=".mp4,.webm,video/mp4,video/webm"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const err = validateSelectedVideoFile(file, maxUploadMb);
                  if (err) {
                    setNotice({ type: 'err', text: err });
                    e.target.value = '';
                    return;
                  }
                  setEditVideoFile(file);
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => editVideoInputRef.current?.click()}
                className="w-full px-3 py-2 rounded-lg border border-dashed border-[#C9C2B6] dark:border-[#3A3A42] hover:border-[#8C1D2F] flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#8C1D2F]" />
                <span className="truncate">
                  {editVideoFile
                    ? `Replace with: ${editVideoFile.name} (${formatVideoFileSize(editVideoFile.size)})`
                    : `Keep current (${editingVideo.videoFileName || 'uploaded video'})`}
                </span>
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="font-medium block">Replace Thumbnail (Optional)</span>
              <input
                ref={editThumbInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const err = validateSelectedThumbnail(file);
                  if (err) {
                    setNotice({ type: 'err', text: err });
                    e.target.value = '';
                    return;
                  }
                  const dataUrl = await readFileAsDataUrl(file);
                  setEditThumbDataUrl(dataUrl);
                  setEditRemoveThumb(false);
                }}
                className="hidden"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => editThumbInputRef.current?.click()}
                  className="flex-1 px-3 py-2 rounded-lg border border-dashed border-[#C9C2B6] dark:border-[#3A3A42] hover:border-[#8C1D2F] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#8C1D2F]" />
                  <span>{editThumbDataUrl ? 'New Thumbnail Selected' : 'Upload New Thumbnail'}</span>
                </button>
                {editingVideo.hasThumbnail && !editRemoveThumb && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditRemoveThumb(true);
                      setEditThumbDataUrl(null);
                    }}
                    className="px-3 py-2 rounded-lg border border-[#DC2626]/40 text-[#DC2626] cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            {editSaving && editVideoFile && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span>Uploading replacement video...</span>
                  <span className="font-mono-tabular">{editUploadProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#EFECE6] dark:bg-[#27272C] overflow-hidden">
                  <div className="h-full bg-[#8C1D2F]" style={{ width: `${editUploadProgress}%` }} />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                disabled={editSaving}
                onClick={() => setEditingVideo(null)}
                className="px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {editSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Changes</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-[#DC2626]/40 bg-white dark:bg-[#16161A] p-5 sm:p-6 space-y-4 text-xs">
            <h3 className="font-display text-xl font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
              Delete Video?
            </h3>
            <p className="text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
              Permanently delete <strong>&ldquo;{deletingTarget.title}&rdquo;</strong> and remove its video and thumbnail files from server storage? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {deletingBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
