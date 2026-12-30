import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from './UploadStatusIndicator';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  ImagePlus,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  Send,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest } from '../../lib/api';
import {
  createCategoryInSupabase,
  createPreRequestCatalogItemInSupabase,
  deleteCategoryFromSupabase,
  deletePreRequestRowInSupabase,
  fetchAdminPreRequestOverviewFromSupabase,
  fetchCategoriesFromSupabase,
  saveProductToSupabase,
  updateCategoryInSupabase,
  updatePreRequestRowInSupabase,
  uploadCatalogMediaToSupabase,
} from '../../lib/supabaseCatalog';
import { formatDate, formatINR } from '../../lib/format';
import {
  PRE_REQUEST_STATUS_LABELS,
  type AdminPreRequest,
  type PreRequestCatalogItem,
  type PreRequestCategory,
  type PreRequestGender,
  type PreRequestProviderStatus,
  type PreRequestStatus,
} from '../../shared/preRequest';

interface ReadyMadeCategoryOption {
  id: number;
  name: string;
  slug: string;
  parentSection: string;
}

interface AdminPreRequestOverview {
  gender: PreRequestGender;
  categories: PreRequestCategory[];
  catalogItems: PreRequestCatalogItem[];
  requests: AdminPreRequest[];
  providerStatus: PreRequestProviderStatus;
  readyMadeCategories: ReadyMadeCategoryOption[];
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function isPastDeadline(req: AdminPreRequest): boolean {
  if (req.status === 'available' || req.status === 'not_available') return false;
  const ts = Date.parse(req.responseDeadlineAt);
  return Number.isFinite(ts) && ts < Date.now();
}

export function AdminPreRequestManager({
  token,
  onRefreshStorefront,
}: {
  token: string | null;
  onRefreshStorefront?: () => void;
}) {
  const [gender, setGender] = useState<PreRequestGender>('girls');
  const [subTab, setSubTab] = useState<'requests' | 'catalog' | 'categories'>('requests');
  const [data, setData] = useState<AdminPreRequestOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);

  // Request filters & editing state
  const [statusFilter, setStatusFilter] = useState<'all' | PreRequestStatus>('all');
  const [requestSearch, setRequestSearch] = useState('');
  const [expandedReqId, setExpandedReqId] = useState<number | null>(null);
  const [draftStatus, setDraftStatus] = useState<PreRequestStatus>('pending');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftPrice, setDraftPrice] = useState('');
  const [draftDetails, setDraftDetails] = useState('');
  const [savingReqId, setSavingReqId] = useState<number | null>(null);
  const [notifyingReqId, setNotifyingReqId] = useState<number | null>(null);

  // Lightbox
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Publish to Ready-Made modal
  const [publishTarget, setPublishTarget] = useState<AdminPreRequest | null>(null);
  const [pubName, setPubName] = useState('');
  const [pubPrice, setPubPrice] = useState('');
  const [pubCategoryId, setPubCategoryId] = useState('');
  const [pubColorName, setPubColorName] = useState('As Pictured');
  const [pubDesc, setPubDesc] = useState('');
  const [pubStock, setPubStock] = useState({ S: '2', M: '3', L: '3', XL: '2' });
  const [pubBusy, setPubBusy] = useState(false);

  // Catalog form (Add / Edit)
  const [showAddDesign, setShowAddDesign] = useState(false);
  const [designName, setDesignName] = useState('');
  const [designCatId, setDesignCatId] = useState('');
  const [designDesc, setDesignDesc] = useState('');
  const [designPhoto, setDesignPhoto] = useState('');
  const [uploadingDesignPhoto, setUploadingDesignPhoto] = useState(false);
  const [savingDesign, setSavingDesign] = useState(false);
  const designFileRef = useRef<HTMLInputElement | null>(null);

  const [editingItem, setEditingItem] = useState<PreRequestCatalogItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editCatId, setEditCatId] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPhoto, setEditPhoto] = useState('');
  const [editOrder, setEditOrder] = useState('0');
  const [uploadingEditPhoto, setUploadingEditPhoto] = useState(false);
  const editFileRef = useRef<HTMLInputElement | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'catalog'; id: number; name: string } | { kind: 'category'; id: number; name: string } | null
  >(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Category CRUD
  const [newCatName, setNewCatName] = useState('');
  const [savingCat, setSavingCat] = useState(false);
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  const loadOverview = useCallback(
    async (activeGender: PreRequestGender) => {
      if (!token) return;
      setLoading(true);
      try {
        if (isSupabaseConfigured()) {
          const [overview, readyCats] = await Promise.all([
            fetchAdminPreRequestOverviewFromSupabase(activeGender),
            fetchCategoriesFromSupabase({ includeInactive: true }),
          ]);
          const mappedCats: PreRequestCategory[] = readyCats
            .filter((c) =>
              activeGender === 'girls'
                ? c.parentSection === 'Womens'
                : c.parentSection === 'Mens'
            )
            .map((c) => ({
              id: c.id,
              gender: activeGender,
              name: c.name,
              slug: c.slug,
              displayOrder: c.displayOrder,
              isActive: c.isActive,
              createdAt: '',
              updatedAt: '',
            }));
          setData({
            gender: activeGender,
            categories: mappedCats,
            catalogItems: overview.catalogItems,
            requests: overview.requests,
            providerStatus: {
              whatsappApiConfigured: false,
              smsApiConfigured: false,
              summary: 'Managed directly via Supabase pre_request_dresses & categories tables.',
            },
            readyMadeCategories: readyCats.map((c) => ({
              id: c.id,
              name: c.name,
              slug: c.slug,
              parentSection: c.parentSection,
            })),
          });
          return;
        }
        const res = await apiRequest<AdminPreRequestOverview>(
          `/api/admin/pre-request/overview?gender=${activeGender}`,
          { token }
        );
        setData(res);
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'Unable to load Pre-Request Dresses data.',
        });
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    setExpandedReqId(null);
    setEditingItem(null);
    setShowAddDesign(false);
    setNotice(null);
    setStatusFilter('all');
    setRequestSearch('');
    void loadOverview(gender);
  }, [gender, loadOverview]);

  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const uploadAdminPhoto = async (file: File): Promise<string> => {
    if (isSupabaseConfigured()) {
      const uploaded = await uploadCatalogMediaToSupabase(file, 'pre-request');
      return uploaded.url;
    }
    const res = await uploadMediaFile({
      file,
      token: token || '',
      endpoint: '/api/admin/pre-request/upload-photo',
      purpose: 'pre_request_admin',
      allowedKind: 'image_or_video',
      onProgress: (state) => setUploadState(state),
    });
    return res.url;
  };

  const openRequestEditor = (req: AdminPreRequest) => {
    if (expandedReqId === req.id) {
      setExpandedReqId(null);
      return;
    }
    setExpandedReqId(req.id);
    setDraftStatus(req.status);
    setDraftNotes(req.adminNotes);
    setDraftPrice(req.sourcedPrice !== null ? String(req.sourcedPrice) : '');
    setDraftDetails(req.sourcedDetails);
  };

  const saveRequestChanges = async (reqId: number) => {
    setSavingReqId(reqId);
    setNotice(null);
    try {
      if (isSupabaseConfigured()) {
        await updatePreRequestRowInSupabase(reqId, {
          status: draftStatus,
          admin_notes: draftNotes,
          sourced_price: draftPrice === '' ? null : Number(draftPrice),
          sourced_details: draftDetails,
        });
      } else {
        await apiRequest(`/api/admin/pre-request/requests/${reqId}`, {
          method: 'PUT',
          token,
          body: {
            status: draftStatus,
            adminNotes: draftNotes,
            sourcedPrice: draftPrice === '' ? null : Number(draftPrice),
            sourcedDetails: draftDetails,
          },
        });
      }
      setNotice({ type: 'ok', text: 'Request updated successfully.' });
      await loadOverview(gender);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update request.' });
    } finally {
      setSavingReqId(null);
    }
  };

  const handleNotifyCustomer = async (req: AdminPreRequest) => {
    setNotifyingReqId(req.id);
    setNotice(null);
    try {
      if (isSupabaseConfigured()) {
        const digits = String(req.customerPhone || '').replace(/\D/g, '');
        const waText = encodeURIComponent(
          `Hello ${req.customerName}, regarding your ZENZE Pre-Request ${req.requestCode} (${req.dressName}): status is now ${PRE_REQUEST_STATUS_LABELS[req.status]}.${req.sourcedPrice != null ? ` Estimated price: ₹${req.sourcedPrice}.` : ''}`
        );
        const waUrl = digits ? `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${waText}` : '';
        setNotice({
          type: 'warn',
          text: waUrl
            ? 'Automated WhatsApp/SMS API is not configured. Use the WhatsApp or Call buttons on this request to contact the customer directly.'
            : 'Automated WhatsApp/SMS API is not configured and no phone number is saved on this request.',
        });
        return;
      }
      const res = await apiRequest<{
        delivered: boolean;
        outcome: 'sent' | 'not_configured' | 'failed';
        message: string;
        manualWhatsAppUrl: string;
      }>(`/api/admin/pre-request/requests/${req.id}/notify`, {
        method: 'POST',
        token,
      });
      setNotice({
        type: res.delivered ? 'ok' : res.outcome === 'failed' ? 'err' : 'warn',
        text: res.message,
      });
      await loadOverview(gender);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Notification check failed.' });
    } finally {
      setNotifyingReqId(null);
    }
  };

  const logManualContact = async (reqId: number, channel: 'manual_whatsapp' | 'manual_call') => {
    if (isSupabaseConfigured()) return;
    try {
      await apiRequest(`/api/admin/pre-request/requests/${reqId}/log-manual-contact`, {
        method: 'POST',
        token,
        body: { channel },
      });
      await loadOverview(gender);
    } catch {
      // non-fatal log error
    }
  };

  const openPublishModal = (req: AdminPreRequest) => {
    const cats = data?.readyMadeCategories || [];
    const preferredCat = cats.find((c) =>
      gender === 'girls' ? c.parentSection === 'Womens' : c.parentSection === 'Mens'
    );
    setPublishTarget(req);
    setPubName(req.dressName);
    setPubPrice(req.sourcedPrice !== null ? String(req.sourcedPrice) : '');
    setPubCategoryId(preferredCat ? String(preferredCat.id) : cats[0] ? String(cats[0].id) : '');
    setPubColorName('As Pictured');
    setPubDesc(req.sourcedDetails || `Sourced for ZENZE Pre-Request ${req.requestCode}.`);
    setPubStock({ S: '2', M: '3', L: '3', XL: '2' });
  };

  const submitPublishReadyMade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publishTarget) return;
    setPubBusy(true);
    setNotice(null);
    try {
      if (isSupabaseConfigured()) {
        const numericPrice = Number(pubPrice);
        if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
          throw new Error('Enter a valid positive selling price.');
        }
        const imgs = publishTarget.referenceImages.filter(Boolean);
        await saveProductToSupabase({
          name: pubName.trim(),
          department: gender,
          categoryId: pubCategoryId ? Number(pubCategoryId) : undefined,
          priceDisplayMode: 'selling_price',
          description: pubDesc.trim(),
          isPublished: true,
          isNewArrival: true,
          primaryImages: imgs,
          basePrice: numericPrice,
          deliveryCharge: 0,
          variants: [
            {
              colorName: pubColorName.trim() || 'As Pictured',
              colorHex: '#141413',
              images: imgs,
              inventory: (['S', 'M', 'L', 'XL'] as const).map((sz) => ({
                sizeCode: sz,
                stockQty: Math.max(0, Math.floor(Number(pubStock[sz]) || 0)),
                isEnabled: true,
                sku: '',
              })),
            },
          ],
        });
        await updatePreRequestRowInSupabase(publishTarget.id, {
          status: 'available',
          sourced_price: numericPrice,
          sourced_details: pubDesc.trim(),
        });
        const publishedName = pubName.trim();
        setPublishTarget(null);
        setNotice({
          type: 'ok',
          text: `Published "${publishedName}" to Ready-Made (${formatINR(numericPrice)}) in Supabase.`,
        });
        await loadOverview(gender);
        onRefreshStorefront?.();
        return;
      }
      const res = await apiRequest<{ product: { name: string; slug: string; price: number } }>(
        `/api/admin/pre-request/requests/${publishTarget.id}/publish-ready-made`,
        {
          method: 'POST',
          token,
          body: {
            productName: pubName.trim(),
            price: Number(pubPrice),
            categoryId: Number(pubCategoryId),
            colorName: pubColorName.trim() || 'As Pictured',
            description: pubDesc.trim(),
            stockBySize: {
              S: Number(pubStock.S) || 0,
              M: Number(pubStock.M) || 0,
              L: Number(pubStock.L) || 0,
              XL: Number(pubStock.XL) || 0,
            },
          },
        }
      );
      setPublishTarget(null);
      setNotice({
        type: 'ok',
        text: `Published "${res.product.name}" to Ready-Made (${formatINR(res.product.price)}) and linked to this request. No order was created.`,
      });
      await loadOverview(gender);
      onRefreshStorefront?.();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to publish product.' });
    } finally {
      setPubBusy(false);
    }
  };

  const handleAddDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!designName.trim() || !designPhoto) {
      setNotice({ type: 'err', text: 'Enter a dress name and upload a reference photo.' });
      return;
    }
    setSavingDesign(true);
    setNotice(null);
    try {
      if (isSupabaseConfigured()) {
        const selectedCat = (data?.categories || []).find((c) => String(c.id) === designCatId);
        await createPreRequestCatalogItemInSupabase({
          gender,
          name: designName.trim(),
          description: designDesc.trim(),
          imageUrl: designPhoto,
          categoryId: selectedCat ? selectedCat.id : null,
          categoryName: selectedCat?.name || 'Reference',
        });
      } else {
        await apiRequest('/api/admin/pre-request/catalog', {
          method: 'POST',
          token,
          body: {
            gender,
            name: designName.trim(),
            categoryId: designCatId ? Number(designCatId) : null,
            description: designDesc.trim(),
            imageUrl: designPhoto,
            isActive: true,
          },
        });
      }
      setDesignName('');
      setDesignCatId('');
      setDesignDesc('');
      setDesignPhoto('');
      setShowAddDesign(false);
      setNotice({ type: 'ok', text: `Added new ${gender === 'girls' ? 'Girls' : 'Boys'} design.` });
      await loadOverview(gender);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to add design.' });
    } finally {
      setSavingDesign(false);
    }
  };

  const startEditItem = (item: PreRequestCatalogItem) => {
    setEditingItem(item);
    setEditName(item.name);
    setEditCatId(item.categoryId ? String(item.categoryId) : '');
    setEditDesc(item.description);
    setEditPhoto(item.imageUrl);
    setEditOrder(String(item.displayOrder));
  };

  const handleSaveEditItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSavingDesign(true);
    setNotice(null);
    try {
      if (isSupabaseConfigured()) {
        await updatePreRequestRowInSupabase(editingItem.id, {
          dress_name: editName.trim(),
          description: editDesc.trim(),
          image_url: editPhoto,
          display_order: Number(editOrder) || 0,
        });
      } else {
        await apiRequest(`/api/admin/pre-request/catalog/${editingItem.id}`, {
          method: 'PUT',
          token,
          body: {
            name: editName.trim(),
            categoryId: editCatId ? Number(editCatId) : null,
            description: editDesc.trim(),
            imageUrl: editPhoto,
            displayOrder: Number(editOrder) || 0,
          },
        });
      }
      setEditingItem(null);
      setNotice({ type: 'ok', text: 'Design updated successfully.' });
      await loadOverview(gender);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update design.' });
    } finally {
      setSavingDesign(false);
    }
  };

  const toggleItemActive = async (item: PreRequestCatalogItem) => {
    try {
      if (isSupabaseConfigured()) {
        await updatePreRequestRowInSupabase(item.id, { is_active: !item.isActive });
      } else {
        await apiRequest(`/api/admin/pre-request/catalog/${item.id}`, {
          method: 'PUT',
          token,
          body: { isActive: !item.isActive },
        });
      }
      await loadOverview(gender);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update status.' });
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setSavingCat(true);
    setNotice(null);
    try {
      if (isSupabaseConfigured()) {
        await createCategoryInSupabase({
          name: newCatName.trim(),
          parentSection: gender === 'girls' ? 'Womens' : 'Mens',
        });
      } else {
        await apiRequest('/api/admin/pre-request/categories', {
          method: 'POST',
          token,
          body: { gender, name: newCatName.trim() },
        });
      }
      setNewCatName('');
      setNotice({ type: 'ok', text: 'Category added.' });
      await loadOverview(gender);
      onRefreshStorefront?.();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to add category.' });
    } finally {
      setSavingCat(false);
    }
  };

  const handleSaveCategoryName = async (id: number) => {
    if (!editingCatName.trim()) return;
    try {
      if (isSupabaseConfigured()) {
        await updateCategoryInSupabase(id, { name: editingCatName.trim() });
      } else {
        await apiRequest(`/api/admin/pre-request/categories/${id}`, {
          method: 'PUT',
          token,
          body: { name: editingCatName.trim() },
        });
      }
      setEditingCatId(null);
      await loadOverview(gender);
      onRefreshStorefront?.();
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update category.' });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      if (deleteTarget.kind === 'catalog') {
        if (isSupabaseConfigured()) {
          await deletePreRequestRowInSupabase(deleteTarget.id);
        } else {
          await apiRequest(`/api/admin/pre-request/catalog/${deleteTarget.id}`, {
            method: 'DELETE',
            token,
          });
        }
      } else {
        if (isSupabaseConfigured()) {
          await deleteCategoryFromSupabase(deleteTarget.id);
        } else {
          await apiRequest(`/api/admin/pre-request/categories/${deleteTarget.id}`, {
            method: 'DELETE',
            token,
          });
        }
        onRefreshStorefront?.();
      }
      setNotice({ type: 'ok', text: `Deleted "${deleteTarget.name}".` });
      setDeleteTarget(null);
      await loadOverview(gender);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setDeleteBusy(false);
    }
  };

  const filteredRequests = useMemo(() => {
    const list = data?.requests || [];
    return list.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (requestSearch.trim()) {
        const q = requestSearch.trim().toLowerCase();
        return (
          r.requestCode.toLowerCase().includes(q) ||
          r.dressName.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          r.customerPhone.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data?.requests, statusFilter, requestSearch]);

  return (
    <div className="space-y-6">
      {/* Header + Independent Girls vs Boys Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Pre-Request Dresses
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5">
            Separate sourcing catalogs, categories, and customer requests for Girls and Boys. Completely separate from Stitching and Ready-Made uploads.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview(gender)}
          className="self-start min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Two Completely Independent Section Tabs */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#EFECE6] dark:bg-[#1A1A20] max-w-md">
        {(
          [
            { id: 'girls' as PreRequestGender, label: 'GIRLS PRE-REQUESTS' },
            { id: 'boys' as PreRequestGender, label: 'BOYS PRE-REQUESTS' },
          ] as const
        ).map((tab) => {
          const active = gender === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`admin-prereq-tab-${tab.id}`}
              onClick={() => setGender(tab.id)}
              className={`min-h-[42px] px-3 py-2 text-xs font-semibold tracking-wide rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#FFFFFF] dark:bg-[#141417] text-[#141413] dark:text-[#F5F3EE] shadow-xs'
                  : 'text-[#57544F] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Honest Provider Status Note */}
      {data?.providerStatus && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs ${
            data.providerStatus.whatsappApiConfigured
              ? 'border-[#A7F3D0] dark:border-[#1E4D3B] bg-[#ECFDF5] dark:bg-[#11261E] text-[#065F46] dark:text-[#6EE7B7]'
              : 'border-[#FDE68A] dark:border-[#4A3B12] bg-[#FFFBEB] dark:bg-[#241D0B] text-[#92400E] dark:text-[#FCD34D]'
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">{data.providerStatus.summary}</p>
        </div>
      )}

      {notice && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-medium ${
            notice.type === 'ok'
              ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] dark:border-[#1E4D3B] dark:bg-[#11261E] dark:text-[#6EE7B7]'
              : notice.type === 'warn'
                ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:border-[#4A3B12] dark:bg-[#241D0B] dark:text-[#FCD34D]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] dark:border-[#4B1D1D] dark:bg-[#261212] dark:text-[#FCA5A5]'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice" className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sub-navigation within selected gender */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
        {[
          { id: 'requests' as const, label: `Customer Requests (${data?.requests.length ?? 0})` },
          { id: 'catalog' as const, label: `Catalog Designs (${data?.catalogItems.length ?? 0})` },
          { id: 'categories' as const, label: `Categories (${data?.categories.length ?? 0})` },
        ].map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                active
                  ? 'bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413]'
                  : 'text-[#57544F] dark:text-[#A39F97] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading && !data ? (
        <p className="text-sm text-[#6B6862]">Loading {gender === 'girls' ? 'Girls' : 'Boys'} Pre-Requests...</p>
      ) : null}

      {/* SUB-TAB 1: CUSTOMER REQUESTS */}
      {subTab === 'requests' && data && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              type="text"
              value={requestSearch}
              onChange={(e) => setRequestSearch(e.target.value)}
              placeholder="Search request ID, dress name, customer, or phone..."
              className="flex-1 min-h-[40px] px-3.5 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(['all', 'pending', 'sourcing', 'available', 'not_available'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
                    statusFilter === s
                      ? 'bg-[#8C1D2F] text-white'
                      : 'bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#A39F97]'
                  }`}
                >
                  {s === 'all' ? 'All' : PRE_REQUEST_STATUS_LABELS[s]}
                </button>
              ))}
            </div>
          </div>

          {filteredRequests.length === 0 ? (
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-8 text-center text-sm text-[#6B6862]">
              No {gender === 'girls' ? 'Girls' : 'Boys'} customer pre-requests match this filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRequests.map((req) => {
                const expanded = expandedReqId === req.id;
                const overdue = isPastDeadline(req);
                return (
                  <div
                    key={req.id}
                    className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden"
                  >
                    <div className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        {req.referenceImages[0] ? (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(req.referenceImages[0])}
                            className="w-16 aspect-[3/4] rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] shrink-0 cursor-pointer"
                          >
                            <img
                              src={req.referenceImages[0]}
                              alt={req.dressName}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ) : null}
                        <div className="min-w-0 space-y-1">
                          <p className="text-[11px] text-[#6B6862] dark:text-[#9CA3AF] tabular-nums">
                            {req.requestCode} · {req.requestType === 'custom_upload' ? 'Uploaded Design' : 'Catalog Reference'} ·{' '}
                            {PRE_REQUEST_STATUS_LABELS[req.status]}
                          </p>
                          <h3 className="text-sm sm:text-base font-semibold text-[#141413] dark:text-[#F5F3EE]">
                            {req.dressName}
                          </h3>
                          <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] tabular-nums">
                            {req.customerName} · {req.customerPhone}
                          </p>
                          {req.message && (
                            <p className="text-xs text-[#57544F] dark:text-[#A39F97] leading-relaxed">
                              &ldquo;{req.message}&rdquo;
                            </p>
                          )}
                          <p
                            className={`text-[11px] flex items-center gap-1 tabular-nums ${
                              overdue ? 'text-[#991B1B] dark:text-[#FCA5A5] font-medium' : 'text-[#6B6862] dark:text-[#9CA3AF]'
                            }`}
                          >
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              {overdue ? 'Overdue · ' : ''}24h deadline: {formatDate(req.responseDeadlineAt)}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {req.manualCallUrl && (
                          <a
                            href={req.manualCallUrl}
                            onClick={() => void logManualContact(req.id, 'manual_call')}
                            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24]"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>Call</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openRequestEditor(req)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{expanded ? 'Close' : 'Manage'}</span>
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="border-t border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-4 sm:p-5 space-y-5">
                        {req.referenceImages.length > 0 && (
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                              Reference Photos ({req.referenceImages.length})
                            </p>
                            <div className="flex flex-wrap gap-2.5">
                              {req.referenceImages.map((url, idx) => (
                                <button
                                  key={`${url}-${idx}`}
                                  type="button"
                                  onClick={() => setLightboxUrl(url)}
                                  className="w-20 aspect-[3/4] rounded-lg overflow-hidden border border-[#D8D3C8] dark:border-[#2E2E34] cursor-pointer"
                                >
                                  <img src={url} alt={`Reference ${idx + 1}`} className="w-full h-full object-cover" />
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-medium mb-1">Request Status</label>
                            <select
                              value={draftStatus}
                              onChange={(e) => setDraftStatus(e.target.value as PreRequestStatus)}
                              className="w-full min-h-[42px] px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FFFFFF] dark:bg-[#16161A]"
                            >
                              <option value="pending">Pending</option>
                              <option value="sourcing">Sourcing</option>
                              <option value="available">Available</option>
                              <option value="not_available">Not Available</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium mb-1">Sourced Price (INR)</label>
                            <input
                              type="number"
                              min="0"
                              value={draftPrice}
                              onChange={(e) => setDraftPrice(e.target.value)}
                              placeholder="Enter price when dress is found"
                              className="w-full min-h-[42px] px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FFFFFF] dark:bg-[#16161A] tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium mb-1">
                              Sourced Dress Details (Visible to customer)
                            </label>
                            <textarea
                              rows={3}
                              value={draftDetails}
                              onChange={(e) => setDraftDetails(e.target.value)}
                              placeholder="Fabric, available sizes, colours, estimated delivery..."
                              className="w-full px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FFFFFF] dark:bg-[#16161A] resize-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium mb-1">
                              Private Admin Notes (Internal only)
                            </label>
                            <textarea
                              rows={3}
                              value={draftNotes}
                              onChange={(e) => setDraftNotes(e.target.value)}
                              placeholder="Supplier info, wholesale quote, internal follow-ups..."
                              className="w-full px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FFFFFF] dark:bg-[#16161A] resize-none"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            disabled={savingReqId === req.id}
                            onClick={() => void saveRequestChanges(req.id)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#701625] text-white rounded-lg cursor-pointer disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{savingReqId === req.id ? 'Saving...' : 'Save Updates'}</span>
                          </button>

                          {!req.linkedProductId ? (
                            <button
                              type="button"
                              onClick={() => openPublishModal(req)}
                              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-[#141413] dark:border-[#F5F3EE] rounded-lg hover:bg-[#141413] hover:text-[#FAF9F7] dark:hover:bg-[#F5F3EE] dark:hover:text-[#141413] cursor-pointer"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              <span>Publish to Ready-Made</span>
                            </button>
                          ) : (
                            <a
                              href={`/product/${req.linkedProductSlug}`}
                              target="_blank"
                              rel="noreferrer"
                              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#047857] dark:text-[#6EE7B7] border border-[#A7F3D0] dark:border-[#1E4D3B] rounded-lg"
                            >
                              <span>Linked: {req.linkedProductName}</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}

                          <button
                            type="button"
                            disabled={notifyingReqId === req.id}
                            onClick={() => void handleNotifyCustomer(req)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FFFFFF] dark:bg-[#16161A] rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer disabled:opacity-60"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>
                              {notifyingReqId === req.id
                                ? 'Checking...'
                                : data.providerStatus.whatsappApiConfigured
                                  ? 'Send WhatsApp Update'
                                  : 'Check & Prepare Notification'}
                            </span>
                          </button>

                          <a
                            href={req.manualWhatsAppUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => void logManualContact(req.id, 'manual_whatsapp')}
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Open Manual WhatsApp</span>
                          </a>
                        </div>

                        {req.notificationLogs.length > 0 && (
                          <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-1.5">
                            <p className="text-[11px] font-semibold text-[#57544F] dark:text-[#B5B0A8]">
                              Notification History
                            </p>
                            {req.notificationLogs.slice(0, 4).map((log) => (
                              <p
                                key={log.id}
                                className="text-[11px] text-[#6B6862] dark:text-[#9CA3AF] tabular-nums"
                              >
                                {formatDate(log.createdAt)} · {log.channel} · {log.status}
                                {log.errorDetail ? ` — ${log.errorDetail}` : ''}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: CATALOG DESIGNS */}
      {subTab === 'catalog' && data && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#57544F] dark:text-[#A39F97]">
              Edit, deactivate, or permanently delete any {gender === 'girls' ? 'Girls' : 'Boys'} design (including initial sample items).
            </p>
            <button
              type="button"
              onClick={() => setShowAddDesign((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#701625] text-white rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddDesign ? 'Close Form' : `Add ${gender === 'girls' ? 'Girls' : 'Boys'} Design`}</span>
            </button>
          </div>

          {showAddDesign && (
            <form
              onSubmit={handleAddDesign}
              className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-5 space-y-4"
            >
              <h3 className="text-sm font-semibold">
                Add New {gender === 'girls' ? 'Girls' : 'Boys'} Pre-Request Design
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Dress Name *</label>
                  <input
                    type="text"
                    required
                    value={designName}
                    onChange={(e) => setDesignName(e.target.value)}
                    placeholder="e.g. Festive Sharara Set"
                    className="w-full min-h-[42px] px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Category</label>
                  <select
                    value={designCatId}
                    onChange={(e) => setDesignCatId(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  >
                    <option value="">General</option>
                    {data.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Short Description</label>
                <textarea
                  rows={2}
                  value={designDesc}
                  onChange={(e) => setDesignDesc(e.target.value)}
                  placeholder="Optional reference details"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] resize-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <input
                  ref={designFileRef}
                  type="file"
                  accept={ALLOWED_MEDIA_ACCEPT}
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setUploadingDesignPhoto(true);
                    try {
                      const url = await uploadAdminPhoto(file);
                      setDesignPhoto(url);
                    } catch (err) {
                      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Upload failed.' });
                    } finally {
                      setUploadingDesignPhoto(false);
                      if (designFileRef.current) designFileRef.current.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingDesignPhoto}
                  onClick={() => designFileRef.current?.click()}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>{uploadingDesignPhoto ? 'Uploading...' : designPhoto ? 'Replace Photo / Video' : 'Upload Photo / Video *'}</span>
                </button>
                <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">Max 500 MB</span>
                {uploadState && (
                  <UploadStatusIndicator state={uploadState} onDismiss={() => setUploadState(null)} className="w-full" />
                )}
                {designPhoto && (
                  <img
                    src={designPhoto}
                    alt="Preview"
                    className="w-12 h-16 object-cover rounded-md border border-[#E8E4DC] dark:border-[#27272C]"
                  />
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddDesign(false)}
                  className="min-h-[40px] px-4 py-2 text-xs border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDesign || uploadingDesignPhoto}
                  className="min-h-[40px] px-5 py-2 text-xs font-semibold bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {savingDesign ? 'Saving...' : 'Save Design'}
                </button>
              </div>
            </form>
          )}

          {editingItem && (
            <form
              onSubmit={handleSaveEditItem}
              className="rounded-xl border border-[#8C1D2F]/40 bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Edit Design: {editingItem.name}</h3>
                <button type="button" onClick={() => setEditingItem(null)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Dress Name *</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Category</label>
                  <select
                    value={editCatId}
                    onChange={(e) => setEditCatId(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  >
                    <option value="">General</option>
                    {data.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Display Order</label>
                  <input
                    type="number"
                    min="0"
                    value={editOrder}
                    onChange={(e) => setEditOrder(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] tabular-nums"
                  />
                </div>
              </div>
              <textarea
                rows={2}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder="Description"
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] resize-none"
              />
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={editFileRef}
                  type="file"
                  accept={ALLOWED_MEDIA_ACCEPT}
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setUploadingEditPhoto(true);
                    try {
                      const url = await uploadAdminPhoto(file);
                      setEditPhoto(url);
                    } catch (err) {
                      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Upload failed.' });
                    } finally {
                      setUploadingEditPhoto(false);
                      if (editFileRef.current) editFileRef.current.value = '';
                    }
                  }}
                />
                {editPhoto && (
                  <img src={editPhoto} alt="Preview" className="w-12 h-16 object-cover rounded-md border border-[#E8E4DC]" />
                )}
                <button
                  type="button"
                  disabled={uploadingEditPhoto}
                  onClick={() => editFileRef.current?.click()}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>{uploadingEditPhoto ? 'Uploading...' : 'Replace Photo'}</span>
                </button>
                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingItem(null)}
                    className="min-h-[38px] px-3.5 py-2 text-xs border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingDesign || uploadingEditPhoto}
                    className="min-h-[38px] px-4 py-2 text-xs font-semibold bg-[#8C1D2F] text-white rounded-lg cursor-pointer"
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.catalogItems.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden flex flex-col ${
                  !item.isActive ? 'opacity-70' : ''
                }`}
              >
                <div className="aspect-[3/4] w-full overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24]">
                  <img src={item.imageUrl} alt={item.name} className="w-full h-full object-cover object-top" />
                </div>
                <div className="p-4 flex flex-col flex-1 gap-3">
                  <div className="space-y-0.5 flex-1">
                    <p className="text-[11px] text-[#6B6862] dark:text-[#9CA3AF]">
                      {item.categoryName} · {item.isActive ? 'Active' : 'Inactive'}
                      {item.isSample ? ' · Sample' : ''}
                    </p>
                    <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">{item.name}</h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startEditItem(item)}
                      className="flex-1 min-h-[36px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleItemActive(item)}
                      className="flex-1 min-h-[36px] px-2.5 py-1.5 text-xs font-medium border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
                    >
                      {item.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ kind: 'catalog', id: item.id, name: item.name })}
                      aria-label={`Delete ${item.name}`}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center border border-[#FECACA] dark:border-[#4B1D1D] text-[#991B1B] dark:text-[#FCA5A5] rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: CATEGORIES */}
      {subTab === 'categories' && data && (
        <div className="space-y-4 max-w-2xl">
          <form onSubmit={handleAddCategory} className="flex gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder={`New ${gender === 'girls' ? 'Girls' : 'Boys'} category name`}
              className="flex-1 min-h-[42px] px-3.5 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
            <button
              type="submit"
              disabled={savingCat || !newCatName.trim()}
              className="min-h-[42px] px-4 py-2 text-xs font-semibold bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-60"
            >
              Add Category
            </button>
          </form>

          <div className="divide-y divide-[#EFECE6] dark:divide-[#24242B] border border-[#E8E4DC] dark:border-[#27272C] rounded-xl bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden">
            {data.categories.length === 0 ? (
              <p className="p-6 text-xs text-[#6B6862]">No categories yet.</p>
            ) : (
              data.categories.map((cat) => (
                <div key={cat.id} className="p-3.5 flex items-center justify-between gap-3">
                  {editingCatId === cat.id ? (
                    <div className="flex-1 flex items-center gap-2">
                      <input
                        type="text"
                        value={editingCatName}
                        onChange={(e) => setEditingCatName(e.target.value)}
                        className="flex-1 min-h-[36px] px-2.5 py-1 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveCategoryName(cat.id)}
                        className="min-h-[36px] px-3 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCatId(null)}
                        className="min-h-[36px] px-2.5 text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#141413] dark:text-[#F5F3EE] truncate">
                          {cat.name}
                        </p>
                        <p className="text-[11px] text-[#6B6862] dark:text-[#9CA3AF]">
                          {cat.isActive ? 'Active' : 'Inactive'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(cat.id);
                            setEditingCatName(cat.name);
                          }}
                          className="min-h-[34px] px-3 text-xs border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'category', id: cat.id, name: cat.name })}
                          aria-label={`Delete ${cat.name}`}
                          className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center border border-[#FECACA] dark:border-[#4B1D1D] text-[#991B1B] dark:text-[#FCA5A5] rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Publish Found Dress to Ready-Made Modal */}
      {publishTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submitPublishReadyMade}
            className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-2xl bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-semibold">Publish Found Dress to Ready-Made</h3>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                  Marks {publishTarget.requestCode} as Available and links the new Ready-Made product. No order is placed or charged.
                </p>
              </div>
              <button type="button" onClick={() => setPublishTarget(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Product Name *</label>
              <input
                type="text"
                required
                value={pubName}
                onChange={(e) => setPubName(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Selling Price (INR) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={pubPrice}
                  onChange={(e) => setPubPrice(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Colour Name</label>
                <input
                  type="text"
                  value={pubColorName}
                  onChange={(e) => setPubColorName(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Ready-Made Category *</label>
              <select
                required
                value={pubCategoryId}
                onChange={(e) => setPubCategoryId(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                {(data?.readyMadeCategories || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parentSection} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Initial Stock per Size</label>
              <div className="grid grid-cols-2 min-[380px]:grid-cols-4 gap-2">
                {(['S', 'M', 'L', 'XL'] as const).map((sz) => (
                  <label key={sz} className="text-[11px] font-medium space-y-1">
                    <span>{sz}</span>
                    <input
                      type="number"
                      min="0"
                      value={pubStock[sz]}
                      onChange={(e) => setPubStock((prev) => ({ ...prev, [sz]: e.target.value }))}
                      className="w-full min-h-[38px] px-2 py-1 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] tabular-nums"
                    />
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                rows={2}
                value={pubDesc}
                onChange={(e) => setPubDesc(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] resize-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPublishTarget(null)}
                className="min-h-[42px] px-4 py-2 text-xs border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pubBusy}
                className="min-h-[42px] px-5 py-2 text-xs font-semibold bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-60"
              >
                {pubBusy ? 'Publishing...' : 'Publish & Link'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal (No window.confirm) */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] p-5 space-y-4">
            <h3 className="font-display text-lg font-semibold">
              Permanently delete {deleteTarget.kind === 'catalog' ? 'design' : 'category'}?
            </h3>
            <p className="text-xs text-[#57544F] dark:text-[#A39F97]">
              &ldquo;{deleteTarget.name}&rdquo; will be permanently removed from the database.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] px-4 py-2 text-xs border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => void confirmDelete()}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold bg-[#991B1B] text-white rounded-lg cursor-pointer disabled:opacity-60"
              >
                {deleteBusy ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close image preview"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Reference photo preview"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88dvh] rounded-lg object-contain"
          />
        </div>
      )}
    </div>
  );
}
