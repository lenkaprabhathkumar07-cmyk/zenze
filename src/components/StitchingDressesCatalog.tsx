import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  Scissors,
  Search,
  Tag,
  X,
} from 'lucide-react';
import { CustomerTaskUnlockPanel } from './CustomerTaskUnlockPanel';
import { SmartImage } from './SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatDate, formatINR } from '../lib/format';
import type { TailorDesignBookingRecord, TailorDesignRecord } from '../shared/types';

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

  // Request Form Modal State
  const [orderDesign, setOrderDesign] = useState<TailorDesignRecord | null>(null);
  const [pricingMode, setPricingMode] = useState<'normal' | 'task_completion'>('normal');
  const [taskSessionKey, setTaskSessionKey] = useState('');
  const [challengeDesign, setChallengeDesign] = useState<TailorDesignRecord | null>(null);
  const [unlockMap, setUnlockMap] = useState<
    Record<number, { unlocked: boolean; sessionKey: string; specialPrice?: number | null }>
  >({});
  const [modalImageIdx, setModalImageIdx] = useState(0);
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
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
        setDesigns(res.designs);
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

  const openOrderForm = (
    design: TailorDesignRecord,
    mode: 'normal' | 'task_completion' = 'normal'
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
    setFullName(customerUser?.name || '');
    setAge('');
    setPhone(customerUser?.phone || '');
    setEmail(customerUser?.email || '');
    setSelectedSize('');
    setClientKey(reqKey);
    setFormError(null);
    setOrderDesign(design);
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderDesign || submitting) return;

    const cleanName = fullName.trim();
    const ageNum = Number(age);
    const cleanPhone = phone.trim();
    const phoneDigits = cleanPhone.replace(/\D/g, '');
    const cleanEmail = email.trim();

    if (cleanName.length < 2) {
      setFormError('Please enter your Name (at least 2 characters).');
      return;
    }
    if (!Number.isInteger(ageNum) || ageNum < 1 || ageNum > 120) {
      setFormError('Please enter a valid Age between 1 and 120.');
      return;
    }
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      setFormError('Please enter a valid Phone Number (10 to 15 digits).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setFormError('Please enter a valid Email address.');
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
          fullName: cleanName,
          age: ageNum,
          phone: cleanPhone,
          email: cleanEmail,
          selectedSize,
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

  return (
    <div className="space-y-8">
      {/* Search, Design Type Filter & Price Sort */}
      {!compact && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search stitching designs, fabrics, styles..."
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
              <p className="font-semibold">Your Request Has Been Submitted!</p>
              <p>
                Our ZENZE Customer Care team will contact you within 12 hours to discuss your dress order and confirm the details. Please wait for our call.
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleDesigns.map((design) => {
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
                      Custom Stitching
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
                            alt={`${design.title} photo ${idx + 1}`}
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
                        <span>{design.categoryName || design.dressType}</span>
                      </span>
                      <span className="font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                        {design.designCode}
                      </span>
                    </div>

                    <h3 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      {design.title}
                    </h3>

                    {design.description && (
                      <p className="text-xs text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
                        {design.description}
                      </p>
                    )}

                    {(design.fabricType || design.fabricInfo || design.stitchingDetails) && (
                      <div className="p-3 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC]/80 dark:border-[#27272C] space-y-1.5 text-[11px]">
                        {(design.fabricType || design.fabricInfo) && (
                          <div className="flex items-start gap-1.5">
                            <Layers className="w-3.5 h-3.5 text-[#141413] dark:text-[#F5F3EE] shrink-0 mt-0.5" />
                            <span>
                              <strong>Fabric:</strong>{' '}
                              {[design.fabricType, design.fabricInfo].filter(Boolean).join(' — ')}
                            </span>
                          </div>
                        )}
                        {design.stitchingDetails && (
                          <div className="flex items-start gap-1.5">
                            <Scissors className="w-3.5 h-3.5 text-[#141413] dark:text-[#F5F3EE] shrink-0 mt-0.5" />
                            <span>
                              <strong>Details:</strong> {design.stitchingDetails}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 pb-5 space-y-3">
                  <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] flex items-end justify-between gap-2 text-xs">
                    <div>
                      <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                        Dress Price
                      </div>
                      <div className="font-mono-tabular text-lg font-bold text-[#141413] dark:text-[#F5F3EE]">
                        {formatINR(totalQuoted)}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97] shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                      <span>~{design.estimatedDeliveryDays} days</span>
                    </span>
                  </div>

                  {existingReq ? (
                    <div className="w-full py-2.5 px-3 rounded-lg border border-[#16A34A]/40 bg-[#DCFCE7]/50 dark:bg-[#14532D]/30 text-center text-xs font-semibold text-[#141413] dark:text-[#BBF7D0]">
                      Requested ({existingReq.bookingNumber}) · {existingReq.status}
                    </div>
                  ) : hasUnlockOffer && specialPrice !== null ? (
                    <div className="space-y-2">
                      {isUnlocked ? (
                        <button
                          type="button"
                          onClick={() => openOrderForm(design, 'task_completion')}
                          className="w-full min-h-[42px] py-2.5 px-4 rounded-lg bg-[#8C1D2F] text-white hover:bg-[#731625] text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Order at ZENZE UNLOCK Price ({formatINR(specialPrice)})
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setChallengeDesign(design)}
                          className="w-full min-h-[42px] py-2.5 px-4 rounded-lg bg-[#8C1D2F] text-white hover:bg-[#731625] text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Start ZENZE Unlock ({formatINR(specialPrice)})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openOrderForm(design, 'normal')}
                        className="w-full min-h-[38px] py-2 px-4 rounded-lg border border-[#141413] dark:border-[#F5F3EE] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#141413] hover:text-white dark:hover:bg-[#F5F3EE] dark:hover:text-[#141413] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Order ({formatINR(totalQuoted)})
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openOrderForm(design, 'normal')}
                      className="w-full min-h-[42px] py-2.5 px-4 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#8C1D2F] dark:hover:text-white text-xs font-semibold transition-colors cursor-pointer"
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
              Submitted requests are reviewed by ZENZE Customer Care before any order is confirmed.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {myRequests.map((bk) => {
              const effectivePrice =
                bk.agreedPrice && bk.agreedPrice > 0 ? bk.agreedPrice : bk.totalPrice;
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
                        {bk.selectedSize ? ` · Size: ${bk.selectedSize}` : ''}
                      </div>
                      <div className="font-mono-tabular font-semibold mt-0.5">
                        {bk.agreedPrice && bk.agreedPrice > 0 ? 'Agreed Price: ' : 'Price: '}
                        {formatINR(effectivePrice)}
                      </div>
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

      {/* Stitching Order Request Modal */}
      {orderDesign && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitRequest}
            noValidate
            className="w-full max-w-lg my-auto rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 sm:p-6 space-y-4 text-xs max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                  Stitching Order Request
                </div>
                <h3 className="font-display text-xl font-semibold break-words">
                  {orderDesign.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOrderDesign(null)}
                aria-label="Close modal"
                className="min-h-[34px] px-2 text-[#6B6862] hover:text-[#141413] dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] flex items-center gap-3">
              <div className="w-16 h-20 rounded-lg overflow-hidden bg-[#EFECE6] shrink-0">
                <SmartImage
                  src={orderDesign.images[modalImageIdx] || orderDesign.images[0] || fashionConfig.stitchImage}
                  alt={orderDesign.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="font-semibold">{orderDesign.categoryName || orderDesign.dressType}</div>
                <div className="font-mono-tabular font-bold text-sm">
                  Price:{' '}
                  {formatINR(
                    pricingMode === 'task_completion' && orderDesign.taskCompletionPrice != null
                      ? Number(orderDesign.taskCompletionPrice)
                      : Number(orderDesign.totalPrice || 0) > 0
                        ? Number(orderDesign.totalPrice)
                        : Number(orderDesign.fabricPrice ?? orderDesign.startingPrice ?? 0) +
                            Number(orderDesign.stitchingCharges || 0)
                  )}
                </div>
                <div className="text-[11px] text-[#6B6862]">
                  Est. {orderDesign.estimatedDeliveryDays} days stitching
                </div>
              </div>
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1" htmlFor="stitch-cat-name">
                  Name <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="stitch-cat-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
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
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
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
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1" htmlFor="stitch-cat-email">
                  Email <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="stitch-cat-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="font-semibold">
                  Size <span className="font-normal text-[#6B6862]">(Optional)</span>
                </label>
                {selectedSize && (
                  <button
                    type="button"
                    onClick={() => setSelectedSize('')}
                    className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] underline cursor-pointer"
                  >
                    Clear size
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {(['S', 'M', 'L', 'XL', 'XXL'] as const).map((sz) => {
                  const active = selectedSize === sz;
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setSelectedSize((prev) => (prev === sz ? '' : sz))}
                      className={`min-w-[48px] min-h-[38px] px-3.5 py-1.5 rounded-lg border font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'border-[#141413] bg-[#141413] text-white dark:border-[#F5F3EE] dark:bg-[#F5F3EE] dark:text-[#141413]'
                          : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]'
                      }`}
                    >
                      {sz}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
              Submitting this request does not confirm an order or collect payment. Admin creates the actual order only after our team speaks with you and confirms the details.
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => setOrderDesign(null)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] font-semibold cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{submitting ? 'Submitting...' : 'Order Confirm'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmationOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-6 space-y-4 text-center shadow-xl">
            <div className="w-12 h-12 rounded-full bg-[#DCFCE7] dark:bg-[#14532D] text-[#15803D] dark:text-[#86EFAC] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <h3 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Your Request Has Been Submitted!
            </h3>

            <p className="text-sm text-[#57544F] dark:text-[#D6D1C7] leading-relaxed">
              Our ZENZE Customer Care team will contact you within 12 hours to discuss your dress order and confirm the details.
            </p>
            <p className="text-sm font-medium text-[#141413] dark:text-[#F5F3EE]">
              Please wait for our call.
            </p>

            {lastSubmitted && (
              <div className="p-3 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-xs space-y-1 text-left">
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
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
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
    </div>
  );
}
