import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  HelpCircle,
  Info,
  Palette,
  Ruler,
  Scissors,
  Search,
  Shirt,
  Tag,
  X,
} from 'lucide-react';
import { CustomerTaskUnlockPanel } from './CustomerTaskUnlockPanel';
import { FemaleBodyMeasurementGuide3D } from './FemaleBodyMeasurementGuide3D';
import { SmartImage } from './SmartImage';
import { StitchingColorSelector } from './StitchingColorSelector';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { filterApprovedStitchingDesigns } from '../shared/approvedCatalogue';
import { formatDate, formatINR } from '../lib/format';
import { CUSTOM_STITCHING_DELIVERY_POLICY_NOTE } from '../shared/deliveryGuarantee';
import { ProductReturnPolicyCard } from './ProductReturnPolicyCard';
import {
  ALL_MEASUREMENT_POINTS,
  BEGINNER_MEASUREMENT_GUIDE,
  MEASUREMENT_FIELDS,
  OPTIONAL_MEASUREMENT_FIELDS,
  createEmptyMeasurements,
  formatMeasurementSummary,
  validateManualMeasurements,
  type MeasurementKey,
  type MeasurementUnit,
  type MeasurementValues,
} from '../shared/measurementGuide';
import type { TailorDesignBookingRecord, TailorDesignRecord } from '../shared/types';

type OrderFlowStep = 'guide' | 'measurements' | 'details' | 'review';

const STEP_META: Array<{ id: OrderFlowStep; stepNum: number; label: string }> = [
  { id: 'guide', stepNum: 1, label: '3D Guide' },
  { id: 'measurements', stepNum: 2, label: 'Measurements' },
  { id: 'details', stepNum: 3, label: 'Details' },
  { id: 'review', stepNum: 4, label: 'Review & Confirm' },
];

export function StitchingDressesCatalog({ compact = false }: { compact?: boolean } = {}) {
  const {
    fashionConfig,
    tailorDesigns,
    customerUser,
    customerToken,
    navigate,
    showToast,
  } = useStore();

  const [designs, setDesigns] = useState<TailorDesignRecord[]>(() =>
    tailorDesigns.filter(
      (d) => d.department === 'Womens' && d.approvalStatus === 'approved' && d.isActive !== false
    )
  );
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [activeCardImageIdx, setActiveCardImageIdx] = useState<Record<number, number>>({});

  // "About This Dress" detail modal state
  const [detailDesign, setDetailDesign] = useState<TailorDesignRecord | null>(null);
  const [detailImageIdx, setDetailImageIdx] = useState(0);
  const [previewLightbox, setPreviewLightbox] = useState<{ url: string; label: string } | null>(
    null
  );

  // Manual Custom Stitching Order Modal State (opened ONLY after clicking Order)
  const [orderDesign, setOrderDesign] = useState<TailorDesignRecord | null>(null);
  const [orderStep, setOrderStep] = useState<OrderFlowStep>('guide');
  const [pricingMode, setPricingMode] = useState<'normal' | 'task_completion'>('normal');
  const [taskSessionKey, setTaskSessionKey] = useState('');
  const [challengeDesign, setChallengeDesign] = useState<TailorDesignRecord | null>(null);
  const [unlockMap, setUnlockMap] = useState<
    Record<number, { unlocked: boolean; sessionKey: string; specialPrice?: number | null }>
  >({});
  const [modalImageIdx, setModalImageIdx] = useState(0);

  // Manual body measurement state (no S/M/L/XL/XXL substitution)
  const [measurementUnit, setMeasurementUnit] = useState<MeasurementUnit>('in');
  const [measurements, setMeasurements] = useState<MeasurementValues>(() => createEmptyMeasurements());
  const [measurementErrors, setMeasurementErrors] = useState<
    Partial<Record<MeasurementKey, string>>
  >({});
  const [activeMeasureKey, setActiveMeasureKey] = useState<MeasurementKey>('chest');
  const [showMobileGuideInForm, setShowMobileGuideInForm] = useState(false);

  // Per-design colour selection & custom stitching requests
  const [colorPreference, setColorPreference] = useState('');
  const [customColorRequested, setCustomColorRequested] = useState(false);
  const [customColorDescription, setCustomColorDescription] = useState('');
  const [colorReferenceImages, setColorReferenceImages] = useState<string[]>([]);
  const [fabricPreference, setFabricPreference] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');

  // Customer details
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [clientKey, setClientKey] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [lastSubmitted, setLastSubmitted] = useState<TailorDesignBookingRecord | null>(null);
  const [submittedBanner, setSubmittedBanner] = useState(false);
  const [myRequests, setMyRequests] = useState<TailorDesignBookingRecord[]>([]);

  const loadGirlsStitchingDesigns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ designs: TailorDesignRecord[] }>(
        '/api/tailor-designs?department=Womens'
      );
      if (Array.isArray(res.designs)) {
        setDesigns(filterApprovedStitchingDesigns(res.designs));
      }
    } catch {
      // Fallback to context tailorDesigns
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMyRequests = useCallback(async () => {
    if (!customerToken) {
      setMyRequests([]);
      return;
    }
    try {
      const res = await apiRequest<{ requests: TailorDesignBookingRecord[] }>(
        '/api/customer/stitch-requests',
        { token: customerToken }
      );
      setMyRequests(res.requests || []);
    } catch {
      // ignore
    }
  }, [customerToken]);

  useEffect(() => {
    loadGirlsStitchingDesigns();
  }, [loadGirlsStitchingDesigns]);

  useEffect(() => {
    loadMyRequests();
  }, [loadMyRequests]);

  const approvedGirlsDesigns = useMemo(
    () =>
      designs.filter(
        (d) => d.department === 'Womens' && d.approvalStatus === 'approved' && d.isActive !== false
      ),
    [designs]
  );

  const designCategories = useMemo(() => {
    const set = new Set<string>();
    for (const d of approvedGirlsDesigns) {
      const cat = (d.categoryName || d.dressType || '').trim();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [approvedGirlsDesigns]);

  const visibleDesigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = approvedGirlsDesigns.filter((d) => {
      if (categoryFilter !== 'all') {
        const cat = (d.categoryName || d.dressType || '').toLowerCase();
        if (cat !== categoryFilter.toLowerCase()) return false;
      }
      if (q) {
        const hay = [
          d.title,
          d.description,
          d.dressType,
          d.categoryName,
          d.fabricType,
          d.fabricInfo,
          d.tailorName,
          d.designCode,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const getTotal = (d: TailorDesignRecord) =>
      Number(d.totalPrice || 0) > 0
        ? Number(d.totalPrice)
        : Number(d.fabricPrice ?? d.startingPrice ?? 0) + Number(d.stitchingCharges || 0);

    return [...filtered].sort((a, b) => {
      if (sortBy === 'price_asc') return getTotal(a) - getTotal(b);
      if (sortBy === 'price_desc') return getTotal(b) - getTotal(a);
      return b.id - a.id;
    });
  }, [approvedGirlsDesigns, categoryFilter, search, sortBy]);

  const activeRequestByDesignId = useMemo(() => {
    const map = new Map<number, TailorDesignBookingRecord>();
    const openStatuses = new Set([
      'New Request',
      'Contact Pending',
      'Contacted',
      'Discussion in Progress',
      'Confirmed',
      'Order Confirmed',
    ]);
    for (const bk of myRequests) {
      if (openStatuses.has(bk.status) && !bk.convertedOrderId && !map.has(bk.tailorDesignId)) {
        map.set(bk.tailorDesignId, bk);
      }
    }
    return map;
  }, [myRequests]);

  const completedKeys = useMemo(() => {
    const out: Partial<Record<MeasurementKey, boolean>> = {};
    for (const f of ALL_MEASUREMENT_POINTS) {
      if (String(measurements[f.key] || '').trim()) out[f.key] = true;
    }
    return out;
  }, [measurements]);

  const getDesignPrice = useCallback(
    (design: TailorDesignRecord, mode: 'normal' | 'task_completion' = pricingMode) => {
      if (mode === 'task_completion' && design.taskCompletionPrice != null) {
        return Number(design.taskCompletionPrice);
      }
      return Number(design.totalPrice || 0) > 0
        ? Number(design.totalPrice)
        : Number(design.fabricPrice ?? design.startingPrice ?? 0) +
            Number(design.stitchingCharges || 0);
    },
    [pricingMode]
  );

  const openAboutDesign = (design: TailorDesignRecord) => {
    setDetailImageIdx(0);
    setColorPreference('');
    setCustomColorRequested(false);
    setCustomColorDescription('');
    setColorReferenceImages([]);
    setSpecialInstructions('');
    setDetailDesign(design);
  };

  const openOrderForm = (
    design: TailorDesignRecord,
    mode: 'normal' | 'task_completion' = 'normal',
    options?: { preserveSelections?: boolean }
  ) => {
    const existingOpen = activeRequestByDesignId.get(design.id);
    if (existingOpen) {
      showToast(
        `Request ${existingOpen.bookingNumber} is already submitted (${existingOpen.status}). Our ZENZE Customer Care team will contact you within 12 hours.`
      );
      return;
    }
    const unlockInfo = unlockMap[design.id];
    const useSpecial =
      mode === 'task_completion' &&
      Boolean(
        design.tasksEnabled &&
          design.taskCompletionPrice != null &&
          unlockInfo?.unlocked &&
          unlockInfo.sessionKey
      );
    const reqKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    setPricingMode(useSpecial ? 'task_completion' : 'normal');
    setTaskSessionKey(useSpecial ? unlockInfo!.sessionKey : '');
    setModalImageIdx(0);
    setOrderStep('guide');
    setMeasurementUnit('in');
    setMeasurements(createEmptyMeasurements());
    setMeasurementErrors({});
    setActiveMeasureKey('chest');
    setShowMobileGuideInForm(false);
    if (!options?.preserveSelections) {
      setColorPreference('');
      setCustomColorRequested(false);
      setCustomColorDescription('');
      setColorReferenceImages([]);
      setSpecialInstructions('');
    } else if (!design.customColorsAccepted) {
      setCustomColorRequested(false);
      setCustomColorDescription('');
      setColorReferenceImages([]);
    }
    setFabricPreference('');
    setFullName(customerUser?.name || '');
    setAge('');
    setPhone(customerUser?.phone || '');
    setEmail(customerUser?.email || '');
    setClientKey(reqKey);
    setFormError(null);
    setDetailDesign(null);
    setOrderDesign(design);
  };

  const handleMeasurementChange = (key: MeasurementKey, value: string) => {
    setMeasurements((prev) => ({ ...prev, [key]: value }));
    if (measurementErrors[key]) {
      setMeasurementErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const validateDetailsStep = (): boolean => {
    const cleanName = fullName.trim();
    const ageNum = Number(age);
    const cleanPhone = phone.trim();
    const phoneDigits = cleanPhone.replace(/\D/g, '');
    const cleanEmail = email.trim();

    if (cleanName.length < 2) {
      setFormError('Please enter your Name (at least 2 characters).');
      return false;
    }
    if (!Number.isInteger(ageNum) || ageNum < 1 || ageNum > 120) {
      setFormError('Please enter a valid Age between 1 and 120.');
      return false;
    }
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      setFormError('Please enter a valid Phone Number (10 to 15 digits).');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setFormError('Please enter a valid Email address.');
      return false;
    }
    setFormError(null);
    return true;
  };

  const goToNextStep = () => {
    setFormError(null);
    if (orderStep === 'guide') {
      setOrderStep('measurements');
      return;
    }
    if (orderStep === 'measurements') {
      const check = validateManualMeasurements(measurements, measurementUnit);
      if (!check.valid) {
        setMeasurementErrors(check.errors);
        const firstErrKey = ALL_MEASUREMENT_POINTS.find((f) => check.errors[f.key])?.key;
        if (firstErrKey) setActiveMeasureKey(firstErrKey);
        setFormError('Please complete all 7 required body measurements with valid numbers to continue.');
        return;
      }
      setMeasurementErrors({});
      setOrderStep('details');
      return;
    }
    if (orderStep === 'details') {
      if (!validateDetailsStep()) return;
      setOrderStep('review');
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderDesign || submitting) return;

    const measCheck = validateManualMeasurements(measurements, measurementUnit);
    if (!measCheck.valid) {
      setMeasurementErrors(measCheck.errors);
      setOrderStep('measurements');
      setFormError('Please complete all 7 body measurements with valid numbers.');
      return;
    }
    if (!validateDetailsStep()) {
      setOrderStep('details');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        request?: TailorDesignBookingRecord;
        booking?: TailorDesignBookingRecord;
      }>('/api/customer/stitch-requests', {
        method: 'POST',
        token: customerToken,
        body: {
          tailorDesignId: orderDesign.id,
          fullName: fullName.trim(),
          age: Number(age),
          phone: phone.trim(),
          email: email.trim(),
          selectedSize: '',
          measurementUnit,
          requireManualMeasurements: true,
          measurements: {
            ...measCheck.normalized,
            unit: measurementUnit,
          },
          colorPreference: customColorRequested ? '' : colorPreference.trim(),
          customColorRequested: Boolean(orderDesign.customColorsAccepted && customColorRequested),
          customColorDescription:
            orderDesign.customColorsAccepted && customColorRequested
              ? customColorDescription.trim()
              : '',
          colorReferenceImages:
            orderDesign.customColorsAccepted && customColorRequested
              ? colorReferenceImages
              : [],
          fabricPreference: fabricPreference.trim(),
          specialInstructions: specialInstructions.trim(),
          clientRequestKey: clientKey,
          pricingMode,
          taskSessionKey: pricingMode === 'task_completion' ? taskSessionKey : undefined,
        },
      });
      const createdReq = res.request || res.booking || null;
      if (createdReq) {
        setMyRequests((prev) =>
          prev.some((item) => item.id === createdReq.id) ? prev : [createdReq, ...prev]
        );
      }
      setLastSubmitted(createdReq);
      setOrderDesign(null);
      setSubmittedBanner(true);
      setConfirmationOpen(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit order request.';
      setFormError(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const currentStepIndex = STEP_META.findIndex((s) => s.id === orderStep);

  return (
    <div className="space-y-8">
      {/* Search, Design Type Filter & Price Sort (Clean Browsing Gallery Only) */}
      {!compact && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search stitching designs..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
          <div className="md:col-span-4">
            <select
              aria-label="Filter stitching designs"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              <option value="all">All Stitching Styles ({approvedGirlsDesigns.length})</option>
              {designCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              aria-label="Sort stitching designs"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'price_asc' | 'price_desc')}
              className="w-full min-h-[40px] px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              <option value="newest">Sort: Newest Designs</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </div>
        </div>
      )}

      {submittedBanner && (
        <div className="p-4 sm:p-5 rounded-2xl border border-[#16A34A]/40 bg-[#DCFCE7]/70 dark:bg-[#14532D]/35 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#15803D] dark:text-[#86EFAC] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs sm:text-sm text-[#14532D] dark:text-[#DCFCE7]">
              <p className="font-semibold">Your Custom Stitching Order Request Has Been Submitted!</p>
              <p>
                Our ZENZE Customer Care team will review your measurements and contact you within 12 hours to confirm your dress order. Please wait for our call.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubmittedBanner(false)}
            aria-label="Dismiss confirmation"
            className="p-1 rounded hover:bg-black/10 text-[#14532D] dark:text-[#DCFCE7] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading && visibleDesigns.length === 0 ? (
        <div className="p-10 text-center rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
          Loading approved Girls stitching dress designs...
        </div>
      ) : visibleDesigns.length === 0 ? (
        <div className="p-8 sm:p-12 text-center rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3">
          <h2 className="font-display text-xl sm:text-2xl font-semibold">
            {approvedGirlsDesigns.length === 0
              ? 'No approved stitching dresses listed yet'
              : 'No stitching dresses match your search'}
          </h2>
          <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] max-w-md mx-auto">
            {approvedGirlsDesigns.length === 0
              ? 'Approved stitching dress designs uploaded by ZENZE Admin will appear here.'
              : 'Try clearing your search keyword or switching filters.'}
          </p>
          {approvedGirlsDesigns.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('all');
              }}
              className="min-h-[40px] px-5 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        /* Clean Girls' Stitching Design Gallery — images, names, prices, and Order button only */
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5 lg:gap-6">
          {visibleDesigns.map((design) => {
            const images =
              design.images && design.images.length > 0
                ? design.images
                : [fashionConfig.stitchImage];
            const imgIndex = Math.min(activeCardImageIdx[design.id] ?? 0, images.length - 1);
            const totalQuoted = getDesignPrice(design, 'normal');
            const specialPrice =
              design.tasksEnabled &&
              design.taskCompletionPrice != null &&
              Number(design.taskCompletionPrice) > 0 &&
              Number(design.taskCompletionPrice) < totalQuoted
                ? Number(design.taskCompletionPrice)
                : null;
            const hasUnlockOffer = Boolean(design.tasksEnabled && specialPrice !== null);
            const unlockState = unlockMap[design.id];
            const isUnlocked = Boolean(hasUnlockOffer && unlockState?.unlocked);
            const existingReq = activeRequestByDesignId.get(design.id);

            return (
              <article
                key={design.id}
                className="rounded-xl sm:rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden flex flex-col justify-between shadow-xs"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => openAboutDesign(design)}
                    className="block w-full aspect-[4/5] sm:aspect-[4/3] bg-[#EFECE6] dark:bg-[#1E1E24] overflow-hidden relative cursor-pointer text-left"
                    aria-label={`About ${design.title}`}
                  >
                    <SmartImage
                      src={images[imgIndex]}
                      alt={design.title}
                      className="w-full h-full object-cover object-top transition-transform duration-300 hover:scale-[1.02]"
                    />
                    {images.length > 1 && (
                      <span className="absolute top-2 right-2 sm:top-3 sm:right-3 px-1.5 sm:px-2 py-0.5 rounded bg-black/70 text-white text-[9px] sm:text-[10px] font-mono-tabular">
                        {imgIndex + 1}/{images.length}
                      </span>
                    )}
                  </button>

                  {images.length > 1 && (
                    <div className="px-2.5 sm:px-4 pt-2 sm:pt-3 flex items-center gap-1 sm:gap-1.5 overflow-x-auto">
                      {images.map((imgUrl, idx) => (
                        <button
                          key={`${design.id}-thumb-${idx}`}
                          type="button"
                          onClick={() =>
                            setActiveCardImageIdx((prev) => ({ ...prev, [design.id]: idx }))
                          }
                          className={`w-8 h-8 sm:w-11 sm:h-11 rounded-md overflow-hidden border-2 shrink-0 cursor-pointer ${
                            idx === imgIndex
                              ? 'border-[#141413] dark:border-white'
                              : 'border-transparent opacity-70 hover:opacity-100'
                          }`}
                        >
                          <SmartImage
                            src={imgUrl}
                            alt={`${design.title} photo ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="p-2.5 sm:p-5 space-y-1 sm:space-y-2">
                    <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
                      <span className="inline-flex items-center gap-1 min-w-0 truncate">
                        <Tag className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                        <span className="truncate">{design.categoryName || design.dressType}</span>
                      </span>
                      <span className="hidden sm:inline font-mono-tabular text-[#6B6862] dark:text-[#A39F97] shrink-0">
                        {design.designCode}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openAboutDesign(design)}
                      className="text-left cursor-pointer hover:underline w-full"
                    >
                      <h3 className="font-display text-sm sm:text-xl font-semibold text-[#141413] dark:text-[#F5F3EE] leading-snug line-clamp-2">
                        {design.title}
                      </h3>
                    </button>
                  </div>
                </div>

                <div className="px-2.5 pb-2.5 sm:px-5 sm:pb-5 space-y-2 sm:space-y-3">
                  <div className="pt-2 sm:pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] flex items-end justify-between gap-1.5 text-[10px] sm:text-xs">
                    <div className="min-w-0">
                      <div className="text-[9px] sm:text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                        Price
                      </div>
                      <div className="font-mono-tabular text-sm sm:text-lg font-bold text-[#141413] dark:text-[#F5F3EE] truncate">
                        {formatINR(totalQuoted)}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openAboutDesign(design)}
                    className="w-full min-h-[34px] sm:min-h-[38px] py-1.5 sm:py-2 px-2 sm:px-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] hover:border-[#C8A46B] text-[10px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer"
                  >
                    <Info className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#C8A46B] shrink-0" />
                    <span className="sm:hidden">Details</span>
                    <span className="hidden sm:inline">About This Dress</span>
                  </button>

                  {existingReq ? (
                    <div className="w-full py-2 px-2 sm:px-3 rounded-lg border border-[#16A34A]/40 bg-[#DCFCE7]/50 dark:bg-[#14532D]/30 text-center text-[10px] sm:text-xs font-semibold text-[#141413] dark:text-[#BBF7D0]">
                      Requested ({existingReq.bookingNumber}) · {existingReq.status}
                    </div>
                  ) : hasUnlockOffer && specialPrice !== null ? (
                    <div className="space-y-1.5 sm:space-y-2">
                      {isUnlocked ? (
                        <button
                          type="button"
                          onClick={() => openOrderForm(design, 'task_completion')}
                          className="w-full min-h-[36px] sm:min-h-[42px] py-1.5 sm:py-2.5 px-2 sm:px-4 rounded-lg bg-[#8C1D2F] text-white hover:bg-[#731625] text-[10px] sm:text-xs font-semibold transition-colors cursor-pointer leading-tight"
                        >
                          <span className="sm:hidden">Unlock ({formatINR(specialPrice)})</span>
                          <span className="hidden sm:inline">Order at ZENZE UNLOCK Price ({formatINR(specialPrice)})</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setChallengeDesign(design)}
                          className="w-full min-h-[36px] sm:min-h-[42px] py-1.5 sm:py-2.5 px-2 sm:px-4 rounded-lg bg-[#8C1D2F] text-white hover:bg-[#731625] text-[10px] sm:text-xs font-semibold transition-colors cursor-pointer leading-tight"
                        >
                          <span className="sm:hidden">Unlock {formatINR(specialPrice)}</span>
                          <span className="hidden sm:inline">Start ZENZE Unlock ({formatINR(specialPrice)})</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openOrderForm(design, 'normal')}
                        className="w-full min-h-[34px] sm:min-h-[38px] py-1.5 sm:py-2 px-2 sm:px-4 rounded-lg border border-[#141413] dark:border-[#F5F3EE] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#141413] hover:text-white dark:hover:bg-[#F5F3EE] dark:hover:text-[#141413] text-[10px] sm:text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Order ({formatINR(totalQuoted)})
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openOrderForm(design, 'normal')}
                      className="w-full min-h-[36px] sm:min-h-[42px] py-1.5 sm:py-2.5 px-3 sm:px-4 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#8C1D2F] dark:hover:text-white text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Order
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Signed-in Customer's Stitching Order Requests */}
      {!compact && customerUser && myRequests.length > 0 && (
        <div className="space-y-4 pt-6 border-t border-[#E8E4DC] dark:border-[#27272C]">
          <div>
            <h3 className="font-display text-xl sm:text-2xl font-semibold">
              Your Stitching Requests ({myRequests.length})
            </h3>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              Submitted requests and measurements are reviewed by ZENZE Customer Care before confirmation.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {myRequests.map((bk) => {
              const effectivePrice =
                bk.agreedPrice && bk.agreedPrice > 0 ? bk.agreedPrice : bk.totalPrice;
              const measSummary = formatMeasurementSummary(bk.measurements);
              return (
                <div
                  key={bk.id}
                  className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular font-bold">{bk.bookingNumber}</span>
                    <span className="px-2.5 py-0.5 rounded bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-semibold text-[11px]">
                      {bk.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {bk.designImages?.[0] && (
                      <div className="w-12 h-14 rounded overflow-hidden bg-[#EFECE6] shrink-0">
                        <SmartImage
                          src={bk.designImages[0]}
                          alt={bk.designTitle}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{bk.designTitle}</div>
                      <div className="text-[#6B6862] dark:text-[#A39F97]">
                        Requested {formatDate(bk.createdAt)}
                        {measSummary.length > 0
                          ? ` · Custom Measurements (${measSummary[0].unit})`
                          : bk.selectedSize
                            ? ` · Size: ${bk.selectedSize}`
                            : ''}
                      </div>
                      <div className="font-mono-tabular font-semibold mt-0.5">
                        {bk.agreedPrice && bk.agreedPrice > 0 ? 'Agreed Price: ' : 'Price: '}
                        {formatINR(effectivePrice)}
                      </div>
                    </div>
                  </div>
                  {(bk.colorPreference ||
                    bk.customColorRequested ||
                    (bk.colorReferenceImages && bk.colorReferenceImages.length > 0)) && (
                    <div className="pt-2 border-t border-[#E8E4DC]/80 dark:border-[#27272C] space-y-1.5 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {bk.colorPreference && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]">
                            <Palette className="w-3 h-3 text-[#C8A46B]" />
                            <span>
                              Colour: <strong>{bk.colorPreference}</strong>
                            </span>
                          </span>
                        )}
                        {bk.customColorRequested && (
                          <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D] font-semibold">
                            Custom Colour Requested
                          </span>
                        )}
                      </div>
                      {bk.customColorDescription && (
                        <div className="text-[#57544F] dark:text-[#B5B0A8]">
                          {bk.customColorDescription}
                        </div>
                      )}
                      {bk.colorReferenceImages && bk.colorReferenceImages.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {bk.colorReferenceImages.map((imgUrl, idx) => (
                            <button
                              key={`myreq-${bk.id}-cref-${idx}`}
                              type="button"
                              onClick={() =>
                                setPreviewLightbox({
                                  url: imgUrl,
                                  label: `${bk.bookingNumber} · Colour Reference #${idx + 1}`,
                                })
                              }
                              className="w-11 h-11 rounded overflow-hidden border border-[#C8A46B]/60 cursor-pointer"
                            >
                              <SmartImage
                                src={imgUrl}
                                alt={`Colour reference ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {measSummary.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#E8E4DC]/80 dark:border-[#27272C]">
                      {measSummary.map((m) => (
                        <span
                          key={m.key}
                          className="px-2 py-0.5 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] font-mono-tabular text-[11px]"
                        >
                          {m.label}: <strong>{m.value} {m.unit}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                  {bk.convertedOrderNumber && (
                    <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#15803D] dark:text-[#86EFAC]">
                        Order Created: <span className="font-mono-tabular">{bk.convertedOrderNumber}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate('/orders')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#141413] dark:border-[#F5F3EE] font-semibold cursor-pointer"
                      >
                        <span>My Orders</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Guided Manual Custom Stitching Workflow Modal (NO backdrop-blur over WebGL) */}
      {orderDesign && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitRequest}
            noValidate
            className="w-full max-w-4xl my-auto rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-5 text-xs max-h-[94dvh] overflow-y-auto shadow-2xl"
          >
            {/* Header + Selected Design Banner */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C8A46B]">
                  Manual Custom Stitching
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-semibold break-words text-[#141413] dark:text-[#F5F3EE]">
                  {orderDesign.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOrderDesign(null)}
                aria-label="Close modal"
                className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#6B6862] hover:bg-[#FAF9F7] dark:hover:bg-[#0E0E10] hover:text-[#141413] dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Selected Design Summary Card */}
            <div className="p-3 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] flex items-center gap-3.5">
              <div className="w-16 h-20 rounded-lg overflow-hidden bg-[#EFECE6] shrink-0">
                <SmartImage
                  src={orderDesign.images[modalImageIdx] || orderDesign.images[0] || fashionConfig.stitchImage}
                  alt={orderDesign.title}
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-[#141413] dark:text-[#F5F3EE]">
                    {orderDesign.categoryName || orderDesign.dressType}
                  </span>
                  <span className="font-mono-tabular font-bold text-sm text-[#141413] dark:text-[#F5F3EE]">
                    {formatINR(getDesignPrice(orderDesign))}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                  <span>Design Code: {orderDesign.designCode}</span>
                  <span>Est. {orderDesign.estimatedDeliveryDays} days stitching</span>
                  <span>Tailored strictly to your measurements</span>
                </div>
              </div>
            </div>

            {/* Step Indicator Bar */}
            <div className="grid grid-cols-4 gap-1 min-[360px]:gap-1.5 sm:gap-2">
              {STEP_META.map((st, idx) => {
                const isActive = st.id === orderStep;
                const isDone = idx < currentStepIndex;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      if (idx <= currentStepIndex) {
                        setFormError(null);
                        setOrderStep(st.id);
                      }
                    }}
                    disabled={idx > currentStepIndex}
                    className={`min-w-0 px-1 min-[360px]:px-2 py-2 rounded-lg border text-center text-[10px] min-[360px]:text-[11px] font-semibold transition-colors leading-tight ${
                      isActive
                        ? 'border-[#141413] bg-[#141413] text-white dark:border-[#C8A46B] dark:bg-[#C8A46B] dark:text-[#141413] cursor-pointer'
                        : isDone
                          ? 'border-[#15803D]/50 bg-[#DCFCE7]/60 dark:bg-[#14532D]/35 text-[#14532D] dark:text-[#BBF7D0] cursor-pointer'
                          : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#6B6862] opacity-70 cursor-not-allowed'
                    }`}
                  >
                    <span className="font-mono-tabular mr-0.5 sm:mr-1">{st.stepNum}.</span>
                    <span className="hidden sm:inline">{st.label}</span>
                    <span className="sm:hidden truncate">{st.label.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium">
                {formError}
              </div>
            )}

            {/* STEP 1: 3D Female Body Measurement Guide & Beginner Instructions */}
            {orderStep === 'guide' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-7">
                    <FemaleBodyMeasurementGuide3D
                      activeKey={activeMeasureKey}
                      onSelectKey={setActiveMeasureKey}
                      unit={measurementUnit}
                      completedKeys={completedKeys}
                    />
                  </div>
                  <div className="lg:col-span-5 space-y-3">
                    <div className="p-4 rounded-xl border border-[#C8A46B]/45 bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
                      <div className="flex items-center gap-2 font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        <Info className="w-4 h-4 text-[#C8A46B] shrink-0" />
                        <span>Before You Measure</span>
                      </div>
                      <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                        Every custom dress is stitched manually to your exact body measurements—never standard S/M/L/XL sizes. Select any point on the 3D body to see exactly where to place your tape.
                      </p>
                      <div className="space-y-2.5">
                        {BEGINNER_MEASUREMENT_GUIDE.map((item) => (
                          <div
                            key={item.title}
                            className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] space-y-1"
                          >
                            <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] text-[11px]">
                              {item.title}
                            </div>
                            <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                              {item.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: Manual Measurement Entry (Exact 7 ZENZE Fields + Unit Toggle) */}
            {orderStep === 'measurements' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#E8E4DC] dark:border-[#27272C]">
                  <div>
                    <h4 className="font-display text-lg font-semibold flex items-center gap-2 text-[#141413] dark:text-[#F5F3EE]">
                      <Ruler className="w-4 h-4 text-[#8C1D2F]" />
                      <span>Enter Your Body Measurements</span>
                    </h4>
                    <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      All 7 measurements are required. Click any field to highlight that exact area on the 3D body guide.
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label="Measurement unit"
                    className="inline-flex rounded-lg p-0.5 bg-[#EFECE6] dark:bg-[#222228] self-start"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMeasurementUnit('in');
                        setMeasurementErrors({});
                      }}
                      className={`px-3 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        measurementUnit === 'in'
                          ? 'bg-[#141413] text-white dark:bg-[#C8A46B] dark:text-[#141413]'
                          : 'text-[#6B6862] dark:text-[#A39F97]'
                      }`}
                    >
                      Inches (in)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMeasurementUnit('cm');
                        setMeasurementErrors({});
                      }}
                      className={`px-3 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        measurementUnit === 'cm'
                          ? 'bg-[#141413] text-white dark:bg-[#C8A46B] dark:text-[#141413]'
                          : 'text-[#6B6862] dark:text-[#A39F97]'
                      }`}
                    >
                      Centimetres (cm)
                    </button>
                  </div>
                </div>

                {/* Mobile toggle for 3D reference guide */}
                <button
                  type="button"
                  onClick={() => setShowMobileGuideInForm((v) => !v)}
                  className="lg:hidden w-full py-2 px-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-[#8C1D2F]" />
                  <span>{showMobileGuideInForm ? 'Hide 3D Body Guide' : 'Show 3D Body Guide Reference'}</span>
                </button>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-6 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {MEASUREMENT_FIELDS.map((field) => {
                        const isActive = activeMeasureKey === field.key;
                        const err = measurementErrors[field.key];
                        const placeholder =
                          measurementUnit === 'in'
                            ? `e.g. ${field.placeholderIn}`
                            : `e.g. ${field.placeholderCm}`;
                        return (
                          <div
                            key={field.key}
                            className={`p-3 rounded-xl border transition-colors ${
                              err
                                ? 'border-[#DC2626] bg-[#FEE2E2]/25 dark:bg-[#451A1A]/20'
                                : isActive
                                  ? 'border-[#C8A46B] bg-[#FAF9F7] dark:bg-[#0E0E10]'
                                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <label
                                htmlFor={`stitch-meas-${field.key}`}
                                className="font-semibold text-[#141413] dark:text-[#F5F3EE] inline-flex items-center gap-1.5"
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: field.color }}
                                />
                                <span>
                                  {field.label} ({measurementUnit}){' '}
                                  <span className="text-[#DC2626]">*</span>
                                </span>
                              </label>
                            </div>
                            <input
                              id={`stitch-meas-${field.key}`}
                              type="number"
                              inputMode="decimal"
                              step="0.1"
                              min={measurementUnit === 'in' ? field.minIn : field.minCm}
                              max={measurementUnit === 'in' ? field.maxIn : field.maxCm}
                              value={measurements[field.key]}
                              onFocus={() => setActiveMeasureKey(field.key)}
                              onClick={() => setActiveMeasureKey(field.key)}
                              onChange={(e) => handleMeasurementChange(field.key, e.target.value)}
                              placeholder={placeholder}
                              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#0E0E10] font-mono-tabular text-sm"
                            />
                            <p className="mt-1 text-[10px] text-[#6B6862] dark:text-[#A39F97]">
                              Range: {measurementUnit === 'in' ? `${field.minIn}–${field.maxIn} in` : `${field.minCm}–${field.maxCm} cm`}
                            </p>
                            {err && (
                              <p className="mt-1 text-[11px] font-medium text-[#DC2626] dark:text-[#FCA5A5]">
                                {err}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Optional Precision Fit Points (Connected to Realistic 3D Body) */}
                    <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
                      <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] text-xs">
                        Optional Precision Fit Measurements
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {OPTIONAL_MEASUREMENT_FIELDS.map((field) => {
                          const isActive = activeMeasureKey === field.key;
                          const err = measurementErrors[field.key];
                          const placeholder =
                            measurementUnit === 'in'
                              ? `e.g. ${field.placeholderIn}`
                              : `e.g. ${field.placeholderCm}`;
                          return (
                            <div
                              key={field.key}
                              className={`p-3 rounded-xl border transition-colors ${
                                err
                                  ? 'border-[#DC2626] bg-[#FEE2E2]/25 dark:bg-[#451A1A]/20'
                                  : isActive
                                    ? 'border-[#C8A46B] bg-white dark:bg-[#16161A]'
                                    : 'border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]'
                              }`}
                            >
                              <label
                                htmlFor={`stitch-meas-${field.key}`}
                                className="font-semibold text-[#141413] dark:text-[#F5F3EE] inline-flex items-center gap-1.5 mb-1 text-xs"
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: field.color }}
                                />
                                <span>
                                  {field.label} ({measurementUnit})
                                </span>
                              </label>
                              <input
                                id={`stitch-meas-${field.key}`}
                                type="number"
                                inputMode="decimal"
                                step="0.1"
                                min={measurementUnit === 'in' ? field.minIn : field.minCm}
                                max={measurementUnit === 'in' ? field.maxIn : field.maxCm}
                                value={measurements[field.key]}
                                onFocus={() => setActiveMeasureKey(field.key)}
                                onClick={() => setActiveMeasureKey(field.key)}
                                onChange={(e) => handleMeasurementChange(field.key, e.target.value)}
                                placeholder={placeholder}
                                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular text-sm"
                              />
                              <p className="mt-1 text-[10px] text-[#6B6862] dark:text-[#A39F97]">
                                Optional · {measurementUnit === 'in' ? `${field.minIn}–${field.maxIn} in` : `${field.minCm}–${field.maxCm} cm`}
                              </p>
                              {err && (
                                <p className="mt-1 text-[11px] font-medium text-[#DC2626] dark:text-[#FCA5A5]">
                                  {err}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Colour Selection & Custom Stitching Requests (Optional) */}
                    <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3.5">
                      <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
                        <Scissors className="w-3.5 h-3.5 text-[#C8A46B]" />
                        <span>Colour Selection &amp; Custom Stitching Requests</span>
                      </div>

                      <StitchingColorSelector
                        design={orderDesign}
                        selectedColor={colorPreference}
                        onSelectColor={setColorPreference}
                        customColorRequested={customColorRequested}
                        onToggleCustomColor={setCustomColorRequested}
                        customColorDescription={customColorDescription}
                        onChangeCustomColorDescription={setCustomColorDescription}
                        colorReferenceImages={colorReferenceImages}
                        onChangeColorReferenceImages={setColorReferenceImages}
                        customerToken={customerToken}
                        onPreviewImage={(url, label) => setPreviewLightbox({ url, label })}
                        onError={(msg) => setFormError(msg)}
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {(!orderDesign.availableColors ||
                          orderDesign.availableColors.length === 0) &&
                          !orderDesign.customColorsAccepted && (
                            <div>
                              <label htmlFor="stitch-cat-color" className="block text-[11px] font-semibold mb-1">
                                Colour Preference
                              </label>
                              <input
                                id="stitch-cat-color"
                                type="text"
                                value={colorPreference}
                                onChange={(e) => setColorPreference(e.target.value)}
                                placeholder="e.g. Ivory, Burgundy, Pastel Rose"
                                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                              />
                            </div>
                          )}
                        <div
                          className={
                            (orderDesign.availableColors && orderDesign.availableColors.length > 0) ||
                            orderDesign.customColorsAccepted
                              ? 'sm:col-span-2'
                              : ''
                          }
                        >
                          <label htmlFor="stitch-cat-fabric" className="block text-[11px] font-semibold mb-1">
                            Fabric Preference (Optional)
                          </label>
                          <input
                            id="stitch-cat-fabric"
                            type="text"
                            value={fabricPreference}
                            onChange={(e) => setFabricPreference(e.target.value)}
                            placeholder="e.g. Georgette, Pure Cotton, Silk"
                            className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="stitch-cat-notes" className="block text-[11px] font-semibold mb-1">
                          Additional Stitching / Customisation Requests (Optional)
                        </label>
                        <textarea
                          id="stitch-cat-notes"
                          rows={2}
                          value={specialInstructions}
                          onChange={(e) => setSpecialInstructions(e.target.value)}
                          placeholder="e.g. Three-quarter sleeves, boat neckline, back zipper, preferred heel height..."
                          className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className={`${showMobileGuideInForm ? 'block' : 'hidden'} lg:block lg:col-span-6`}>
                    <FemaleBodyMeasurementGuide3D
                      activeKey={activeMeasureKey}
                      onSelectKey={setActiveMeasureKey}
                      unit={measurementUnit}
                      completedKeys={completedKeys}
                      compact
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: Customer Details */}
            {orderStep === 'details' && (
              <div className="space-y-4">
                <div>
                  <h4 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    Your Contact Details
                  </h4>
                  <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                    Our ZENZE Customer Care team will use these details to confirm your custom stitching order and measurements.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-semibold mb-1" htmlFor="stitch-cat-name">
                      Full Name <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      id="stitch-cat-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full px-3 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1" htmlFor="stitch-cat-age">
                      Age <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      id="stitch-cat-age"
                      type="number"
                      required
                      min={1}
                      max={120}
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      placeholder="e.g. 24"
                      className="w-full px-3 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1" htmlFor="stitch-cat-phone">
                      Phone Number <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      id="stitch-cat-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g. +91 9876543210"
                      className="w-full px-3 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1" htmlFor="stitch-cat-email">
                      Email Address <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      id="stitch-cat-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 4: Review & Final Order Confirmation */}
            {orderStep === 'review' && (
              <div className="space-y-4">
                <div>
                  <h4 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    Review Your Custom Stitching Order
                  </h4>
                  <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                    Please verify your selected dress, contact details, and all 7 body measurements before submitting.
                  </p>
                </div>

                {/* Measurements Summary */}
                <div className="p-4 rounded-xl border border-[#C8A46B]/50 bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
                      <Ruler className="w-4 h-4 text-[#C8A46B]" />
                      <span>
                        Custom Body Measurements ({measurementUnit === 'in' ? 'Inches' : 'Centimetres'})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOrderStep('measurements')}
                      className="text-[11px] font-semibold text-[#8C1D2F] dark:text-[#E06D7E] underline cursor-pointer"
                    >
                      Edit Measurements
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {ALL_MEASUREMENT_POINTS.filter(
                      (field) => field.required || Boolean(measurements[field.key]?.trim())
                    ).map((field) => (
                      <div
                        key={field.key}
                        className="p-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]"
                      >
                        <div className="text-[10px] text-[#6B6862] dark:text-[#A39F97]">
                          {field.label}
                          {!field.required ? ' (Opt.)' : ''}
                        </div>
                        <div className="font-mono-tabular font-bold text-sm text-[#141413] dark:text-[#F5F3EE]">
                          {measurements[field.key]} {measurementUnit}
                        </div>
                      </div>
                    ))}
                  </div>
                  {(colorPreference ||
                    customColorRequested ||
                    colorReferenceImages.length > 0 ||
                    fabricPreference ||
                    specialInstructions) && (
                    <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-1.5 text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                      {customColorRequested ? (
                        <div className="space-y-1">
                          <div>
                            <strong className="text-[#141413] dark:text-[#F5F3EE]">Colour:</strong>{' '}
                            <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D] font-semibold">
                              Custom Colour Requested
                            </span>
                          </div>
                          {customColorDescription && (
                            <div>
                              <strong>Colour Description:</strong> {customColorDescription}
                            </div>
                          )}
                        </div>
                      ) : colorPreference ? (
                        <div>
                          <strong className="text-[#141413] dark:text-[#F5F3EE]">
                            Selected Colour:
                          </strong>{' '}
                          {colorPreference}
                        </div>
                      ) : null}
                      {colorReferenceImages.length > 0 && (
                        <div className="pt-1 space-y-1">
                          <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                            Uploaded Colour Reference Photo(s):
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {colorReferenceImages.map((imgUrl, idx) => (
                              <button
                                key={`rev-cref-${idx}`}
                                type="button"
                                onClick={() =>
                                  setPreviewLightbox({
                                    url: imgUrl,
                                    label: `Colour Reference #${idx + 1}`,
                                  })
                                }
                                className="w-12 h-12 rounded-md overflow-hidden border border-[#C8A46B]/60 cursor-pointer"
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
                      {fabricPreference && (
                        <div>
                          <strong className="text-[#141413] dark:text-[#F5F3EE]">
                            Fabric Preference:
                          </strong>{' '}
                          {fabricPreference}
                        </div>
                      )}
                      {specialInstructions && (
                        <div>
                          <strong className="text-[#141413] dark:text-[#F5F3EE]">
                            Additional Stitching Requests:
                          </strong>{' '}
                          {specialInstructions}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Design-Specific Tailor Notes Snapshot (only if entered by admin) */}
                {(orderDesign.tailorNotes ||
                  orderDesign.designLimitations ||
                  orderDesign.doubleStitchingLocations ||
                  orderDesign.extraCareAreas) && (
                  <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2 text-[11px]">
                    <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#C8A46B]" />
                      <span>Design-Specific Tailor Notes</span>
                    </div>
                    {orderDesign.doubleStitchingLocations && (
                      <div className="text-[#57544F] dark:text-[#B5B0A8]">
                        <strong className="text-[#141413] dark:text-[#F5F3EE]">
                          Double Stitching:
                        </strong>{' '}
                        {orderDesign.doubleStitchingLocations}
                      </div>
                    )}
                    {orderDesign.extraCareAreas && (
                      <div className="text-[#57544F] dark:text-[#B5B0A8]">
                        <strong className="text-[#141413] dark:text-[#F5F3EE]">
                          Extra Care Areas:
                        </strong>{' '}
                        {orderDesign.extraCareAreas}
                      </div>
                    )}
                    {orderDesign.tailorNotes && (
                      <div className="text-[#57544F] dark:text-[#B5B0A8] whitespace-pre-line">
                        <strong className="text-[#141413] dark:text-[#F5F3EE]">
                          Tailor Notes:
                        </strong>{' '}
                        {orderDesign.tailorNotes}
                      </div>
                    )}
                    {orderDesign.designLimitations && (
                      <div className="text-[#57544F] dark:text-[#B5B0A8] whitespace-pre-line">
                        <strong className="text-[#141413] dark:text-[#F5F3EE]">
                          Design Limitations:
                        </strong>{' '}
                        {orderDesign.designLimitations}
                      </div>
                    )}
                  </div>
                )}

                {/* Customer Details Summary */}
                <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      Customer Details
                    </div>
                    <button
                      type="button"
                      onClick={() => setOrderStep('details')}
                      className="text-[11px] font-semibold text-[#8C1D2F] dark:text-[#E06D7E] underline cursor-pointer"
                    >
                      Edit Details
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                    <div>
                      <strong>Name:</strong> {fullName}
                    </div>
                    <div>
                      <strong>Age:</strong> {age}
                    </div>
                    <div>
                      <strong>Phone:</strong> <span className="font-mono-tabular">{phone}</span>
                    </div>
                    <div>
                      <strong>Email:</strong> {email}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                  No payment is collected now. Our ZENZE Customer Care team will review your custom measurements and contact you within 12 hours to confirm your stitching order.
                </div>
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => {
                  if (orderStep === 'guide') {
                    setOrderDesign(null);
                  } else {
                    setFormError(null);
                    setOrderStep(STEP_META[currentStepIndex - 1].id);
                  }
                }}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] font-semibold cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#0E0E10]"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{orderStep === 'guide' ? 'Cancel' : 'Back'}</span>
              </button>

              {orderStep !== 'review' ? (
                <button
                  type="button"
                  onClick={goToNextStep}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#141413] text-white dark:bg-[#C8A46B] dark:text-[#141413] font-semibold cursor-pointer"
                >
                  <span>
                    {orderStep === 'guide'
                      ? 'Continue to Measurements'
                      : orderStep === 'measurements'
                        ? 'Continue to Details'
                        : 'Review Order'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-6 py-2.5 rounded-lg bg-[#141413] text-white dark:bg-[#C8A46B] dark:text-[#141413] font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>{submitting ? 'Submitting...' : 'Confirm Stitching Order'}</span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmationOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 space-y-4 text-center shadow-xl">
            <div className="w-12 h-12 rounded-full bg-[#DCFCE7] dark:bg-[#14532D] text-[#15803D] dark:text-[#86EFAC] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <h3 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Custom Stitching Request Received!
            </h3>

            <p className="text-sm text-[#57544F] dark:text-[#D6D1C7] leading-relaxed">
              Your selected dress design and manual body measurements have been saved. Our ZENZE Customer Care team will contact you within 12 hours to confirm the details.
            </p>

            {lastSubmitted && (
              <div className="p-3.5 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-xs space-y-2 text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B6862]">Request ID:</span>
                  <span className="font-mono-tabular font-semibold">{lastSubmitted.bookingNumber}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B6862]">Dress:</span>
                  <span className="font-semibold truncate">{lastSubmitted.designTitle}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B6862]">Status:</span>
                  <span className="font-semibold">{lastSubmitted.status}</span>
                </div>
                {formatMeasurementSummary(lastSubmitted.measurements).length > 0 && (
                  <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap gap-1.5">
                    {formatMeasurementSummary(lastSubmitted.measurements).map((m) => (
                      <span
                        key={m.key}
                        className="px-2 py-0.5 rounded bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] font-mono-tabular text-[11px]"
                      >
                        {m.label}: <strong>{m.value} {m.unit}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setConfirmationOpen(false)}
              className="w-full min-h-[42px] px-5 py-2.5 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Optional ZENZE UNLOCK Challenge Modal */}
      {challengeDesign && challengeDesign.tasksEnabled && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl my-auto rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                  Stitching Dresses · ZENZE UNLOCK
                </div>
                <h3 className="font-display text-xl font-semibold break-words">
                  {challengeDesign.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setChallengeDesign(null)}
                aria-label="Close challenge modal"
                className="min-h-[34px] px-2 text-[#6B6862] hover:text-[#141413] dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <CustomerTaskUnlockPanel
              slug={challengeDesign.designCode}
              productId={challengeDesign.id}
              apiBasePath={`/api/tailor-designs/${challengeDesign.id}/tasks`}
              shareFallbackPath="/girls/category/stitching-dresses"
              completionMessage={
                challengeDesign.taskCompletionPrice != null
                  ? `Your special price (${formatINR(Number(challengeDesign.taskCompletionPrice))}) is now unlocked.`
                  : undefined
              }
              customerToken={customerToken}
              onUnlockStateChange={(unlocked, sessionKey, specialPrice) => {
                setUnlockMap((prev) => ({
                  ...prev,
                  [challengeDesign.id]: { unlocked, sessionKey, specialPrice },
                }));
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => {
                  const target = challengeDesign;
                  setChallengeDesign(null);
                  openOrderForm(target, 'normal');
                }}
                className="px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] text-xs font-medium cursor-pointer"
              >
                Order at Normal Price
              </button>
              {unlockMap[challengeDesign.id]?.unlocked && (
                <button
                  type="button"
                  onClick={() => {
                    const target = challengeDesign;
                    setChallengeDesign(null);
                    openOrderForm(target, 'task_completion');
                  }}
                  className="px-5 py-2.5 rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white text-xs font-semibold cursor-pointer"
                >
                  Order at Special Price ({formatINR(Number(challengeDesign.taskCompletionPrice || 0))})
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {/* "About This Dress" Modal — Shows ONLY admin-entered details for this specific design */}
      {detailDesign && (() => {
        const imgs =
          detailDesign.images && detailDesign.images.length > 0
            ? detailDesign.images
            : [fashionConfig.stitchImage];
        const activeImg = imgs[Math.min(detailImageIdx, imgs.length - 1)];
        const normalPrice = getDesignPrice(detailDesign, 'normal');
        const specialPrice =
          detailDesign.tasksEnabled &&
          detailDesign.taskCompletionPrice != null &&
          Number(detailDesign.taskCompletionPrice) > 0 &&
          Number(detailDesign.taskCompletionPrice) < normalPrice
            ? Number(detailDesign.taskCompletionPrice)
            : null;
        const hasUnlockOffer = Boolean(detailDesign.tasksEnabled && specialPrice !== null);
        const isUnlocked = Boolean(hasUnlockOffer && unlockMap[detailDesign.id]?.unlocked);
        const existingReq = activeRequestByDesignId.get(detailDesign.id);

        const dressInfoRows = (
          [
            ['Fabric Name & Material', detailDesign.fabricType],
            ['Fabric Quality & Description', detailDesign.fabricQualityDescription || detailDesign.fabricInfo],
            ['Dupatta Availability', detailDesign.dupattaAvailability],
            ['Lining Availability', detailDesign.liningAvailability],
            ['Sleeves Details', detailDesign.sleevesDetails],
            ['Neck Design Details', detailDesign.neckDesignDetails],
            ['Other Dress Information', detailDesign.dressSpecificInfo || detailDesign.otherDetails],
          ] as Array<[string, string | undefined]>
        ).filter(([, val]) => Boolean(val && val.trim()));

        const stitchingRows = (
          [
            ['Stitching Type & Finishing', detailDesign.stitchingType],
            ['Double Stitching Locations', detailDesign.doubleStitchingLocations],
            ['Special Stitching Instructions', detailDesign.specialStitchingInstructions || detailDesign.stitchingDetails],
            ['Extra Care Areas', detailDesign.extraCareAreas],
          ] as Array<[string, string | undefined]>
        ).filter(([, val]) => Boolean(val && val.trim()));

        const hasColors =
          (Array.isArray(detailDesign.availableColors) && detailDesign.availableColors.length > 0) ||
          Boolean(detailDesign.customColorsAccepted);
        const hasTailorNotes = Boolean(
          detailDesign.tailorNotes?.trim() || detailDesign.designLimitations?.trim()
        );
        const hasAnyDetails =
          Boolean(detailDesign.description?.trim()) ||
          hasColors ||
          dressInfoRows.length > 0 ||
          stitchingRows.length > 0 ||
          hasTailorNotes;

        return (
          <div
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
            onClick={() => setDetailDesign(null)}
          >
            <div
              className="w-full max-w-4xl my-auto rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-5 text-xs max-h-[94dvh] overflow-y-auto shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C8A46B]">
                    About This Dress
                  </div>
                  <h3 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE] break-words">
                    {detailDesign.title}
                  </h3>
                  <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                    <span>{detailDesign.categoryName || detailDesign.dressType}</span>
                    <span className="font-mono-tabular">{detailDesign.designCode}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailDesign(null)}
                  aria-label="Close About This Dress"
                  className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#6B6862] hover:bg-[#FAF9F7] dark:hover:bg-[#0E0E10] hover:text-[#141413] dark:hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Gallery Column */}
                <div className="lg:col-span-5 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setPreviewLightbox({ url: activeImg, label: detailDesign.title })}
                    className="block w-full aspect-[4/5] rounded-xl overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                  >
                    <SmartImage
                      src={activeImg}
                      alt={detailDesign.title}
                      className="w-full h-full object-cover object-top"
                    />
                  </button>
                  {imgs.length > 1 && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {imgs.map((url, idx) => (
                        <button
                          key={`dtl-img-${idx}`}
                          type="button"
                          onClick={() => setDetailImageIdx(idx)}
                          className={`w-14 h-16 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                            idx === detailImageIdx
                              ? 'border-[#141413] dark:border-[#C8A46B]'
                              : 'border-transparent opacity-70 hover:opacity-100'
                          }`}
                        >
                          <SmartImage
                            src={url}
                            alt={`${detailDesign.title} ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8] leading-snug">
                    {CUSTOM_STITCHING_DELIVERY_POLICY_NOTE}
                  </p>
                  <div className="p-3 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      Custom Stitching Price
                    </span>
                    <span className="font-mono-tabular text-lg font-bold text-[#141413] dark:text-[#F5F3EE]">
                      {formatINR(normalPrice)}
                    </span>
                  </div>
                  <ProductReturnPolicyCard compact />
                </div>

                {/* Details & Colour Customisation Column */}
                <div className="lg:col-span-7 space-y-4">
                  {!hasAnyDetails && (
                    <div className="p-4 rounded-xl border border-dashed border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      Additional dress details have not been added for this design yet.
                    </div>
                  )}

                  {detailDesign.description?.trim() && (
                    <p className="text-xs text-[#57544F] dark:text-[#D6D1C7] leading-relaxed">
                      {detailDesign.description}
                    </p>
                  )}

                  {/* Colour Selection & Conditional Custom Colour Requests */}
                  {hasColors && (
                    <div className="p-4 rounded-xl border border-[#C8A46B]/50 bg-[#FAF9F7] dark:bg-[#0E0E10]">
                      <StitchingColorSelector
                        design={detailDesign}
                        selectedColor={colorPreference}
                        onSelectColor={setColorPreference}
                        customColorRequested={customColorRequested}
                        onToggleCustomColor={setCustomColorRequested}
                        customColorDescription={customColorDescription}
                        onChangeCustomColorDescription={setCustomColorDescription}
                        colorReferenceImages={colorReferenceImages}
                        onChangeColorReferenceImages={setColorReferenceImages}
                        customerToken={customerToken}
                        onPreviewImage={(url, label) => setPreviewLightbox({ url, label })}
                        onError={(msg) => showToast(msg)}
                      />
                    </div>
                  )}

                  {/* Dress Information (only non-empty admin fields) */}
                  {dressInfoRows.length > 0 && (
                    <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5">
                      <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
                        <Shirt className="w-3.5 h-3.5 text-[#C8A46B]" />
                        <span>Dress Information</span>
                      </div>
                      <dl className="divide-y divide-[#E8E4DC] dark:divide-[#27272C] text-[11px]">
                        {dressInfoRows.map(([label, val]) => (
                          <div
                            key={label}
                            className="py-2 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4"
                          >
                            <dt className="text-[#6B6862] dark:text-[#A39F97] shrink-0 font-medium">
                              {label}
                            </dt>
                            <dd className="text-[#141413] dark:text-[#F5F3EE] sm:text-right whitespace-pre-line">
                              {val}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}

                  {/* Stitching Details (only non-empty admin fields) */}
                  {stitchingRows.length > 0 && (
                    <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5">
                      <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
                        <Scissors className="w-3.5 h-3.5 text-[#C8A46B]" />
                        <span>Stitching Details</span>
                      </div>
                      <dl className="divide-y divide-[#E8E4DC] dark:divide-[#27272C] text-[11px]">
                        {stitchingRows.map(([label, val]) => (
                          <div
                            key={label}
                            className="py-2 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4"
                          >
                            <dt className="text-[#6B6862] dark:text-[#A39F97] shrink-0 font-medium">
                              {label}
                            </dt>
                            <dd className="text-[#141413] dark:text-[#F5F3EE] sm:text-right whitespace-pre-line">
                              {val}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}

                  {/* Tailor Notes & Design Limitations (only non-empty admin fields) */}
                  {hasTailorNotes && (
                    <div className="p-4 rounded-xl border border-[#C8A46B]/55 bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2 text-[11px]">
                      <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-[#C8A46B]" />
                        <span>Tailor Notes</span>
                      </div>
                      {detailDesign.tailorNotes?.trim() && (
                        <p className="text-[#57544F] dark:text-[#D6D1C7] whitespace-pre-line leading-relaxed">
                          {detailDesign.tailorNotes}
                        </p>
                      )}
                      {detailDesign.designLimitations?.trim() && (
                        <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#D6D1C7] whitespace-pre-line leading-relaxed">
                          <strong className="text-[#141413] dark:text-[#F5F3EE]">
                            Design Limitations / Special Notes:
                          </strong>{' '}
                          {detailDesign.designLimitations}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Additional Stitching Requests */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="about-dress-requests"
                      className="block font-semibold text-[#141413] dark:text-[#F5F3EE]"
                    >
                      Additional Stitching Requests (Optional)
                    </label>
                    <textarea
                      id="about-dress-requests"
                      rows={2}
                      value={specialInstructions}
                      onChange={(e) => setSpecialInstructions(e.target.value)}
                      placeholder="Add any custom neckline, sleeve, length, or finishing request to carry into your order..."
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Footer Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#E8E4DC] dark:border-[#27272C]">
                <button
                  type="button"
                  onClick={() => setDetailDesign(null)}
                  className="min-h-[42px] px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] font-semibold cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#0E0E10]"
                >
                  Close
                </button>

                {existingReq ? (
                  <div className="py-2.5 px-4 rounded-lg border border-[#16A34A]/40 bg-[#DCFCE7]/50 dark:bg-[#14532D]/30 text-xs font-semibold text-[#141413] dark:text-[#BBF7D0]">
                    Requested ({existingReq.bookingNumber}) · {existingReq.status}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {hasUnlockOffer && specialPrice !== null && isUnlocked && (
                      <button
                        type="button"
                        onClick={() =>
                          openOrderForm(detailDesign, 'task_completion', {
                            preserveSelections: true,
                          })
                        }
                        className="min-h-[42px] px-5 py-2.5 rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white font-semibold cursor-pointer"
                      >
                        Order at Unlock Price ({formatINR(specialPrice)})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        openOrderForm(detailDesign, 'normal', {
                          preserveSelections: true,
                        })
                      }
                      className="min-h-[42px] px-6 py-2.5 rounded-lg bg-[#141413] text-white dark:bg-[#C8A46B] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#b89259] font-semibold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <span>Order</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Safe In-Page Image Preview Lightbox (No window.open) */}
      {previewLightbox && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setPreviewLightbox(null)}
        >
          <div
            className="relative max-w-2xl w-full rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                {previewLightbox.label}
              </span>
              <button
                type="button"
                onClick={() => setPreviewLightbox(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-lg hover:bg-[#FAF9F7] dark:hover:bg-[#0E0E10] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[78dvh] rounded-xl overflow-hidden bg-[#EFECE6] dark:bg-[#0E0E10] flex items-center justify-center">
              <SmartImage
                src={previewLightbox.url}
                alt={previewLightbox.label}
                className="max-h-[78dvh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
