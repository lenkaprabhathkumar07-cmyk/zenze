import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Clock,
  Ruler,
  Scissors,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatDate, formatINR } from '../lib/format';
import type {
  CustomDesignRequestRecord,
  TailorDesignBookingRecord,
  TailorDesignRecord,
} from '../shared/types';

type StitchTab = 'ready_design' | 'your_design' | 'tailor_designs';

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

  const [tab, setTab] = useState<StitchTab>('ready_design');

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
  const [s1NeckPref, setS1NeckPref] = useState('Original Atelier Design');
  const [s1SleevePref, setS1SleevePref] = useState('Original Sleeve Spec');
  const [s1FitPref, setS1FitPref] = useState('Tailored Fit');
  const [s1Urgent, setS1Urgent] = useState(false);
  const [s1Notes, setS1Notes] = useState('');

  useEffect(() => {
    setS1VariantIdx(0);
    if (activeProd) {
      setS1NeckPref(activeProd.neckDesign || 'Original Atelier Design');
      setS1SleevePref(activeProd.sleeveLength || 'Original Sleeve Spec');
      setS1FitPref(activeProd.fitType || 'Tailored Fit');
    }
  }, [activeProd?.id]);

  const s1Variant = activeProd?.variants[s1VariantIdx] || activeProd?.variants[0] || null;
  const s1Days = Math.max(
    2,
    (activeProd?.estimatedStitchingDays || fashionConfig.customStitchingEstimatedDays || 10) -
      (s1Urgent ? 3 : 0)
  );
  const s1StitchCharge = useMemo(() => {
    if (!activeProd) return 0;
    const urgentFee = s1Urgent ? 450 : 0;
    const baseStitch = activeProd.productType === 'custom_stitching' ? 0 : 650;
    return baseStitch + urgentFee;
  }, [activeProd, s1Urgent]);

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
      urgentStitching: s1Urgent,
      premiumPackaging: false,
      customizationNotes: compiledNotes,
    });
    showToast('Custom stitched order item added to Cart.');
  };

  // ---------- SERVICE 2: Your Design, We Stitch ----------
  const dressTypeOptions = useMemo(() => {
    const keys = Object.keys(fashionConfig.customDressTypeRates || {});
    return keys.length > 0 ? keys : ['Anarkali Suit / Gown', 'Evening Couture Gown', 'Western Midi / Wrap Dress'];
  }, [fashionConfig.customDressTypeRates]);

  const [s2DressType, setS2DressType] = useState(dressTypeOptions[0]);
  const [s2Fabric, setS2Fabric] = useState('Pure Mulberry Silk / Georgette');
  const [s2Color, setS2Color] = useState('');
  const [s2Description, setS2Description] = useState('');
  const [s2Measurements, setS2Measurements] = useState(EMPTY_MEASUREMENTS);
  const [s2SpecialNotes, setS2SpecialNotes] = useState('');
  const [s2Images, setS2Images] = useState<string[]>([]);
  const [s2Uploading, setS2Uploading] = useState(false);
  const [s2Submitting, setS2Submitting] = useState(false);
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
        apiRequest<{ bookings: TailorDesignBookingRecord[] }>('/api/customer/tailor-design-bookings', {
          token: customerToken,
        }),
      ]);
      setMyCustomRequests(cdRes.requests || []);
      setMyTailorBookings(tbRes.bookings || []);
    } catch {
      // handled silently
    }
  }, [customerToken]);

  // ---------- SERVICE 3: Explore Tailor Designs ----------
  const [s3DeptFilter, setS3DeptFilter] = useState<'all' | 'Womens' | 'Mens'>('all');
  const [bookingModalDesign, setBookingModalDesign] = useState<TailorDesignRecord | null>(null);
  const [bookingColor, setBookingColor] = useState('');
  const [bookingMeasurements, setBookingMeasurements] = useState(EMPTY_MEASUREMENTS);
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [myTailorBookings, setMyTailorBookings] = useState<TailorDesignBookingRecord[]>([]);

  useEffect(() => {
    loadCustomerDesignsAndBookings();
  }, [loadCustomerDesignsAndBookings]);

  const estimatedCustomStitchPrice =
    Number(fashionConfig.customDressTypeRates?.[s2DressType]) ||
    fashionConfig.customStitchingBasePrice ||
    1450;

  const handleUploadCustomImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (!customerToken) {
      setAuthModalOpen(true);
      showToast('Please sign in first to upload your design photos.');
      return;
    }
    setS2Uploading(true);
    try {
      for (let i = 0; i < Math.min(files.length, 4); i++) {
        const file = files[i];
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read file.'));
          reader.readAsDataURL(file);
        });
        const uploaded = await apiRequest<{ url: string }>('/api/customer/custom-designs/upload-image', {
          method: 'POST',
          token: customerToken,
          body: { dataUrl, fileName: file.name },
        });
        setS2Images((prev) => [...prev, uploaded.url].slice(0, 6));
      }
      showToast('Reference design photo uploaded.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setS2Uploading(false);
      e.target.value = '';
    }
  };

  const handleSubmitCustomDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) {
      setAuthModalOpen(true);
      showToast('Please sign in to submit your custom design request.');
      return;
    }
    setS2Submitting(true);
    try {
      const res = await apiRequest<{ request: CustomDesignRequestRecord }>('/api/customer/custom-designs', {
        method: 'POST',
        token: customerToken,
        body: {
          dressType: s2DressType,
          fabricPreference: s2Fabric,
          colorPreference: s2Color,
          description: s2Description,
          referenceImages: s2Images,
          measurements: s2Measurements,
          specialInstructions: s2SpecialNotes,
        },
      });
      setMyCustomRequests((prev) => [res.request, ...prev]);
      setS2Description('');
      setS2Color('');
      setS2SpecialNotes('');
      setS2Images([]);
      setS2Measurements(EMPTY_MEASUREMENTS);
      showToast(`Design request ${res.request.requestNumber} sent to ZENZE Master Tailors!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit custom design.');
    } finally {
      setS2Submitting(false);
    }
  };

  const visibleTailorDesigns = useMemo(() => {
    if (s3DeptFilter === 'all') return tailorDesigns;
    return tailorDesigns.filter((d) => d.department === s3DeptFilter);
  }, [tailorDesigns, s3DeptFilter]);

  const handleSubmitTailorBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingModalDesign) return;
    if (!customerToken) {
      setAuthModalOpen(true);
      showToast('Please sign in to book a tailor design.');
      return;
    }
    setBookingSubmitting(true);
    try {
      const res = await apiRequest<{ booking: TailorDesignBookingRecord }>(
        '/api/customer/tailor-design-bookings',
        {
          method: 'POST',
          token: customerToken,
          body: {
            tailorDesignId: bookingModalDesign.id,
            colorPreference: bookingColor,
            measurements: bookingMeasurements,
            specialInstructions: bookingNotes,
          },
        }
      );
      setMyTailorBookings((prev) => [res.booking, ...prev]);
      setBookingModalDesign(null);
      setBookingColor('');
      setBookingMeasurements(EMPTY_MEASUREMENTS);
      setBookingNotes('');
      showToast(`Booking ${res.booking.bookingNumber} confirmed for ${res.booking.designTitle}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create tailor booking.');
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
            <button
              type="button"
              onClick={() => navigate('/womens')}
              className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-[#E6DFD3] hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Women's Fashion</span>
            </button>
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

      {/* 3 Services Switcher */}
      <div className="border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141417]">
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                id: 'ready_design',
                num: 'Service 01',
                title: 'Stitch a Ready-Made Design',
                sub: 'Pick a ZENZE silhouette & tailor to your fit',
                icon: Scissors,
              },
              {
                id: 'your_design',
                num: 'Service 02',
                title: 'Your Design, We Stitch',
                sub: 'Upload your reference photos & measurements',
                icon: Sparkles,
              },
              {
                id: 'tailor_designs',
                num: 'Service 03',
                title: 'Explore Tailor Designs',
                sub: `Commission original atelier designs (${tailorDesigns.length})`,
                icon: UserCheck,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                  active
                    ? 'border-[#8C1D2F] bg-[#8C1D2F]/8 dark:bg-[#8C1D2F]/15 shadow-xs'
                    : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#16161A] hover:border-[#8C1D2F]/50'
                }`}
              >
                <div
                  className={`p-2 rounded-lg shrink-0 ${
                    active ? 'bg-[#8C1D2F] text-white' : 'bg-[#EFECE6] dark:bg-[#222228] text-[#6B6862]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                    {item.num}
                  </div>
                  <div className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                    {item.title}
                  </div>
                  <div className="text-xs text-[#6B6862] dark:text-[#A39F97] line-clamp-1">
                    {item.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ACTIVE SERVICE WORKSPACE */}
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        {/* ================= SERVICE 1 ================= */}
        {tab === 'ready_design' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Design Selector Column */}
            <div className="lg:col-span-5 space-y-4">
              <h2 className="font-display text-2xl font-semibold">1. Select Atelier Design</h2>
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
                          Craft: <strong>{activeProd.embroideryDetails || 'Tailored Atelier Finish'}</strong>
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
                        <option value={activeProd.neckDesign || 'Original Atelier Design'}>
                          {activeProd.neckDesign || 'Original Atelier Design'}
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

                  <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={s1Urgent}
                      onChange={(e) => setS1Urgent(e.target.checked)}
                      className="rounded border-[#E8E4DC]"
                    />
                    <span>Priority Urgent Stitching (cuts ~3 days · +₹450 express atelier priority)</span>
                  </label>

                  {/* Summary + Add to Cart */}
                  <div className="p-4 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-4 text-xs text-[#6B6862] dark:text-[#A39F97]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-[#8C1D2F]" />
                          Est. Delivery: <strong>~{s1Days} days</strong>
                        </span>
                        <span>
                          Stitch Fee Note: <strong>{s1StitchCharge > 0 ? `+${formatINR(s1StitchCharge)} Priority/Custom` : 'Included'}</strong>
                        </span>
                      </div>
                      <div className="font-mono-tabular text-xl font-bold text-[#141413] dark:text-[#F5F3EE]">
                        {formatINR(activeProd.priceBreakdown.unitTotal + (s1Urgent ? 450 : 0))}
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

        {/* ================= SERVICE 2 ================= */}
        {tab === 'your_design' && (
          <div className="space-y-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <form
                onSubmit={handleSubmitCustomDesign}
                className="lg:col-span-7 p-4 sm:p-6 rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5 text-xs min-w-0"
              >
                <div className="space-y-1 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                    Service 02 · Bespoke Creation
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold">
                    Your Design, We Stitch
                  </h2>
                  <p className="text-[#6B6862] dark:text-[#A39F97]">
                    Bring your imagination to life. Upload reference photos, share measurements, and receive a transparent master-tailor quote.
                  </p>
                </div>

                {/* Upload Dress Photos */}
                <div className="space-y-2">
                  <label className="block font-semibold">Upload Dress Reference Photos (Up to 6 · JPEG/PNG/WebP)</label>
                  <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-[#D4CEC4] dark:border-[#2E2E35] rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] hover:border-[#8C1D2F] cursor-pointer transition-colors text-center">
                    <Camera className="w-6 h-6 text-[#8C1D2F] mb-1.5" />
                    <span className="font-semibold text-sm">
                      {s2Uploading ? 'Uploading photos...' : 'Click to upload sketches or reference photos'}
                    </span>
                    <span className="text-[11px] text-[#6B6862] mt-0.5">
                      Max 5MB per photo · Private to you and ZENZE tailors
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={handleUploadCustomImage}
                      className="hidden"
                    />
                  </label>

                  {s2Images.length > 0 && (
                    <div className="grid grid-cols-2 min-[380px]:grid-cols-3 sm:grid-cols-6 gap-2.5 pt-2">
                      {s2Images.map((url, idx) => (
                        <div key={`${url}-${idx}`} className="relative aspect-square rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C]">
                          <SmartImage src={url} alt={`Reference ${idx + 1}`} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setS2Images((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label="Remove reference image"
                            className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-white hover:bg-[#DC2626] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold mb-1">Dress Type *</label>
                    <select
                      value={s2DressType}
                      onChange={(e) => setS2DressType(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    >
                      {dressTypeOptions.map((dt) => (
                        <option key={dt} value={dt}>
                          {dt} (Est. Base {formatINR(fashionConfig.customDressTypeRates?.[dt] || fashionConfig.customStitchingBasePrice)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Fabric Preference</label>
                    <input
                      type="text"
                      value={s2Fabric}
                      onChange={(e) => setS2Fabric(e.target.value)}
                      placeholder="e.g. Raw Silk, Organza, Cotton Mulmul"
                      className="w-full px-3 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Colour Preference</label>
                  <input
                    type="text"
                    value={s2Color}
                    onChange={(e) => setS2Color(e.target.value)}
                    placeholder="e.g. Deep Crimson Wine with Antique Gold Borders"
                    className="w-full px-3 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Design Description *</label>
                  <textarea
                    rows={3}
                    required
                    value={s2Description}
                    onChange={(e) => setS2Description(e.target.value)}
                    placeholder="Describe silhouette, neckline, embroidery density, flare, slit details..."
                    className="w-full px-3 py-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block font-semibold">Measurements (Inches)</label>
                  <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(
                      [
                        ['chest', 'Bust / Chest'],
                        ['waist', 'Waist'],
                        ['hips', 'Hips'],
                        ['shoulder', 'Shoulder'],
                        ['sleeveLength', 'Sleeve Length'],
                        ['dressLength', 'Total Length'],
                        ['armhole', 'Armhole'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <div key={k}>
                        <label className="block text-[11px] text-[#6B6862] mb-1">{lbl}</label>
                        <input
                          type="text"
                          value={s2Measurements[k]}
                          onChange={(e) =>
                            setS2Measurements((prev) => ({ ...prev, [k]: e.target.value }))
                          }
                          placeholder="e.g. 34"
                          className="w-full px-2.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Special Instructions</label>
                  <textarea
                    rows={2}
                    value={s2SpecialNotes}
                    onChange={(e) => setS2SpecialNotes(e.target.value)}
                    placeholder="Concealed side zip, padded bodice, extra seam margin..."
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>

                <div className="p-4 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      Estimated Starting Stitching Fee · ~{fashionConfig.customStitchingEstimatedDays} days
                    </div>
                    <div className="font-mono-tabular text-xl font-bold text-[#8C1D2F] dark:text-[#E06D7E]">
                      {formatINR(estimatedCustomStitchPrice)}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={s2Submitting}
                    className="w-full sm:w-auto min-h-[44px] px-6 py-3 rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {s2Submitting ? 'Submitting Request...' : 'Submit Custom Design Request'}
                  </button>
                </div>
              </form>

              {/* Right Column: Live Requests Tracker */}
              <div className="lg:col-span-5 space-y-4">
                <h3 className="font-display text-xl font-semibold">
                  Your Custom Design Submissions ({myCustomRequests.length})
                </h3>
                {!customerUser ? (
                  <div className="p-6 rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3 text-xs">
                    <p className="text-[#6B6862] dark:text-[#A39F97]">
                      Sign in to track your uploaded custom dress photos, tailor quotes, and stitching progress.
                    </p>
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="px-4 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-semibold cursor-pointer"
                    >
                      Sign In / Register
                    </button>
                  </div>
                ) : myCustomRequests.length === 0 ? (
                  <div className="p-6 rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
                    You haven't submitted a custom dress sketch/photo yet. Fill the form to receive a master tailor quote.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {myCustomRequests.map((req) => (
                      <div
                        key={req.id}
                        className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular font-bold">{req.requestNumber}</span>
                          <span className="px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228] font-semibold text-[11px]">
                            {req.status}
                          </span>
                        </div>
                        <div className="font-semibold text-sm">{req.dressType}</div>
                        <p className="text-[#6B6862] dark:text-[#A39F97] line-clamp-2">{req.description}</p>
                        {req.referenceImages.length > 0 && (
                          <div className="flex gap-1.5 pt-1">
                            {req.referenceImages.map((img, i) => (
                              <SmartImage
                                key={i}
                                src={img}
                                alt="Design ref"
                                className="w-10 h-10 rounded object-cover border border-[#E8E4DC]"
                              />
                            ))}
                          </div>
                        )}
                        <div className="flex items-center justify-between pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] font-mono-tabular">
                          <span>
                            {req.quotedPrice !== null ? (
                              <>
                                Quoted Price: <strong className="text-[#16A34A]">{formatINR(req.quotedPrice)}</strong>
                              </>
                            ) : (
                              <>Est. Base: {formatINR(req.estimatedBasePrice)}</>
                            )}
                          </span>
                          <span>~{req.estimatedDeliveryDays} days</span>
                        </div>
                        {req.adminNotes && (
                          <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] text-[11px]">
                            <strong>Tailor / Admin Note:</strong> {req.adminNotes}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= SERVICE 3 ================= */}
        {tab === 'tailor_designs' && (
          <div className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                  Service 03 · Atelier Masterworks
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold">
                  Explore Original Tailor Designs
                </h2>
                <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97]">
                  Browse original couture pieces created and crafted by ZENZE's Admin-approved tailors and designers.
                </p>
              </div>
              <div className="inline-flex flex-wrap rounded-lg p-1 bg-[#EFECE6] dark:bg-[#1B1B20] text-xs w-full sm:w-fit">
                {(['all', 'Womens', 'Mens'] as const).map((dept) => (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setS3DeptFilter(dept)}
                    className={`flex-1 sm:flex-initial min-h-[36px] px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                      s3DeptFilter === dept
                        ? 'bg-[#FFFFFF] dark:bg-[#141416] shadow-xs'
                        : 'text-[#6B6862]'
                    }`}
                  >
                    {dept === 'all' ? 'All Designs' : `${dept}'s`}
                  </button>
                ))}
              </div>
            </div>

            {visibleTailorDesigns.length === 0 ? (
              <div className="p-12 text-center rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-2">
                <p className="font-display text-xl font-semibold">No approved tailor designs published yet</p>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                  Once ZENZE master tailors upload and Admin approves original designs, they will showcase right here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {visibleTailorDesigns.map((design) => (
                  <article
                    key={design.id}
                    className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="aspect-[4/3] bg-[#EFECE6] dark:bg-[#1E1E24] overflow-hidden relative">
                        <SmartImage
                          src={design.images[0] || fashionConfig.stitchImage}
                          alt={design.title}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-[#141413]/85 text-white text-[11px] font-medium">
                          By {design.tailorName}
                        </span>
                      </div>
                      <div className="p-5 space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
                          <span>{design.department} · {design.dressType}</span>
                          <span className="font-mono-tabular">{design.designCode}</span>
                        </div>
                        <h3 className="font-display text-xl font-semibold">{design.title}</h3>
                        <p className="text-xs text-[#6B6862] dark:text-[#A39F97] line-clamp-2">
                          {design.description}
                        </p>
                        {design.fabricInfo && (
                          <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                            Fabric: <strong>{design.fabricInfo}</strong>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="px-5 pb-5 space-y-3">
                      <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] flex items-baseline justify-between text-xs">
                        <div>
                          <div className="text-[11px] text-[#6B6862]">
                            Fabric {formatINR(design.startingPrice)} + Stitch {formatINR(design.stitchingCharges)}
                          </div>
                          <div className="font-mono-tabular text-base font-bold">
                            Total {formatINR(design.startingPrice + design.stitchingCharges)}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono-tabular text-[#6B6862]">
                          ~{design.estimatedDeliveryDays} days
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setBookingModalDesign(design)}
                        className="w-full py-2.5 px-4 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        {design.customizationAvailable ? 'Customize & Book Stitching' : 'Request This Design'}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {/* My Tailor Design Bookings */}
            {customerUser && myTailorBookings.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-[#E8E4DC] dark:border-[#27272C]">
                <h3 className="font-display text-xl font-semibold">
                  Your Tailor Design Bookings ({myTailorBookings.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {myTailorBookings.map((bk) => (
                    <div
                      key={bk.id}
                      className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-tabular font-bold">{bk.bookingNumber}</span>
                        <span className="px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228] font-semibold">
                          {bk.status}
                        </span>
                      </div>
                      <div className="font-semibold text-sm">{bk.designTitle}</div>
                      <div className="text-[#6B6862]">
                        Tailor: {bk.tailorName} · Booked {formatDate(bk.createdAt)}
                      </div>
                      <div className="font-mono-tabular font-semibold">
                        {formatINR(bk.totalPrice)} · Est. {bk.estimatedDeliveryDays} days
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Tailor Design Booking Modal */}
      {bookingModalDesign && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitTailorBooking}
            className="w-full max-w-lg my-auto rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-4 text-xs max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#8C1D2F]">
                  Commission {bookingModalDesign.tailorName}'s Design
                </div>
                <h3 className="font-display text-xl font-semibold break-words">{bookingModalDesign.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setBookingModalDesign(null)}
                className="min-h-[34px] px-2 text-[#6B6862] hover:text-[#141413] cursor-pointer shrink-0"
              >
                Close
              </button>
            </div>

            <div>
              <label className="block font-semibold mb-1">Colour Preference</label>
              <input
                type="text"
                value={bookingColor}
                onChange={(e) => setBookingColor(e.target.value)}
                placeholder="Keep original colour or specify shade"
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 gap-2.5">
              {(
                [
                  ['chest', 'Chest (in)'],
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
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block font-semibold mb-1">Customization Instructions</label>
              <textarea
                rows={2}
                value={bookingNotes}
                onChange={(e) => setBookingNotes(e.target.value)}
                placeholder="Sleeve adjustments, neckline preference, event date..."
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <div>
                <div className="text-[11px] text-[#6B6862]">
                  Est. {bookingModalDesign.estimatedDeliveryDays} days delivery
                </div>
                <div className="font-mono-tabular text-base font-bold">
                  {formatINR(bookingModalDesign.startingPrice + bookingModalDesign.stitchingCharges)}
                </div>
              </div>
              <button
                type="submit"
                disabled={bookingSubmitting}
                className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#8C1D2F] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{bookingSubmitting ? 'Submitting...' : 'Confirm Tailor Request'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
