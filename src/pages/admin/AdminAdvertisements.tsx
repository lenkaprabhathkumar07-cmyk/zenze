import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Images,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest } from '../../lib/api';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import {
  createAdvertisementInSupabase,
  deleteAdvertisementFromSupabase,
  fetchAdminAdvertisementsFromSupabase,
  reorderAdvertisementsInSupabase,
  updateAdvertisementInSupabase,
} from '../../lib/supabaseAdmin';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import {
  ALLOWED_MEDIA_ACCEPT,
  MAX_UPLOAD_FILE_BYTES,
  formatUploadFileSize,
  isVideoMediaUrl,
  validateUploadFileClient,
} from '../../shared/mediaUpload';
import type { LandingAdvertisementRecord } from '../../shared/types';

interface Props {
  token: string;
  onRefresh?: () => Promise<void> | void;
}

const MAX_IMAGE_BYTES = MAX_UPLOAD_FILE_BYTES; // 500 MB

function validateImageFile(file: File): string | null {
  const res = validateUploadFileClient(file, 'image_or_video');
  return res.ok ? null : res.error;
}

export function AdminAdvertisements({ token, onRefresh }: Props) {
  const [ads, setAds] = useState<LandingAdvertisementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [reordering, setReordering] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // New ad draft state (allows previewing before uploading/activating)
  const [draftFile, setDraftFile] = useState<File | null>(null);
  const [draftDataUrl, setDraftDataUrl] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftActive, setDraftActive] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  // Inline label editing
  const [editingTitleId, setEditingTitleId] = useState<number | null>(null);
  const [editingTitleValue, setEditingTitleValue] = useState('');

  // Replace image tracking
  const [replaceTargetId, setReplaceTargetId] = useState<number | null>(null);

  // Preview & Delete confirmation modals
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLabel, setPreviewLabel] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<LandingAdvertisementRecord | null>(null);

  const newFileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);

  const loadAds = useCallback(async () => {
    setLoading(true);
    try {
      if (isSupabaseConfigured()) {
        const list = await fetchAdminAdvertisementsFromSupabase();
        setAds(list);
        return;
      }
      const res = await apiRequest<{ advertisements: LandingAdvertisementRecord[] }>(
        '/api/admin/advertisements',
        { token }
      );
      setAds(res.advertisements || []);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load advertisements.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadAds().catch(() => {});
  }, [loadAds]);

  const handleDraftFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);

    const err = validateImageFile(file);
    if (err) {
      setNotice({ type: 'err', text: err });
      return;
    }

    try {
      const previewObjectUrl = URL.createObjectURL(file);
      setDraftFile(file);
      setDraftDataUrl((prev) => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return previewObjectUrl;
      });
      setUploadState(null);
    } catch (readErr) {
      setNotice({
        type: 'err',
        text: readErr instanceof Error ? readErr.message : 'Failed to preview media file.',
      });
    }
  };

  const clearDraft = () => {
    setDraftFile(null);
    setDraftDataUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return null;
    });
    setDraftTitle('');
    setDraftActive(false);
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftDataUrl || !draftFile) {
      setNotice({ type: 'err', text: 'Please select an advertisement image or video to upload.' });
      return;
    }
    setNotice(null);
    setSavingDraft(true);
    try {
      const uploadRes = await uploadMediaFile({
        file: draftFile,
        token,
        endpoint: '/api/admin/advertisements/upload',
        purpose: 'advertisement',
        allowedKind: 'image_or_video',
        onProgress: (state) => setUploadState(state),
      });
      let createdAd: LandingAdvertisementRecord;
      let nextList: LandingAdvertisementRecord[];
      if (isSupabaseConfigured()) {
        const createRes = await createAdvertisementInSupabase({
          imageUrl: uploadRes.url,
          title: draftTitle.trim(),
          isActive: draftActive,
        });
        createdAd = createRes.advertisement;
        nextList = createRes.advertisements;
      } else {
        const createRes = await apiRequest<{
          advertisement: LandingAdvertisementRecord;
          advertisements: LandingAdvertisementRecord[];
        }>('/api/admin/advertisements', {
          method: 'POST',
          token,
          body: {
            imageUrl: uploadRes.url,
            title: draftTitle.trim(),
            isActive: draftActive,
          },
        });
        createdAd = createRes.advertisement;
        nextList = createRes.advertisements || [];
      }
      setAds(nextList);
      clearDraft();
      if (onRefresh) {
        await onRefresh();
      }
      setNotice({
        type: 'ok',
        text: createdAd.isActive
          ? 'Advertisement uploaded and published to the landing page slider.'
          : 'Advertisement saved as inactive draft. Preview it and toggle Active when ready.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to add advertisement.',
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleToggleActive = async (ad: LandingAdvertisementRecord) => {
    setNotice(null);
    setBusyId(ad.id);
    try {
      let nextList: LandingAdvertisementRecord[];
      if (isSupabaseConfigured()) {
        nextList = await updateAdvertisementInSupabase(ad.id, { isActive: !ad.isActive });
      } else {
        const res = await apiRequest<{ advertisements: LandingAdvertisementRecord[] }>(
          `/api/admin/advertisements/${ad.id}`,
          {
            method: 'PUT',
            token,
            body: { isActive: !ad.isActive },
          }
        );
        nextList = res.advertisements || [];
      }
      setAds(nextList);
      if (onRefresh) {
        await onRefresh();
      }
      setNotice({
        type: 'ok',
        text: !ad.isActive
          ? 'Advertisement activated and is now visible on the landing page.'
          : 'Advertisement deactivated and hidden from the landing page.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update advertisement status.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleStartEditTitle = (ad: LandingAdvertisementRecord) => {
    setEditingTitleId(ad.id);
    setEditingTitleValue(ad.title || '');
  };

  const handleSaveTitle = async (id: number) => {
    setNotice(null);
    setBusyId(id);
    try {
      let nextList: LandingAdvertisementRecord[];
      if (isSupabaseConfigured()) {
        nextList = await updateAdvertisementInSupabase(id, { title: editingTitleValue.trim() });
      } else {
        const res = await apiRequest<{ advertisements: LandingAdvertisementRecord[] }>(
          `/api/admin/advertisements/${id}`,
          {
            method: 'PUT',
            token,
            body: { title: editingTitleValue.trim() },
          }
        );
        nextList = res.advertisements || [];
      }
      setAds(nextList);
      setEditingTitleId(null);
      if (onRefresh) {
        await onRefresh();
      }
      setNotice({ type: 'ok', text: 'Internal label updated.' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update label.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const triggerReplaceImage = (id: number) => {
    setReplaceTargetId(id);
    replaceFileInputRef.current?.click();
  };

  const handleReplaceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetId = replaceTargetId;
    setReplaceTargetId(null);
    if (!file || !targetId) return;

    setNotice(null);
    const err = validateImageFile(file);
    if (err) {
      setNotice({ type: 'err', text: err });
      return;
    }

    setBusyId(targetId);
    try {
      const uploadRes = await uploadMediaFile({
        file,
        token,
        endpoint: '/api/admin/advertisements/upload',
        purpose: 'advertisement',
        allowedKind: 'image_or_video',
        onProgress: (state) => setUploadState(state),
      });
      let nextList: LandingAdvertisementRecord[];
      if (isSupabaseConfigured()) {
        nextList = await updateAdvertisementInSupabase(targetId, { imageUrl: uploadRes.url });
      } else {
        const updateRes = await apiRequest<{ advertisements: LandingAdvertisementRecord[] }>(
          `/api/admin/advertisements/${targetId}`,
          {
            method: 'PUT',
            token,
            body: { imageUrl: uploadRes.url },
          }
        );
        nextList = updateRes.advertisements || [];
      }
      setAds(nextList);
      if (onRefresh) {
        await onRefresh();
      }
      setNotice({ type: 'ok', text: 'Advertisement media replaced successfully.' });
    } catch (replaceErr) {
      setNotice({
        type: 'err',
        text: replaceErr instanceof Error ? replaceErr.message : 'Failed to replace advertisement media.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const swapIndex = index + direction;
    if (swapIndex < 0 || swapIndex >= ads.length) return;
    const reordered = [...ads];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(swapIndex, 0, moved);
    const previousAds = ads;
    setAds(reordered);
    setReordering(true);
    setNotice(null);
    try {
      let nextList: LandingAdvertisementRecord[];
      if (isSupabaseConfigured()) {
        nextList = await reorderAdvertisementsInSupabase(reordered.map((a) => a.id));
      } else {
        const res = await apiRequest<{ advertisements: LandingAdvertisementRecord[] }>(
          '/api/admin/advertisements/reorder',
          {
            method: 'POST',
            token,
            body: { orderedIds: reordered.map((a) => a.id) },
          }
        );
        nextList = res.advertisements || [];
      }
      setAds(nextList);
      if (onRefresh) {
        await onRefresh();
      }
      setNotice({ type: 'ok', text: 'Display order updated.' });
    } catch (err) {
      setAds(previousAds);
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update display order.',
      });
    } finally {
      setReordering(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    setBusyId(id);
    setNotice(null);
    try {
      let nextList: LandingAdvertisementRecord[];
      if (isSupabaseConfigured()) {
        nextList = await deleteAdvertisementFromSupabase(id);
      } else {
        const res = await apiRequest<{ advertisements: LandingAdvertisementRecord[] }>(
          `/api/admin/advertisements/${id}`,
          {
            method: 'DELETE',
            token,
          }
        );
        nextList = res.advertisements || [];
      }
      setAds(nextList);
      if (onRefresh) {
        await onRefresh();
      }
      setNotice({ type: 'ok', text: 'Advertisement deleted permanently.' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete advertisement.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = ads.filter((a) => a.isActive).length;
  const inactiveCount = ads.length - activeCount;

  return (
    <div className="space-y-6">
      {/* Hidden input for replacing an existing advertisement image */}
      <input
        ref={replaceFileInputRef}
        type="file"
        accept={ALLOWED_MEDIA_ACCEPT}
        className="hidden"
        onChange={handleReplaceFileSelected}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#141413] dark:text-[#FAF9F7]">
            Advertisement Management
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#57544F] dark:text-[#A39F97]">
            Upload and manage image-only advertisements displayed in the ZENZE landing page slider. Active slides rotate automatically every 4 seconds with no text overlays.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadAds()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 min-h-[38px] px-3.5 rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] text-xs font-medium text-[#141413] dark:text-[#FAF9F7] hover:bg-[#F3F0EA] dark:hover:bg-[#1E1E24] transition-colors shrink-0 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#7A756C] dark:text-[#9A958C]">Total Uploaded</p>
          <p className="mt-1 font-display text-2xl font-semibold text-[#141413] dark:text-[#FAF9F7]">{ads.length}</p>
        </div>
        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#7A756C] dark:text-[#9A958C]">Active on Landing Page</p>
          <p className="mt-1 font-display text-2xl font-semibold text-[#15803D] dark:text-[#4ADE80]">{activeCount}</p>
        </div>
        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#7A756C] dark:text-[#9A958C]">Inactive / Draft</p>
          <p className="mt-1 font-display text-2xl font-semibold text-[#57544F] dark:text-[#B5B0A8]">{inactiveCount}</p>
        </div>
      </div>

      {/* Notice Banner */}
      {notice && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-lg border text-xs ${
            notice.type === 'ok'
              ? 'bg-[#ECFDF5] dark:bg-[#0D281E] border-[#A7F3D0] dark:border-[#1E563E] text-[#065F46] dark:text-[#6EE7B7]'
              : 'bg-[#FEE2E2] dark:bg-[#451A1A] border-[#FECACA] dark:border-[#7F1D1D] text-[#991B1B] dark:text-[#FCA5A5]'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Upload New Advertisement Card */}
      <form
        onSubmit={handleCreateAd}
        className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#141413] dark:bg-[#FAF9F7] text-[#FAF9F7] dark:text-[#141413] flex items-center justify-center shrink-0">
            <Plus className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#141413] dark:text-[#FAF9F7]">Add New Advertisement</h3>
            <p className="text-[11px] text-[#7A756C] dark:text-[#9A958C]">
              JPEG, PNG, WebP, GIF, MP4, WebM, or MOV up to 500 MB. Preview before publishing to the landing page.
            </p>
          </div>
        </div>

        <input
          ref={newFileInputRef}
          type="file"
          accept={ALLOWED_MEDIA_ACCEPT}
          className="hidden"
          onChange={handleDraftFileSelected}
        />

        {uploadState && (
          <UploadStatusIndicator state={uploadState} onDismiss={() => setUploadState(null)} />
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Image/Video Drop/Preview Area */}
          <div className="lg:col-span-5">
            {draftDataUrl ? (
              <div className="space-y-2.5">
                <div className="relative rounded-xl overflow-hidden border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#0B0B0D] aspect-[4/5] max-h-[300px] w-full flex items-center justify-center">
                  {draftFile && isVideoMediaUrl(draftFile.name) ? (
                    <video
                      src={draftDataUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <img
                      src={draftDataUrl}
                      alt="Draft advertisement preview"
                      className="w-full h-full object-contain"
                    />
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#57544F] dark:text-[#A39F97]">
                  <span className="truncate">
                    {draftFile?.name}
                    {draftFile ? ` · ${formatUploadFileSize(draftFile.size)}` : ''}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewUrl(draftDataUrl);
                        setPreviewLabel('Draft Preview (Customer View)');
                      }}
                      className="inline-flex items-center gap-1 text-[#141413] dark:text-[#FAF9F7] underline underline-offset-2 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => newFileInputRef.current?.click()}
                      className="text-[#141413] dark:text-[#FAF9F7] underline underline-offset-2 cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => newFileInputRef.current?.click()}
                className="w-full aspect-[4/3] max-h-[240px] rounded-xl border-2 border-dashed border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] hover:border-[#141413] dark:hover:border-[#FAF9F7] transition-colors flex flex-col items-center justify-center gap-2.5 p-6 text-center cursor-pointer"
              >
                <div className="w-11 h-11 rounded-full bg-[#EAE6DE] dark:bg-[#1E1E24] flex items-center justify-center text-[#141413] dark:text-[#FAF9F7]">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#141413] dark:text-[#FAF9F7]">
                    Click to select advertisement image or video
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#7A756C] dark:text-[#9A958C]">
                    JPG, PNG, WebP, GIF, MP4, WebM, or MOV · Max 500 MB
                  </p>
                </div>
              </button>
            )}
          </div>

          {/* Options */}
          <div className="lg:col-span-7 space-y-4">
            <div>
              <label
                htmlFor="admin-ad-internal-label"
                className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57544F] dark:text-[#B5B0A8] mb-1.5"
              >
                Internal Admin Label (Optional)
              </label>
              <input
                id="admin-ad-internal-label"
                type="text"
                maxLength={120}
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="e.g., Festive Collection Banner (never shown to customers)"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#FAF9F7] placeholder:text-[#8E8980] focus:outline-none focus:border-[#141413] dark:focus:border-[#FAF9F7]"
              />
              <p className="mt-1 text-[11px] text-[#7A756C] dark:text-[#9A958C]">
                For your reference in Admin only. Customer landing page displays the image with zero text overlays.
              </p>
            </div>

            <label className="flex items-start gap-3 p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] cursor-pointer">
              <input
                type="checkbox"
                checked={draftActive}
                onChange={(e) => setDraftActive(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#141413] dark:accent-[#FAF9F7]"
              />
              <div className="text-xs">
                <p className="font-semibold text-[#141413] dark:text-[#FAF9F7]">
                  Publish immediately on landing page
                </p>
                <p className="mt-0.5 text-[11px] text-[#7A756C] dark:text-[#9A958C]">
                  Leave unchecked to save as an inactive draft so you can preview it before activating.
                </p>
              </div>
            </label>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={savingDraft || !draftDataUrl}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-lg bg-[#141413] dark:bg-[#FAF9F7] text-[#FAF9F7] dark:text-[#141413] text-xs font-semibold uppercase tracking-[0.14em] hover:opacity-90 transition-opacity disabled:opacity-45 cursor-pointer"
              >
                {savingDraft ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    Save Advertisement
                  </>
                )}
              </button>
              {draftDataUrl && (
                <button
                  type="button"
                  onClick={clearDraft}
                  disabled={savingDraft}
                  className="min-h-[42px] px-4 rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] hover:text-[#141413] dark:hover:text-[#FAF9F7] cursor-pointer"
                >
                  Clear Selection
                </button>
              )}
            </div>
          </div>
        </div>
      </form>

      {/* Uploaded Advertisements List */}
      <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Images className="w-4 h-4 text-[#141413] dark:text-[#FAF9F7]" />
            <h3 className="text-sm font-semibold text-[#141413] dark:text-[#FAF9F7]">
              Uploaded Advertisements ({ads.length})
            </h3>
          </div>
          {reordering && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#7A756C] dark:text-[#9A958C]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Saving order...
            </span>
          )}
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#7A756C]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading advertisements...</span>
          </div>
        ) : ads.length === 0 ? (
          <div className="py-12 px-4 rounded-xl border border-dashed border-[#D4CFC5] dark:border-[#2C2C33] text-center space-y-2">
            <Images className="w-7 h-7 mx-auto text-[#8E8980]" />
            <p className="text-sm font-medium text-[#141413] dark:text-[#FAF9F7]">
              No advertisements uploaded yet
            </p>
            <p className="text-xs text-[#7A756C] dark:text-[#9A958C] max-w-md mx-auto">
              Until you upload and activate at least one image, the customer landing page displays a clean empty frame with no sample imagery or text.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {ads.map((ad, index) => {
              const isBusy = busyId === ad.id;
              return (
                <div
                  key={ad.id}
                  className="flex flex-col md:flex-row md:items-center gap-4 p-3.5 sm:p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  {/* Thumbnail Preview */}
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewUrl(ad.imageUrl);
                      setPreviewLabel(ad.title || `Advertisement #${index + 1}`);
                    }}
                    className="relative w-full md:w-36 h-40 md:h-28 rounded-lg overflow-hidden border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#0B0B0D] shrink-0 group cursor-pointer"
                    title="Click to preview how customers see this image"
                  >
                    {isVideoMediaUrl(ad.imageUrl) ? (
                      <video
                        src={ad.imageUrl}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <img
                        src={ad.imageUrl}
                        alt={ad.title || `Advertisement ${index + 1}`}
                        className="w-full h-full object-contain"
                      />
                    )}
                    <span className="sr-only">Preview advertisement {index + 1}</span>
                  </button>

                  {/* Metadata & Internal Label */}
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#EAE6DE] dark:bg-[#1E1E24] text-[11px] font-mono-tabular font-semibold text-[#141413] dark:text-[#FAF9F7]">
                        Order #{index + 1}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          ad.isActive
                            ? 'bg-[#DCFCE7] dark:bg-[#0D281E] text-[#166534] dark:text-[#4ADE80]'
                            : 'bg-[#E5E2DB] dark:bg-[#232329] text-[#57544F] dark:text-[#9A958C]'
                        }`}
                      >
                        {ad.isActive ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        {ad.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    {editingTitleId === ad.id ? (
                      <div className="flex items-center gap-2 max-w-md">
                        <input
                          type="text"
                          maxLength={120}
                          value={editingTitleValue}
                          onChange={(e) => setEditingTitleValue(e.target.value)}
                          placeholder="Internal admin label"
                          className="flex-1 min-h-[34px] px-2.5 text-xs rounded-md border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7]"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveTitle(ad.id)}
                          disabled={isBusy}
                          className="min-h-[34px] px-2.5 rounded-md bg-[#141413] dark:bg-[#FAF9F7] text-[#FAF9F7] dark:text-[#141413] text-xs cursor-pointer"
                          aria-label="Save label"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTitleId(null)}
                          className="min-h-[34px] px-2 rounded-md border border-[#D4CFC5] dark:border-[#2C2C33] text-xs cursor-pointer"
                          aria-label="Cancel label edit"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-[#141413] dark:text-[#FAF9F7] truncate">
                          {ad.title || `Advertisement #${ad.id}`}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleStartEditTitle(ad)}
                          className="p-1 text-[#7A756C] hover:text-[#141413] dark:hover:text-[#FAF9F7] cursor-pointer"
                          title="Edit internal label"
                          aria-label="Edit internal label"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <p className="text-[11px] text-[#7A756C] dark:text-[#9A958C]">
                      Image-only slide · Label is visible to Admins only
                    </p>
                  </div>

                  {/* Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {/* Ordering */}
                    <div className="inline-flex rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => handleMove(index, -1)}
                        disabled={index === 0 || reordering || isBusy}
                        className="min-h-[36px] min-w-[34px] flex items-center justify-center bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7] hover:bg-[#EAE6DE] dark:hover:bg-[#222228] disabled:opacity-35 cursor-pointer"
                        title="Move earlier"
                        aria-label="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(index, 1)}
                        disabled={index === ads.length - 1 || reordering || isBusy}
                        className="min-h-[36px] min-w-[34px] flex items-center justify-center border-l border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#FAF9F7] hover:bg-[#EAE6DE] dark:hover:bg-[#222228] disabled:opacity-35 cursor-pointer"
                        title="Move later"
                        aria-label="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Preview */}
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewUrl(ad.imageUrl);
                        setPreviewLabel(ad.title || `Advertisement #${index + 1}`);
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FFFFFF] dark:bg-[#16161A] text-xs font-medium text-[#141413] dark:text-[#FAF9F7] hover:bg-[#EAE6DE] dark:hover:bg-[#222228] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Preview</span>
                    </button>

                    {/* Replace Image */}
                    <button
                      type="button"
                      onClick={() => triggerReplaceImage(ad.id)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] bg-[#FFFFFF] dark:bg-[#16161A] text-xs font-medium text-[#141413] dark:text-[#FAF9F7] hover:bg-[#EAE6DE] dark:hover:bg-[#222228] disabled:opacity-50 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Replace</span>
                    </button>

                    {/* Toggle Active */}
                    <button
                      type="button"
                      onClick={() => handleToggleActive(ad)}
                      disabled={isBusy}
                      className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                        ad.isActive
                          ? 'bg-[#141413] dark:bg-[#FAF9F7] text-[#FAF9F7] dark:text-[#141413]'
                          : 'border border-[#15803D] text-[#15803D] dark:border-[#4ADE80] dark:text-[#4ADE80] hover:bg-[#DCFCE7]/50 dark:hover:bg-[#0D281E]'
                      }`}
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : ad.isActive ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          Deactivate
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          Activate
                        </>
                      )}
                    </button>

                    {/* Delete */}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(ad)}
                      disabled={isBusy}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-[#FECACA] dark:border-[#7F1D1D] text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEE2E2] dark:hover:bg-[#451A1A] disabled:opacity-50 cursor-pointer"
                      title="Delete advertisement"
                      aria-label="Delete advertisement"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Customer View Preview Modal (image-only inside the frame, exact match to landing page) */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-[#27272C] bg-[#0B0B0D] p-4 sm:p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#FAF9F7] truncate">{previewLabel}</p>
                <p className="text-[11px] text-[#9A958C]">
                  Landing page frame preview — zero text overlays appear on top of the image.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[#27272C] text-[#FAF9F7] hover:bg-[#1E1E24] cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="w-full min-h-[260px] max-h-[70dvh] rounded-2xl overflow-hidden border border-[#27272C] bg-[#121216] flex items-center justify-center">
              {isVideoMediaUrl(previewUrl) ? (
                <video
                  src={previewUrl}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full max-h-[70dvh] object-contain"
                />
              ) : (
                <img
                  src={previewUrl}
                  alt="Advertisement preview"
                  className="w-full h-full max-h-[70dvh] object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (in-app, no native confirm) */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="font-display text-xl font-semibold text-[#141413] dark:text-[#FAF9F7]">
                Delete Advertisement?
              </h3>
              <p className="text-xs text-[#57544F] dark:text-[#A39F97] leading-relaxed">
                This will permanently remove{' '}
                <strong className="text-[#141413] dark:text-[#FAF9F7]">
                  {deleteTarget.title || `Advertisement #${deleteTarget.id}`}
                </strong>{' '}
                from the landing page slider and delete its uploaded image.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[38px] px-4 rounded-lg border border-[#D4CFC5] dark:border-[#2C2C33] text-xs font-medium text-[#141413] dark:text-[#FAF9F7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="min-h-[38px] px-4 rounded-lg bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-xs font-semibold cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
