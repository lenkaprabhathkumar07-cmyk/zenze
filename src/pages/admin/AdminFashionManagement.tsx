import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Image as ImageIcon,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { filterApprovedStitchingDesigns } from '../../shared/approvedCatalogue';
import { formatDate, formatINR } from '../../lib/format';
import type {
  CustomDesignRequestRecord,
  CustomDesignRequestStatus,
  FashionExperienceConfig,
  FashionSectionConfig,
  TailorDesignBookingRecord,
  TailorDesignRecord,
} from '../../shared/types';

type FashionAdminTab = 'config' | 'sections' | 'custom_designs' | 'tailor_designs';

const CUSTOM_STATUSES: CustomDesignRequestStatus[] = [
  'Pending Review',
  'Quoted',
  'Approved',
  'Rejected',
  'In Stitching',
  'Completed',
];

const BOOKING_STATUSES: TailorDesignBookingRecord['status'][] = [
  'New Request',
  'Contact Pending',
  'Contacted',
  'Discussion in Progress',
  'Order Confirmed',
  'Order Rejected',
  'Cancelled',
];

export function AdminFashionManagement({
  adminToken,
  staffMode = false,
  defaultTab,
  onDataUpdated,
}: {
  adminToken: string;
  staffMode?: boolean;
  defaultTab?: FashionAdminTab;
  onDataUpdated?: () => Promise<void>;
}) {
  const availableTabs = useMemo<Array<{ id: FashionAdminTab; label: string }>>(
    () =>
      staffMode
        ? [
            { id: 'tailor_designs', label: 'Tailor Designs Studio' },
            { id: 'custom_designs', label: 'Customer Custom Designs' },
          ]
        : [
            { id: 'config', label: 'Style Gate & Couture Pricing' },
            { id: 'sections', label: "Men's & Women's Sections" },
            { id: 'custom_designs', label: 'Custom Design Requests' },
            { id: 'tailor_designs', label: 'Tailor Designs & Bookings' },
          ],
    [staffMode]
  );

  const [tab, setTab] = useState<FashionAdminTab>(
    defaultTab && availableTabs.some((t) => t.id === defaultTab)
      ? defaultTab
      : availableTabs[0].id
  );
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Config & Sections state (Admin only)
  const [config, setConfig] = useState<FashionExperienceConfig | null>(null);
  const [sections, setSections] = useState<FashionSectionConfig[]>([]);
  const [sectionDeptFilter, setSectionDeptFilter] = useState<'Mens' | 'Womens_Instant'>('Mens');
  const [editingSectionId, setEditingSectionId] = useState<number | null>(null);
  const [sectionTitleDraft, setSectionTitleDraft] = useState('');
  const [sectionSubtitleDraft, setSectionSubtitleDraft] = useState('');
  const [newDressTypeName, setNewDressTypeName] = useState('');
  const [newDressTypeRate, setNewDressTypeRate] = useState<number>(1500);
  const [savingConfig, setSavingConfig] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  // Service 2 Custom Design Requests state
  const [customRequests, setCustomRequests] = useState<CustomDesignRequestRecord[]>([]);
  const [customDrafts, setCustomDrafts] = useState<
    Record<
      number,
      {
        status: CustomDesignRequestStatus;
        quotedPrice: string;
        estimatedDeliveryDays: number;
        adminNotes: string;
      }
    >
  >({});
  const [savingCustomId, setSavingCustomId] = useState<number | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Service 3 Tailor Designs & Bookings state
  const [tailorDesigns, setTailorDesigns] = useState<TailorDesignRecord[]>([]);
  const [bookings, setBookings] = useState<TailorDesignBookingRecord[]>([]);
  const [bookingDrafts, setBookingDrafts] = useState<
    Record<
      number,
      {
        status: TailorDesignBookingRecord['status'];
        totalPrice: number;
        estimatedDeliveryDays: number;
        adminNotes: string;
      }
    >
  >({});
  const [savingBookingId, setSavingBookingId] = useState<number | null>(null);

  // New Tailor Design form
  const [tdTitle, setTdTitle] = useState('');
  const [tdTailorName, setTdTailorName] = useState('');
  const [tdDepartment, setTdDepartment] = useState<'Womens' | 'Mens'>('Womens');
  const [tdDressType, setTdDressType] = useState('Anarkali Suit / Gown');
  const [tdFabricInfo, setTdFabricInfo] = useState('');
  const [tdDescription, setTdDescription] = useState('');
  const [tdStartingPrice, setTdStartingPrice] = useState<number>(4800);
  const [tdStitchingCharges, setTdStitchingCharges] = useState<number>(1600);
  const [tdEstimatedDays, setTdEstimatedDays] = useState<number>(10);
  const [tdCustomizationAvailable, setTdCustomizationAvailable] = useState(true);
  const [tdImages, setTdImages] = useState<string[]>([]);
  const [tdTasksEnabled, setTdTasksEnabled] = useState<boolean>(false);
  const [tdTaskCompletionPrice, setTdTaskCompletionPrice] = useState<string>('');
  const [tdEditTasks, setTdEditTasks] = useState<Record<number, boolean>>({});
  const [tdEditPrices, setTdEditPrices] = useState<Record<number, string>>({});
  const [savingTailorDesign, setSavingTailorDesign] = useState(false);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 5000);
  };

  const syncCustomDrafts = (items: CustomDesignRequestRecord[]) => {
    const map: Record<
      number,
      {
        status: CustomDesignRequestStatus;
        quotedPrice: string;
        estimatedDeliveryDays: number;
        adminNotes: string;
      }
    > = {};
    items.forEach((item) => {
      map[item.id] = {
        status: item.status,
        quotedPrice: item.quotedPrice !== null ? String(item.quotedPrice) : '',
        estimatedDeliveryDays: item.estimatedDeliveryDays || 10,
        adminNotes: item.adminNotes || '',
      };
    });
    setCustomDrafts(map);
  };

  const syncBookingDrafts = (items: TailorDesignBookingRecord[]) => {
    const map: Record<
      number,
      {
        status: TailorDesignBookingRecord['status'];
        totalPrice: number;
        estimatedDeliveryDays: number;
        adminNotes: string;
      }
    > = {};
    items.forEach((b) => {
      map[b.id] = {
        status: b.status,
        totalPrice: b.totalPrice,
        estimatedDeliveryDays: b.estimatedDeliveryDays || 10,
        adminNotes: b.adminNotes || '',
      };
    });
    setBookingDrafts(map);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const promises: Promise<unknown>[] = [
        apiRequest<{ requests: CustomDesignRequestRecord[] }>('/api/admin/custom-designs', {
          token: adminToken,
        }).then((r) => {
          setCustomRequests(r.requests);
          syncCustomDrafts(r.requests);
        }),
        apiRequest<{ designs: TailorDesignRecord[] }>('/api/admin/tailor-designs', {
          token: adminToken,
        }).then((r) => {
          const approved = filterApprovedStitchingDesigns(r.designs || []);
          setTailorDesigns(approved);
          setTdEditTasks((prev) => {
            const next: Record<number, boolean> = {};
            approved.forEach((d) => {
              next[d.id] = prev[d.id] !== undefined ? prev[d.id] : Boolean(d.tasksEnabled);
            });
            return next;
          });
          setTdEditPrices((prev) => {
            const next: Record<number, string> = {};
            approved.forEach((d) => {
              next[d.id] =
                prev[d.id] !== undefined
                  ? prev[d.id]
                  : d.taskCompletionPrice != null
                    ? String(d.taskCompletionPrice)
                    : '';
            });
            return next;
          });
        }),
        apiRequest<{ bookings: TailorDesignBookingRecord[] }>('/api/admin/tailor-design-bookings', {
          token: adminToken,
        })
          .then((r) => {
            setBookings(r.bookings);
            syncBookingDrafts(r.bookings);
          })
          .catch(() => {
            setBookings([]);
          }),
      ];

      if (!staffMode) {
        promises.push(
          apiRequest<{ config: FashionExperienceConfig; sections: FashionSectionConfig[] }>(
            '/api/admin/fashion-experience',
            { token: adminToken }
          ).then((r) => {
            setConfig(r.config);
            setSections(r.sections);
          })
        );
      }

      await Promise.all(promises);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load fashion studio data.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, staffMode]);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const uploadAdminImage = async (file: File): Promise<string> => {
    const res = await uploadMediaFile({
      file,
      token: adminToken,
      endpoint: '/api/admin/upload-image',
      purpose: 'admin_media',
      allowedKind: 'image_or_video',
      fileNameOverride: `fashion-${file.name}`,
      onProgress: (state) => setUploadState(state),
    });
    return res.url;
  };

  const handleConfigImageUpload = async (
    field:
      | 'boyImage'
      | 'girlImage'
      | 'mensHeroImage'
      | 'womensHeroImage'
      | 'instantImage'
      | 'stitchImage'
      | 'stitchCoutureBannerImage',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !config) return;
    setUploadingField(field);
    setErrorMsg(null);
    try {
      const url = await uploadAdminImage(file);
      setConfig({ ...config, [field]: url });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSavingConfig(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ config: FashionExperienceConfig }>(
        '/api/admin/fashion-experience',
        {
          method: 'PUT',
          token: adminToken,
          body: config,
        }
      );
      setConfig(res.config);
      if (onDataUpdated) await onDataUpdated();
      flash('Style Gate, landing banners & couture stitching rates updated live.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddDressTypeRate = () => {
    if (!config) return;
    const key = newDressTypeName.trim();
    if (!key) return;
    setConfig({
      ...config,
      customDressTypeRates: {
        ...config.customDressTypeRates,
        [key]: Math.max(0, Math.round(Number(newDressTypeRate) || 0)),
      },
    });
    setNewDressTypeName('');
    setNewDressTypeRate(1500);
  };

  const handleRemoveDressTypeRate = (key: string) => {
    if (!config) return;
    const next = { ...config.customDressTypeRates };
    delete next[key];
    setConfig({ ...config, customDressTypeRates: next });
  };

  const deptSections = useMemo(
    () =>
      sections
        .filter((s) => s.department === sectionDeptFilter)
        .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id),
    [sections, sectionDeptFilter]
  );

  const handleToggleSection = async (sec: FashionSectionConfig) => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ sections: FashionSectionConfig[] }>(
        `/api/admin/fashion-sections/${sec.id}`,
        {
          method: 'PUT',
          token: adminToken,
          body: { isActive: !sec.isActive },
        }
      );
      setSections(res.sections);
      if (onDataUpdated) await onDataUpdated();
      flash(`Section "${sec.title}" ${!sec.isActive ? 'enabled' : 'hidden'} on storefront.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update section visibility.');
    }
  };

  const handleSaveSectionEdit = async (secId: number) => {
    if (!sectionTitleDraft.trim()) return;
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ sections: FashionSectionConfig[] }>(
        `/api/admin/fashion-sections/${secId}`,
        {
          method: 'PUT',
          token: adminToken,
          body: {
            title: sectionTitleDraft.trim(),
            subtitle: sectionSubtitleDraft.trim(),
          },
        }
      );
      setSections(res.sections);
      setEditingSectionId(null);
      if (onDataUpdated) await onDataUpdated();
      flash('Curated section title & subtitle updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update section.');
    }
  };

  const handleMoveSection = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= deptSections.length) return;
    const reorderedDept = [...deptSections];
    const [moved] = reorderedDept.splice(index, 1);
    reorderedDept.splice(targetIdx, 0, moved);
    const orderedIds = reorderedDept.map((s) => s.id);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ sections: FashionSectionConfig[] }>(
        '/api/admin/fashion-sections/reorder',
        {
          method: 'PATCH',
          token: adminToken,
          body: { orderedIds },
        }
      );
      setSections(res.sections);
      if (onDataUpdated) await onDataUpdated();
      flash('Curated section display order saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reorder sections.');
    }
  };

  const handleSaveCustomRequest = async (id: number) => {
    const draft = customDrafts[id];
    if (!draft) return;
    setSavingCustomId(id);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ request: CustomDesignRequestRecord }>(
        `/api/admin/custom-designs/${id}`,
        {
          method: 'PUT',
          token: adminToken,
          body: {
            status: draft.status,
            quotedPrice: draft.quotedPrice.trim() === '' ? null : Number(draft.quotedPrice),
            estimatedDeliveryDays: draft.estimatedDeliveryDays,
            adminNotes: draft.adminNotes,
          },
        }
      );
      setCustomRequests((prev) => prev.map((r) => (r.id === id ? res.request : r)));
      flash(`Updated custom design request ${res.request.requestNumber}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update custom design request.');
    } finally {
      setSavingCustomId(null);
    }
  };

  const handleTailorImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setUploadingField('tailor_design');
    setErrorMsg(null);
    try {
      const urls: string[] = [];
      for (const f of files.slice(0, 6)) {
        urls.push(await uploadAdminImage(f));
      }
      setTdImages((prev) => [...prev, ...urls].slice(0, 8));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Tailor design photo upload failed.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleCreateTailorDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!tdTitle.trim() || !tdTailorName.trim()) {
      setErrorMsg('Design title and Tailor / Designer name are required.');
      return;
    }
    const normalTotal = Math.max(0, Number(tdStartingPrice) || 0) + Math.max(0, Number(tdStitchingCharges) || 0);
    const specialNum = tdTaskCompletionPrice.trim() === '' ? null : Number(tdTaskCompletionPrice);
    if (!staffMode && tdTasksEnabled) {
      if (specialNum === null || !Number.isFinite(specialNum) || specialNum <= 0) {
        setErrorMsg('Enter a valid Special Request Price (> ₹0) when Tasks & Games are enabled.');
        return;
      }
      if (normalTotal > 0 && specialNum >= normalTotal) {
        setErrorMsg(`Special Request Price must be lower than total price (${formatINR(normalTotal)}).`);
        return;
      }
    }
    setSavingTailorDesign(true);
    try {
      const bodyPayload: Record<string, unknown> = {
        title: tdTitle.trim(),
        tailorName: tdTailorName.trim(),
        department: tdDepartment,
        dressType: tdDressType.trim(),
        fabricInfo: tdFabricInfo.trim(),
        description: tdDescription.trim(),
        startingPrice: tdStartingPrice,
        stitchingCharges: tdStitchingCharges,
        estimatedDeliveryDays: tdEstimatedDays,
        customizationAvailable: tdCustomizationAvailable,
        images: tdImages,
      };
      if (!staffMode) {
        bodyPayload.tasksEnabled = tdTasksEnabled;
        bodyPayload.taskCompletionPrice = tdTasksEnabled ? specialNum : null;
      }
      const res = await apiRequest<{ design: TailorDesignRecord }>('/api/admin/tailor-designs', {
        method: 'POST',
        token: adminToken,
        body: bodyPayload,
      });
      setTailorDesigns((prev) => [res.design, ...prev]);
      setTdEditTasks((prev) => ({ ...prev, [res.design.id]: Boolean(res.design.tasksEnabled) }));
      setTdEditPrices((prev) => ({
        ...prev,
        [res.design.id]:
          res.design.taskCompletionPrice != null ? String(res.design.taskCompletionPrice) : '',
      }));
      setTdTitle('');
      setTdDescription('');
      setTdFabricInfo('');
      setTdImages([]);
      setTdTasksEnabled(false);
      setTdTaskCompletionPrice('');
      if (onDataUpdated) await onDataUpdated();
      flash(
        staffMode
          ? `Tailor design "${res.design.title}" submitted for Main Admin approval.`
          : `Tailor design "${res.design.title}" published to Stitch My Dress Studio.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create tailor design.');
    } finally {
      setSavingTailorDesign(false);
    }
  };

  const handleUpdateTailorDesign = async (
    design: TailorDesignRecord,
    patch: Partial<{
      approvalStatus: 'pending' | 'approved' | 'rejected';
      isActive: boolean;
      tasksEnabled: boolean;
      taskCompletionPrice: number | null;
    }>
  ) => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ design: TailorDesignRecord }>(
        `/api/admin/tailor-designs/${design.id}`,
        {
          method: 'PUT',
          token: adminToken,
          body: patch,
        }
      );
      setTailorDesigns((prev) => prev.map((d) => (d.id === design.id ? res.design : d)));
      setTdEditTasks((prev) => ({ ...prev, [design.id]: Boolean(res.design.tasksEnabled) }));
      setTdEditPrices((prev) => ({
        ...prev,
        [design.id]:
          res.design.taskCompletionPrice != null ? String(res.design.taskCompletionPrice) : '',
      }));
      if (onDataUpdated) await onDataUpdated();
      flash(`Updated tailor design "${res.design.title}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update tailor design.');
    }
  };

  const handleDeleteTailorDesign = async (id: number, title: string) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/admin/tailor-designs/${id}`, {
        method: 'DELETE',
        token: adminToken,
      });
      setTailorDesigns((prev) => prev.filter((d) => d.id !== id));
      if (onDataUpdated) await onDataUpdated();
      flash(`Removed tailor design "${title}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete tailor design.');
    }
  };

  const handleSaveBooking = async (id: number) => {
    const draft = bookingDrafts[id];
    if (!draft) return;
    setSavingBookingId(id);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ booking: TailorDesignBookingRecord }>(
        `/api/admin/tailor-design-bookings/${id}`,
        {
          method: 'PUT',
          token: adminToken,
          body: draft,
        }
      );
      setBookings((prev) => prev.map((b) => (b.id === id ? res.booking : b)));
      flash(`Booking ${res.booking.bookingNumber} updated.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update booking.');
    } finally {
      setSavingBookingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#8C1D2F] dark:text-[#E06D7E] font-medium">
            Experience & Bespoke Management
          </p>
          <h2 className="font-display text-2xl font-semibold mt-1">
            {staffMode ? 'Tailor Designs & Custom Orders Studio' : 'Fashion Experience Studio'}
          </h2>
          <p className="text-xs text-[#6B6862] mt-1">
            {staffMode
              ? 'Upload original tailor silhouettes (reviewed by Main Admin before going live) and review customer custom design uploads.'
              : "Control the Boy/Girl Style Gate, Men's & Women's curated sections, Service 2 custom uploads, and Service 3 tailor designs."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {availableTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-[#8C1D2F] text-white border-[#8C1D2F]'
                  : 'bg-[#FFFFFF] dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="px-4 py-3 rounded-lg bg-[#ECFDF5] dark:bg-[#052E16] border border-[#BBF7D0] dark:border-[#166534] text-[#15803D] dark:text-[#86EFAC] text-xs flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {uploadState && (
        <UploadStatusIndicator state={uploadState} onDismiss={() => setUploadState(null)} />
      )}
      {errorMsg && (
        <div className="px-4 py-3 rounded-lg bg-[#FEF2F2] dark:bg-[#2A0E12] border border-[#FECACA] dark:border-[#7F1D1D] text-[#B91C1C] dark:text-[#FCA5A5] text-xs flex items-center gap-2">
          <X className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
          Loading studio configuration...
        </div>
      ) : (
        <>
          {/* TAB 1: STYLE GATE & COUTURE PRICING */}
          {tab === 'config' && config && !staffMode && (
            <form onSubmit={handleSaveConfig} className="space-y-6">
              <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#8C1D2F]" />
                  <span>1. Post-Login Style Selection Screen (/style-select)</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Welcome Heading
                    </label>
                    <input
                      type="text"
                      value={config.welcomeHeading}
                      onChange={(e) => setConfig({ ...config, welcomeHeading: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Welcome Subheading
                    </label>
                    <input
                      type="text"
                      value={config.welcomeSubheading}
                      onChange={(e) => setConfig({ ...config, welcomeSubheading: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
                  {/* BOY CARD */}
                  <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                      Card 1 — Boy / Men&apos;s Fashion
                    </p>
                    <div className="flex flex-col min-[420px]:flex-row items-start gap-4">
                      <div className="w-24 aspect-[3/4] rounded-lg overflow-hidden bg-[#ECE8DF] shrink-0">
                        <SmartImage src={config.boyImage} alt={config.boyTitle} className="w-full h-full object-cover" />
                      </div>
                      <div className="flex-1 min-w-0 w-full space-y-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{uploadingField === 'boyImage' ? 'Uploading...' : 'Upload Boy Card Photo'}</span>
                          <input
                            type="file"
                            accept={ALLOWED_MEDIA_ACCEPT}
                            onChange={(e) => handleConfigImageUpload('boyImage', e)}
                            className="hidden"
                          />
                        </label>
                        <input
                          type="text"
                          value={config.boyLabel}
                          onChange={(e) => setConfig({ ...config, boyLabel: e.target.value })}
                          placeholder="Label (MEN'S FASHION)"
                          className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                        />
                        <input
                          type="text"
                          value={config.boyTitle}
                          onChange={(e) => setConfig({ ...config, boyTitle: e.target.value })}
                          placeholder="Title (BOY)"
                          className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                        />
                        <input
                          type="text"
                          value={config.boyCta}
                          onChange={(e) => setConfig({ ...config, boyCta: e.target.value })}
                          placeholder="CTA Button Text"
                          className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                        />
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={config.boySubtitle}
                      onChange={(e) => setConfig({ ...config, boySubtitle: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                    />
                  </div>

                  {/* GIRL CARD */}
                  <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                      Card 2 — Girl / Women&apos;s Fashion
                    </p>
                    <div className="flex flex-col min-[420px]:flex-row items-start gap-4">
                      <div className="w-24 aspect-[3/4] rounded-lg overflow-hidden bg-[#ECE8DF] shrink-0">
                        <SmartImage src={config.girlImage} alt={config.girlTitle} className="w-full h-full object-cover" />
                      </div>
                      <div className="flex-1 min-w-0 w-full space-y-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{uploadingField === 'girlImage' ? 'Uploading...' : 'Upload Girl Card Photo'}</span>
                          <input
                            type="file"
                            accept={ALLOWED_MEDIA_ACCEPT}
                            onChange={(e) => handleConfigImageUpload('girlImage', e)}
                            className="hidden"
                          />
                        </label>
                        <input
                          type="text"
                          value={config.girlLabel}
                          onChange={(e) => setConfig({ ...config, girlLabel: e.target.value })}
                          placeholder="Label (WOMEN'S FASHION)"
                          className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                        />
                        <input
                          type="text"
                          value={config.girlTitle}
                          onChange={(e) => setConfig({ ...config, girlTitle: e.target.value })}
                          placeholder="Title (GIRL)"
                          className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                        />
                        <input
                          type="text"
                          value={config.girlCta}
                          onChange={(e) => setConfig({ ...config, girlCta: e.target.value })}
                          placeholder="CTA Button Text"
                          className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                        />
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={config.girlSubtitle}
                      onChange={(e) => setConfig({ ...config, girlSubtitle: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                    />
                  </div>
                </div>
              </div>

              {/* Department Heroes & Women's Choice Cards */}
              <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#8C1D2F]" />
                  <span>2. Men&apos;s & Women&apos;s Landing Pages (/mens & /womens)</span>
                </h3>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {(
                    [
                      {
                        label: "Men's Page Hero",
                        titleKey: 'mensHeroTitle',
                        subKey: 'mensHeroSubtitle',
                        imgKey: 'mensHeroImage',
                      },
                      {
                        label: "Women's Landing Hero",
                        titleKey: 'womensHeroTitle',
                        subKey: 'womensHeroSubtitle',
                        imgKey: 'womensHeroImage',
                      },
                      {
                        label: "Women's Option A: Instant Order Card",
                        titleKey: 'instantTitle',
                        subKey: 'instantSubtitle',
                        imgKey: 'instantImage',
                        ctaKey: 'instantCta',
                      },
                      {
                        label: "Women's Option B: Stitch My Dress Card",
                        titleKey: 'stitchTitle',
                        subKey: 'stitchSubtitle',
                        imgKey: 'stitchImage',
                        ctaKey: 'stitchCta',
                      },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.imgKey}
                      className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold">{item.label}</p>
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] cursor-pointer">
                          <Upload className="w-3 h-3" />
                          <span>{uploadingField === item.imgKey ? 'Uploading...' : 'Change Image'}</span>
                          <input
                            type="file"
                            accept={ALLOWED_MEDIA_ACCEPT}
                            onChange={(e) => handleConfigImageUpload(item.imgKey, e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <div className="flex flex-col min-[420px]:flex-row gap-3 items-start">
                        <div className="w-20 aspect-[4/3] rounded-md overflow-hidden bg-[#ECE8DF] shrink-0">
                          <SmartImage
                            src={config[item.imgKey]}
                            alt={config[item.titleKey]}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0 w-full space-y-2">
                          <input
                            type="text"
                            value={config[item.titleKey]}
                            onChange={(e) => setConfig({ ...config, [item.titleKey]: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                          <input
                            type="text"
                            value={config[item.subKey]}
                            onChange={(e) => setConfig({ ...config, [item.subKey]: e.target.value })}
                            className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                          {'ctaKey' in item && item.ctaKey && (
                            <input
                              type="text"
                              value={config[item.ctaKey]}
                              onChange={(e) => setConfig({ ...config, [item.ctaKey]: e.target.value })}
                              placeholder="Button CTA"
                              className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Service 2 Base Stitching Rates */}
              <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <Scissors className="w-4 h-4 text-[#8C1D2F]" />
                      <span>3. Bespoke Stitching Base Rates & Dress Type Schedule</span>
                    </h3>
                    <p className="text-xs text-[#6B6862] mt-0.5">
                      Controls estimated stitching charges displayed dynamically inside &quot;Your Design, We Stitch&quot;.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingField === 'stitchCoutureBannerImage'
                        ? 'Uploading...'
                        : 'Upload Couture Banner'}
                    </span>
                    <input
                      type="file"
                      accept={ALLOWED_MEDIA_ACCEPT}
                      onChange={(e) => handleConfigImageUpload('stitchCoutureBannerImage', e)}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Default Base Stitching Rate (INR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={config.customStitchingBasePrice}
                      onChange={(e) =>
                        setConfig({ ...config, customStitchingBasePrice: Number(e.target.value) || 0 })
                      }
                      className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Default Estimated Stitching Days
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={config.customStitchingEstimatedDays}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          customStitchingEstimatedDays: Math.max(1, Number(e.target.value) || 10),
                        })
                      }
                      className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <p className="text-xs font-medium text-[#57544F] dark:text-[#B5B0A8]">
                    Dress Type Rates
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {Object.entries(config.customDressTypeRates).map(([dressKey, rate]) => (
                      <div
                        key={dressKey}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      >
                        <span className="text-xs font-medium min-w-0 truncate">{dressKey}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min={0}
                            value={rate}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                customDressTypeRates: {
                                  ...config.customDressTypeRates,
                                  [dressKey]: Math.max(0, Number(e.target.value) || 0),
                                },
                              })
                            }
                            className="w-24 px-2 py-1 text-xs font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveDressTypeRate(dressKey)}
                            className="p-1 text-[#DC2626] hover:bg-[#FEE2E2] rounded cursor-pointer"
                            title="Remove dress type"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <input
                      type="text"
                      value={newDressTypeName}
                      onChange={(e) => setNewDressTypeName(e.target.value)}
                      placeholder="New dress type (e.g. Silk Saree Gown)"
                      className="w-full sm:flex-1 sm:min-w-[200px] px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                    <input
                      type="number"
                      min={0}
                      value={newDressTypeRate}
                      onChange={(e) => setNewDressTypeRate(Number(e.target.value) || 0)}
                      className="w-full min-[360px]:w-28 px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                    <button
                      type="button"
                      onClick={handleAddDressTypeRate}
                      className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#141413] dark:border-[#F5F3EE] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Rate</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-6 py-2.5 text-xs font-semibold uppercase tracking-wider bg-[#8C1D2F] text-white rounded-lg hover:bg-[#731525] disabled:opacity-60 cursor-pointer"
                >
                  {savingConfig ? 'Saving...' : 'Save Fashion Experience Configuration'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: CURATED SECTIONS ORDER & VISIBILITY */}
          {tab === 'sections' && !staffMode && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSectionDeptFilter('Mens')}
                    className={`px-4 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                      sectionDeptFilter === 'Mens'
                        ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] border-transparent'
                        : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C]'
                    }`}
                  >
                    Men&apos;s Fashion Sections ({sections.filter((s) => s.department === 'Mens').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSectionDeptFilter('Womens_Instant')}
                    className={`px-4 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                      sectionDeptFilter === 'Womens_Instant'
                        ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] border-transparent'
                        : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C]'
                    }`}
                  >
                    Women&apos;s Instant Order Sections ({sections.filter((s) => s.department === 'Womens_Instant').length})
                  </button>
                </div>
                <p className="text-xs text-[#6B6862]">
                  Reorder, rename, or hide curated collection shelves shown on /mens and /womens/instant.
                </p>
              </div>

              <div className="space-y-2.5">
                {deptSections.map((sec, idx) => {
                  const isEditingThis = editingSectionId === sec.id;
                  return (
                    <div
                      key={sec.id}
                      className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="w-full sm:flex-1 sm:min-w-[240px] min-w-0">
                        <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#6B6862] mb-1">
                          <span>#{idx + 1}</span>
                          <span>·</span>
                          <span>{sec.sectionKey}</span>
                          <span>·</span>
                          <span>Filter: {sec.filterType}={sec.filterValue || 'recommended'}</span>
                        </div>
                        {isEditingThis ? (
                          <div className="space-y-2 mt-2">
                            <input
                              type="text"
                              value={sectionTitleDraft}
                              onChange={(e) => setSectionTitleDraft(e.target.value)}
                              className="w-full px-3 py-1.5 text-sm rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                            <input
                              type="text"
                              value={sectionSubtitleDraft}
                              onChange={(e) => setSectionSubtitleDraft(e.target.value)}
                              placeholder="Section subtitle"
                              className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => handleSaveSectionEdit(sec.id)}
                                className="px-3 py-1.5 text-xs font-medium bg-[#8C1D2F] text-white rounded-md cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSectionId(null)}
                                className="px-3 py-1.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="text-sm font-semibold">{sec.title}</p>
                            {sec.subtitle && (
                              <p className="text-xs text-[#6B6862] mt-0.5">{sec.subtitle}</p>
                            )}
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSectionId(sec.id);
                            setSectionTitleDraft(sec.title);
                            setSectionSubtitleDraft(sec.subtitle || '');
                          }}
                          className="px-3 py-1.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md hover:border-[#8C1D2F] cursor-pointer"
                        >
                          Edit Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSection(sec)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                            sec.isActive
                              ? 'bg-[#ECFDF5] text-[#15803D] dark:bg-[#052E16] dark:text-[#86EFAC]'
                              : 'bg-[#F3EFE6] text-[#6B6862] dark:bg-[#232329] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {sec.isActive ? 'Visible' : 'Hidden'}
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveSection(idx, -1)}
                          className="p-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] disabled:opacity-30 cursor-pointer"
                          title="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === deptSections.length - 1}
                          onClick={() => handleMoveSection(idx, 1)}
                          className="p-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] disabled:opacity-30 cursor-pointer"
                          title="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: CUSTOM DESIGN SUBMISSIONS (SERVICE 2) */}
          {tab === 'custom_designs' && (
            <div className="space-y-4">
              {customRequests.length === 0 ? (
                <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-center text-xs text-[#6B6862]">
                  No custom design uploads submitted by customers yet.
                </div>
              ) : (
                customRequests.map((req) => {
                  const draft = customDrafts[req.id] || {
                    status: req.status,
                    quotedPrice: req.quotedPrice !== null ? String(req.quotedPrice) : '',
                    estimatedDeliveryDays: req.estimatedDeliveryDays || 10,
                    adminNotes: req.adminNotes || '',
                  };
                  const hexMatch = /#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})/.exec(req.colorPreference || '');
                  const extractedHex = hexMatch ? hexMatch[0] : null;
                  const measUnit = req.measurements.unit || 'in';
                  const measEntries = Object.entries(req.measurements).filter(([k]) => k !== 'unit');
                  const changesText = req.specialInstructions || req.description || '';

                  return (
                    <div
                      key={req.id}
                      className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                              {req.requestNumber}
                            </span>
                            <span>·</span>
                            <span className="font-semibold">{req.dressType || 'Your Design, We Stitch'}</span>
                            <span>·</span>
                            <span className="text-[#6B6862]">Submitted {formatDate(req.createdAt)}</span>
                          </div>
                          <p className="text-xs text-[#141413] dark:text-[#F5F3EE] font-medium">
                            Customer: {req.customerName} · {req.customerPhone || 'No phone'} · {req.customerEmail}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B6862] dark:text-[#A39F97]">
                            <span>
                              Cloth Details: <strong className="text-[#141413] dark:text-[#F5F3EE]">{req.fabricPreference || 'Not specified'}</strong>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <span>Colour:</span>
                              {extractedHex && (
                                <span
                                  className="inline-block w-3 h-3 rounded-full border border-black/20 shrink-0"
                                  style={{ backgroundColor: extractedHex }}
                                />
                              )}
                              <strong className="text-[#141413] dark:text-[#F5F3EE]">
                                {req.colorPreference || 'Not specified'}
                              </strong>
                            </span>
                            <span>
                              {req.estimatedBasePrice > 0 ? (
                                <>
                                  Base Estimate:{' '}
                                  <span className="font-mono-tabular">{formatINR(req.estimatedBasePrice)}</span>
                                </>
                              ) : (
                                <span>Pricing: Discuss on Customer Care Call</span>
                              )}
                            </span>
                          </div>
                        </div>

                        <span className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-[#F3EFE6] dark:bg-[#232329]">
                          {req.status}
                        </span>
                      </div>

                      {req.referenceImages.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-[#57544F] dark:text-[#B5B0A8]">
                            Reference Photos ({req.referenceImages.length})
                          </div>
                          <div className="flex flex-wrap gap-3">
                            {req.referenceImages.map((imgUrl, i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => setLightboxImage(imgUrl)}
                                title="View full reference photo"
                                className="w-20 h-24 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] hover:border-[#8C1D2F] transition-colors cursor-pointer"
                              >
                                <SmartImage
                                  src={imgUrl}
                                  alt={`${req.requestNumber} reference ${i + 1}`}
                                  className="w-full h-full object-cover object-top"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C]">
                          <p className="font-semibold mb-1">
                            Measurements ({measUnit})
                          </p>
                          {measEntries.length === 0 ? (
                            <p className="text-[#6B6862]">Pending measurement confirmation on call</p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {measEntries.map(([k, v]) => (
                                <span
                                  key={k}
                                  className="px-2 py-0.5 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-[#141413] dark:text-[#F5F3EE]"
                                >
                                  {k}: <strong>{v} {measUnit}</strong>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C]">
                          <p className="font-semibold mb-1">Any Changes / Requirements</p>
                          <p className="text-[#57544F] dark:text-[#B5B0A8]">
                            {changesText || 'None provided'}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                        <div>
                          <label className="block text-[11px] text-[#6B6862] mb-1">Status</label>
                          <select
                            value={draft.status}
                            onChange={(e) =>
                              setCustomDrafts((prev) => ({
                                ...prev,
                                [req.id]: {
                                  ...draft,
                                  status: e.target.value as CustomDesignRequestStatus,
                                },
                              }))
                            }
                            className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                          >
                            {CUSTOM_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-[#6B6862] mb-1">
                            Quoted Price (INR)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={draft.quotedPrice}
                            onChange={(e) =>
                              setCustomDrafts((prev) => ({
                                ...prev,
                                [req.id]: { ...draft, quotedPrice: e.target.value },
                              }))
                            }
                            placeholder="Enter quote"
                            className="w-full px-3 py-1.5 text-xs font-mono-tabular rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] text-[#6B6862] mb-1">
                            Est. Delivery (Days)
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={draft.estimatedDeliveryDays}
                            onChange={(e) =>
                              setCustomDrafts((prev) => ({
                                ...prev,
                                [req.id]: {
                                  ...draft,
                                  estimatedDeliveryDays: Math.max(1, Number(e.target.value) || 10),
                                },
                              }))
                            }
                            className="w-full px-3 py-1.5 text-xs font-mono-tabular rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                          />
                        </div>

                        <div className="flex items-end">
                          <button
                            type="button"
                            disabled={savingCustomId === req.id}
                            onClick={() => handleSaveCustomRequest(req.id)}
                            className="w-full px-3.5 py-1.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer disabled:opacity-50"
                          >
                            {savingCustomId === req.id ? 'Saving...' : 'Update Quote & Status'}
                          </button>
                        </div>

                        <div className="sm:col-span-4">
                          <input
                            type="text"
                            value={draft.adminNotes}
                            onChange={(e) =>
                              setCustomDrafts((prev) => ({
                                ...prev,
                                [req.id]: { ...draft, adminNotes: e.target.value },
                              }))
                            }
                            placeholder="Feedback / tailoring notes visible to customer"
                            className="w-full px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 4: TAILOR DESIGNS & BOOKINGS (SERVICE 3) */}
          {tab === 'tailor_designs' && (
            <div className="space-y-6">
              {/* Upload Original Tailor Design Form */}
              <form
                onSubmit={handleCreateTailorDesign}
                className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    Upload Original Tailor Design (Service 3 Showcase)
                  </h3>
                  {staffMode && (
                    <span className="text-[11px] text-[#B45309] dark:text-[#FCD34D]">
                      Staff uploads stay pending until approved by Main Admin.
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Design Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={tdTitle}
                      onChange={(e) => setTdTitle(e.target.value)}
                      placeholder="e.g. Zari Border Organza Anarkali"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Tailor / Designer Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={tdTailorName}
                      onChange={(e) => setTdTailorName(e.target.value)}
                      placeholder="e.g. Master Karim & Team"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Department
                    </label>
                    <select
                      value={tdDepartment}
                      onChange={(e) => setTdDepartment(e.target.value as 'Womens' | 'Mens')}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    >
                      <option value="Womens">Women&apos;s</option>
                      <option value="Mens">Men&apos;s Bespoke</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Dress Type
                    </label>
                    <input
                      type="text"
                      value={tdDressType}
                      onChange={(e) => setTdDressType(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Fabric & Embroidery Info
                    </label>
                    <input
                      type="text"
                      value={tdFabricInfo}
                      onChange={(e) => setTdFabricInfo(e.target.value)}
                      placeholder="Pure Silk Organza + Hand Zari"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Starting Price (INR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={tdStartingPrice}
                      onChange={(e) => setTdStartingPrice(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Stitching Charges Included (INR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={tdStitchingCharges}
                      onChange={(e) => setTdStitchingCharges(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                      Est. Delivery Days
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={tdEstimatedDays}
                      onChange={(e) => setTdEstimatedDays(Math.max(1, Number(e.target.value) || 10))}
                      className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                    Design Description
                  </label>
                  <textarea
                    rows={2}
                    value={tdDescription}
                    onChange={(e) => setTdDescription(e.target.value)}
                    placeholder="Silhouette highlights, neckline & sleeve options, lining & finish..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingField === 'tailor_design'
                          ? 'Uploading...'
                          : 'Upload Design Photos'}
                      </span>
                      <input
                        type="file"
                        accept={ALLOWED_MEDIA_ACCEPT}
                        multiple
                        onChange={handleTailorImageUpload}
                        className="hidden"
                      />
                    </label>

                    <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={tdCustomizationAvailable}
                        onChange={(e) => setTdCustomizationAvailable(e.target.checked)}
                        className="accent-[#8C1D2F]"
                      />
                      <span>Bespoke Customization Available</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={savingTailorDesign}
                    className="px-5 py-2 text-xs font-semibold bg-[#8C1D2F] text-white rounded-lg hover:bg-[#731525] disabled:opacity-50 cursor-pointer"
                  >
                    {savingTailorDesign
                      ? 'Submitting...'
                      : staffMode
                        ? 'Submit Design for Approval'
                        : 'Publish Tailor Design'}
                  </button>
                </div>

                {!staffMode && (
                  <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        Apply ZENZE Unlock? (Admin Only)
                      </span>
                      <span className="text-[11px] text-[#6B6862]">
                        {tdTasksEnabled ? 'YES – Enable ZENZE Unlock' : 'NO – Disable ZENZE Unlock'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setTdTasksEnabled(false)}
                        className={`px-3 py-2 rounded border text-left flex items-center gap-2 cursor-pointer ${
                          !tdTasksEnabled
                            ? 'border-[#141413] bg-white dark:border-[#F5F3EE] dark:bg-[#16161A] font-semibold'
                            : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                        }`}
                      >
                        <input type="radio" readOnly checked={!tdTasksEnabled} className="accent-[#141413]" />
                        <span>NO – Disable ZENZE Unlock</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTdTasksEnabled(true)}
                        className={`px-3 py-2 rounded border text-left flex items-center gap-2 cursor-pointer ${
                          tdTasksEnabled
                            ? 'border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold'
                            : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                        }`}
                      >
                        <input type="radio" readOnly checked={tdTasksEnabled} className="accent-[#8C1D2F]" />
                        <span>YES – Enable ZENZE Unlock</span>
                      </button>
                    </div>
                    {tdTasksEnabled && (
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <label className="font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
                          Special Price (₹) *:
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={tdTaskCompletionPrice}
                          onChange={(e) => setTdTaskCompletionPrice(e.target.value)}
                          placeholder={`Below ${formatINR(tdStartingPrice + tdStitchingCharges)}`}
                          className="w-44 px-3 py-1.5 rounded border border-[#8C1D2F] bg-white dark:bg-[#16161A] font-mono-tabular"
                        />
                      </div>
                    )}
                  </div>
                )}

                {tdImages.length > 0 && (
                  <div className="flex flex-wrap gap-2.5">
                    {tdImages.map((url, idx) => (
                      <div key={idx} className="relative w-16 h-20 rounded-md overflow-hidden border border-[#E8E4DC]">
                        <SmartImage src={url} alt={`Design photo ${idx + 1}`} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setTdImages((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </form>

              {/* Tailor Designs List */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold">
                  Original Tailor Designs ({tailorDesigns.length})
                </h3>
                {tailorDesigns.length === 0 ? (
                  <p className="text-xs text-[#6B6862]">No tailor designs added yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {tailorDesigns.map((d) => (
                      <div
                        key={d.id}
                        className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] flex flex-col min-[400px]:flex-row gap-4"
                      >
                        <div className="w-20 h-28 rounded-lg overflow-hidden bg-[#ECE8DF] shrink-0">
                          {d.images[0] ? (
                            <SmartImage src={d.images[0]} alt={d.title} className="w-full h-full object-cover" />
                          ) : null}
                        </div>
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[11px] font-mono-tabular text-[#6B6862]">
                                {d.designCode} · {d.department}
                              </p>
                              <h4 className="text-sm font-semibold truncate">{d.title}</h4>
                              <p className="text-xs text-[#6B6862]">By {d.tailorName}</p>
                            </div>
                            <span
                              className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded ${
                                d.approvalStatus === 'approved'
                                  ? 'bg-[#ECFDF5] text-[#15803D]'
                                  : d.approvalStatus === 'rejected'
                                    ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                    : 'bg-[#FEF3C7] text-[#92400E]'
                              }`}
                            >
                              {d.approvalStatus}
                            </span>
                          </div>
                          <p className="text-xs font-mono-tabular">
                            From {formatINR(d.startingPrice)} · {d.estimatedDeliveryDays} days
                            {!staffMode && (
                              <>
                                {' '}·{' '}
                                {d.tasksEnabled && d.taskCompletionPrice != null
                                  ? `Special Request: ${formatINR(d.taskCompletionPrice)}`
                                  : 'Tasks: Disabled'}
                              </>
                            )}
                          </p>
                          {!staffMode && (
                            <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-2 text-[11px]">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold">Apply Tasks &amp; Games?</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTdEditTasks((prev) => ({ ...prev, [d.id]: false }))
                                  }
                                  className={`px-2 py-0.5 rounded border cursor-pointer ${
                                    !(tdEditTasks[d.id] ?? Boolean(d.tasksEnabled))
                                      ? 'border-[#141413] bg-white dark:border-[#F5F3EE] dark:bg-[#16161A] font-semibold'
                                      : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                                  }`}
                                >
                                  NO – Disable
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTdEditTasks((prev) => ({ ...prev, [d.id]: true }))
                                  }
                                  className={`px-2 py-0.5 rounded border cursor-pointer ${
                                    tdEditTasks[d.id] ?? Boolean(d.tasksEnabled)
                                      ? 'border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold'
                                      : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                                  }`}
                                >
                                  YES – Enable
                                </button>
                              </div>
                              {(tdEditTasks[d.id] ?? Boolean(d.tasksEnabled)) && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="number"
                                    min={1}
                                    value={tdEditPrices[d.id] ?? ''}
                                    onChange={(e) =>
                                      setTdEditPrices((prev) => ({
                                        ...prev,
                                        [d.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Special Request Price ₹"
                                    className="w-36 px-2 py-1 rounded border border-[#8C1D2F] bg-white dark:bg-[#16161A] font-mono-tabular"
                                  />
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const on = tdEditTasks[d.id] ?? Boolean(d.tasksEnabled);
                                  const raw = (tdEditPrices[d.id] ?? '').trim();
                                  const num = raw === '' ? null : Number(raw);
                                  const total = Number(d.totalPrice || 0) > 0
                                    ? Number(d.totalPrice)
                                    : Number(d.fabricPrice ?? d.startingPrice ?? 0) + Number(d.stitchingCharges || 0);
                                  if (on && (num === null || !Number.isFinite(num) || num <= 0 || (total > 0 && num >= total))) {
                                    setErrorMsg(`Special Request Price must be > ₹0 and below ${formatINR(total)}.`);
                                    return;
                                  }
                                  handleUpdateTailorDesign(d, {
                                    tasksEnabled: on,
                                    taskCompletionPrice: on ? num : null,
                                  });
                                }}
                                className="px-2.5 py-1 rounded bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-medium cursor-pointer"
                              >
                                Save Tasks Setting
                              </button>
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2 pt-1">
                            {!staffMode && d.approvalStatus !== 'approved' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const on = tdEditTasks[d.id] ?? Boolean(d.tasksEnabled);
                                  const raw = (tdEditPrices[d.id] ?? '').trim();
                                  const num = raw === '' ? null : Number(raw);
                                  const total = Number(d.totalPrice || 0) > 0
                                    ? Number(d.totalPrice)
                                    : Number(d.fabricPrice ?? d.startingPrice ?? 0) + Number(d.stitchingCharges || 0);
                                  if (on && (num === null || !Number.isFinite(num) || num <= 0 || (total > 0 && num >= total))) {
                                    setErrorMsg(`Special Request Price must be > ₹0 and below ${formatINR(total)}.`);
                                    return;
                                  }
                                  handleUpdateTailorDesign(d, {
                                    approvalStatus: 'approved',
                                    isActive: true,
                                    tasksEnabled: on,
                                    taskCompletionPrice: on ? num : null,
                                  });
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium bg-[#15803D] text-white rounded cursor-pointer"
                              >
                                Approve &amp; Go Live
                              </button>
                            )}
                            {!staffMode && d.approvalStatus !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => handleUpdateTailorDesign(d, { approvalStatus: 'rejected' })}
                                className="px-2.5 py-1 text-[11px] font-medium border border-[#FCA5A5] text-[#B91C1C] rounded cursor-pointer"
                              >
                                Reject
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleUpdateTailorDesign(d, { isActive: !d.isActive })}
                              className="px-2.5 py-1 text-[11px] font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer"
                            >
                              {d.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                            {!staffMode && (
                              <button
                                type="button"
                                onClick={() => handleDeleteTailorDesign(d.id, d.title)}
                                className="px-2.5 py-1 text-[11px] font-medium text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tailor Design Bookings */}
              <div className="space-y-3 pt-2">
                <h3 className="text-sm font-semibold">
                  Customer Tailor Design Bookings ({bookings.length})
                </h3>
                {bookings.length === 0 ? (
                  <p className="text-xs text-[#6B6862]">No tailor design bookings yet.</p>
                ) : (
                  <div className="space-y-3">
                    {bookings.map((bk) => {
                      const draft = bookingDrafts[bk.id] || {
                        status: bk.status,
                        totalPrice: bk.totalPrice,
                        estimatedDeliveryDays: bk.estimatedDeliveryDays,
                        adminNotes: bk.adminNotes || '',
                      };
                      return (
                        <div
                          key={bk.id}
                          className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div>
                              <span className="font-mono-tabular font-semibold text-[#8C1D2F]">
                                {bk.bookingNumber}
                              </span>{' '}
                              · <span className="font-semibold">{bk.designTitle}</span> (Tailor:{' '}
                              {bk.tailorName})
                              <p className="text-[#6B6862] mt-0.5">
                                {bk.customerName} ({bk.customerEmail}
                                {bk.customerPhone ? ` · ${bk.customerPhone}` : ''}) · Colour:{' '}
                                {bk.colorPreference || 'Standard'}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {bk.pricingMode === 'task_completion' && (
                                <span className="px-2 py-0.5 rounded bg-[#8C1D2F]/10 text-[#8C1D2F] dark:text-[#E06D7E] font-medium text-[11px]">
                                  Challenge Price
                                </span>
                              )}
                              <span className="px-2.5 py-1 rounded bg-[#F3EFE6] dark:bg-[#232329] font-medium">
                                {bk.status}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
                            <select
                              value={draft.status}
                              onChange={(e) =>
                                setBookingDrafts((prev) => ({
                                  ...prev,
                                  [bk.id]: {
                                    ...draft,
                                    status: e.target.value as TailorDesignBookingRecord['status'],
                                  },
                                }))
                              }
                              className="px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            >
                              {BOOKING_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={0}
                              value={draft.totalPrice}
                              onChange={(e) =>
                                setBookingDrafts((prev) => ({
                                  ...prev,
                                  [bk.id]: { ...draft, totalPrice: Number(e.target.value) || 0 },
                                }))
                              }
                              className="px-2.5 py-1.5 font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                            <input
                              type="number"
                              min={1}
                              value={draft.estimatedDeliveryDays}
                              onChange={(e) =>
                                setBookingDrafts((prev) => ({
                                  ...prev,
                                  [bk.id]: {
                                    ...draft,
                                    estimatedDeliveryDays: Math.max(1, Number(e.target.value) || 10),
                                  },
                                }))
                              }
                              className="px-2.5 py-1.5 font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                            <button
                              type="button"
                              disabled={savingBookingId === bk.id}
                              onClick={() => handleSaveBooking(bk.id)}
                              className="px-3 py-1.5 font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded cursor-pointer disabled:opacity-50"
                            >
                              {savingBookingId === bk.id ? 'Saving...' : 'Update Booking'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl max-h-[90dvh] rounded-2xl overflow-hidden bg-[#141413] border border-white/15 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Close reference photo preview"
              className="absolute top-3 right-3 z-10 p-2 rounded-full bg-black/70 text-white hover:bg-[#8C1D2F] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <SmartImage
              src={lightboxImage}
              alt="Customer reference photo full view"
              className="max-h-[85dvh] w-auto object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
