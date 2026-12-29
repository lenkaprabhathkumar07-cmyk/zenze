import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  Layers,
  Palette,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  DesignDetailsEditor,
  createEmptyDesignDetailsDraft,
  designDetailsFromRecord,
  serializeDesignDetailsPayload,
  type DesignDetailsDraft,
} from './DesignDetailsEditor';
import { SmartImage } from '../SmartImage';
import { isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest } from '../../lib/api';
import {
  createTailorDesignInSupabase,
  deleteTailorDesignFromSupabase,
  fetchTailorDesignsFromSupabase,
  updateTailorDesignInSupabase,
  uploadCatalogMediaToSupabase,
} from '../../lib/supabaseCatalog';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from './UploadStatusIndicator';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import { filterApprovedStitchingDesigns } from '../../shared/approvedCatalogue';
import { formatINR } from '../../lib/format';
import type { TailorDesignApprovalStatus, TailorDesignRecord } from '../../shared/types';

interface AdminStitchingDesignsManagerProps {
  token: string;
  onRefresh: () => Promise<void>;
  autoOpenUpload?: boolean;
  onAutoOpenConsumed?: () => void;
}

export function AdminStitchingDesignsManager({
  token,
  onRefresh,
  autoOpenUpload = false,
  onAutoOpenConsumed,
}: AdminStitchingDesignsManagerProps) {
  const [designs, setDesigns] = useState<TailorDesignRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [approvalFilter, setApprovalFilter] = useState<'all' | TailorDesignApprovalStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [designTasksEnabled, setDesignTasksEnabled] = useState<Record<number, boolean>>({});
  const [designSpecialPrices, setDesignSpecialPrices] = useState<Record<number, string>>({});
  const [updatingDesignId, setUpdatingDesignId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TailorDesignRecord | null>(null);

  // Upload new stitching design state (strictly Girls -> Stitching)
  const [showNewDesignForm, setShowNewDesignForm] = useState(autoOpenUpload);
  const [newDesignTitle, setNewDesignTitle] = useState('');
  const [newDesignCategory, setNewDesignCategory] = useState('Anarkali Suit / Gown');
  const [newDesignDesc, setNewDesignDesc] = useState('');
  const [newDesignPrice, setNewDesignPrice] = useState('');
  const [newDesignDays, setNewDesignDays] = useState('10');
  const [newDesignImages, setNewDesignImages] = useState<string[]>([]);
  const [newDesignDetails, setNewDesignDetails] = useState<DesignDetailsDraft>(() =>
    createEmptyDesignDetailsDraft()
  );
  const [newDesignUploading, setNewDesignUploading] = useState(false);
  const [newDesignSaving, setNewDesignSaving] = useState(false);

  // Edit existing stitching design state
  const [editingDesignId, setEditingDesignId] = useState<number | null>(null);
  const [editDesignDraft, setEditDesignDraft] = useState<{
    title: string;
    categoryName: string;
    totalPrice: string;
    estimatedDeliveryDays: string;
    description: string;
    images: string[];
    details: DesignDetailsDraft;
  } | null>(null);
  const [editUploading, setEditUploading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);

  useEffect(() => {
    if (autoOpenUpload) {
      setShowNewDesignForm(true);
      onAutoOpenConsumed?.();
    }
  }, [autoOpenUpload, onAutoOpenConsumed]);

  const loadDesigns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rawDesigns = isSupabaseConfigured()
        ? await fetchTailorDesignsFromSupabase({ includeInactive: true })
        : (
            await apiRequest<{ designs: TailorDesignRecord[] }>('/api/admin/tailor-designs', {
              token,
            })
          ).designs;
      const loaded = filterApprovedStitchingDesigns(Array.isArray(rawDesigns) ? rawDesigns : []);
      setDesigns(loaded);
      setReviewNotes((prev) => {
        const next: Record<number, string> = {};
        for (const d of loaded) {
          next[d.id] = prev[d.id] !== undefined ? prev[d.id] : d.approvalNotes || '';
        }
        return next;
      });
      setDesignTasksEnabled((prev) => {
        const next: Record<number, boolean> = {};
        for (const d of loaded) {
          next[d.id] = prev[d.id] !== undefined ? prev[d.id] : Boolean(d.tasksEnabled);
        }
        return next;
      });
      setDesignSpecialPrices((prev) => {
        const next: Record<number, string> = {};
        for (const d of loaded) {
          next[d.id] =
            prev[d.id] !== undefined
              ? prev[d.id]
              : d.taskCompletionPrice != null
                ? String(d.taskCompletionPrice)
                : '';
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stitching designs.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadDesigns();
  }, [loadDesigns]);

  const visibleDesigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return designs.filter((d) => {
      if (approvalFilter !== 'all' && d.approvalStatus !== approvalFilter) return false;
      if (q) {
        const hay = [d.title, d.designCode, d.categoryName, d.dressType, d.fabricType, d.tailorName]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [designs, approvalFilter, searchQuery]);

  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const handleUploadNewDesignImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setNewDesignUploading(true);
    setError(null);
    try {
      for (let i = 0; i < Math.min(files.length, 6); i++) {
        const file = files[i];
        const uploadedUrl = isSupabaseConfigured()
          ? (await uploadCatalogMediaToSupabase(file, 'stitching')).url
          : (
              await uploadMediaFile({
                file,
                token,
                endpoint: '/api/tailor/upload-image',
                purpose: 'tailor_media',
                allowedKind: 'image_or_video',
                onProgress: (state) => setUploadState(state),
              })
            ).url;
        setNewDesignImages((prev) => [...prev, uploadedUrl].slice(0, 6));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload stitching design media.');
    } finally {
      setNewDesignUploading(false);
      e.target.value = '';
    }
  };

  const handleCreateDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalNum = Number(newDesignPrice);
    if (newDesignTitle.trim().length < 2) {
      setError('Enter a valid stitching design name (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setError('Enter a valid positive price for this stitching design.');
      return;
    }
    if (newDesignImages.length === 0) {
      setError('Please upload at least one photo for this stitching design.');
      return;
    }
    setNewDesignSaving(true);
    setFeedback(null);
    setError(null);
    try {
      const detailsPayload = serializeDesignDetailsPayload(newDesignDetails);
      const bodyPayload = {
        title: newDesignTitle.trim(),
        categoryName: newDesignCategory.trim() || 'Bespoke Dress',
        dressType: newDesignCategory.trim() || 'Bespoke Dress',
        department: 'Womens', // Strictly Girls -> Stitching
        description: newDesignDesc.trim(),
        fabricPrice: 0,
        stitchingCharges: totalNum,
        totalPrice: totalNum,
        estimatedDeliveryDays: Math.max(1, Number(newDesignDays) || 10),
        images: newDesignImages,
        approvalStatus: 'approved',
        isActive: true,
        ...detailsPayload,
      };
      const createdDesign = isSupabaseConfigured()
        ? await createTailorDesignInSupabase(bodyPayload)
        : (
            await apiRequest<{ design: TailorDesignRecord }>('/api/admin/tailor-designs', {
              method: 'POST',
              token,
              body: bodyPayload,
            })
          ).design;
      const res = { design: createdDesign };
      setDesigns((prev) => [res.design, ...prev]);
      setNewDesignTitle('');
      setNewDesignCategory('Anarkali Suit / Gown');
      setNewDesignDesc('');
      setNewDesignPrice('');
      setNewDesignDays('10');
      setNewDesignImages([]);
      setNewDesignDetails(createEmptyDesignDetailsDraft());
      setShowNewDesignForm(false);
      await onRefresh();
      setFeedback(
        `Uploaded "${res.design.title}" strictly to Girls → Stitching. It will never appear in Ready-Made.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish stitching design.');
    } finally {
      setNewDesignSaving(false);
    }
  };

  const startEditDesign = (d: TailorDesignRecord) => {
    const fabricCharge = Number(d.fabricPrice ?? d.startingPrice ?? 0);
    const stitchCharge = Number(d.stitchingCharges || 0);
    const total = Number(d.totalPrice || 0) > 0 ? Number(d.totalPrice) : fabricCharge + stitchCharge;
    setEditingDesignId(d.id);
    setEditDesignDraft({
      title: d.title || '',
      categoryName: d.categoryName || d.dressType || 'Anarkali Suit / Gown',
      totalPrice: total > 0 ? String(total) : '',
      estimatedDeliveryDays: String(d.estimatedDeliveryDays || 10),
      description: d.description || '',
      images: Array.isArray(d.images) ? [...d.images] : [],
      details: designDetailsFromRecord(d),
    });
    setError(null);
    setFeedback(null);
  };

  const handleUploadEditDesignImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setEditUploading(true);
    setError(null);
    try {
      for (let i = 0; i < Math.min(files.length, 6); i++) {
        const file = files[i];
        const uploadedUrl = isSupabaseConfigured()
          ? (await uploadCatalogMediaToSupabase(file, 'stitching')).url
          : (
              await uploadMediaFile({
                file,
                token,
                endpoint: '/api/tailor/upload-image',
                purpose: 'tailor_media',
                allowedKind: 'image_or_video',
                onProgress: (state) => setUploadState(state),
              })
            ).url;
        setEditDesignDraft((prev) =>
          prev ? { ...prev, images: [...prev.images, uploadedUrl].slice(0, 6) } : prev
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload stitching design media.');
    } finally {
      setEditUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveEditDesign = async (designId: number) => {
    if (!editDesignDraft) return;
    const totalNum = Number(editDesignDraft.totalPrice);
    if (editDesignDraft.title.trim().length < 2) {
      setError('Enter a valid stitching design name (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setError('Enter a valid positive price.');
      return;
    }
    setEditSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const cat = editDesignDraft.categoryName.trim() || 'Bespoke Dress';
      const detailsPayload = serializeDesignDetailsPayload(editDesignDraft.details);
      const updateBody = {
        title: editDesignDraft.title.trim(),
        categoryName: cat,
        dressType: cat,
        department: 'Womens',
        fabricPrice: 0,
        stitchingCharges: totalNum,
        totalPrice: totalNum,
        estimatedDeliveryDays: Math.max(1, Number(editDesignDraft.estimatedDeliveryDays) || 10),
        description: editDesignDraft.description.trim(),
        images: editDesignDraft.images,
        ...detailsPayload,
      };
      const updatedDesign = isSupabaseConfigured()
        ? await updateTailorDesignInSupabase(designId, updateBody)
        : (
            await apiRequest<{ design: TailorDesignRecord }>(
              `/api/admin/tailor-designs/${designId}`,
              {
                method: 'PUT',
                token,
                body: updateBody,
              }
            )
          ).design;
      const res = { design: updatedDesign };
      setDesigns((prev) => prev.map((d) => (d.id === designId ? res.design : d)));
      setEditingDesignId(null);
      setEditDesignDraft(null);
      await onRefresh();
      setFeedback(`Updated stitching design "${res.design.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stitching design.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleReviewDesign = async (
    design: TailorDesignRecord,
    approvalStatus: TailorDesignApprovalStatus,
    isActive: boolean
  ) => {
    const tasksOn = designTasksEnabled[design.id] ?? Boolean(design.tasksEnabled);
    const specialRaw = (designSpecialPrices[design.id] ?? '').trim();
    const specialNum = specialRaw === '' ? null : Number(specialRaw);
    const normalTotal =
      Number(design.totalPrice || 0) > 0
        ? Number(design.totalPrice)
        : Number(design.fabricPrice ?? design.startingPrice ?? 0) +
          Number(design.stitchingCharges || 0);

    if (tasksOn && approvalStatus !== 'rejected') {
      if (specialNum === null || !Number.isFinite(specialNum) || specialNum <= 0) {
        setError(
          `Enter a valid Special Request Price (> ₹0) for "${design.title}" or disable ZENZE Unlock.`
        );
        return;
      }
      if (normalTotal > 0 && specialNum >= normalTotal) {
        setError(
          `Special Request Price for "${design.title}" must be lower than ${formatINR(normalTotal)}.`
        );
        return;
      }
    }

    setUpdatingDesignId(design.id);
    setFeedback(null);
    setError(null);
    try {
      const reviewBody = {
        approvalStatus,
        isActive,
        approvalNotes: reviewNotes[design.id] ?? design.approvalNotes ?? '',
        tasksEnabled: tasksOn,
        taskCompletionPrice: tasksOn ? specialNum : null,
      };
      const updatedReviewDesign = isSupabaseConfigured()
        ? await updateTailorDesignInSupabase(design.id, reviewBody)
        : (
            await apiRequest<{ design: TailorDesignRecord }>(
              `/api/admin/tailor-designs/${design.id}`,
              {
                method: 'PUT',
                token,
                body: reviewBody,
              }
            )
          ).design;
      const res = { design: updatedReviewDesign };
      setDesigns((prev) => prev.map((d) => (d.id === design.id ? res.design : d)));
      setDesignTasksEnabled((prev) => ({
        ...prev,
        [design.id]: Boolean(res.design.tasksEnabled),
      }));
      setDesignSpecialPrices((prev) => ({
        ...prev,
        [design.id]:
          res.design.taskCompletionPrice != null ? String(res.design.taskCompletionPrice) : '',
      }));
      await onRefresh();
      setFeedback(
        `Design "${design.title}" updated (${approvalStatus}${isActive ? ', Active' : ', Inactive'}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stitching design.');
    } finally {
      setUpdatingDesignId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setUpdatingDesignId(deleteTarget.id);
    setFeedback(null);
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        await deleteTailorDesignFromSupabase(deleteTarget.id);
      } else {
        await apiRequest(`/api/admin/tailor-designs/${deleteTarget.id}`, {
          method: 'DELETE',
          token,
        });
      }
      setDesigns((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      await onRefresh();
      setFeedback(`Deleted stitching design "${deleteTarget.title}".`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete stitching design.');
    } finally {
      setUpdatingDesignId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#C8A46B] mb-1">
            <Scissors className="w-3.5 h-3.5" />
            <span>Custom Stitching Category · Girls → Stitching Only</span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Stitching Designs ({designs.length})
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Upload and manage bespoke stitching designs with colours, fabric &amp; dupatta info, double-stitching instructions, and tailor notes. Saved strictly under Girls → Stitching — never in Ready-Made.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => loadDesigns()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNewDesignForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showNewDesignForm ? 'Close Upload Form' : 'Upload Stitching Design'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-[#DCFCE7] dark:bg-[#14532D]/40 text-[#14532D] dark:text-[#BBF7D0] text-xs font-medium flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium"
        >
          {error}
        </div>
      )}

      {/* Upload New Stitching Design Form */}
      {showNewDesignForm && (
        <form
          onSubmit={handleCreateDesign}
          className="p-4 sm:p-6 rounded-xl border border-[#C8A46B]/60 bg-white dark:bg-[#16161A] space-y-4 text-xs shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E8E4DC] dark:border-[#27272C]">
            <div>
              <h3 className="font-display text-lg sm:text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Upload New Stitching Design
              </h3>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Uses the custom stitching workflow with the 3D female body measurement guide.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-[#8C1D2F]/10 text-[#8C1D2F] dark:text-[#E06D7E] text-[11px] font-semibold">
              Locked to: Girls → Stitching
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="lg:col-span-2">
              <label htmlFor="st-new-title" className="block font-semibold mb-1">
                Design Name *
              </label>
              <input
                id="st-new-title"
                type="text"
                required
                value={newDesignTitle}
                onChange={(e) => setNewDesignTitle(e.target.value)}
                placeholder="e.g. Royal Silk Anarkali"
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label htmlFor="st-new-category" className="block font-semibold mb-1">
                Style / Category *
              </label>
              <input
                id="st-new-category"
                type="text"
                required
                value={newDesignCategory}
                onChange={(e) => setNewDesignCategory(e.target.value)}
                placeholder="Anarkali Suit / Gown"
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label htmlFor="st-new-price" className="block font-semibold mb-1">
                Price (₹) *
              </label>
              <input
                id="st-new-price"
                type="number"
                required
                min={1}
                value={newDesignPrice}
                onChange={(e) => setNewDesignPrice(e.target.value)}
                placeholder="e.g. 2999"
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="st-new-desc" className="block font-semibold mb-1">
                Design Overview / Customisation Summary
              </label>
              <textarea
                id="st-new-desc"
                rows={2}
                value={newDesignDesc}
                onChange={(e) => setNewDesignDesc(e.target.value)}
                placeholder="Brief overview of silhouette and customisation options..."
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label htmlFor="st-new-days" className="block font-semibold mb-1">
                Est. Stitching Days
              </label>
              <input
                id="st-new-days"
                type="number"
                min={1}
                max={180}
                value={newDesignDays}
                onChange={(e) => setNewDesignDays(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
              />
            </div>
          </div>

          {/* Design Photos & Videos */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-semibold cursor-pointer hover:border-[#C8A46B]">
                <Upload className="w-3.5 h-3.5" />
                <span>{newDesignUploading ? 'Uploading...' : 'Upload Design Photo / Video *'}</span>
                <input
                  type="file"
                  accept={ALLOWED_MEDIA_ACCEPT}
                  multiple
                  onChange={handleUploadNewDesignImage}
                  className="hidden"
                />
              </label>
              <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                JPG, PNG, WEBP, GIF, MP4, WebM, MOV · Max 500 MB each
              </span>
            </div>
            {uploadState && (
              <UploadStatusIndicator
                state={uploadState}
                onDismiss={() => setUploadState(null)}
              />
            )}
            {newDesignImages.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {newDesignImages.map((imgUrl, idx) => (
                  <div
                    key={`new-sd-${idx}`}
                    className="relative w-16 h-20 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C]"
                  >
                    <SmartImage src={imgUrl} alt="Design preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setNewDesignImages((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove photo"
                      className="absolute top-0.5 right-0.5 bg-black/75 text-white rounded px-1 text-[10px] cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Available Colours, Fabric, Dupatta, Double Stitching, Tailor Instructions */}
          <DesignDetailsEditor
            idPrefix="stitch-sec-new"
            value={newDesignDetails}
            onChange={setNewDesignDetails}
            token={token}
            onError={(msg) => setError(msg)}
          />

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
            <button
              type="button"
              onClick={() => setShowNewDesignForm(false)}
              className="px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={newDesignSaving || newDesignUploading}
              className="px-5 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#C8A46B] dark:text-[#141413] font-semibold cursor-pointer disabled:opacity-50"
            >
              {newDesignSaving ? 'Publishing...' : 'Save & Publish Stitching Design'}
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {(
            [
              ['all', `All (${designs.length})`],
              ['approved', `Approved (${designs.filter((d) => d.approvalStatus === 'approved').length})`],
              ['pending', `Pending (${designs.filter((d) => d.approvalStatus === 'pending').length})`],
              ['rejected', `Rejected (${designs.filter((d) => d.approvalStatus === 'rejected').length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setApprovalFilter(key)}
              className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                approvalFilter === key
                  ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] border-[#141413]'
                  : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72 shrink-0">
          <Search className="w-3.5 h-3.5 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search stitching designs..."
            className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
          />
        </div>
      </div>

      {/* Stitching Designs List */}
      {loading ? (
        <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs text-[#6B6862]">
          Loading stitching designs...
        </div>
      ) : visibleDesigns.length === 0 ? (
        <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs text-[#6B6862]">
          No stitching designs match this filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleDesigns.map((d) => {
            const fabricCharge = Number(d.fabricPrice ?? d.startingPrice ?? 0);
            const stitchCharge = Number(d.stitchingCharges || 0);
            const total =
              Number(d.totalPrice || 0) > 0 ? Number(d.totalPrice) : fabricCharge + stitchCharge;

            return (
              <div
                key={d.id}
                className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3 text-xs flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono-tabular text-[#6B6862] truncate">
                        {d.designCode} · Stitching Only
                      </div>
                      <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE] break-words">
                        {d.title}
                      </h3>
                      <div className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] font-medium">
                        {d.categoryName || d.dressType}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold capitalize text-[11px] ${
                          d.approvalStatus === 'approved'
                            ? 'bg-[#DCFCE7] text-[#166534]'
                            : d.approvalStatus === 'rejected'
                              ? 'bg-[#FEE2E2] text-[#991B1B]'
                              : 'bg-[#FEF3C7] text-[#92400E]'
                        }`}
                      >
                        {d.approvalStatus}
                      </span>
                      <span className="text-[10px] text-[#6B6862]">
                        {d.isActive ? 'Live in Stitching' : 'Inactive'}
                      </span>
                    </div>
                  </div>

                  {d.images.length > 0 && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {d.images.map((url, idx) => (
                        <div
                          key={`${d.id}-img-${idx}`}
                          className="w-16 h-20 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] shrink-0 bg-[#EFECE6]"
                        >
                          <SmartImage src={url} alt={d.title} className="w-full h-full object-cover" />
                        </div>
                      ))}
                    </div>
                  )}

                  {d.description && (
                    <p className="text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                      {d.description}
                    </p>
                  )}

                  {/* Inline Edit Form */}
                  {editingDesignId === d.id && editDesignDraft && (
                    <div className="p-3.5 rounded-xl border border-[#C8A46B]/60 bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                          Edit Stitching Design
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDesignId(null);
                            setEditDesignDraft(null);
                          }}
                          aria-label="Close edit form"
                          className="p-1 text-[#6B6862] hover:text-[#141413] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block font-semibold mb-1">Design Name *</label>
                          <input
                            type="text"
                            value={editDesignDraft.title}
                            onChange={(e) =>
                              setEditDesignDraft((prev) =>
                                prev ? { ...prev, title: e.target.value } : prev
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Style / Category</label>
                          <input
                            type="text"
                            value={editDesignDraft.categoryName}
                            onChange={(e) =>
                              setEditDesignDraft((prev) =>
                                prev ? { ...prev, categoryName: e.target.value } : prev
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Price (₹) *</label>
                          <input
                            type="number"
                            min={1}
                            value={editDesignDraft.totalPrice}
                            onChange={(e) =>
                              setEditDesignDraft((prev) =>
                                prev ? { ...prev, totalPrice: e.target.value } : prev
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] font-mono-tabular"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold mb-1">Est. Stitching Days</label>
                          <input
                            type="number"
                            min={1}
                            max={180}
                            value={editDesignDraft.estimatedDeliveryDays}
                            onChange={(e) =>
                              setEditDesignDraft((prev) =>
                                prev ? { ...prev, estimatedDeliveryDays: e.target.value } : prev
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] font-mono-tabular"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block font-semibold mb-1">Description</label>
                        <textarea
                          rows={2}
                          value={editDesignDraft.description}
                          onChange={(e) =>
                            setEditDesignDraft((prev) =>
                              prev ? { ...prev, description: e.target.value } : prev
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                        />
                      </div>

                      <div className="space-y-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] font-semibold cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{editUploading ? 'Uploading...' : 'Add / Upload Photo or Video'}</span>
                          <input
                            type="file"
                            accept={ALLOWED_MEDIA_ACCEPT}
                            multiple
                            onChange={handleUploadEditDesignImage}
                            className="hidden"
                          />
                        </label>
                        {uploadState && (
                          <UploadStatusIndicator
                            state={uploadState}
                            onDismiss={() => setUploadState(null)}
                          />
                        )}
                        {editDesignDraft.images.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {editDesignDraft.images.map((imgUrl, idx) => (
                              <div
                                key={`edit-sd-${d.id}-${idx}`}
                                className="relative w-12 h-14 rounded-lg overflow-hidden border border-[#E8E4DC]"
                              >
                                <SmartImage src={imgUrl} alt="Design photo" className="w-full h-full object-cover" />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditDesignDraft((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            images: prev.images.filter((_, i) => i !== idx),
                                          }
                                        : prev
                                    )
                                  }
                                  className="absolute top-0.5 right-0.5 bg-black/75 text-white rounded px-1 text-[10px] cursor-pointer"
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <DesignDetailsEditor
                        idPrefix={`stitch-sec-edit-${d.id}`}
                        value={editDesignDraft.details}
                        onChange={(nextDetails) =>
                          setEditDesignDraft((prev) =>
                            prev ? { ...prev, details: nextDetails } : prev
                          )
                        }
                        token={token}
                        onError={(msg) => setError(msg)}
                      />

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDesignId(null);
                            setEditDesignDraft(null);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={editSaving || editUploading}
                          onClick={() => handleSaveEditDesign(d.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#141413] text-white dark:bg-[#C8A46B] dark:text-[#141413] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {editSaving ? 'Saving...' : 'Save Changes'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Summary of Saved Design Details */}
                  <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1.5 text-[11px]">
                    <div>
                      <Layers className="w-3 h-3 inline mr-1" />
                      <strong>Fabric:</strong>{' '}
                      {[d.fabricType, d.fabricQualityDescription || d.fabricInfo]
                        .filter(Boolean)
                        .join(' — ') || 'Not specified'}
                    </div>
                    {(d.stitchingType || d.doubleStitchingLocations || d.stitchingDetails) && (
                      <div>
                        <Scissors className="w-3 h-3 inline mr-1" />
                        <strong>Stitching:</strong>{' '}
                        {[d.stitchingType, d.doubleStitchingLocations, d.stitchingDetails]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {d.availableColors && d.availableColors.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]">
                          <Palette className="w-3 h-3 text-[#C8A46B]" />
                          <span>
                            {d.availableColors.length} Colour
                            {d.availableColors.length > 1 ? 's' : ''}
                          </span>
                        </span>
                      )}
                      {d.customColorsAccepted && (
                        <span className="px-2 py-0.5 rounded bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0] font-semibold">
                          Custom Colour Accepted
                        </span>
                      )}
                      {d.dupattaAvailability && (
                        <span className="px-2 py-0.5 rounded bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]">
                          Dupatta: {d.dupattaAvailability}
                        </span>
                      )}
                      {d.liningAvailability && (
                        <span className="px-2 py-0.5 rounded bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]">
                          Lining: {d.liningAvailability}
                        </span>
                      )}
                      {(d.tailorNotes || d.designLimitations) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-[#16161A] border border-[#C8A46B]/60 font-semibold">
                          <FileText className="w-3 h-3 text-[#C8A46B]" />
                          <span>Tailor Notes</span>
                        </span>
                      )}
                    </div>
                    <div className="pt-1 font-mono-tabular flex flex-wrap gap-3">
                      <span className="font-bold">Price: {formatINR(total)}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {d.estimatedDeliveryDays}d
                      </span>
                    </div>
                  </div>

                  {/* Admin-Only ZENZE Unlock Setting */}
                  <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        Apply ZENZE Unlock?
                      </span>
                      <div className="inline-flex rounded border border-[#E8E4DC] dark:border-[#27272C] overflow-hidden text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setDesignTasksEnabled((prev) => ({ ...prev, [d.id]: false }))
                          }
                          className={`px-2.5 py-1 cursor-pointer font-semibold ${
                            !(designTasksEnabled[d.id] ?? Boolean(d.tasksEnabled))
                              ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                              : 'bg-white dark:bg-[#16161A]'
                          }`}
                        >
                          NO
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDesignTasksEnabled((prev) => ({ ...prev, [d.id]: true }))
                          }
                          className={`px-2.5 py-1 cursor-pointer font-semibold ${
                            designTasksEnabled[d.id] ?? Boolean(d.tasksEnabled)
                              ? 'bg-[#8C1D2F] text-white'
                              : 'bg-white dark:bg-[#16161A]'
                          }`}
                        >
                          YES
                        </button>
                      </div>
                    </div>
                    {(designTasksEnabled[d.id] ?? Boolean(d.tasksEnabled)) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <label className="font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
                          Special Price (₹) *:
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={designSpecialPrices[d.id] ?? ''}
                          onChange={(e) =>
                            setDesignSpecialPrices((prev) => ({
                              ...prev,
                              [d.id]: e.target.value,
                            }))
                          }
                          placeholder={`Below ${formatINR(total)}`}
                          className="w-36 px-2.5 py-1 rounded border border-[#8C1D2F] bg-white dark:bg-[#16161A] font-mono-tabular"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        editingDesignId === d.id
                          ? (setEditingDesignId(null), setEditDesignDraft(null))
                          : startEditDesign(d)
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] font-semibold cursor-pointer hover:border-[#141413]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{editingDesignId === d.id ? 'Close Edit' : 'Edit'}</span>
                    </button>
                    {d.approvalStatus !== 'approved' && (
                      <button
                        type="button"
                        disabled={updatingDesignId === d.id}
                        onClick={() => handleReviewDesign(d, 'approved', true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#16A34A] text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve &amp; Publish</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={updatingDesignId === d.id}
                      onClick={() => handleReviewDesign(d, d.approvalStatus, d.isActive)}
                      className="px-3 py-1.5 rounded-lg border border-[#141413] dark:border-[#F5F3EE] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Save Settings
                    </button>
                    {d.approvalStatus !== 'rejected' && (
                      <button
                        type="button"
                        disabled={updatingDesignId === d.id}
                        onClick={() => handleReviewDesign(d, 'rejected', false)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DC2626] text-[#DC2626] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={updatingDesignId === d.id}
                      onClick={() => handleReviewDesign(d, d.approvalStatus, !d.isActive)}
                      className="px-3 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {d.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={updatingDesignId === d.id}
                    onClick={() => setDeleteTarget(d)}
                    aria-label={`Delete ${d.title}`}
                    className="p-1.5 text-[#DC2626] hover:bg-[#FEE2E2]/40 rounded cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal (no window.confirm) */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-6 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Delete Stitching Design?
            </h3>
            <p className="text-[#57544F] dark:text-[#B5B0A8]">
              Remove <strong>{deleteTarget.title}</strong> ({deleteTarget.designCode}) from Girls → Stitching? Existing customer stitching orders keep their saved design snapshot.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingDesignId === deleteTarget.id}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-[#DC2626] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {updatingDesignId === deleteTarget.id ? 'Deleting...' : 'Delete Design'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
