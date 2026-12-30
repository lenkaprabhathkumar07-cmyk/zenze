import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  FileText,
  Layers,
  MapPin,
  PackageCheck,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  ShieldCheck,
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
} from '../../components/admin/DesignDetailsEditor';
import { SmartImage } from '../../components/SmartImage';
import { isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest } from '../../lib/api';
import {
  fetchAdminStitchRequestsFromSupabase,
  updateAdminStitchRequestInSupabase,
} from '../../lib/supabaseAdmin';
import {
  createTailorDesignInSupabase,
  deleteTailorDesignFromSupabase,
  fetchTailorDesignsFromSupabase,
  updateTailorDesignInSupabase,
} from '../../lib/supabaseCatalog';
import { filterApprovedStitchingDesigns } from '../../shared/approvedCatalogue';
import { formatDate, formatINR } from '../../lib/format';
import type {
  StitchRequestDeliveryAddress,
  StitchRequestStatus,
  TailorDesignApprovalStatus,
  TailorDesignBookingRecord,
  TailorDesignRecord,
} from '../../shared/types';

const STITCH_REQUEST_STATUSES: StitchRequestStatus[] = [
  'New Request',
  'Contacted',
  'Confirmed',
  'Rejected',
  'Contact Pending',
  'Discussion in Progress',
  'Order Confirmed',
  'Order Rejected',
  'Cancelled',
];

const STATUS_BADGE_MAP: Record<StitchRequestStatus, string> = {
  'New Request': 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]',
  'Contact Pending': 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D]',
  Contacted: 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A8A]/50 dark:text-[#93C5FD]',
  'Discussion in Progress':
    'bg-[#E0E7FF] text-[#3730A3] dark:bg-[#312E81]/60 dark:text-[#C7D2FE]',
  Confirmed: 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]',
  'Order Confirmed': 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]',
  Rejected: 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]',
  'Order Rejected': 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]',
  Cancelled: 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#9CA3AF]',
};

function formatRequestDateTime(iso: string): string {
  const normalized = iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return formatDate(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface RequestDraft {
  status: StitchRequestStatus;
  agreedPrice: string;
  estimatedDeliveryDays: string;
  tailorDesignId: number;
  colorPreference: string;
  fabricPreference: string;
  requiredDate: string;
  specialInstructions: string;
  internalNotes: string;
  measurements: Record<string, string>;
  deliveryAddress: StitchRequestDeliveryAddress;
}

function buildInitialDraft(req: TailorDesignBookingRecord): RequestDraft {
  const effectivePrice =
    req.agreedPrice !== null && req.agreedPrice !== undefined
      ? req.agreedPrice
      : req.quotedPriceSnapshot ?? req.totalPrice;
  return {
    status: req.status,
    agreedPrice: effectivePrice > 0 ? String(effectivePrice) : '',
    estimatedDeliveryDays: String(req.estimatedDeliveryDays || 10),
    tailorDesignId: req.tailorDesignId,
    colorPreference: req.colorPreference || '',
    fabricPreference: req.fabricPreference || '',
    requiredDate: req.requiredDate || '',
    specialInstructions: req.specialInstructions || '',
    internalNotes: req.internalNotes ?? req.adminNotes ?? '',
    measurements: {
      unit:
        String(req.measurements?.unit || '').trim().toLowerCase() === 'cm' ? 'cm' : 'in',
      chest: req.measurements?.chest || '',
      underbust: req.measurements?.underbust || '',
      upperWaist: req.measurements?.upperWaist || '',
      waist: req.measurements?.waist || '',
      hips: req.measurements?.hips || '',
      shoulder: req.measurements?.shoulder || '',
      sleeveLength: req.measurements?.sleeveLength || '',
      dressLength: req.measurements?.dressLength || '',
      armhole: req.measurements?.armhole || '',
    },
    deliveryAddress: {
      fullName: req.deliveryAddress?.fullName || req.customerName || '',
      phone: req.deliveryAddress?.phone || req.customerPhone || '',
      line1: req.deliveryAddress?.line1 || '',
      line2: req.deliveryAddress?.line2 || '',
      city: req.deliveryAddress?.city || '',
      state: req.deliveryAddress?.state || '',
      pincode: req.deliveryAddress?.pincode || '',
    },
  };
}

export function AdminStitchRequests({
  token,
  onRefresh,
  onOpenStitchingDesigns,
}: {
  token: string;
  onRefresh: () => Promise<void>;
  onOpenStitchingDesigns?: () => void;
}) {
  const [subTab, setSubTab] = useState<'requests' | 'approvals'>('requests');
  const [requests, setRequests] = useState<TailorDesignBookingRecord[]>([]);
  const [designs, setDesigns] = useState<TailorDesignRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Requests filtering & editing
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, RequestDraft>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [convertingId, setConvertingId] = useState<number | null>(null);

  // Tailor approvals & direct Admin design upload
  const [approvalFilter, setApprovalFilter] = useState<'all' | TailorDesignApprovalStatus>('all');
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [designTasksEnabled, setDesignTasksEnabled] = useState<Record<number, boolean>>({});
  const [designSpecialPrices, setDesignSpecialPrices] = useState<Record<number, string>>({});
  const [updatingDesignId, setUpdatingDesignId] = useState<number | null>(null);
  const [showNewDesignForm, setShowNewDesignForm] = useState(false);
  const [newDesignTitle, setNewDesignTitle] = useState('');
  const [newDesignCategory, setNewDesignCategory] = useState('Anarkali Suit / Gown');
  const [newDesignDept, setNewDesignDept] = useState<'Womens' | 'Mens'>('Womens');
  const [newDesignDesc, setNewDesignDesc] = useState('');
  const [newDesignFabric, setNewDesignFabric] = useState('');
  const [newDesignPrice, setNewDesignPrice] = useState('');
  const [newDesignDays, setNewDesignDays] = useState('10');
  const [newDesignImages, setNewDesignImages] = useState<string[]>([]);
  const [newDesignDetails, setNewDesignDetails] = useState<DesignDetailsDraft>(() =>
    createEmptyDesignDetailsDraft()
  );
  const [newDesignUploading, setNewDesignUploading] = useState(false);
  const [newDesignSaving, setNewDesignSaving] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; label: string } | null>(null);

  // Edit existing stitching dress design
  const [editingDesignId, setEditingDesignId] = useState<number | null>(null);
  const [editDesignDraft, setEditDesignDraft] = useState<{
    title: string;
    categoryName: string;
    department: 'Womens' | 'Mens';
    totalPrice: string;
    fabricType: string;
    estimatedDeliveryDays: string;
    description: string;
    images: string[];
    details: DesignDetailsDraft;
  } | null>(null);
  const [editUploading, setEditUploading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let loadedRequests: TailorDesignBookingRecord[];
      let rawDesigns: TailorDesignRecord[];
      if (isSupabaseConfigured()) {
        const [sbReqs, sbDesigns] = await Promise.all([
          fetchAdminStitchRequestsFromSupabase(),
          fetchTailorDesignsFromSupabase({ includeInactive: true }),
        ]);
        loadedRequests = sbReqs as unknown as TailorDesignBookingRecord[];
        rawDesigns = sbDesigns;
      } else {
        const [reqRes, desRes] = await Promise.all([
          apiRequest<{ requests: TailorDesignBookingRecord[] }>('/api/admin/stitch-requests', {
            token,
          }),
          apiRequest<{ designs: TailorDesignRecord[] }>('/api/admin/tailor-designs', {
            token,
          }),
        ]);
        loadedRequests = Array.isArray(reqRes.requests) ? reqRes.requests : [];
        rawDesigns = Array.isArray(desRes.designs) ? desRes.designs : [];
      }
      const loadedDesigns = filterApprovedStitchingDesigns(rawDesigns);
      setRequests(loadedRequests);
      setDesigns(loadedDesigns);
      setDrafts((prev) => {
        const next: Record<number, RequestDraft> = {};
        for (const r of loadedRequests) {
          next[r.id] = prev[r.id] ? prev[r.id] : buildInitialDraft(r);
        }
        return next;
      });
      setReviewNotes((prev) => {
        const next: Record<number, string> = {};
        for (const d of loadedDesigns) {
          next[d.id] = prev[d.id] !== undefined ? prev[d.id] : d.approvalNotes || '';
        }
        return next;
      });
      setDesignTasksEnabled((prev) => {
        const next: Record<number, boolean> = {};
        for (const d of loadedDesigns) {
          next[d.id] = prev[d.id] !== undefined ? prev[d.id] : Boolean(d.tasksEnabled);
        }
        return next;
      });
      setDesignSpecialPrices((prev) => {
        const next: Record<number, string> = {};
        for (const d of loadedDesigns) {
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
      setError(err instanceof Error ? err.message : 'Failed to load Stitch My Dress data.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const pendingApprovalsCount = useMemo(
    () => designs.filter((d) => d.approvalStatus === 'pending').length,
    [designs]
  );

  const openNewRequestsCount = useMemo(
    () =>
      requests.filter(
        (r) => r.status === 'New Request' || r.status === 'Contact Pending'
      ).length,
    [requests]
  );

  const visibleRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (q) {
        const hay = [
          r.bookingNumber,
          r.customerName,
          r.customerEmail,
          r.customerPhone,
          r.designTitle,
          r.tailorName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, statusFilter, searchQuery]);

  const visibleDesigns = useMemo(() => {
    if (approvalFilter === 'all') return designs;
    return designs.filter((d) => d.approvalStatus === approvalFilter);
  }, [designs, approvalFilter]);

  const updateDraft = (id: number, req: TailorDesignBookingRecord, patch: Partial<RequestDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || buildInitialDraft(req)), ...patch },
    }));
  };

  const handleSaveRequest = async (
    req: TailorDesignBookingRecord,
    overrideStatus?: StitchRequestStatus
  ) => {
    const draft = drafts[req.id] || buildInitialDraft(req);
    const nextStatus = overrideStatus || draft.status;
    setSavingId(req.id);
    setFeedback(null);
    setError(null);
    try {
      const updatedRequest = isSupabaseConfigured()
        ? ((await updateAdminStitchRequestInSupabase(req.id, {
            status: nextStatus,
            agreedPrice: draft.agreedPrice === '' ? null : Number(draft.agreedPrice),
            tailorDesignId: draft.tailorDesignId,
            colorPreference: draft.colorPreference,
            fabricPreference: draft.fabricPreference,
            requiredDate: draft.requiredDate,
            specialInstructions: draft.specialInstructions,
            internalNotes: draft.internalNotes,
            measurements: draft.measurements as unknown as Record<string, unknown>,
            deliveryAddress: draft.deliveryAddress as unknown as Record<string, unknown>,
          })) as unknown as TailorDesignBookingRecord)
        : (
            await apiRequest<{ request: TailorDesignBookingRecord }>(
              `/api/admin/stitch-requests/${req.id}`,
              {
                method: 'PUT',
                token,
                body: {
                  status: nextStatus,
                  agreedPrice: draft.agreedPrice === '' ? null : Number(draft.agreedPrice),
                  estimatedDeliveryDays: Number(draft.estimatedDeliveryDays) || 10,
                  tailorDesignId: draft.tailorDesignId,
                  colorPreference: draft.colorPreference,
                  fabricPreference: draft.fabricPreference,
                  requiredDate: draft.requiredDate,
                  specialInstructions: draft.specialInstructions,
                  internalNotes: draft.internalNotes,
                  measurements: draft.measurements,
                  deliveryAddress: draft.deliveryAddress,
                },
              }
            )
          ).request;
      setRequests((prev) => prev.map((item) => (item.id === req.id ? updatedRequest : item)));
      setDrafts((prev) => ({ ...prev, [req.id]: buildInitialDraft(updatedRequest) }));
      setFeedback(`Updated request ${updatedRequest.bookingNumber} (${updatedRequest.status}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update request.');
    } finally {
      setSavingId(null);
    }
  };

  const handleConvertToOrder = async (req: TailorDesignBookingRecord) => {
    const draft = drafts[req.id] || buildInitialDraft(req);
    const agreedNum = Number(draft.agreedPrice);
    if (!Number.isFinite(agreedNum) || agreedNum <= 0) {
      setError('Enter a valid positive final agreed price before converting to an order.');
      return;
    }
    setConvertingId(req.id);
    setFeedback(null);
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        throw new Error(
          'Automated booking-to-order conversion requires a server-side Supabase RPC/Edge Function. Save the status as "Order Confirmed" on this request and manage payment in Orders.'
        );
      }
      // Persist latest draft state with Order Confirmed before creating order
      await apiRequest(`/api/admin/stitch-requests/${req.id}`, {
        method: 'PUT',
        token,
        body: {
          status: 'Order Confirmed',
          agreedPrice: agreedNum,
          estimatedDeliveryDays: Number(draft.estimatedDeliveryDays) || 10,
          tailorDesignId: draft.tailorDesignId,
          colorPreference: draft.colorPreference,
          fabricPreference: draft.fabricPreference,
          requiredDate: draft.requiredDate,
          specialInstructions: draft.specialInstructions,
          internalNotes: draft.internalNotes,
          measurements: draft.measurements,
          deliveryAddress: draft.deliveryAddress,
        },
      });

      const res = await apiRequest<{
        orderNumber: string;
        request?: TailorDesignBookingRecord;
      }>(`/api/admin/stitch-requests/${req.id}/convert-to-order`, {
        method: 'POST',
        token,
        body: {
          agreedPrice: agreedNum,
          estimatedDeliveryDays: Number(draft.estimatedDeliveryDays) || 10,
          deliveryAddress: draft.deliveryAddress,
          measurements: draft.measurements,
          internalNotes: draft.internalNotes,
        },
      });

      await Promise.all([loadAll(), onRefresh()]);
      setFeedback(
        `Converted ${req.bookingNumber} into official Order ${res.orderNumber}. It is now visible in Admin Orders and the customer's My Orders page.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to convert request to order.');
    } finally {
      setConvertingId(null);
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
        : Number(design.fabricPrice ?? design.startingPrice ?? 0) + Number(design.stitchingCharges || 0);

    if (tasksOn && approvalStatus !== 'rejected') {
      if (specialNum === null || !Number.isFinite(specialNum) || specialNum <= 0) {
        setError(`Enter a valid Special Request Price (> ₹0) for "${design.title}" or disable Tasks & Games.`);
        return;
      }
      if (normalTotal > 0 && specialNum >= normalTotal) {
        setError(`Special Request Price for "${design.title}" must be lower than ${formatINR(normalTotal)}.`);
        return;
      }
    }

    setUpdatingDesignId(design.id);
    setFeedback(null);
    setError(null);
    try {
      const reviewPayload = {
        approvalStatus,
        isActive,
        approvalNotes: reviewNotes[design.id] ?? design.approvalNotes ?? '',
        tasksEnabled: tasksOn,
        taskCompletionPrice: tasksOn ? specialNum : null,
      };
      const updatedDesign = isSupabaseConfigured()
        ? await updateTailorDesignInSupabase(design.id, reviewPayload)
        : (
            await apiRequest<{ design: TailorDesignRecord }>(
              `/api/admin/tailor-designs/${design.id}`,
              {
                method: 'PUT',
                token,
                body: reviewPayload,
              }
            )
          ).design;
      setDesigns((prev) => prev.map((d) => (d.id === design.id ? updatedDesign : d)));
      setDesignTasksEnabled((prev) => ({ ...prev, [design.id]: Boolean(updatedDesign.tasksEnabled) }));
      setDesignSpecialPrices((prev) => ({
        ...prev,
        [design.id]: updatedDesign.taskCompletionPrice != null ? String(updatedDesign.taskCompletionPrice) : '',
      }));
      await onRefresh();
      setFeedback(
        `Design "${design.title}" updated (${approvalStatus}${isActive ? ', Active' : ', Inactive'} · Tasks & Games: ${updatedDesign.tasksEnabled ? 'YES' : 'NO'}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tailor design.');
    } finally {
      setUpdatingDesignId(null);
    }
  };

  const handleDeleteDesign = async (design: TailorDesignRecord) => {
    setUpdatingDesignId(design.id);
    setFeedback(null);
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        await deleteTailorDesignFromSupabase(design.id);
      } else {
        await apiRequest(`/api/admin/tailor-designs/${design.id}`, {
          method: 'DELETE',
          token,
        });
      }
      setDesigns((prev) => prev.filter((d) => d.id !== design.id));
      await onRefresh();
      setFeedback(`Deleted tailor design "${design.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete tailor design.');
    } finally {
      setUpdatingDesignId(null);
    }
  };

  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const handleUploadNewDesignImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setNewDesignUploading(true);
    setError(null);
    try {
      for (let i = 0; i < Math.min(files.length, 4); i++) {
        const file = files[i];
        const uploaded = await uploadMediaFile({
          file,
          token,
          endpoint: '/api/tailor/upload-image',
          purpose: 'tailor_media',
          allowedKind: 'image_or_video',
          onProgress: (state) => setUploadState(state),
        });
        setNewDesignImages((prev) => [...prev, uploaded.url].slice(0, 6));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload dress design media.');
    } finally {
      setNewDesignUploading(false);
      e.target.value = '';
    }
  };

  const handleCreateAdminDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalNum = Number(newDesignPrice);
    if (newDesignTitle.trim().length < 2) {
      setError('Enter a valid dress design name.');
      return;
    }
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setError('Enter a valid positive dress price.');
      return;
    }
    setNewDesignSaving(true);
    setFeedback(null);
    setError(null);
    try {
      const detailsPayload = serializeDesignDetailsPayload(newDesignDetails);
      const createBody = {
        title: newDesignTitle.trim(),
        categoryName: newDesignCategory.trim() || 'Bespoke Dress',
        dressType: newDesignCategory.trim() || 'Bespoke Dress',
        department: newDesignDept,
        description: newDesignDesc.trim(),
        fabricPrice: 0,
        stitchingCharges: totalNum,
        totalPrice: totalNum,
        estimatedDeliveryDays: Math.max(1, Number(newDesignDays) || 10),
        images: newDesignImages,
        approvalStatus: 'approved',
        isActive: true,
        ...detailsPayload,
        fabricType: detailsPayload.fabricType || newDesignFabric.trim(),
      };
      const createdDesign = isSupabaseConfigured()
        ? await createTailorDesignInSupabase(createBody)
        : (
            await apiRequest<{ design: TailorDesignRecord }>('/api/admin/tailor-designs', {
              method: 'POST',
              token,
              body: createBody,
            })
          ).design;
      setDesigns((prev) => [createdDesign, ...prev]);
      setNewDesignTitle('');
      setNewDesignDesc('');
      setNewDesignFabric('');
      setNewDesignPrice('');
      setNewDesignDays('10');
      setNewDesignImages([]);
      setNewDesignDetails(createEmptyDesignDetailsDraft());
      setShowNewDesignForm(false);
      await onRefresh();
      setFeedback(`Uploaded and published stitching design "${createdDesign.title}".`);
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
      department: d.department === 'Mens' ? 'Mens' : 'Womens',
      totalPrice: total > 0 ? String(total) : '',
      fabricType: d.fabricType || '',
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
      for (let i = 0; i < Math.min(files.length, 4); i++) {
        const file = files[i];
        const uploaded = await uploadMediaFile({
          file,
          token,
          endpoint: '/api/tailor/upload-image',
          purpose: 'tailor_media',
          allowedKind: 'image_or_video',
          onProgress: (state) => setUploadState(state),
        });
        setEditDesignDraft((prev) =>
          prev ? { ...prev, images: [...prev.images, uploaded.url].slice(0, 6) } : prev
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload dress design media.');
    } finally {
      setEditUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveEditDesign = async (designId: number) => {
    if (!editDesignDraft) return;
    const totalNum = Number(editDesignDraft.totalPrice);
    if (editDesignDraft.title.trim().length < 2) {
      setError('Enter a valid dress design name (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setError('Enter a valid positive dress price.');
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
        department: editDesignDraft.department,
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
      setDesigns((prev) => prev.map((d) => (d.id === designId ? updatedDesign : d)));
      setEditingDesignId(null);
      setEditDesignDraft(null);
      await onRefresh();
      setFeedback(`Updated stitching dress design "${updatedDesign.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stitching design.');
    } finally {
      setEditSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Stitching Order Requests
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Review customer stitching order requests, call customers within 12 hours, manage discussion status, convert confirmed orders, and manage approved dress designs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadAll()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] cursor-pointer w-fit"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="inline-flex flex-wrap gap-2 p-1 rounded-xl bg-[#EFECE6] dark:bg-[#1A1A1E] border border-[#E8E4DC] dark:border-[#27272C] text-xs">
        <button
          type="button"
          onClick={() => setSubTab('requests')}
          className={`min-h-[38px] px-4 py-2 rounded-lg font-semibold cursor-pointer inline-flex items-center gap-2 ${
            subTab === 'requests'
              ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
              : 'text-[#57544F] dark:text-[#A39F97]'
          }`}
        >
          <Phone className="w-3.5 h-3.5" />
          <span>Stitching Order Requests ({requests.length})</span>
          {openNewRequestsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-[#8C1D2F] text-white text-[10px]">
              {openNewRequestsCount} new
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            if (onOpenStitchingDesigns) {
              onOpenStitchingDesigns();
            } else {
              setSubTab('approvals');
            }
          }}
          className={`min-h-[38px] px-4 py-2 rounded-lg font-semibold cursor-pointer inline-flex items-center gap-2 ${
            subTab === 'approvals' && !onOpenStitchingDesigns
              ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
              : 'text-[#57544F] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-white'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Stitching Designs ({designs.length})</span>
          {pendingApprovalsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-[#D97706] text-white text-[10px]">
              {pendingApprovalsCount} pending
            </span>
          )}
        </button>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-[#DCFCE7] dark:bg-[#14532D]/40 text-[#14532D] dark:text-[#BBF7D0] text-xs font-medium">
          {feedback}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium">
          {error}
        </div>
      )}

      {/* ==================== TAB 1: CUSTOMER REQUESTS & CALL WORKFLOW ==================== */}
      {subTab === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                  statusFilter === 'all'
                    ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] border-[#141413]'
                    : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C]'
                }`}
              >
                All ({requests.length})
              </button>
              {STITCH_REQUEST_STATUSES.map((st) => {
                const count = requests.filter((r) => r.status === st).length;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg border font-medium cursor-pointer ${
                      statusFilter === st
                        ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] border-[#141413]'
                        : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C]'
                    }`}
                  >
                    {st} ({count})
                  </button>
                );
              })}
            </div>

            <div className="relative w-full md:w-72 shrink-0">
              <Search className="w-3.5 h-3.5 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search request #, phone, customer..."
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
              />
            </div>
          </div>

          {loading ? (
            <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs text-[#6B6862]">
              Loading Stitch My Dress requests...
            </div>
          ) : visibleRequests.length === 0 ? (
            <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs text-[#6B6862]">
              No customer design requests match this filter.
            </div>
          ) : (
            <div className="space-y-3">
              {visibleRequests.map((req) => {
                const draft = drafts[req.id] || buildInitialDraft(req);
                const isExpanded = expandedId === req.id;
                const effectivePrice =
                  req.agreedPrice !== null && req.agreedPrice !== undefined && req.agreedPrice > 0
                    ? req.agreedPrice
                    : req.quotedPriceSnapshot ?? req.totalPrice;

                return (
                  <div
                    key={req.id}
                    className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-hidden text-xs"
                  >
                    {/* Request Header Summary */}
                    <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="w-14 h-16 rounded-lg overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0">
                          <SmartImage
                            src={req.designImages?.[0] || ''}
                            alt={req.designTitle}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-tabular font-bold text-[#141413] dark:text-[#F5F3EE]">
                              {req.bookingNumber}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                                STATUS_BADGE_MAP[req.status]
                              }`}
                            >
                              {req.status}
                            </span>
                            {req.pricingMode === 'task_completion' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#8C1D2F]/10 text-[#8C1D2F] dark:text-[#E06D7E] font-semibold text-[11px]">
                                Challenge Price Unlocked
                              </span>
                            )}
                            {req.convertedOrderNumber && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0] font-mono-tabular font-semibold text-[11px]">
                                <PackageCheck className="w-3 h-3" />
                                <span>Order: {req.convertedOrderNumber}</span>
                              </span>
                            )}
                          </div>
                          <div className="font-semibold text-sm text-[#141413] dark:text-[#F5F3EE] truncate">
                            {req.designTitle}{' '}
                            <span className="text-xs font-normal text-[#6B6862]">
                              · Tailor: {req.tailorName} · Dress ID #{req.tailorDesignId}
                            </span>
                          </div>
                          <div className="text-[#57544F] dark:text-[#B5B0A8] flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span>
                              Customer ID: <strong className="font-mono-tabular">#{req.userId}</strong>
                            </span>
                            <span>
                              Name: <strong>{req.customerName}</strong>
                            </span>
                            <span>
                              Age: <strong>{req.customerAge != null ? req.customerAge : '—'}</strong>
                            </span>
                            <span>
                              Fit:{' '}
                              <strong>
                                {req.measurements &&
                                Object.keys(req.measurements).some(
                                  (k) => k !== 'unit' && Boolean(req.measurements?.[k])
                                )
                                  ? `Custom Measurements (${
                                      String(req.measurements.unit || 'in').toLowerCase() === 'cm'
                                        ? 'cm'
                                        : 'in'
                                    })`
                                  : req.selectedSize
                                    ? `Size ${req.selectedSize}`
                                    : 'Pending'}
                              </strong>
                            </span>
                            <span>({req.customerEmail})</span>
                            {req.customerPhone ? (
                              <a
                                href={`tel:${req.customerPhone}`}
                                className="inline-flex items-center gap-1 font-mono-tabular font-bold text-[#141413] dark:text-[#F5F3EE] underline decoration-[#8C1D2F]"
                              >
                                <Phone className="w-3 h-3 text-[#8C1D2F]" />
                                <span>{req.customerPhone}</span>
                              </a>
                            ) : (
                              <span className="text-[#991B1B]">No phone on account</span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#6B6862]">
                            Requested {formatRequestDateTime(req.createdAt)} · Displayed Price:{' '}
                            <strong className="font-mono-tabular">
                              {formatINR(req.quotedPriceSnapshot ?? req.totalPrice)}
                            </strong>
                            {req.pricingMode === 'task_completion' && req.specialPriceSnapshot != null && (
                              <>
                                {' '}
                                · Special Request Price:{' '}
                                <strong className="font-mono-tabular text-[#8C1D2F] dark:text-[#E06D7E]">
                                  {formatINR(req.specialPriceSnapshot)}
                                </strong>
                              </>
                            )}
                            {req.agreedPrice !== null && req.agreedPrice !== undefined && (
                              <>
                                {' '}
                                · Agreed Final:{' '}
                                <strong className="font-mono-tabular text-[#15803D] dark:text-[#86EFAC]">
                                  {formatINR(req.agreedPrice)}
                                </strong>
                              </>
                            )}
                          </div>
                          {req.measurements &&
                            Object.keys(req.measurements).some(
                              (k) => k !== 'unit' && Boolean(req.measurements?.[k])
                            ) && (
                              <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                                  Measurements (
                                  {String(req.measurements.unit || 'in').toLowerCase() === 'cm'
                                    ? 'cm'
                                    : 'in'}
                                  ):
                                </span>
                                {(
                                  [
                                    ['chest', 'Bust'],
                                    ['underbust', 'Underbust'],
                                    ['upperWaist', 'Upper Waist'],
                                    ['waist', 'Waist'],
                                    ['hips', 'Hip'],
                                    ['shoulder', 'Shoulder'],
                                    ['sleeveLength', 'Sleeve'],
                                    ['dressLength', 'Length'],
                                    ['armhole', 'Armhole'],
                                  ] as const
                                )
                                  .filter(([k]) => Boolean(req.measurements?.[k]))
                                  .map(([k, lbl]) => (
                                    <span
                                      key={k}
                                      className="px-2 py-0.5 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] font-mono-tabular"
                                    >
                                      {lbl}: <strong>{req.measurements?.[k]}</strong>
                                    </span>
                                  ))}
                              </div>
                            )}
                          {(req.colorPreference || req.customColorRequested) && (
                            <div className="pt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                              {req.colorPreference && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]">
                                  <Palette className="w-3 h-3 text-[#C8A46B]" />
                                  <span>
                                    Colour: <strong>{req.colorPreference}</strong>
                                  </span>
                                </span>
                              )}
                              {req.customColorRequested && (
                                <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D] font-semibold">
                                  Custom Colour Requested
                                </span>
                              )}
                              {req.colorReferenceImages && req.colorReferenceImages.length > 0 && (
                                <span className="px-2 py-0.5 rounded bg-[#EDE9FE] text-[#5B21B6] dark:bg-[#2E1065]/60 dark:text-[#DDD6FE] font-semibold">
                                  {req.colorReferenceImages.length} Colour Photo
                                  {req.colorReferenceImages.length > 1 ? 's' : ''}
                                </span>
                              )}
                            </div>
                          )}
                          {req.specialInstructions && (
                            <div className="text-[11px] text-[#57544F] dark:text-[#B5B0A8] truncate">
                              <strong>Customer Requests:</strong> {req.specialInstructions}
                            </div>
                          )}
                          {(req.internalNotes || req.adminNotes) && (
                            <div className="text-[11px] text-[#57544F] dark:text-[#B5B0A8] truncate">
                              <strong>Admin Notes:</strong> {req.internalNotes || req.adminNotes}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {req.customerPhone && (
                          <a
                            href={`tel:${req.customerPhone}`}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-semibold"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>Call {req.customerPhone}</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : req.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] font-semibold cursor-pointer"
                        >
                          <span>{isExpanded ? 'Hide Consultation' : 'Manage Deal & Call'}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Expanded Consultation, Measurements, Deal Confirmation & Order Conversion */}
                    {isExpanded && (
                      <div className="p-4 border-t border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-4">
                        {/* Step 1: Call Status + Tailor Assignment + Price Confirmation */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div>
                            <label className="block font-semibold mb-1">Request Status</label>
                            <select
                              value={draft.status}
                              onChange={(e) =>
                                updateDraft(req.id, req, {
                                  status: e.target.value as StitchRequestStatus,
                                })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                            >
                              {STITCH_REQUEST_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block font-semibold mb-1">
                              Final Agreed Price (₹)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={draft.agreedPrice}
                              onChange={(e) =>
                                updateDraft(req.id, req, { agreedPrice: e.target.value })
                              }
                              placeholder={String(effectivePrice)}
                              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] font-mono-tabular"
                            />
                          </div>

                          <div>
                            <label className="block font-semibold mb-1">
                              Confirmed Design / Tailor
                            </label>
                            <select
                              value={draft.tailorDesignId}
                              onChange={(e) =>
                                updateDraft(req.id, req, {
                                  tailorDesignId: Number(e.target.value),
                                })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                            >
                              {designs.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.title} ({d.tailorName})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block font-semibold mb-1">
                              Est. Delivery Days
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={180}
                              value={draft.estimatedDeliveryDays}
                              onChange={(e) =>
                                updateDraft(req.id, req, {
                                  estimatedDeliveryDays: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] font-mono-tabular"
                            />
                          </div>
                        </div>

                        {/* Customer Preferences & Required Date */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block font-semibold mb-1">Fabric Preference</label>
                            <input
                              type="text"
                              value={draft.fabricPreference}
                              onChange={(e) =>
                                updateDraft(req.id, req, { fabricPreference: e.target.value })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold mb-1">Colour Preference</label>
                            <input
                              type="text"
                              value={draft.colorPreference}
                              onChange={(e) =>
                                updateDraft(req.id, req, { colorPreference: e.target.value })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold mb-1">Required By Date</label>
                            <input
                              type="date"
                              value={draft.requiredDate}
                              onChange={(e) =>
                                updateDraft(req.id, req, { requiredDate: e.target.value })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                            />
                          </div>
                        </div>

                        {/* Colour Reference Photos & Design-Specific Tailor Instructions Snapshot */}
                        {(req.customColorRequested ||
                          req.customColorDescription ||
                          (req.colorReferenceImages && req.colorReferenceImages.length > 0) ||
                          req.designTailorNotesSnapshot ||
                          req.designStitchingNotesSnapshot) && (
                          <div className="p-3 rounded-xl border border-[#C8A46B]/55 bg-white dark:bg-[#16161A] space-y-3">
                            <div className="font-semibold flex items-center gap-1.5 text-[#141413] dark:text-[#F5F3EE]">
                              <FileText className="w-3.5 h-3.5 text-[#C8A46B]" />
                              <span>Colour References &amp; Design Tailor Sheet</span>
                            </div>

                            {(req.customColorRequested ||
                              req.customColorDescription ||
                              (req.colorReferenceImages &&
                                req.colorReferenceImages.length > 0)) && (
                              <div className="space-y-2 text-[11px]">
                                {req.customColorRequested && (
                                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D] font-semibold">
                                    <Palette className="w-3 h-3" />
                                    <span>Customer Requested a Custom Colour</span>
                                  </div>
                                )}
                                {req.customColorDescription && (
                                  <div className="text-[#57544F] dark:text-[#B5B0A8]">
                                    <strong className="text-[#141413] dark:text-[#F5F3EE]">
                                      Preferred Colour Description:
                                    </strong>{' '}
                                    {req.customColorDescription}
                                  </div>
                                )}
                                {req.colorReferenceImages && req.colorReferenceImages.length > 0 && (
                                  <div className="space-y-1.5">
                                    <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                      Customer Colour Reference Photo(s):
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                      {req.colorReferenceImages.map((imgUrl, idx) => (
                                        <button
                                          key={`req-${req.id}-cref-${idx}`}
                                          type="button"
                                          onClick={() =>
                                            setLightboxImage({
                                              url: imgUrl,
                                              label: `${req.bookingNumber} · Colour Reference #${idx + 1}`,
                                            })
                                          }
                                          className="w-16 h-16 rounded-lg overflow-hidden border border-[#C8A46B]/60 hover:opacity-85 cursor-pointer bg-[#EFECE6]"
                                          title="View full reference photo"
                                        >
                                          <SmartImage
                                            src={imgUrl}
                                            alt={`Colour reference ${idx + 1}`}
                                            className="w-full h-full object-cover"
                                          />
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {(req.designStitchingNotesSnapshot || req.designTailorNotesSnapshot) && (
                              <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                                {req.designStitchingNotesSnapshot && (
                                  <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1">
                                    <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                      Design Stitching Instructions (Snapshot)
                                    </div>
                                    <div className="text-[#57544F] dark:text-[#B5B0A8] whitespace-pre-line leading-relaxed">
                                      {req.designStitchingNotesSnapshot}
                                    </div>
                                  </div>
                                )}
                                {req.designTailorNotesSnapshot && (
                                  <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1">
                                    <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                      Design Tailor Notes &amp; Limitations (Snapshot)
                                    </div>
                                    <div className="text-[#57544F] dark:text-[#B5B0A8] whitespace-pre-line leading-relaxed">
                                      {req.designTailorNotesSnapshot}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Submitted Custom Body Measurements */}
                        <div className="p-3 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-semibold flex items-center gap-1.5">
                              <Scissors className="w-3.5 h-3.5" />
                              <span>
                                Customer Body Measurements (
                                {String(draft.measurements.unit || 'in').toLowerCase() === 'cm'
                                  ? 'Centimetres · cm'
                                  : 'Inches · in'}
                                )
                              </span>
                            </div>
                            <select
                              aria-label="Measurement unit"
                              value={
                                String(draft.measurements.unit || 'in').toLowerCase() === 'cm'
                                  ? 'cm'
                                  : 'in'
                              }
                              onChange={(e) =>
                                updateDraft(req.id, req, {
                                  measurements: {
                                    ...draft.measurements,
                                    unit: e.target.value === 'cm' ? 'cm' : 'in',
                                  },
                                })
                              }
                              className="px-2 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[11px] font-semibold"
                            >
                              <option value="in">Inches (in)</option>
                              <option value="cm">Centimetres (cm)</option>
                            </select>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                            {(
                              [
                                ['chest', 'Bust / Chest'],
                                ['underbust', 'Underbust (Opt.)'],
                                ['upperWaist', 'Upper Waist (Opt.)'],
                                ['waist', 'Waist'],
                                ['hips', 'Hips'],
                                ['shoulder', 'Shoulder'],
                                ['sleeveLength', 'Sleeve'],
                                ['dressLength', 'Length'],
                                ['armhole', 'Armhole'],
                              ] as const
                            ).map(([k, lbl]) => (
                              <div key={k}>
                                <label className="block text-[10px] text-[#6B6862] mb-0.5">
                                  {lbl} ({draft.measurements.unit === 'cm' ? 'cm' : 'in'})
                                </label>
                                <input
                                  type="text"
                                  value={draft.measurements[k] || ''}
                                  onChange={(e) =>
                                    updateDraft(req.id, req, {
                                      measurements: {
                                        ...draft.measurements,
                                        [k]: e.target.value,
                                      },
                                    })
                                  }
                                  className="w-full px-2 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
                                />
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Confirmed Delivery Address */}
                        <div className="p-3 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-2">
                          <div className="font-semibold flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Confirmed Delivery Address (for Order Conversion)</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={draft.deliveryAddress.fullName}
                              onChange={(e) =>
                                updateDraft(req.id, req, {
                                  deliveryAddress: {
                                    ...draft.deliveryAddress,
                                    fullName: e.target.value,
                                  },
                                })
                              }
                              placeholder="Recipient Full Name"
                              className="px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                            <input
                              type="text"
                              value={draft.deliveryAddress.phone}
                              onChange={(e) =>
                                updateDraft(req.id, req, {
                                  deliveryAddress: {
                                    ...draft.deliveryAddress,
                                    phone: e.target.value,
                                  },
                                })
                              }
                              placeholder="Contact Phone"
                              className="px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                            <input
                              type="text"
                              value={draft.deliveryAddress.line1}
                              onChange={(e) =>
                                updateDraft(req.id, req, {
                                  deliveryAddress: {
                                    ...draft.deliveryAddress,
                                    line1: e.target.value,
                                  },
                                })
                              }
                              placeholder="Address Line 1 *"
                              className="px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                            <input
                              type="text"
                              value={draft.deliveryAddress.city}
                              onChange={(e) =>
                                updateDraft(req.id, req, {
                                  deliveryAddress: {
                                    ...draft.deliveryAddress,
                                    city: e.target.value,
                                  },
                                })
                              }
                              placeholder="City *"
                              className="px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                            <input
                              type="text"
                              value={draft.deliveryAddress.state}
                              onChange={(e) =>
                                updateDraft(req.id, req, {
                                  deliveryAddress: {
                                    ...draft.deliveryAddress,
                                    state: e.target.value,
                                  },
                                })
                              }
                              placeholder="State"
                              className="px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                            <input
                              type="text"
                              value={draft.deliveryAddress.pincode}
                              onChange={(e) =>
                                updateDraft(req.id, req, {
                                  deliveryAddress: {
                                    ...draft.deliveryAddress,
                                    pincode: e.target.value,
                                  },
                                })
                              }
                              placeholder="Pincode"
                              className="px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                          </div>
                        </div>

                        {/* Customer Notes & Admin Internal Notes */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-semibold mb-1">
                              Customer Special Notes
                            </label>
                            <textarea
                              rows={2}
                              value={draft.specialInstructions}
                              onChange={(e) =>
                                updateDraft(req.id, req, {
                                  specialInstructions: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold mb-1">
                              Internal ZENZE Call Notes (Admin-Only)
                            </label>
                            <textarea
                              rows={2}
                              value={draft.internalNotes}
                              onChange={(e) =>
                                updateDraft(req.id, req, { internalNotes: e.target.value })
                              }
                              placeholder="Log call summary, tailor confirmation, agreed terms..."
                              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                            />
                          </div>
                        </div>

                        {/* Actions Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={savingId === req.id}
                              onClick={() => handleSaveRequest(req)}
                              className="px-4 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {savingId === req.id ? 'Saving...' : 'Save Request Updates'}
                            </button>
                            {draft.status !== 'Confirmed' &&
                              draft.status !== 'Order Confirmed' &&
                              !req.convertedOrderId && (
                                <button
                                  type="button"
                                  disabled={savingId === req.id}
                                  onClick={() => handleSaveRequest(req, 'Confirmed')}
                                  className="px-3.5 py-2 rounded-lg border border-[#15803D] text-[#15803D] dark:text-[#86EFAC] font-semibold cursor-pointer"
                                >
                                  Mark Confirmed
                                </button>
                              )}
                            {draft.status !== 'Rejected' &&
                              draft.status !== 'Order Rejected' &&
                              !req.convertedOrderId && (
                                <button
                                  type="button"
                                  disabled={savingId === req.id}
                                  onClick={() => handleSaveRequest(req, 'Rejected')}
                                  className="px-3.5 py-2 rounded-lg border border-[#DC2626] text-[#DC2626] font-semibold cursor-pointer"
                                >
                                  Mark Rejected
                                </button>
                              )}
                          </div>

                          {req.convertedOrderNumber ? (
                            <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0] font-semibold">
                              <PackageCheck className="w-4 h-4" />
                              <span>
                                Order Created: <span className="font-mono-tabular">{req.convertedOrderNumber}</span>
                              </span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={
                                convertingId === req.id ||
                                (draft.status !== 'Confirmed' && draft.status !== 'Order Confirmed') ||
                                !Number(draft.agreedPrice)
                              }
                              onClick={() => handleConvertToOrder(req)}
                              title={
                                draft.status !== 'Confirmed' && draft.status !== 'Order Confirmed'
                                  ? 'Set status to Confirmed first before converting to an Order.'
                                  : 'Create an official ZENZE Order from this confirmed request'
                              }
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              <PackageCheck className="w-4 h-4" />
                              <span>
                                {convertingId === req.id ? 'Creating Order...' : 'Convert to Order'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: STITCHING DRESS DESIGNS & APPROVALS ==================== */}
      {subTab === 'approvals' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', `All (${designs.length})`],
                  ['pending', `Pending Approval (${designs.filter((d) => d.approvalStatus === 'pending').length})`],
                  ['approved', `Approved (${designs.filter((d) => d.approvalStatus === 'approved').length})`],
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
            <button
              type="button"
              onClick={() => setShowNewDesignForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#8C1D2F] text-white font-semibold cursor-pointer text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showNewDesignForm ? 'Close Upload Form' : 'Upload Stitching Dress Design'}</span>
            </button>
          </div>

          {showNewDesignForm && (
            <form
              onSubmit={handleCreateAdminDesign}
              className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3 text-xs"
            >
              <div className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Upload Approved Stitching Dress Design
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Dress Name *</label>
                  <input
                    type="text"
                    required
                    value={newDesignTitle}
                    onChange={(e) => setNewDesignTitle(e.target.value)}
                    placeholder="e.g. Royal Silk Anarkali"
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Category *</label>
                  <input
                    type="text"
                    required
                    value={newDesignCategory}
                    onChange={(e) => setNewDesignCategory(e.target.value)}
                    placeholder="Anarkali Suit / Gown"
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Department</label>
                  <select
                    value={newDesignDept}
                    onChange={(e) => setNewDesignDept(e.target.value as 'Womens' | 'Mens')}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  >
                    <option value="Womens">Girls / Womens</option>
                    <option value="Mens">Mens</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Price (₹) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={newDesignPrice}
                    onChange={(e) => setNewDesignPrice(e.target.value)}
                    placeholder="e.g. 2999"
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Est. Delivery Days</label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={newDesignDays}
                    onChange={(e) => setNewDesignDays(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={newDesignDesc}
                  onChange={(e) => setNewDesignDesc(e.target.value)}
                  placeholder="Brief overview of this dress design..."
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div className="space-y-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{newDesignUploading ? 'Uploading...' : 'Upload Dress Photo / Video'}</span>
                  <input
                    type="file"
                    accept={ALLOWED_MEDIA_ACCEPT}
                    multiple
                    onChange={handleUploadNewDesignImage}
                    className="hidden"
                  />
                </label>
                <span className="block text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                  JPG, PNG, WEBP, GIF, MP4, WebM, MOV · Max 500 MB each
                </span>
                {uploadState && (
                  <UploadStatusIndicator state={uploadState} onDismiss={() => setUploadState(null)} />
                )}
                {newDesignImages.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {newDesignImages.map((imgUrl, idx) => (
                      <div
                        key={`new-td-${idx}`}
                        className="relative w-14 h-16 rounded-lg overflow-hidden border border-[#E8E4DC]"
                      >
                        <SmartImage src={imgUrl} alt="Preview" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() =>
                            setNewDesignImages((prev) => prev.filter((_, i) => i !== idx))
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
                idPrefix="new-design"
                value={newDesignDetails}
                onChange={setNewDesignDetails}
                token={token}
                onError={(msg) => setError(msg)}
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={newDesignSaving || newDesignUploading}
                  className="px-4 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {newDesignSaving ? 'Publishing...' : 'Publish Approved Dress'}
                </button>
              </div>
            </form>
          )}

          {visibleDesigns.length === 0 ? (
            <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs text-[#6B6862]">
              No tailor submissions in this filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {visibleDesigns.map((d) => {
                const fabricCharge = Number(d.fabricPrice ?? d.startingPrice ?? 0);
                const stitchCharge = Number(d.stitchingCharges || 0);
                const total = Number(d.totalPrice || 0) > 0 ? Number(d.totalPrice) : fabricCharge + stitchCharge;
                return (
                  <div
                    key={d.id}
                    className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3 text-xs flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-mono-tabular text-[#6B6862]">
                            {d.designCode} · Tailor: <strong>{d.tailorName}</strong> · {d.department}
                          </div>
                          <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                            {d.title}
                          </h3>
                          <div className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] font-medium">
                            {d.categoryName || d.dressType}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold capitalize ${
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
                            {d.isActive ? 'Active' : 'Inactive'}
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

                      <p className="text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                        {d.description}
                      </p>

                      {editingDesignId === d.id && editDesignDraft && (
                        <div className="p-3.5 rounded-xl border border-[#8C1D2F]/40 bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                              Edit Stitching Dress Design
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
                              <label className="block font-semibold mb-1">Dress Name *</label>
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
                              <label className="block font-semibold mb-1">Department</label>
                              <select
                                value={editDesignDraft.department}
                                onChange={(e) =>
                                  setEditDesignDraft((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          department: e.target.value as 'Womens' | 'Mens',
                                        }
                                      : prev
                                  )
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                              >
                                <option value="Womens">Girls / Womens</option>
                                <option value="Mens">Mens</option>
                              </select>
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
                              <label className="block font-semibold mb-1">Est. Delivery Days</label>
                              <input
                                type="number"
                                min={1}
                                max={180}
                                value={editDesignDraft.estimatedDeliveryDays}
                                onChange={(e) =>
                                  setEditDesignDraft((prev) =>
                                    prev
                                      ? { ...prev, estimatedDeliveryDays: e.target.value }
                                      : prev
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
                              <UploadStatusIndicator state={uploadState} onDismiss={() => setUploadState(null)} />
                            )}
                            {editDesignDraft.images.length > 0 && (
                              <div className="flex flex-wrap gap-2">
                                {editDesignDraft.images.map((imgUrl, idx) => (
                                  <div
                                    key={`edit-td-${d.id}-${idx}`}
                                    className="relative w-12 h-14 rounded-lg overflow-hidden border border-[#E8E4DC]"
                                  >
                                    <SmartImage
                                      src={imgUrl}
                                      alt="Design photo"
                                      className="w-full h-full object-cover"
                                    />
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
                            idPrefix={`edit-design-${d.id}`}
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
                              className="px-3.5 py-1.5 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {editSaving ? 'Saving...' : 'Save Changes'}
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1.5 text-[11px]">
                        <div>
                          <Layers className="w-3 h-3 inline mr-1" />
                          <strong>Fabric:</strong> {[d.fabricType, d.fabricInfo].filter(Boolean).join(' — ') || '—'}{' '}
                          {d.fabricAvailability ? `(${d.fabricAvailability})` : ''}
                        </div>
                        {(d.stitchingDetails || d.stitchingType || d.doubleStitchingLocations) && (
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
                                {d.availableColors.length} Colour{d.availableColors.length > 1 ? 's' : ''}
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
                              <span>Tailor Notes Added</span>
                            </span>
                          )}
                        </div>
                        {d.otherDetails && (
                          <div>
                            <strong>Other:</strong> {d.otherDetails}
                          </div>
                        )}
                        <div className="pt-1 font-mono-tabular flex flex-wrap gap-3">
                          <span>Fabric: {formatINR(fabricCharge)}</span>
                          <span>Stitching: {formatINR(stitchCharge)}</span>
                          <span className="font-bold">Total: {formatINR(total)}</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {d.estimatedDeliveryDays}d
                          </span>
                        </div>
                      </div>

                      {/* Admin-Only ZENZE Unlock Setting for Stitch My Dress Design */}
                      <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                            Apply ZENZE Unlock? (Admin Only)
                          </span>
                          <span className="text-[11px] text-[#6B6862]">
                            Tailors cannot control this setting.
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDesignTasksEnabled((prev) => ({ ...prev, [d.id]: false }))
                            }
                            className={`px-2.5 py-1.5 rounded border text-left flex items-center gap-1.5 cursor-pointer ${
                              !(designTasksEnabled[d.id] ?? Boolean(d.tasksEnabled))
                                ? 'border-[#141413] bg-white dark:border-[#F5F3EE] dark:bg-[#16161A] font-semibold'
                                : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                            }`}
                          >
                            <input
                              type="radio"
                              readOnly
                              checked={!(designTasksEnabled[d.id] ?? Boolean(d.tasksEnabled))}
                              className="accent-[#141413]"
                            />
                            <span>NO – Disable ZENZE Unlock</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDesignTasksEnabled((prev) => ({ ...prev, [d.id]: true }))
                            }
                            className={`px-2.5 py-1.5 rounded border text-left flex items-center gap-1.5 cursor-pointer ${
                              designTasksEnabled[d.id] ?? Boolean(d.tasksEnabled)
                                ? 'border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold'
                                : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                            }`}
                          >
                            <input
                              type="radio"
                              readOnly
                              checked={designTasksEnabled[d.id] ?? Boolean(d.tasksEnabled)}
                              className="accent-[#8C1D2F]"
                            />
                            <span>YES – Enable ZENZE Unlock</span>
                          </button>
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
                              className="w-40 px-2.5 py-1 rounded border border-[#8C1D2F] bg-white dark:bg-[#16161A] font-mono-tabular"
                            />
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block font-semibold mb-1">Admin Review Note</label>
                        <input
                          type="text"
                          value={reviewNotes[d.id] ?? ''}
                          onChange={(e) =>
                            setReviewNotes((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          placeholder="Feedback for tailor (optional)"
                          className="w-full px-3 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                      <div className="flex flex-wrap gap-2">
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
                        <button
                          type="button"
                          disabled={updatingDesignId === d.id}
                          onClick={() => handleReviewDesign(d, 'approved', true)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#16A34A] text-white font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve &amp; Publish</span>
                        </button>
                        <button
                          type="button"
                          disabled={updatingDesignId === d.id}
                          onClick={() => handleReviewDesign(d, d.approvalStatus, d.isActive)}
                          className="px-3 py-1.5 rounded-lg border border-[#141413] dark:border-[#F5F3EE] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Save Settings
                        </button>
                        <button
                          type="button"
                          disabled={updatingDesignId === d.id}
                          onClick={() => handleReviewDesign(d, 'rejected', false)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DC2626] text-[#DC2626] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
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
                        onClick={() => handleDeleteDesign(d)}
                        aria-label="Delete design"
                        className="p-1.5 text-[#DC2626] cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {/* In-Page Image Lightbox for Customer Colour Reference Photos */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-2xl w-full rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                {lightboxImage.label}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-lg hover:bg-[#FAF9F7] dark:hover:bg-[#0E0E10] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75dvh] rounded-xl overflow-hidden bg-[#EFECE6] dark:bg-[#0E0E10] flex items-center justify-center">
              <SmartImage
                src={lightboxImage.url}
                alt={lightboxImage.label}
                className="max-h-[75dvh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
