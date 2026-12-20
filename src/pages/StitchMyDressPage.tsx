import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Layers,
  MapPin,
  Palette,
  Plus,
  Ruler,
  Scissors,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { CustomerTaskUnlockPanel } from '../components/CustomerTaskUnlockPanel';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatDate, formatINR } from '../lib/format';
import type {
  CustomDesignRequestRecord,
  TailorDesignBookingRecord,
  TailorDesignRecord,
} from '../shared/types';

type StitchTab = 'tailor_designs' | 'ready_design';

const EMPTY_MEASUREMENTS = {
  chest: '',
  waist: '',
  hips: '',
  shoulder: '',
  sleeveLength: '',
  dressLength: '',
  armhole: '',
};

export function StitchMyDressPage() {
  const {
    products,
    sizes,
    fashionConfig,
    tailorDesigns,
    customerUser,
    customerToken,
    setAuthModalOpen,
    addToCart,
    navigate,
    showToast,
  } = useStore();

  const [tab, setTab] = useState<StitchTab>('tailor_designs');

  // ---------- SERVICE 1: Stitch a Ready-Made Design ----------
  const stitchableProducts = useMemo(() => {
    const customFirst = [...products].sort((a, b) =>
      a.productType === b.productType ? 0 : a.productType === 'custom_stitching' ? -1 : 1
    );
    return customFirst;
  }, [products]);

  const [selectedProdId, setSelectedProdId] = useState<number>(() => stitchableProducts[0]?.id || 0);
  useEffect(() => {
    if (!selectedProdId && stitchableProducts[0]) {
      setSelectedProdId(stitchableProducts[0].id);
    }
  }, [selectedProdId, stitchableProducts]);

  const activeProd = useMemo(
    () => stitchableProducts.find((p) => p.id === selectedProdId) || stitchableProducts[0] || null,
    [stitchableProducts, selectedProdId]
  );

  const [s1VariantIdx, setS1VariantIdx] = useState(0);
  const [s1MeasurementMode, setS1MeasurementMode] = useState<'standard' | 'custom'>('custom');
  const [s1StandardSize, setS1StandardSize] = useState('M');
  const [s1Measurements, setS1Measurements] = useState(EMPTY_MEASUREMENTS);
  const [s1NeckPref, setS1NeckPref] = useState('Original Design');
  const [s1SleevePref, setS1SleevePref] = useState('Original Sleeve Spec');
  const [s1FitPref, setS1FitPref] = useState('Tailored Fit');
  const [s1Notes, setS1Notes] = useState('');

  useEffect(() => {
    setS1VariantIdx(0);
    if (activeProd) {
      setS1NeckPref(activeProd.neckDesign || 'Original Design');
      setS1SleevePref(activeProd.sleeveLength || 'Original Sleeve Spec');
      setS1FitPref(activeProd.fitType || 'Tailored Fit');
    }
  }, [activeProd?.id]);

  const s1Variant = activeProd?.variants[s1VariantIdx] || activeProd?.variants[0] || null;
  const s1Days = Math.max(
    2,
    activeProd?.estimatedStitchingDays || fashionConfig.customStitchingEstimatedDays || 10
  );

  const handleAddService1ToCart = () => {
    if (!activeProd || !s1Variant) return;
    const measSummary =
      s1MeasurementMode === 'custom'
        ? Object.entries(s1Measurements)
            .filter(([, v]) => v.trim())
            .map(([k, v]) => `${k}: ${v}"`)
            .join(', ')
        : `Standard ${s1StandardSize}`;

    if (s1MeasurementMode === 'custom' && !measSummary) {
      showToast('Enter at least your Chest, Waist, or Dress Length measurements.');
      return;
    }

    const compiledNotes = [
      `Stitch Service 1 (${s1MeasurementMode === 'custom' ? 'Custom Measurements' : `Size ${s1StandardSize}`})`,
      measSummary,
      `Neckline: ${s1NeckPref}`,
      `Sleeve: ${s1SleevePref}`,
      `Fit: ${s1FitPref}`,
      s1Notes.trim() ? `Notes: ${s1Notes.trim()}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    addToCart({
      product: activeProd,
      variantId: s1Variant.id,
      colorName: s1Variant.colorName,
      colorImage: s1Variant.images[0] || activeProd.primaryImages[0] || '',
      sizeCode: s1MeasurementMode === 'custom' ? 'Custom' : s1StandardSize,
      quantity: 1,
      fabricSelected: activeProd.fabricName,
      urgentStitching: false,
      premiumPackaging: false,
      customizationNotes: compiledNotes,
    });
    showToast('Custom stitched order item added to Cart.');
  };

  // ---------- CREATE YOUR OWN DESIGN (+): Custom Dress Request Modal State ----------
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customSuccessRequest, setCustomSuccessRequest] = useState<CustomDesignRequestRecord | null>(null);
  const [customFormError, setCustomFormError] = useState<string | null>(null);
  const [cdImages, setCdImages] = useState<string[]>([]);
  const [cdUploading, setCdUploading] = useState(false);
  const [cdClothDetails, setCdClothDetails] = useState('');
  const [cdAnyChanges, setCdAnyChanges] = useState('');
  const [cdColorHex, setCdColorHex] = useState('#8C1D2F');
  const [cdColorName, setCdColorName] = useState('');
  const [cdMeasurementUnit, setCdMeasurementUnit] = useState<'in' | 'cm'>('in');
  const [showMeasurementGuide, setShowMeasurementGuide] = useState(false);
  const [cdMeasurements, setCdMeasurements] = useState(EMPTY_MEASUREMENTS);
  const [cdFullName, setCdFullName] = useState('');
  const [cdPhone, setCdPhone] = useState('');
  const [cdEmail, setCdEmail] = useState('');
  const [cdSubmitting, setCdSubmitting] = useState(false);
  const [myCustomRequests, setMyCustomRequests] = useState<CustomDesignRequestRecord[]>([]);

  const loadCustomerDesignsAndBookings = useCallback(async () => {
    if (!customerToken) {
      setMyCustomRequests([]);
      setMyTailorBookings([]);
      return;
    }
    try {
      const [cdRes, tbRes] = await Promise.all([
        apiRequest<{ requests: CustomDesignRequestRecord[] }>('/api/customer/custom-designs', {
          token: customerToken,
        }),
        apiRequest<{ requests: TailorDesignBookingRecord[] }>('/api/customer/stitch-requests', {
          token: customerToken,
        }),
      ]);
      setMyCustomRequests(cdRes.requests || []);
      setMyTailorBookings(tbRes.requests || []);
    } catch {
      // handled silently
    }
  }, [customerToken]);

  // ---------- SERVICE 3: Tailor Marketplace (Approved & Active Only) ----------
  const [marketplaceDesigns, setMarketplaceDesigns] = useState<TailorDesignRecord[]>(tailorDesigns);
  const [loadingDesigns, setLoadingDesigns] = useState(false);
  const [s3Search, setS3Search] = useState('');
  const [s3CategoryFilter, setS3CategoryFilter] = useState('all');
  const [s3DeptFilter, setS3DeptFilter] = useState<'all' | 'Womens' | 'Mens'>('all');
  const [s3SortBy, setS3SortBy] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [activeCardImageIdx, setActiveCardImageIdx] = useState<Record<number, number>>({});

  const [bookingModalDesign, setBookingModalDesign] = useState<TailorDesignRecord | null>(null);
  const [bookingPricingMode, setBookingPricingMode] = useState<'normal' | 'task_completion'>('normal');
  const [bookingTaskSessionKey, setBookingTaskSessionKey] = useState('');
  const [challengeModalDesign, setChallengeModalDesign] = useState<TailorDesignRecord | null>(null);
  const [designUnlockMap, setDesignUnlockMap] = useState<
    Record<number, { unlocked: boolean; sessionKey: string; specialPrice?: number | null }>
  >({});
  const [modalImageIdx, setModalImageIdx] = useState(0);
  const [bookingFullName, setBookingFullName] = useState('');
  const [bookingAge, setBookingAge] = useState('');
  const [bookingPhone, setBookingPhone] = useState('');
  const [bookingEmail, setBookingEmail] = useState('');
  const [bookingSelectedSize, setBookingSelectedSize] = useState('');
  const [bookingClientKey, setBookingClientKey] = useState('');
  const [bookingFormError, setBookingFormError] = useState<string | null>(null);
  const [showOptionalPrefs, setShowOptionalPrefs] = useState(false);
  const [bookingColor, setBookingColor] = useState('');
  const [bookingFabricPref, setBookingFabricPref] = useState('');
  const [bookingRequiredDate, setBookingRequiredDate] = useState('');
  const [bookingMeasurements, setBookingMeasurements] = useState(EMPTY_MEASUREMENTS);
  const [bookingAddress, setBookingAddress] = useState({
    line1: '',
    city: '',
    state: '',
    pincode: '',
  });
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [confirmationModalOpen, setConfirmationModalOpen] = useState(false);
  const [lastSubmittedRequest, setLastSubmittedRequest] = useState<TailorDesignBookingRecord | null>(null);
  const [requestBannerMessage, setRequestBannerMessage] = useState<string | null>(null);
  const [myTailorBookings, setMyTailorBookings] = useState<TailorDesignBookingRecord[]>([]);

  const loadMarketplaceDesigns = useCallback(async () => {
    setLoadingDesigns(true);
    try {
      const res = await apiRequest<{ designs: TailorDesignRecord[] }>('/api/tailor-designs');
      if (Array.isArray(res.designs)) {
        setMarketplaceDesigns(res.designs);
      }
    } catch {
      // Fallback to context storefront tailorDesigns if needed
    } finally {
      setLoadingDesigns(false);
    }
  }, []);

  useEffect(() => {
    loadMarketplaceDesigns();
  }, [loadMarketplaceDesigns]);

  useEffect(() => {
    if (tailorDesigns.length > 0 && marketplaceDesigns.length === 0) {
      setMarketplaceDesigns(tailorDesigns);
    }
  }, [tailorDesigns, marketplaceDesigns.length]);

  useEffect(() => {
    loadCustomerDesignsAndBookings();
  }, [loadCustomerDesignsAndBookings]);

  const openCustomDesignModal = () => {
    setCustomFormError(null);
    setCustomSuccessRequest(null);
    setCdFullName((prev) => prev || customerUser?.name || '');
    setCdPhone((prev) => prev || customerUser?.phone || '');
    setCdEmail((prev) => prev || customerUser?.email || '');
    setCustomModalOpen(true);
  };

  const handleUploadCustomImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const allowedTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
    const maxAllowed = Math.max(0, 8 - cdImages.length);
    if (maxAllowed === 0) {
      setCustomFormError('You can upload up to 8 dress reference photos.');
      e.target.value = '';
      return;
    }

    setCustomFormError(null);
    setCdUploading(true);
    try {
      let uploadedCount = 0;
      for (let i = 0; i < Math.min(files.length, maxAllowed); i++) {
        const file = files[i];
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        const mimeValid = allowedTypes.has(file.type.toLowerCase()) || ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
        if (!mimeValid) {
          throw new Error(`"${file.name}" is not supported. Please upload JPG, JPEG, PNG, or WEBP photos.`);
        }
        if (file.size > 5 * 1024 * 1024) {
          throw new Error(`"${file.name}" exceeds the 5MB per-photo limit.`);
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read selected photo.'));
          reader.readAsDataURL(file);
        });
        const uploaded = await apiRequest<{ url: string }>('/api/customer/custom-designs/upload-image', {
          method: 'POST',
          token: customerToken,
          body: { dataUrl, fileName: file.name },
        });
        setCdImages((prev) => [...prev, uploaded.url].slice(0, 8));
        uploadedCount += 1;
      }
      if (uploadedCount > 0) {
        showToast(
          uploadedCount === 1
            ? 'Reference photo uploaded.'
            : `${uploadedCount} reference photos uploaded.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to upload photo.';
      setCustomFormError(msg);
      showToast(msg);
    } finally {
      setCdUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmitCustomDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cdSubmitting) return;

    const cleanName = cdFullName.trim();
    const cleanPhone = cdPhone.trim();
    const phoneDigits = cleanPhone.replace(/\D/g, '');
    const cleanEmail = cdEmail.trim();

    if (cdImages.length === 0) {
      setCustomFormError('Please upload at least one dress reference photo.');
      return;
    }
    if (cleanName.length < 2) {
      setCustomFormError('Please enter your Full Name (at least 2 characters).');
      return;
    }
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      setCustomFormError('Please enter a valid Phone Number (10 to 15 digits).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setCustomFormError('Please enter a valid Email Address.');
      return;
    }

    setCustomFormError(null);
    setCdSubmitting(true);
    try {
      const res = await apiRequest<{ request: CustomDesignRequestRecord }>('/api/customer/custom-designs', {
        method: 'POST',
        token: customerToken,
        body: {
          fullName: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          referenceImages: cdImages,
          clothDetails: cdClothDetails.trim(),
          anyChanges: cdAnyChanges.trim(),
          colorName: cdColorName.trim(),
          colorHex: cdColorHex,
          measurements: cdMeasurements,
          measurementUnit: cdMeasurementUnit,
        },
      });
      setMyCustomRequests((prev) => [res.request, ...prev]);
      setCustomModalOpen(false);
      setCustomSuccessRequest(res.request);
      setCdImages([]);
      setCdClothDetails('');
      setCdAnyChanges('');
      setCdColorName('');
      setCdColorHex('#8C1D2F');
      setCdMeasurementUnit('in');
      setCdMeasurements(EMPTY_MEASUREMENTS);
      setShowMeasurementGuide(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit your design request.';
      setCustomFormError(msg);
      showToast(msg);
    } finally {
      setCdSubmitting(false);
    }
  };

  const approvedActiveDesigns = useMemo(
    () =>
      marketplaceDesigns.filter(
        (d) => d.approvalStatus === 'approved' && d.isActive !== false
      ),
    [marketplaceDesigns]
  );

  const designCategoryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const d of approvedActiveDesigns) {
      const cat = (d.categoryName || d.dressType || '').trim();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [approvedActiveDesigns]);

  const visibleTailorDesigns = useMemo(() => {
    const q = s3Search.trim().toLowerCase();
    const filtered = approvedActiveDesigns.filter((d) => {
      if (s3DeptFilter !== 'all' && d.department !== s3DeptFilter) return false;
      if (s3CategoryFilter !== 'all') {
        const cat = (d.categoryName || d.dressType || '').toLowerCase();
        if (cat !== s3CategoryFilter.toLowerCase()) return false;
      }
      if (q) {
        const hay = [
          d.title,
          d.description,
          d.dressType,
          d.categoryName,
          d.fabricType,
          d.fabricInfo,
          d.stitchingDetails,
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

    const getDesignTotal = (d: TailorDesignRecord) =>
      Number(d.totalPrice || 0) > 0
        ? Number(d.totalPrice)
        : Number(d.fabricPrice ?? d.startingPrice ?? 0) + Number(d.stitchingCharges || 0);

    return [...filtered].sort((a, b) => {
      if (s3SortBy === 'price_asc') return getDesignTotal(a) - getDesignTotal(b);
      if (s3SortBy === 'price_desc') return getDesignTotal(b) - getDesignTotal(a);
      return b.id - a.id;
    });
  }, [approvedActiveDesigns, s3DeptFilter, s3CategoryFilter, s3Search, s3SortBy]);

  const activeOpenRequestByDesignId = useMemo(() => {
    const map = new Map<number, TailorDesignBookingRecord>();
    const openStatuses = new Set([
      'New Request',
      'Contact Pending',
      'Contacted',
      'Discussion in Progress',
      'Confirmed',
      'Order Confirmed',
    ]);
    for (const bk of myTailorBookings) {
      if (openStatuses.has(bk.status) && !bk.convertedOrderId && !map.has(bk.tailorDesignId)) {
        map.set(bk.tailorDesignId, bk);
      }
    }
    return map;
  }, [myTailorBookings]);

  const openRequestDesignModal = (
    design: TailorDesignRecord,
    mode: 'normal' | 'task_completion' = 'normal'
  ) => {
    const existingOpen = activeOpenRequestByDesignId.get(design.id);
    if (existingOpen) {
      showToast(
        `Request ${existingOpen.bookingNumber} is already submitted (${existingOpen.status}). Our ZENZE Customer Care team will contact you within 12 hours.`
      );
      return;
    }
    const unlockInfo = designUnlockMap[design.id];
    const useSpecial =
      mode === 'task_completion' &&
      Boolean(design.tasksEnabled && design.taskCompletionPrice != null && unlockInfo?.unlocked && unlockInfo.sessionKey);
    const reqKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setBookingPricingMode(useSpecial ? 'task_completion' : 'normal');
    setBookingTaskSessionKey(useSpecial ? unlockInfo!.sessionKey : '');
    setModalImageIdx(0);
    setBookingFullName(customerUser?.name || '');
    setBookingAge('');
    setBookingPhone(customerUser?.phone || '');
    setBookingEmail(customerUser?.email || '');
    setBookingSelectedSize('');
    setBookingClientKey(reqKey);
    setBookingFormError(null);
    setShowOptionalPrefs(false);
    setBookingColor('');
    setBookingFabricPref(design.fabricType || '');
    setBookingRequiredDate('');
    setBookingMeasurements(EMPTY_MEASUREMENTS);
    setBookingAddress({ line1: '', city: '', state: '', pincode: '' });
    setBookingNotes('');
    setBookingModalDesign(design);
  };

  const handleSubmitTailorBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingModalDesign || bookingSubmitting) return;

    const cleanName = bookingFullName.trim();
    const ageNum = Number(bookingAge);
    const cleanPhone = bookingPhone.trim();
    const phoneDigits = cleanPhone.replace(/\D/g, '');
    const cleanEmail = bookingEmail.trim();

    if (cleanName.length < 2) {
      setBookingFormError('Please enter your Full Name (at least 2 characters).');
      return;
    }
    if (!Number.isInteger(ageNum) || ageNum < 1 || ageNum > 120) {
      setBookingFormError('Please enter a valid Age between 1 and 120.');
      return;
    }
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      setBookingFormError('Please enter a valid Phone Number (10 to 15 digits).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setBookingFormError('Please enter a valid Email Address.');
      return;
    }

    setBookingFormError(null);
    setBookingSubmitting(true);
    try {
      const res = await apiRequest<{
        request?: TailorDesignBookingRecord;
        booking?: TailorDesignBookingRecord;
        message?: string;
      }>('/api/customer/stitch-requests', {
        method: 'POST',
        token: customerToken,
        body: {
          tailorDesignId: bookingModalDesign.id,
          fullName: cleanName,
          age: ageNum,
          phone: cleanPhone,
          email: cleanEmail,
          selectedSize: bookingSelectedSize,
          clientRequestKey: bookingClientKey,
          pricingMode: bookingPricingMode,
          taskSessionKey: bookingPricingMode === 'task_completion' ? bookingTaskSessionKey : undefined,
          colorPreference: bookingColor,
          fabricPreference: bookingFabricPref,
          requiredDate: bookingRequiredDate,
          measurements: bookingMeasurements,
          deliveryAddress: {
            fullName: cleanName,
            phone: cleanPhone,
            ...bookingAddress,
          },
          specialInstructions: bookingNotes,
        },
      });
      const createdReq = res.request || res.booking || null;
      if (createdReq) {
        setMyTailorBookings((prev) =>
          prev.some((item) => item.id === createdReq.id)
            ? prev
            : [createdReq, ...prev]
        );
      }
      setLastSubmittedRequest(createdReq);
      setBookingModalDesign(null);
      setBookingPricingMode('normal');
      setBookingTaskSessionKey('');
      setBookingColor('');
      setBookingFabricPref('');
      setBookingRequiredDate('');
      setBookingMeasurements(EMPTY_MEASUREMENTS);
      setBookingAddress({ line1: '', city: '', state: '', pincode: '' });
      setBookingNotes('');
      setRequestBannerMessage('Your Request Has Been Submitted!');
      setConfirmationModalOpen(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit order request.';
      setBookingFormError(msg);
      showToast(msg);
    } finally {
      setBookingSubmitting(false);
    }
  };

  return (
    <div className="bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] pb-16">
      {/* Bespoke Couture Banner Header */}
      <section className="relative min-h-[260px] sm:min-h-[340px] flex items-end bg-[#141413] text-white overflow-hidden border-b border-[#27272C]">
        <SmartImage
          src={fashionConfig.stitchCoutureBannerImage}
          alt="ZENZE Bespoke Stitching Studio"
          className="absolute inset-0 w-full h-full object-cover opacity-65"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E10] via-[#0E0E10]/65 to-transparent" />
        <div className="relative z-10 max-w-7xl 2xl:max-w-[1440px] mx-auto w-full px-4 sm:px-6 py-7 sm:py-10 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl min-w-0">
            <h1 className="font-display text-[clamp(1.75rem,4vw,3rem)] leading-[1.1] font-semibold text-white">
              {fashionConfig.stitchTitle}
            </h1>
            <p className="text-sm sm:text-base text-[#D6D1C7]">
              {fashionConfig.stitchSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/womens/instant')}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-white/30 text-xs font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 w-full sm:w-fit text-center"
          >
            Or Shop Instant Ready-Made Dresses →
          </button>
        </div>
      </section>

      {/* Create Your Own Design — Unique Circular Plus (+) Trigger */}
      <div className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141417]">
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-6 flex flex-col items-center justify-center text-center">
          <button
            type="button"
            onClick={openCustomDesignModal}
            aria-label="Create Your Own Design"
            className="group inline-flex flex-col items-center gap-2.5 focus:outline-none cursor-pointer"
          >
            <span className="relative inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-full border border-[#8C1D2F]/35 dark:border-[#E06D7E]/40 bg-[#FAF9F7] dark:bg-[#18181D] shadow-sm transition-all duration-300 group-hover:scale-105 group-hover:border-[#8C1D2F] group-hover:shadow-[0_10px_28px_-6px_rgba(140,29,47,0.35)] group-active:scale-95">
              <span className="absolute inset-1 rounded-full bg-gradient-to-br from-[#8C1D2F] to-[#58101C] transition-transform duration-300 group-hover:scale-[1.03]" />
              <span className="absolute -inset-1.5 rounded-full border border-[#8C1D2F]/20 opacity-0 scale-90 transition-all duration-300 group-hover:opacity-100 group-hover:scale-100 pointer-events-none" />
              <Plus
                strokeWidth={1.75}
                className="relative z-10 w-6 h-6 sm:w-7 sm:h-7 text-white transition-transform duration-300 ease-out group-hover:rotate-90"
              />
            </span>
            <span className="text-xs sm:text-[13px] font-semibold tracking-[0.14em] uppercase text-[#141413] dark:text-[#F5F3EE] group-hover:text-[#8C1D2F] dark:group-hover:text-[#E06D7E] transition-colors">
              Create Your Own Design
            </span>
          </button>
        </div>
      </div>

      {/* ACTIVE SERVICE WORKSPACE */}
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        {/* ================= SERVICE 1 ================= */}
        {tab === 'ready_design' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Design Selector Column */}
            <div className="lg:col-span-5 space-y-4">
              <h2 className="font-display text-2xl font-semibold">1. Select Design</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 max-h-[540px] overflow-y-auto pr-1">
                {stitchableProducts.map((p) => {
                  const selected = activeProd?.id === p.id;
                  const thumb = p.variants[0]?.images[0] || p.primaryImages[0] || '';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedProdId(p.id)}
                      className={`p-3 rounded-xl border text-left flex items-center gap-3.5 transition-all cursor-pointer ${
                        selected
                          ? 'border-[#8C1D2F] bg-[#FFFFFF] dark:bg-[#19191F] ring-1 ring-[#8C1D2F]/30'
                          : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F]/40'
                      }`}
                    >
                      <div className="w-16 h-20 rounded-lg overflow-hidden bg-[#EFECE6] shrink-0">
                        <SmartImage src={thumb} alt={p.name} className="w-full h-full object-cover" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] font-medium">
                          {p.categoryName} · {p.fabricName || 'Artisanal Fabric'}
                        </div>
                        <div className="text-sm font-semibold truncate">{p.name}</div>
                        <div className="flex items-center justify-between text-xs text-[#6B6862] dark:text-[#A39F97]">
                          <span className="font-mono-tabular font-semibold text-[#141413] dark:text-[#F5F3EE]">
                            {formatINR(p.priceBreakdown.unitTotal)}
                          </span>
                          <span>~{p.estimatedStitchingDays || 7} days stitch</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bespoke Specification Form */}
            <div className="lg:col-span-7 min-w-0">
              {activeProd ? (
                <div className="p-4 sm:p-6 rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-6">
                  <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 pb-5 border-b border-[#E8E4DC] dark:border-[#27272C]">
                    <div className="w-full h-56 sm:w-28 sm:h-36 rounded-xl overflow-hidden bg-[#EFECE6] shrink-0">
                      <SmartImage
                        src={s1Variant?.images[0] || activeProd.primaryImages[0] || ''}
                        alt={activeProd.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="space-y-2 flex-1">
                      <div className="text-xs text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
                        Selected Silhouette · {activeProd.fabricQuality || activeProd.fabricName}
                      </div>
                      <h3 className="font-display text-2xl font-semibold">{activeProd.name}</h3>
                      <p className="text-xs text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
                        {activeProd.description}
                      </p>
                      <div className="flex flex-wrap gap-3 text-xs pt-1">
                        <span>
                          Material: <strong>{activeProd.dressMaterial || activeProd.fabricName}</strong>
                        </span>
                        <span>
                          Craft: <strong>{activeProd.embroideryDetails || 'Tailored Finish'}</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Colour Swatch Picker */}
                  {activeProd.variants.length > 0 && (
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[#57544F] dark:text-[#B5B0A8]">
                        Choose Fabric Colour ({s1Variant?.colorName})
                      </label>
                      <div className="flex flex-wrap gap-2.5">
                        {activeProd.variants.map((v, idx) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setS1VariantIdx(idx)}
                            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                              idx === s1VariantIdx
                                ? 'border-[#8C1D2F] bg-[#8C1D2F]/8 text-[#141413] dark:text-[#F5F3EE]'
                                : 'border-[#E8E4DC] dark:border-[#27272C]'
                            }`}
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-black/20"
                              style={{ backgroundColor: v.colorHex }}
                            />
                            <span>{v.colorName}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Standard Size OR Custom Measurements */}
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className="text-xs font-semibold uppercase tracking-wider text-[#57544F] dark:text-[#B5B0A8] flex items-center gap-1.5">
                        <Ruler className="w-3.5 h-3.5 text-[#8C1D2F]" />
                        <span>Measurement Mode</span>
                      </label>
                      <div className="grid grid-cols-2 sm:inline-flex rounded-lg p-1 bg-[#F2EFE9] dark:bg-[#1E1E24] text-xs w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => setS1MeasurementMode('custom')}
                          className={`min-h-[34px] px-3 py-1 rounded-md font-medium cursor-pointer ${
                            s1MeasurementMode === 'custom'
                              ? 'bg-[#FFFFFF] dark:bg-[#141413] shadow-xs'
                              : 'text-[#6B6862]'
                          }`}
                        >
                          Custom Measurements
                        </button>
                        <button
                          type="button"
                          onClick={() => setS1MeasurementMode('standard')}
                          className={`min-h-[34px] px-3 py-1 rounded-md font-medium cursor-pointer ${
                            s1MeasurementMode === 'standard'
                              ? 'bg-[#FFFFFF] dark:bg-[#141413] shadow-xs'
                              : 'text-[#6B6862]'
                          }`}
                        >
                          Standard Size
                        </button>
                      </div>
                    </div>

                    {s1MeasurementMode === 'standard' ? (
                      <div className="flex flex-wrap gap-2">
                        {(sizes.length > 0 ? sizes.map((s) => s.code) : ['XS', 'S', 'M', 'L', 'XL', 'XXL']).map(
                          (code) => (
                            <button
                              key={code}
                              type="button"
                              onClick={() => setS1StandardSize(code)}
                              className={`min-h-[38px] px-4 py-2 rounded-lg border text-xs font-mono-tabular font-semibold cursor-pointer ${
                                s1StandardSize === code
                                  ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] border-[#141413]'
                                  : 'border-[#E8E4DC] dark:border-[#27272C]'
                              }`}
                            >
                              {code}
                            </button>
                          )
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        {(
                          [
                            ['chest', 'Chest / Bust (in)'],
                            ['waist', 'Waist (in)'],
                            ['hips', 'Hips (in)'],
                            ['shoulder', 'Shoulder (in)'],
                            ['sleeveLength', 'Sleeve Length (in)'],
                            ['dressLength', 'Dress Length (in)'],
                            ['armhole', 'Armhole (in)'],
                          ] as const
                        ).map(([key, label]) => (
                          <div key={key}>
                            <label className="block text-[11px] text-[#6B6862] dark:text-[#A39F97] mb-1">
                              {label}
                            </label>
                            <input
                              type="text"
                              value={s1Measurements[key]}
                              onChange={(e) =>
                                setS1Measurements((prev) => ({ ...prev, [key]: e.target.value }))
                              }
                              placeholder="e.g. 36"
                              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Stitching Preferences */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-medium mb-1">Neckline Style</label>
                      <select
                        value={s1NeckPref}
                        onChange={(e) => setS1NeckPref(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      >
                        <option value={activeProd.neckDesign || 'Original Design'}>
                          {activeProd.neckDesign || 'Original Design'}
                        </option>
                        <option value="Sweetheart Neck">Sweetheart Neck</option>
                        <option value="Round Boat Neck">Round Boat Neck</option>
                        <option value="V-Neck Tailored">V-Neck Tailored</option>
                        <option value="Deep Back Keyhole">Deep Back Keyhole</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Sleeve Preference</label>
                      <select
                        value={s1SleevePref}
                        onChange={(e) => setS1SleevePref(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      >
                        <option value={activeProd.sleeveLength || 'Original Sleeve Spec'}>
                          {activeProd.sleeveLength || 'Original Sleeve Spec'}
                        </option>
                        <option value="Sleeveless">Sleeveless</option>
                        <option value="Cap Sleeves">Cap Sleeves</option>
                        <option value="Three-Quarter Sleeves">Three-Quarter Sleeves</option>
                        <option value="Full Churidar / Fitted">Full Fitted Sleeves</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Silhouette Fit</label>
                      <select
                        value={s1FitPref}
                        onChange={(e) => setS1FitPref(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      >
                        <option value="Tailored Fit">Tailored Fit</option>
                        <option value="Flared / Relaxed">Flared / Relaxed</option>
                        <option value="Structured Couture">Structured Couture</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1">Additional Tailoring Notes</label>
                    <textarea
                      rows={2}
                      value={s1Notes}
                      onChange={(e) => setS1Notes(e.target.value)}
                      placeholder="Side zip placement, inner lining preference, margin allowance, etc."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>

                  {/* Summary + Add to Cart */}
                  <div className="p-4 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-4 text-xs text-[#6B6862] dark:text-[#A39F97]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-[#8C1D2F]" />
                          Est. Delivery: <strong>~{s1Days} days</strong>
                        </span>
                      </div>
                      <div className="text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                        Normal Dress Price
                      </div>
                      <div className="font-mono-tabular text-xl font-bold text-[#141413] dark:text-[#F5F3EE]">
                        {formatINR(activeProd.priceBreakdown.unitTotal)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleAddService1ToCart}
                        className="flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white text-xs font-semibold cursor-pointer"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        <span>Add Custom Stitch to Cart</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/cart')}
                        className="min-h-[42px] px-4 py-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] text-xs font-semibold cursor-pointer"
                      >
                        Go to Cart
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-10 text-center rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
                  <p className="text-sm text-[#6B6862]">No designs currently available in catalog.</p>
                </div>
              )}
            </div>
          </div>
        )}



        {/* ================= TAILOR MARKETPLACE (APPROVED & ACTIVE ONLY) ================= */}
        {tab === 'tailor_designs' && (
          <div className="space-y-8">
            <div className="space-y-4 pb-5 border-b border-[#E8E4DC] dark:border-[#27272C]">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                    ZENZE Tailor Marketplace · Admin Verified
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold">
                    Stitch My Dress — Original Tailor Designs
                  </h2>
                  <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] max-w-2xl">
                    Explore original designs posted by registered ZENZE tailors and approved by our Admin team. Submit a design request and our ZENZE specialists will call you to confirm measurements, fabric preferences, and final pricing.
                  </p>
                </div>

                <div className="inline-flex flex-wrap rounded-lg p-1 bg-[#EFECE6] dark:bg-[#1B1B20] text-xs w-full sm:w-fit shrink-0">
                  {(['all', 'Womens', 'Mens'] as const).map((dept) => (
                    <button
                      key={dept}
                      type="button"
                      onClick={() => setS3DeptFilter(dept)}
                      className={`flex-1 sm:flex-initial min-h-[36px] px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                        s3DeptFilter === dept
                          ? 'bg-[#FFFFFF] dark:bg-[#141416] shadow-xs text-[#141413] dark:text-[#F5F3EE]'
                          : 'text-[#6B6862] dark:text-[#A39F97]'
                      }`}
                    >
                      {dept === 'all' ? 'All' : `${dept}'s`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search, Category Filter & Price Sorting */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
                <div className="md:col-span-5 relative">
                  <Search className="w-4 h-4 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={s3Search}
                    onChange={(e) => setS3Search(e.target.value)}
                    placeholder="Search dress designs, fabrics, categories, or tailors..."
                    className="w-full min-h-[42px] pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                  />
                </div>
                <div className="md:col-span-4">
                  <select
                    aria-label="Filter by dress category"
                    value={s3CategoryFilter}
                    onChange={(e) => setS3CategoryFilter(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                  >
                    <option value="all">All Dress Categories ({approvedActiveDesigns.length})</option>
                    {designCategoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3">
                  <select
                    aria-label="Sort designs by price"
                    value={s3SortBy}
                    onChange={(e) =>
                      setS3SortBy(e.target.value as 'newest' | 'price_asc' | 'price_desc')
                    }
                    className="w-full min-h-[42px] px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                  >
                    <option value="newest">Sort: Newest Designs</option>
                    <option value="price_asc">Price: Low to High</option>
                    <option value="price_desc">Price: High to Low</option>
                  </select>
                </div>
              </div>
            </div>

            {requestBannerMessage && (
              <div className="p-4 sm:p-5 rounded-2xl border border-[#16A34A]/40 bg-[#DCFCE7]/70 dark:bg-[#14532D]/35 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#15803D] dark:text-[#86EFAC] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs sm:text-sm text-[#14532D] dark:text-[#DCFCE7]">
                    <p className="font-semibold">Your Request Has Been Submitted!</p>
                    <p>Thank you for choosing ZENZE!</p>
                    <p>
                      Our ZENZE Customer Care team will contact you within 12 hours to discuss your dress order and confirm the details.
                    </p>
                    <p className="font-medium">Please wait for our call.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRequestBannerMessage(null)}
                  aria-label="Dismiss message"
                  className="p-1 rounded hover:bg-black/10 text-[#14532D] dark:text-[#DCFCE7] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {loadingDesigns && visibleTailorDesigns.length === 0 ? (
              <div className="p-10 text-center rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
                Loading Admin-approved tailor designs...
              </div>
            ) : visibleTailorDesigns.length === 0 ? (
              <div className="p-12 text-center rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-2">
                <p className="font-display text-xl font-semibold">
                  {approvedActiveDesigns.length === 0
                    ? 'No approved tailor designs published yet'
                    : 'No designs match your search or category filters'}
                </p>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                  {approvedActiveDesigns.length === 0
                    ? 'Once registered tailors submit designs and Admin approves them, they appear right here.'
                    : 'Try clearing your search keyword or switching category filters.'}
                </p>
                {approvedActiveDesigns.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setS3Search('');
                      setS3CategoryFilter('all');
                      setS3DeptFilter('all');
                    }}
                    className="mt-2 px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] text-xs font-semibold cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {visibleTailorDesigns.map((design) => {
                  const images =
                    design.images && design.images.length > 0
                      ? design.images
                      : [fashionConfig.stitchImage];
                  const imgIndex = Math.min(activeCardImageIdx[design.id] ?? 0, images.length - 1);
                  const fabricCharge = Number(design.fabricPrice ?? design.startingPrice ?? 0);
                  const stitchCharge = Number(design.stitchingCharges || 0);
                  const totalQuoted =
                    Number(design.totalPrice || 0) > 0
                      ? Number(design.totalPrice)
                      : fabricCharge + stitchCharge;
                  const specialRequestPrice =
                    design.tasksEnabled &&
                    design.taskCompletionPrice != null &&
                    Number(design.taskCompletionPrice) > 0 &&
                    Number(design.taskCompletionPrice) < totalQuoted
                      ? Number(design.taskCompletionPrice)
                      : null;
                  const hasChallengeOffer = Boolean(design.tasksEnabled && specialRequestPrice !== null);
                  const designUnlock = designUnlockMap[design.id];
                  const isSpecialUnlocked = Boolean(hasChallengeOffer && designUnlock?.unlocked);
                  const existingReq = activeOpenRequestByDesignId.get(design.id);

                  return (
                    <article
                      key={design.id}
                      className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden flex flex-col justify-between shadow-xs"
                    >
                      <div>
                        <div className="aspect-[4/3] bg-[#EFECE6] dark:bg-[#1E1E24] overflow-hidden relative">
                          <SmartImage
                            src={images[imgIndex]}
                            alt={design.title}
                            className="w-full h-full object-cover object-top"
                          />
                          <span className="absolute top-3 left-3 px-2.5 py-1 rounded bg-[#141413]/88 text-white text-[11px] font-medium">
                            By {design.tailorName}
                          </span>
                          <span className="absolute top-3 right-3 px-2 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono-tabular">
                            {images.length} {images.length === 1 ? 'photo' : 'photos'}
                          </span>
                        </div>

                        {images.length > 1 && (
                          <div className="px-4 pt-3 flex items-center gap-1.5 overflow-x-auto">
                            {images.map((imgUrl, idx) => (
                              <button
                                key={`${design.id}-thumb-${idx}`}
                                type="button"
                                onClick={() =>
                                  setActiveCardImageIdx((prev) => ({ ...prev, [design.id]: idx }))
                                }
                                className={`w-11 h-11 rounded-md overflow-hidden border-2 shrink-0 cursor-pointer ${
                                  idx === imgIndex
                                    ? 'border-[#141413] dark:border-white'
                                    : 'border-transparent opacity-70 hover:opacity-100'
                                }`}
                              >
                                <SmartImage
                                  src={imgUrl}
                                  alt={`${design.title} view ${idx + 1}`}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="p-5 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
                            <span className="inline-flex items-center gap-1">
                              <Tag className="w-3 h-3" />
                              <span>{design.department} · {design.categoryName || design.dressType}</span>
                            </span>
                            <span className="font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                              {design.designCode}
                            </span>
                          </div>

                          <h3 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                            {design.title}
                          </h3>
                          <p className="text-xs text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
                            {design.description}
                          </p>

                          <div className="p-3 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC]/80 dark:border-[#27272C] space-y-1.5 text-[11px]">
                            {(design.fabricType || design.fabricInfo) && (
                              <div className="flex items-start gap-1.5">
                                <Layers className="w-3.5 h-3.5 text-[#141413] dark:text-[#F5F3EE] shrink-0 mt-0.5" />
                                <div>
                                  <strong className="text-[#141413] dark:text-[#F5F3EE]">Fabric / Cloth:</strong>{' '}
                                  <span className="text-[#57544F] dark:text-[#B5B0A8]">
                                    {[design.fabricType, design.fabricInfo].filter(Boolean).join(' — ')}
                                  </span>
                                  {design.fabricAvailability && (
                                    <span className="ml-1.5 font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                      ({design.fabricAvailability})
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                            {design.stitchingDetails && (
                              <div className="flex items-start gap-1.5">
                                <Scissors className="w-3.5 h-3.5 text-[#141413] dark:text-[#F5F3EE] shrink-0 mt-0.5" />
                                <div>
                                  <strong className="text-[#141413] dark:text-[#F5F3EE]">Stitching:</strong>{' '}
                                  <span className="text-[#57544F] dark:text-[#B5B0A8]">
                                    {design.stitchingDetails}
                                  </span>
                                </div>
                              </div>
                            )}
                            {design.otherDetails && (
                              <div className="text-[#6B6862] dark:text-[#A39F97] pl-5">
                                {design.otherDetails}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="px-5 pb-5 space-y-3">
                        <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] flex items-end justify-between gap-2 text-xs">
                          <div>
                            <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                              {fabricCharge > 0
                                ? `Fabric ${formatINR(fabricCharge)} + Stitching ${formatINR(stitchCharge)}`
                                : `Stitching ${formatINR(stitchCharge)} (fabric discussed on call)`}
                            </div>
                            <div className="font-mono-tabular text-lg font-bold text-[#141413] dark:text-[#F5F3EE]">
                              Total {formatINR(totalQuoted)}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97] shrink-0">
                            <Clock className="w-3.5 h-3.5" />
                            <span>~{design.estimatedDeliveryDays} days</span>
                          </span>
                        </div>

                        {hasChallengeOffer && specialRequestPrice !== null && !existingReq && (
                          <div className="p-3 rounded-xl border border-[#8C1D2F]/35 bg-[#8C1D2F]/6 dark:bg-[#8C1D2F]/15 space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8C1D2F] dark:text-[#E06D7E]">
                                {isSpecialUnlocked ? 'ZENZE UNLOCK Price · Unlocked' : 'ZENZE UNLOCK Price'}
                              </span>
                              <span className="font-mono-tabular font-bold text-sm text-[#141413] dark:text-[#F5F3EE]">
                                {formatINR(specialRequestPrice)} {isSpecialUnlocked ? '· Unlocked' : '· Locked'}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                              {isSpecialUnlocked
                                ? 'All 5 Mystery Levels verified. Submit your request at the unlocked ZENZE UNLOCK price.'
                                : 'Complete 5 shuffled ZENZE Mystery Levels to unlock this price.'}
                            </p>
                          </div>
                        )}

                        {existingReq ? (
                          <div className="w-full py-2.5 px-3 rounded-lg border border-[#16A34A]/40 bg-[#DCFCE7]/50 dark:bg-[#14532D]/30 text-center text-xs font-semibold text-[#141413] dark:text-[#BBF7D0]">
                            Requested ({existingReq.bookingNumber}) · {existingReq.status}
                          </div>
                        ) : hasChallengeOffer && specialRequestPrice !== null ? (
                          <div className="space-y-2">
                            {isSpecialUnlocked ? (
                              <button
                                type="button"
                                onClick={() => openRequestDesignModal(design, 'task_completion')}
                                className="w-full min-h-[42px] py-2.5 px-4 rounded-lg bg-[#8C1D2F] text-white hover:bg-[#731625] text-xs font-semibold transition-colors cursor-pointer"
                              >
                                Order at ZENZE UNLOCK Price ({formatINR(specialRequestPrice)})
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setChallengeModalDesign(design)}
                                className="w-full min-h-[42px] py-2.5 px-4 rounded-lg bg-[#8C1D2F] text-white hover:bg-[#731625] text-xs font-semibold transition-colors cursor-pointer"
                              >
                                Start ZENZE Unlock
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openRequestDesignModal(design, 'normal')}
                              className="w-full min-h-[38px] py-2 px-4 rounded-lg border border-[#141413] dark:border-[#F5F3EE] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#141413] hover:text-white dark:hover:bg-[#F5F3EE] dark:hover:text-[#141413] text-xs font-semibold transition-colors cursor-pointer"
                            >
                              Order ({formatINR(totalQuoted)})
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openRequestDesignModal(design, 'normal')}
                            className="w-full min-h-[42px] py-2.5 px-4 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#3A3937] dark:hover:bg-[#E2DFD7] text-xs font-semibold transition-colors cursor-pointer"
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

            {/* Customer's Own Stitch My Dress Requests */}
            {customerUser && myTailorBookings.length > 0 && (
              <div className="space-y-4 pt-6 border-t border-[#E8E4DC] dark:border-[#27272C]">
                <div>
                  <h3 className="font-display text-xl sm:text-2xl font-semibold">
                    Your Stitch My Dress Requests ({myTailorBookings.length})
                  </h3>
                  <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                    Track call consultation progress. Orders are only placed once our ZENZE team confirms your final price and details with you.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {myTailorBookings.map((bk) => {
                    const effectivePrice =
                      bk.agreedPrice && bk.agreedPrice > 0 ? bk.agreedPrice : bk.totalPrice;
                    return (
                      <div
                        key={bk.id}
                        className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular font-bold text-[#141413] dark:text-[#F5F3EE]">
                            {bk.bookingNumber}
                          </span>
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
                              Tailor: {bk.tailorName} · Requested {formatDate(bk.createdAt)}
                              {bk.selectedSize ? ` · Size: ${bk.selectedSize}` : ''}
                            </div>
                            <div className="font-mono-tabular font-semibold mt-0.5">
                              {bk.agreedPrice && bk.agreedPrice > 0 ? 'Agreed Price: ' : 'Price: '}
                              {formatINR(effectivePrice)} · Est. {bk.estimatedDeliveryDays} days
                            </div>
                            {bk.pricingMode === 'task_completion' && (
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#15803D] dark:text-[#86EFAC] mt-0.5">
                                ZENZE UNLOCK Price Applied
                              </div>
                            )}
                          </div>
                        </div>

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
                              <span>View in My Orders</span>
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
          </div>
        )}
      </div>

      {/* Stitching Order Request Modal (NO automatic confirmed order or payment collection) */}
      {bookingModalDesign && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitTailorBooking}
            noValidate
            className="w-full max-w-xl my-auto rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-4 text-xs max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                  Stitching Order Request · By {bookingModalDesign.tailorName}
                </div>
                <h3 className="font-display text-xl font-semibold break-words">
                  {bookingModalDesign.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBookingModalDesign(null)}
                aria-label="Close modal"
                className="min-h-[34px] px-2 text-[#6B6862] hover:text-[#141413] dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Design Preview & Price Summary */}
            <div className="p-3 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="w-full sm:w-28 h-40 sm:h-32 rounded-lg overflow-hidden bg-[#EFECE6] shrink-0">
                  <SmartImage
                    src={
                      bookingModalDesign.images[modalImageIdx] ||
                      bookingModalDesign.images[0] ||
                      fashionConfig.stitchImage
                    }
                    alt={bookingModalDesign.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 space-y-1.5 min-w-0">
                  <div className="font-semibold">
                    {bookingModalDesign.categoryName || bookingModalDesign.dressType}
                  </div>
                  {bookingModalDesign.description && (
                    <p className="text-[#57544F] dark:text-[#B5B0A8] line-clamp-2">
                      {bookingModalDesign.description}
                    </p>
                  )}
                  {(bookingModalDesign.fabricType || bookingModalDesign.fabricInfo) && (
                    <div className="text-[#57544F] dark:text-[#B5B0A8]">
                      <strong>Fabric:</strong>{' '}
                      {[bookingModalDesign.fabricType, bookingModalDesign.fabricInfo]
                        .filter(Boolean)
                        .join(' — ')}
                    </div>
                  )}
                  {bookingPricingMode === 'task_completion' &&
                  bookingModalDesign.tasksEnabled &&
                  bookingModalDesign.taskCompletionPrice != null ? (
                    <div className="space-y-0.5 pt-1">
                      <div className="font-mono-tabular font-bold text-sm text-[#15803D] dark:text-[#86EFAC]">
                        ZENZE UNLOCK Price: {formatINR(Number(bookingModalDesign.taskCompletionPrice))}{' '}
                        <span className="line-through text-xs text-[#8E8980] font-normal ml-1">
                          {formatINR(
                            Number(bookingModalDesign.totalPrice || 0) > 0
                              ? Number(bookingModalDesign.totalPrice)
                              : Number(bookingModalDesign.fabricPrice ?? bookingModalDesign.startingPrice ?? 0) +
                                  Number(bookingModalDesign.stitchingCharges || 0)
                          )}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6B6862]">
                        Est. {bookingModalDesign.estimatedDeliveryDays} days prep
                      </div>
                    </div>
                  ) : (
                    <div className="font-mono-tabular font-bold text-sm pt-1">
                      Dress Price: {formatINR(
                        Number(bookingModalDesign.totalPrice || 0) > 0
                          ? Number(bookingModalDesign.totalPrice)
                          : Number(bookingModalDesign.fabricPrice ?? bookingModalDesign.startingPrice ?? 0) +
                              Number(bookingModalDesign.stitchingCharges || 0)
                      )}{' '}
                      <span className="font-normal text-[11px] text-[#6B6862]">
                        · Est. {bookingModalDesign.estimatedDeliveryDays} days prep
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {bookingModalDesign.images.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pt-1">
                  {bookingModalDesign.images.map((img, i) => (
                    <button
                      key={`modal-img-${i}`}
                      type="button"
                      onClick={() => setModalImageIdx(i)}
                      className={`w-12 h-12 rounded overflow-hidden border-2 shrink-0 cursor-pointer ${
                        modalImageIdx === i
                          ? 'border-[#141413] dark:border-white'
                          : 'border-transparent opacity-65'
                      }`}
                    >
                      <SmartImage src={img} alt="Design photo" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {bookingFormError && (
              <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium">
                {bookingFormError}
              </div>
            )}

            {/* Required Customer Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1" htmlFor="stitch-full-name">
                  Full Name <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="stitch-full-name"
                  type="text"
                  required
                  value={bookingFullName}
                  onChange={(e) => setBookingFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1" htmlFor="stitch-age">
                  Age <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="stitch-age"
                  type="number"
                  required
                  min={1}
                  max={120}
                  value={bookingAge}
                  onChange={(e) => setBookingAge(e.target.value)}
                  placeholder="e.g. 26"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1" htmlFor="stitch-phone">
                  Phone Number <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="stitch-phone"
                  type="tel"
                  required
                  value={bookingPhone}
                  onChange={(e) => setBookingPhone(e.target.value)}
                  placeholder="e.g. +91 9876543210"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1" htmlFor="stitch-email">
                  Email Address <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="stitch-email"
                  type="email"
                  required
                  value={bookingEmail}
                  onChange={(e) => setBookingEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            </div>

            {/* Optional Size Selection (S, M, L, XL, XXL) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="font-semibold">
                  Size <span className="font-normal text-[#6B6862] dark:text-[#A39F97]">(Optional)</span>
                </label>
                {bookingSelectedSize && (
                  <button
                    type="button"
                    onClick={() => setBookingSelectedSize('')}
                    className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] underline cursor-pointer"
                  >
                    Clear size selection
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {(['S', 'M', 'L', 'XL', 'XXL'] as const).map((sz) => {
                  const selected = bookingSelectedSize === sz;
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setBookingSelectedSize((prev) => (prev === sz ? '' : sz))}
                      className={`min-w-[48px] min-h-[38px] px-3.5 py-1.5 rounded-lg border font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#141413] bg-[#141413] text-white dark:border-[#F5F3EE] dark:bg-[#F5F3EE] dark:text-[#141413]'
                          : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]'
                      }`}
                    >
                      {sz}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                You may submit this request without selecting a size. Our Customer Care team can finalize measurements with you by phone.
              </p>
            </div>

            {/* Collapsible Optional Tailoring Preferences */}
            <div className="border-t border-[#E8E4DC] dark:border-[#27272C] pt-2">
              <button
                type="button"
                onClick={() => setShowOptionalPrefs((v) => !v)}
                className="text-[11px] font-semibold text-[#57544F] dark:text-[#B5B0A8] underline cursor-pointer"
              >
                {showOptionalPrefs
                  ? 'Hide Optional Notes & Measurements'
                  : '+ Add Optional Notes, Colour or Measurements'}
              </button>

              {showOptionalPrefs && (
                <div className="space-y-3 mt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Colour Preference</label>
                      <input
                        type="text"
                        value={bookingColor}
                        onChange={(e) => setBookingColor(e.target.value)}
                        placeholder="Keep original or specify shade"
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Fabric / Cloth Preference</label>
                      <input
                        type="text"
                        value={bookingFabricPref}
                        onChange={(e) => setBookingFabricPref(e.target.value)}
                        placeholder="e.g. Same as design or Pure Silk"
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1.5">
                      Preferred Measurements (Optional)
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          ['chest', 'Chest / Bust (in)'],
                          ['waist', 'Waist (in)'],
                          ['hips', 'Hips (in)'],
                          ['shoulder', 'Shoulder (in)'],
                          ['sleeveLength', 'Sleeve (in)'],
                          ['dressLength', 'Length (in)'],
                        ] as const
                      ).map(([k, lbl]) => (
                        <div key={k}>
                          <label className="block text-[11px] text-[#6B6862] mb-1">{lbl}</label>
                          <input
                            type="text"
                            value={bookingMeasurements[k]}
                            onChange={(e) =>
                              setBookingMeasurements((prev) => ({ ...prev, [k]: e.target.value }))
                            }
                            placeholder="e.g. 36"
                            className="w-full px-2.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Required By Date (Optional)</span>
                      </label>
                      <input
                        type="date"
                        value={bookingRequiredDate}
                        onChange={(e) => setBookingRequiredDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        <span>City & Pincode (Optional)</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={bookingAddress.city}
                          onChange={(e) => setBookingAddress((p) => ({ ...p, city: e.target.value }))}
                          placeholder="City"
                          className="w-full px-2.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                        <input
                          type="text"
                          value={bookingAddress.pincode}
                          onChange={(e) => setBookingAddress((p) => ({ ...p, pincode: e.target.value }))}
                          placeholder="Pincode"
                          className="w-full px-2.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Special Notes</label>
                    <textarea
                      rows={2}
                      value={bookingNotes}
                      onChange={(e) => setBookingNotes(e.target.value)}
                      placeholder="Share custom tweaks, delivery notes, or best time for Customer Care to call..."
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
              Submitting this form creates an order request only. No payment is collected now — our ZENZE Customer Care team will call you within 12 hours to discuss and confirm your dress order.
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => setBookingModalDesign(null)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={bookingSubmitting}
                className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-semibold cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{bookingSubmitting ? 'Submitting Request...' : 'Order Confirm'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Exact Confirmation Dialog After Successful Stitching Request Submission */}
      {confirmationModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 space-y-4 text-center shadow-xl">
            <div className="w-12 h-12 rounded-full bg-[#DCFCE7] dark:bg-[#14532D] text-[#15803D] dark:text-[#86EFAC] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <h3 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Your Request Has Been Submitted!
            </h3>

            <div className="space-y-3 text-sm text-[#57544F] dark:text-[#D6D1C7] leading-relaxed">
              <p className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Thank you for choosing ZENZE!
              </p>
              <p>
                Our ZENZE Customer Care team will contact you within 12 hours to discuss your dress order and confirm the details.
              </p>
              <p className="font-medium text-[#141413] dark:text-[#F5F3EE]">
                Please wait for our call.
              </p>
            </div>

            {lastSubmittedRequest && (
              <div className="p-3 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-xs space-y-1 text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B6862]">Request ID:</span>
                  <span className="font-mono-tabular font-semibold">{lastSubmittedRequest.bookingNumber}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B6862]">Dress:</span>
                  <span className="font-semibold truncate">{lastSubmittedRequest.designTitle}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B6862]">Status:</span>
                  <span className="font-semibold">{lastSubmittedRequest.status}</span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setConfirmationModalOpen(false)}
              className="w-full min-h-[42px] px-5 py-2.5 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Stitch My Dress Challenge Unlock Modal (only shown for designs with Admin-enabled Tasks & Games) */}
      {challengeModalDesign && challengeModalDesign.tasksEnabled && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl my-auto rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                  Stitch My Dress · ZENZE UNLOCK
                </div>
                <h3 className="font-display text-xl font-semibold break-words">
                  {challengeModalDesign.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setChallengeModalDesign(null)}
                aria-label="Close challenge modal"
                className="min-h-[34px] px-2 text-[#6B6862] hover:text-[#141413] dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <CustomerTaskUnlockPanel
              slug={challengeModalDesign.designCode}
              productId={challengeModalDesign.id}
              apiBasePath={`/api/tailor-designs/${challengeModalDesign.id}/tasks`}
              shareFallbackPath="/stitch-my-dress"
              completionMessage={
                challengeModalDesign.taskCompletionPrice != null
                  ? `Your special request price (${formatINR(Number(challengeModalDesign.taskCompletionPrice))}) is now unlocked. Click below to submit your Stitch My Dress request!`
                  : undefined
              }
              customerToken={customerToken}
              onUnlockStateChange={(unlocked, sessionKey, specialPrice) => {
                setDesignUnlockMap((prev) => ({
                  ...prev,
                  [challengeModalDesign.id]: { unlocked, sessionKey, specialPrice },
                }));
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => {
                  const target = challengeModalDesign;
                  setChallengeModalDesign(null);
                  openRequestDesignModal(target, 'normal');
                }}
                className="px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] text-xs font-medium cursor-pointer"
              >
                Request Directly at Normal Price
              </button>

              {designUnlockMap[challengeModalDesign.id]?.unlocked && (
                <button
                  type="button"
                  onClick={() => {
                    const target = challengeModalDesign;
                    setChallengeModalDesign(null);
                    openRequestDesignModal(target, 'task_completion');
                  }}
                  className="px-5 py-2.5 rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white text-xs font-semibold cursor-pointer"
                >
                  Proceed to Request at Special Price ({formatINR(Number(challengeModalDesign.taskCompletionPrice || 0))})
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Create Your Own Design (+): Custom Dress Request Modal (ZERO Price / Payment Display) */}
      {customModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-design-modal-title"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSubmitCustomDesign}
            noValidate
            className="w-full max-w-2xl my-auto rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-5 text-xs max-h-[92dvh] overflow-y-auto shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
              <div className="space-y-1 min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8C1D2F] dark:text-[#E06D7E]">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Create Your Own Design</span>
                </div>
                <h2
                  id="custom-design-modal-title"
                  className="font-display text-2xl sm:text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]"
                >
                  Your Design, We Stitch
                </h2>
                <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97]">
                  Share your dream dress details. Let ZENZE bring your vision to life.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                aria-label="Close custom design form"
                className="min-h-[36px] px-2 text-[#6B6862] hover:text-[#141413] dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {customFormError && (
              <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium">
                {customFormError}
              </div>
            )}

            {/* 1. Upload Reference Photos */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block font-semibold text-sm text-[#141413] dark:text-[#F5F3EE]">
                  1. Upload Reference Photos <span className="text-[#DC2626]">*</span>
                </label>
                <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                  {cdImages.length}/8 uploaded
                </span>
              </div>
              <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-[#D4CEC4] dark:border-[#2E2E35] rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] hover:border-[#8C1D2F] cursor-pointer transition-colors text-center">
                <Camera className="w-6 h-6 text-[#8C1D2F] mb-1.5" />
                <span className="font-semibold text-sm text-[#141413] dark:text-[#F5F3EE]">
                  {cdUploading ? 'Uploading photos...' : 'Click to select dress reference photos'}
                </span>
                <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                  Supports JPG, JPEG, PNG & WEBP · Multiple photos allowed (max 5MB each)
                </span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleUploadCustomImage}
                  className="hidden"
                />
              </label>

              {cdImages.length > 0 && (
                <div className="grid grid-cols-2 min-[380px]:grid-cols-3 sm:grid-cols-4 gap-2.5 pt-1">
                  {cdImages.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="relative aspect-[4/5] rounded-xl overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    >
                      <SmartImage
                        src={url}
                        alt={`Reference design ${idx + 1}`}
                        className="w-full h-full object-cover object-top"
                      />
                      <button
                        type="button"
                        onClick={() => setCdImages((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={`Remove reference photo ${idx + 1}`}
                        className="absolute top-1.5 right-1.5 p-1.5 rounded-full bg-black/75 text-white hover:bg-[#DC2626] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Cloth Details (Optional) */}
            <div className="space-y-1.5">
              <label htmlFor="cd-cloth-details" className="block font-semibold text-sm text-[#141413] dark:text-[#F5F3EE]">
                2. Cloth Details{' '}
                <span className="font-normal text-xs text-[#6B6862] dark:text-[#A39F97]">(Optional)</span>
              </label>
              <textarea
                id="cd-cloth-details"
                rows={2}
                value={cdClothDetails}
                onChange={(e) => setCdClothDetails(e.target.value)}
                placeholder="Describe the fabric or cloth you prefer (e.g. Pure Mulberry Silk, Organza, Georgette, Cotton Mulmul, inner lining preference)..."
                className="w-full px-3 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            {/* 3. Any Changes (Optional) */}
            <div className="space-y-1.5">
              <label htmlFor="cd-any-changes" className="block font-semibold text-sm text-[#141413] dark:text-[#F5F3EE]">
                3. Any Changes{' '}
                <span className="font-normal text-xs text-[#6B6862] dark:text-[#A39F97]">(Optional)</span>
              </label>
              <textarea
                id="cd-any-changes"
                rows={2}
                value={cdAnyChanges}
                onChange={(e) => setCdAnyChanges(e.target.value)}
                placeholder="Explain any modifications, neckline/sleeve tweaks, embroidery additions, or special stitching requirements..."
                className="w-full px-3 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            {/* 4. Colour */}
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 font-semibold text-sm text-[#141413] dark:text-[#F5F3EE]">
                <Palette className="w-4 h-4 text-[#8C1D2F]" />
                <span>4. Colour</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center p-3 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]">
                <div className="sm:col-span-4 flex items-center gap-3">
                  <label
                    htmlFor="cd-color-picker"
                    className="relative w-11 h-11 rounded-lg border border-[#D4CEC4] dark:border-[#3A3A44] overflow-hidden cursor-pointer shrink-0 shadow-xs"
                    style={{ backgroundColor: cdColorHex }}
                    title="Pick a colour"
                  >
                    <input
                      id="cd-color-picker"
                      type="color"
                      value={cdColorHex}
                      onChange={(e) => setCdColorHex(e.target.value.toUpperCase())}
                      className="opacity-0 w-full h-full cursor-pointer"
                    />
                  </label>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      Colour Picker
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      {cdColorHex}
                    </div>
                  </div>
                </div>
                <div className="sm:col-span-8">
                  <input
                    type="text"
                    value={cdColorName}
                    onChange={(e) => setCdColorName(e.target.value)}
                    placeholder="Type colour name or shade (e.g. Crimson Maroon, Ivory Pearl, Pastel Sage)"
                    aria-label="Type your preferred dress colour name"
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                  />
                </div>
              </div>
            </div>

            {/* 5. Measurements + Clear Guide + in / cm Toggle */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 font-semibold text-sm text-[#141413] dark:text-[#F5F3EE]">
                  <Ruler className="w-4 h-4 text-[#8C1D2F]" />
                  <span>5. Measurements</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Measurement unit"
                    className="inline-flex rounded-lg p-0.5 bg-[#EFECE6] dark:bg-[#222228]"
                  >
                    <button
                      type="button"
                      onClick={() => setCdMeasurementUnit('in')}
                      className={`px-3 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        cdMeasurementUnit === 'in'
                          ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                          : 'text-[#6B6862] dark:text-[#A39F97]'
                      }`}
                    >
                      Inches (in)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCdMeasurementUnit('cm')}
                      className={`px-3 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        cdMeasurementUnit === 'cm'
                          ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                          : 'text-[#6B6862] dark:text-[#A39F97]'
                      }`}
                    >
                      Centimetres (cm)
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMeasurementGuide((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] text-[11px] font-semibold text-[#8C1D2F] dark:text-[#E06D7E] cursor-pointer"
                  >
                    <span>Measurement Guide</span>
                    {showMeasurementGuide ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {showMeasurementGuide && (
                <div className="p-3.5 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-2 text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                  <p className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    How to Take Your Measurements ({cdMeasurementUnit === 'in' ? 'Inches' : 'Centimetres'})
                  </p>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 list-disc pl-4">
                    <li><strong>Bust / Chest:</strong> Measure around the fullest part of your chest, tape parallel to the floor.</li>
                    <li><strong>Waist:</strong> Measure around the narrowest natural waistline without pulling tight.</li>
                    <li><strong>Hips:</strong> Measure around the fullest part of your hips, keeping feet together.</li>
                    <li><strong>Shoulder:</strong> Measure across the back from one shoulder seam edge to the other.</li>
                    <li><strong>Sleeve Length:</strong> Measure from the top shoulder edge down to your desired sleeve end.</li>
                    <li><strong>Dress Length:</strong> Measure straight down from the top shoulder point to the desired hem.</li>
                    <li><strong>Armhole:</strong> Measure comfortably around the shoulder joint under your arm.</li>
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    ['chest', 'Bust / Chest'],
                    ['waist', 'Waist'],
                    ['hips', 'Hips'],
                    ['shoulder', 'Shoulder'],
                    ['sleeveLength', 'Sleeve Length'],
                    ['dressLength', 'Dress Length'],
                    ['armhole', 'Armhole'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label htmlFor={`cd-meas-${key}`} className="block text-[11px] text-[#6B6862] dark:text-[#A39F97] mb-1">
                      {label} ({cdMeasurementUnit})
                    </label>
                    <input
                      id={`cd-meas-${key}`}
                      type="text"
                      value={cdMeasurements[key]}
                      onChange={(e) =>
                        setCdMeasurements((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      placeholder={cdMeasurementUnit === 'in' ? 'e.g. 36' : 'e.g. 91'}
                      className="w-full px-2.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Customer Details */}
            <div className="space-y-3 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <h3 className="font-semibold text-sm text-[#141413] dark:text-[#F5F3EE]">
                Customer Details
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="cd-full-name" className="block font-semibold mb-1">
                    Full Name <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    id="cd-full-name"
                    type="text"
                    required
                    value={cdFullName}
                    onChange={(e) => setCdFullName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <div>
                  <label htmlFor="cd-phone" className="block font-semibold mb-1">
                    Phone Number <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    id="cd-phone"
                    type="tel"
                    required
                    value={cdPhone}
                    onChange={(e) => setCdPhone(e.target.value)}
                    placeholder="e.g. +91 9876543210"
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <div>
                  <label htmlFor="cd-email" className="block font-semibold mb-1">
                    Email <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    id="cd-email"
                    type="email"
                    required
                    value={cdEmail}
                    onChange={(e) => setCdEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={cdSubmitting || cdUploading}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{cdSubmitting ? 'Submitting Request...' : 'Submit My Design Request'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Exact Confirmation Dialog After Custom Dress Request Submission (ZERO Price / Payment Display) */}
      {customSuccessRequest && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-design-success-title"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 space-y-4 text-center shadow-xl">
            <div className="w-12 h-12 rounded-full bg-[#DCFCE7] dark:bg-[#14532D] text-[#15803D] dark:text-[#86EFAC] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <h3
              id="custom-design-success-title"
              className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]"
            >
              Your Design Request Has Been Submitted Successfully!
            </h3>

            <div className="space-y-3 text-sm text-[#57544F] dark:text-[#D6D1C7] leading-relaxed">
              <p className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Thank you for choosing ZENZE.
              </p>
              <p>
                Our ZENZE Customer Care team will contact you within 12 hours to discuss your design, fabric, measurements and pricing.
              </p>
              <p className="font-medium text-[#141413] dark:text-[#F5F3EE]">
                Please wait for our call.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-xs space-y-1 text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6B6862]">Request ID:</span>
                <span className="font-mono-tabular font-semibold">{customSuccessRequest.requestNumber}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6B6862]">Status:</span>
                <span className="font-semibold">{customSuccessRequest.status}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCustomSuccessRequest(null)}
              className="w-full min-h-[42px] px-5 py-2.5 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
