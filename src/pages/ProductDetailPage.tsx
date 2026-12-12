import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  GitCompareArrows,
  Heart,
  RotateCw,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { CustomerTaskUnlockPanel, type TaskSessionProgressMeta } from '../components/CustomerTaskUnlockPanel';
import { ProductCard } from '../components/ProductCard';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatDate, formatINR } from '../lib/format';
import type {
  CustomerPriceBreakdown,
  Product,
  ProductReviewRecord,
  ProductReviewSummary,
  ProductViewSlot,
  ReviewEligibilityPurchase,
} from '../shared/types';

function getOrCreateVisitorKey(): string {
  try {
    let key = window.localStorage.getItem('zenze_task_session_id') || '';
    if (!key) {
      key = `zk_vis_${Math.random().toString(36).slice(2, 12)}`;
      window.localStorage.setItem('zenze_task_session_id', key);
    }
    return key;
  } catch {
    return '';
  }
}

export function ProductDetailPage({ slug }: { slug: string }) {
  const {
    navigate,
    products,
    sizes,
    addToCart,
    wishlistIds,
    toggleWishlist,
    compareIds,
    toggleCompare,
    customerUser,
    customerToken,
    setAuthModalOpen,
    recentlyViewedIds,
    recordRecentlyViewed,
    pricingAddons,
    showToast,
  } = useStore();
  const [product, setProduct] = useState<Product | null>(() => products.find((p) => p.slug === slug) || null);
  const [loading, setLoading] = useState(!product);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [sizeError, setSizeError] = useState<string | null>(null);
  const sizeSectionRef = useRef<HTMLDivElement | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [urgentStitching, setUrgentStitching] = useState(false);
  const [premiumPackaging, setPremiumPackaging] = useState(false);
  const [customizationNotes, setCustomizationNotes] = useState('');
  const [liveBreakdown, setLiveBreakdown] = useState<CustomerPriceBreakdown | null>(null);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [purchaseOption, setPurchaseOption] = useState<'normal' | 'special'>('normal');
  const [manualOptionChosen, setManualOptionChosen] = useState(false);
  const [taskUnlocked, setTaskUnlocked] = useState(false);
  const [taskSessionKey, setTaskSessionKey] = useState<string>('');
  const [specialPriceValue, setSpecialPriceValue] = useState<number | null>(null);
  const [challengeProgress, setChallengeProgress] = useState<TaskSessionProgressMeta>({
    approvedCount: 0,
    totalRequired: 6,
    hasStarted: false,
  });
  const [launchChallengeKey, setLaunchChallengeKey] = useState(0);
  const taskPanelContainerRef = useRef<HTMLDivElement | null>(null);
  const [activeStudioSlot, setActiveStudioSlot] = useState<ProductViewSlot | null>(null);
  const [turntableDeg, setTurntableDeg] = useState(0);

  // Reviews state
  const [reviewSummary, setReviewSummary] = useState<ProductReviewSummary | null>(null);
  const [reviews, setReviews] = useState<ProductReviewRecord[]>([]);
  const [eligiblePurchases, setEligiblePurchases] = useState<ReviewEligibilityPurchase[]>([]);
  const [selectedOrderItemId, setSelectedOrderItemId] = useState<number>(0);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewPhotos, setReviewPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);

  // You May Also Like recommendations
  const [recommendedProducts, setRecommendedProducts] = useState<Product[]>([]);
  const [recommendBasis, setRecommendBasis] = useState<string>('');
  const recentlyViewedIdsRef = useRef<number[]>(recentlyViewedIds);
  recentlyViewedIdsRef.current = recentlyViewedIds;

  const handleTaskUnlockChange = useCallback(
    (
      unlocked: boolean,
      sessionKey: string,
      specialPrice?: number | null,
      progressMeta?: TaskSessionProgressMeta
    ) => {
      setTaskUnlocked(unlocked);
      setTaskSessionKey(sessionKey);
      if (typeof specialPrice === 'number') {
        setSpecialPriceValue(specialPrice);
      }
      if (progressMeta) {
        setChallengeProgress(progressMeta);
      }
      if ((unlocked || progressMeta?.hasStarted) && !manualOptionChosen) {
        setPurchaseOption('special');
      }
    },
    [manualOptionChosen]
  );

  const loadReviews = useCallback(
    async (targetSlug: string) => {
      try {
        const res = await apiRequest<{
          summary: ProductReviewSummary;
          reviews: ProductReviewRecord[];
          eligiblePurchases: ReviewEligibilityPurchase[];
        }>(`/api/products/${encodeURIComponent(targetSlug)}/reviews`, {
          token: customerToken || undefined,
        });
        setReviewSummary(res.summary);
        setReviews(res.reviews || []);
        const elig = res.eligiblePurchases || [];
        setEligiblePurchases(elig);
        setSelectedOrderItemId(elig[0]?.orderItemId || 0);
      } catch {
        // non-blocking
      }
    },
    [customerToken]
  );

  useEffect(() => {
    setLoading(true);
    setTaskUnlocked(false);
    setTaskSessionKey('');
    setPurchaseOption('normal');
    setManualOptionChosen(false);
    setSpecialPriceValue(null);
    setChallengeProgress({ approvedCount: 0, totalRequired: 6, hasStarted: false });
    setLaunchChallengeKey(0);
    setActiveStudioSlot(null);
    setTurntableDeg(0);
    setReviewSummary(null);
    setReviews([]);
    setEligiblePurchases([]);
    setReviewPhotos([]);
    setReviewTitle('');
    setReviewComment('');
    apiRequest<{ product: Product }>(`/api/products/${encodeURIComponent(slug)}`)
      .then((res) => {
        setProduct(res.product);
        if (res.product.reviewSummary) {
          setReviewSummary(res.product.reviewSummary);
        }
        recordRecentlyViewed(res.product.id);
        setSelectedVariantIdx(0);
        setSelectedImageIdx(0);
        setSelectedSize('');
        setSizeError(null);

        const visitorKey = getOrCreateVisitorKey();
        apiRequest(`/api/products/${encodeURIComponent(slug)}/view`, {
          method: 'POST',
          token: customerToken || undefined,
          body: { visitorKey },
        }).catch(() => {});

        const viewedParam = recentlyViewedIdsRef.current.join(',');
        apiRequest<{ products: Product[]; basisSummary: string }>(
          `/api/recommendations?productId=${res.product.id}&viewedIds=${encodeURIComponent(viewedParam)}&visitorKey=${encodeURIComponent(visitorKey)}&limit=4`,
          { token: customerToken || undefined }
        )
          .then((rec) => {
            setRecommendedProducts(rec.products || []);
            setRecommendBasis(rec.basisSummary || '');
          })
          .catch(() => {});
      })
      .catch(() => setProduct(null))
      .finally(() => setLoading(false));
  }, [slug, recordRecentlyViewed, customerToken]);

  useEffect(() => {
    loadReviews(slug);
  }, [slug, loadReviews]);

  const activeVariant = useMemo(() => {
    if (!product) return null;
    return product.variants[selectedVariantIdx] || product.variants[0] || null;
  }, [product, selectedVariantIdx]);

  const hasTasksOffer = Boolean(
    product &&
      product.tasksEnabled &&
      product.taskCompletionPrice != null &&
      product.taskCompletionPrice > 0 &&
      product.taskCompletionPrice < Number(product.priceBreakdown?.unitTotal ?? 0)
  );

  // Recalculate price breakdown dynamically from backend pricing engine when colour/qty/options/task unlock change
  useEffect(() => {
    if (!product || !activeVariant) return;
    const shouldApplyTaskSession = Boolean(
      hasTasksOffer && purchaseOption === 'special' && taskUnlocked && taskSessionKey
    );
    apiRequest<{ items: Array<{ breakdown: CustomerPriceBreakdown }> }>('/api/pricing/preview', {
      method: 'POST',
      token: customerToken || undefined,
      body: {
        items: [
          {
            productId: product.id,
            variantId: activeVariant.id,
            sizeCode: selectedSize || activeVariant.inventory[0]?.sizeCode || '',
            quantity,
            urgentStitching,
            premiumPackaging,
            taskSessionKey: shouldApplyTaskSession ? taskSessionKey : undefined,
          },
        ],
        deliveryMode: 'standard',
      },
    })
      .then((res) => {
        if (res.items?.[0]?.breakdown) setLiveBreakdown(res.items[0].breakdown);
      })
      .catch(() => {});
  }, [
    product,
    activeVariant,
    selectedSize,
    quantity,
    urgentStitching,
    premiumPackaging,
    customerToken,
    hasTasksOffer,
    purchaseOption,
    taskUnlocked,
    taskSessionKey,
  ]);

  const handleSelectColor = (idx: number) => {
    setSelectedVariantIdx(idx);
    setSelectedImageIdx(0);
    setActiveStudioSlot(null);
    setSizeError(null);
    const v = product?.variants[idx];
    if (v && selectedSize) {
      const stillValid = v.inventory.find(
        (i) => i.sizeCode === selectedSize && (product?.productType === 'custom_stitching' || i.stockQty > 0)
      );
      if (!stillValid) {
        setSelectedSize('');
      }
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 animate-pulse">
          <div className="lg:col-span-7 aspect-[3/4] rounded-xl bg-[#E8E4DC] dark:bg-[#1E1E24]" />
          <div className="lg:col-span-5 space-y-4">
            <div className="h-8 w-3/4 bg-[#E8E4DC] dark:bg-[#1E1E24] rounded" />
            <div className="h-6 w-1/3 bg-[#E8E4DC] dark:bg-[#1E1E24] rounded" />
            <div className="h-48 bg-[#E8E4DC] dark:bg-[#1E1E24] rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center">
        <h1 className="font-display text-3xl font-semibold mb-3">Design Not Found</h1>
        <p className="text-sm text-[#6B6862] dark:text-[#A39F97] mb-6">
          This piece may have been archived or moved to a private collection.
        </p>
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="px-5 py-2.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
        >
          Return to Shop
        </button>
      </div>
    );
  }

  const galleryImages =
    activeVariant && activeVariant.images.length > 0
      ? activeVariant.images
      : product.primaryImages;
  const studioViews = Array.isArray(product.generatedViews) ? product.generatedViews : [];
  const activeStudioView = activeStudioSlot
    ? studioViews.find((v) => v.slot === activeStudioSlot) || null
    : null;
  const frontBackTurntableUrl =
    studioViews.length > 0
      ? turntableDeg >= 90 && turntableDeg <= 270
        ? studioViews.find((v) => v.slot === 'back')?.imageUrl ||
          studioViews[0]?.imageUrl ||
          galleryImages[0]
        : studioViews.find((v) => v.slot === 'front')?.imageUrl ||
          studioViews[0]?.imageUrl ||
          galleryImages[0]
      : galleryImages[selectedImageIdx] || '';

  const mainImage =
    activeStudioSlot === 'turntable'
      ? frontBackTurntableUrl
      : activeStudioView?.imageUrl || galleryImages[selectedImageIdx] || galleryImages[0] || '';

  const breakdown = liveBreakdown || product.priceBreakdown;
  const isCustom = product.productType === 'custom_stitching';
  const variantInventory = activeVariant?.inventory || [];
  const availableVariantSizes = variantInventory.filter((i) => isCustom || i.stockQty > 0);
  const selectedInv = selectedSize ? variantInventory.find((i) => i.sizeCode === selectedSize) : undefined;
  const stockCount = selectedInv?.stockQty ?? 0;
  const isAllOutOfStock = !isCustom && availableVariantSizes.length === 0;
  const hasValidSizeSelected = Boolean(
    selectedSize && selectedInv && (isCustom || selectedInv.stockQty > 0)
  );
  const isOutOfStock = isAllOutOfStock;
  const isWishlisted = wishlistIds.includes(product.id);
  const isCompared = compareIds.includes(product.id);
  const isSpecialUnlocked = Boolean(
    hasTasksOffer && purchaseOption === 'special' && taskUnlocked && breakdown.taskSpecialPriceApplied
  );
  const effectiveSpecialUnitPrice = specialPriceValue ?? product.taskCompletionPrice ?? null;

  const handleReviewPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !customerToken) return;
    if (reviewPhotos.length + files.length > 5) {
      showToast('You can upload up to 5 review photos.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read image'));
          reader.readAsDataURL(file);
        });
        const res = await apiRequest<{ url: string }>('/api/reviews/upload-photo', {
          method: 'POST',
          token: customerToken,
          body: { dataUrl, fileName: file.name },
        });
        uploadedUrls.push(res.url);
      }
      setReviewPhotos((prev) => [...prev, ...uploadedUrls].slice(0, 5));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload review photo.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) {
      setAuthModalOpen(true);
      return;
    }
    setSubmittingReview(true);
    try {
      const res = await apiRequest<{ review: ProductReviewRecord; summary: ProductReviewSummary }>(
        `/api/products/${encodeURIComponent(slug)}/reviews`,
        {
          method: 'POST',
          token: customerToken,
          body: {
            orderItemId: selectedOrderItemId || undefined,
            rating: reviewRating,
            title: reviewTitle.trim(),
            comment: reviewComment.trim(),
            photoUrls: reviewPhotos,
          },
        }
      );
      setReviewSummary(res.summary);
      setReviews((prev) => [res.review, ...prev]);
      setEligiblePurchases((prev) => prev.filter((p) => p.orderItemId !== selectedOrderItemId));
      setReviewTitle('');
      setReviewComment('');
      setReviewPhotos([]);
      setReviewRating(5);
      showToast('Thank you! Your verified review has been published.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to publish review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleAdd = (goCheckout: boolean) => {
    if (!activeVariant || isAllOutOfStock) return;
    if (!hasValidSizeSelected) {
      setSizeError('Please select your size before adding to cart or ordering.');
      showToast('Please select a size first.');
      sizeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setSizeError(null);
    addToCart({
      product,
      variantId: activeVariant.id,
      colorName: activeVariant.colorName,
      colorImage: mainImage,
      sizeCode: selectedSize,
      quantity,
      fabricSelected: product.fabricName,
      urgentStitching,
      premiumPackaging,
      customizationNotes,
      taskSessionKey: isSpecialUnlocked && taskSessionKey ? taskSessionKey : undefined,
    });
    if (goCheckout) navigate('/cart');
  };

  const studioStageStyle: React.CSSProperties =
    activeStudioSlot === 'turntable'
      ? { transform: `perspective(1100px) rotateY(${turntableDeg <= 180 ? turntableDeg * 0.14 : (turntableDeg - 360) * 0.14}deg)` }
      : activeStudioSlot === 'detail'
        ? { transform: 'scale(1.22)', transformOrigin: 'center center' }
        : activeStudioSlot === 'side'
          ? { transform: 'scale(1.06) translateX(2%)' }
          : {};

  return (
    <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-12">
      <button
        type="button"
        onClick={() => navigate('/shop')}
        className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-[#6B6862] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] mb-5 sm:mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Collection</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left: Colour-Specific Gallery & 6-View Studio */}
        <div className="lg:col-span-7 lg:sticky lg:top-24 space-y-4 min-w-0">
          <div className="relative aspect-[3/4] w-full rounded-xl overflow-hidden bg-[#EFECE6] dark:bg-[#18181D] border border-[#E8E4DC] dark:border-[#27272C]">
            <div className="w-full h-full transition-transform duration-300" style={studioStageStyle}>
              <SmartImage
                src={mainImage}
                alt={`${product.name} in ${activeVariant?.colorName || 'Signature'}`}
                className="w-full h-full object-cover"
              />
            </div>
            {activeStudioView && (
              <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded bg-black/75 text-white text-[10px]">
                {activeStudioView.label} · {activeStudioView.caption || 'Derived from uploaded garment photography'}
              </div>
            )}
          </div>

          {activeStudioSlot === 'turntable' && (
            <div className="p-3 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <RotateCw className="w-3.5 h-3.5 text-[#8C1D2F]" />
                  <span>Interactive 360° Front/Back Inspection</span>
                </span>
                <span className="font-mono-tabular">{turntableDeg}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                value={turntableDeg}
                onChange={(e) => setTurntableDeg(Number(e.target.value))}
                className="w-full accent-[#8C1D2F] cursor-pointer"
              />
            </div>
          )}

          {studioViews.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {studioViews.map((sv) => (
                <button
                  key={sv.slot}
                  type="button"
                  onClick={() => setActiveStudioSlot(sv.slot)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                    activeStudioSlot === sv.slot
                      ? 'border-[#8C1D2F] bg-[#8C1D2F] text-white'
                      : 'border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]'
                  }`}
                >
                  {sv.label}
                </button>
              ))}
            </div>
          )}

          {galleryImages.length > 1 && (
            <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
              {galleryImages.map((img, i) => (
                <button
                  key={`${img}-${i}`}
                  type="button"
                  onClick={() => {
                    setActiveStudioSlot(null);
                    setSelectedImageIdx(i);
                  }}
                  className={`w-20 h-24 rounded-lg overflow-hidden border transition-all shrink-0 cursor-pointer ${
                    !activeStudioSlot && i === selectedImageIdx
                      ? 'border-[#8C1D2F] ring-2 ring-[#8C1D2F]/30'
                      : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75 hover:opacity-100'
                  }`}
                >
                  <SmartImage src={img} alt={`View ${i + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="lg:col-span-5 space-y-6 min-w-0">
          <div className="space-y-2 pb-5 border-b border-[#E8E4DC] dark:border-[#27272C]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
              <span>
                {isCustom ? 'Custom Stitching – Made to Order' : 'Ready-to-Ship'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#6B6862] dark:text-[#A39F97]">{product.collectionName}</span>
            </div>

            <h1 className="font-display text-[clamp(1.75rem,3.6vw,2.5rem)] leading-[1.12] font-semibold text-[#141413] dark:text-[#F5F3EE] text-balance break-words">
              {product.name}
            </h1>

            {reviewSummary && reviewSummary.reviewCount > 0 && (
              <a
                href="#customer-reviews"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#141413] dark:text-[#F5F3EE] hover:text-[#8C1D2F] dark:hover:text-[#E06D7E]"
              >
                <Star className="w-4 h-4 fill-[#B45309] text-[#B45309]" />
                <span className="font-mono-tabular font-semibold">{reviewSummary.averageRating.toFixed(1)}</span>
                <span className="text-[#6B6862] dark:text-[#A39F97]">
                  · {reviewSummary.reviewCount} verified {reviewSummary.reviewCount === 1 ? 'review' : 'reviews'}
                </span>
              </a>
            )}

            <div className="flex flex-wrap items-baseline gap-3 pt-1">
              <span className="text-2xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                {formatINR(breakdown.lineTotal)}
              </span>
              {breakdown.originalUnitPrice > breakdown.unitTotal && (
                <span className="text-sm font-mono-tabular text-[#8E8980] line-through">
                  {formatINR(breakdown.originalUnitPrice * quantity)}
                </span>
              )}
              {isSpecialUnlocked ? (
                <span className="text-xs font-semibold text-[#15803D] dark:text-[#86EFAC] tabular-nums">
                  Task Special Price Unlocked
                </span>
              ) : breakdown.discountPercentage > 0 ? (
                <span className="text-xs text-[#16A34A] font-semibold tabular-nums">
                  {breakdown.discountPercentage}% OFF (Save {formatINR(breakdown.discountAmount * quantity)})
                </span>
              ) : null}
            </div>
            {breakdown.appliedOfferTitle && (
              <p className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
                Active Promotion: {breakdown.appliedOfferTitle}
              </p>
            )}

            {isCustom && (
              <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] tabular-nums">
                Pay <strong className="text-[#8C1D2F] dark:text-[#E06D7E]">{breakdown.advancePercentage}% advance ({formatINR(breakdown.advanceAmount)})</strong> now · Remaining balance {formatINR(breakdown.remainingBalance)} prior to dispatch
              </p>
            )}
          </div>

          {/* Admin-Controlled Pricing Choice & Tasks & Games Panel (strictly hidden when disabled) */}
          {hasTasksOffer && effectiveSpecialUnitPrice != null && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6862] dark:text-[#A39F97]">
                  Choose Pricing Option
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setManualOptionChosen(true);
                      setPurchaseOption('normal');
                    }}
                    className={`p-3.5 text-left border rounded-xl transition-colors cursor-pointer ${
                      purchaseOption === 'normal'
                        ? 'border-[#141413] dark:border-[#F5F3EE] bg-[#FFFFFF] dark:bg-[#19191F] ring-1 ring-[#141413] dark:ring-[#F5F3EE]'
                        : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] hover:border-[#8C1D2F]/50'
                    }`}
                  >
                    <div className="text-[10px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
                      Order Directly
                    </div>
                    <div className="font-mono-tabular text-base font-bold text-[#141413] dark:text-[#F5F3EE] mt-0.5">
                      {formatINR(product.priceBreakdown.unitTotal * quantity)}
                    </div>
                    <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                      Normal price · No challenges
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setManualOptionChosen(true);
                      setPurchaseOption('special');
                    }}
                    className={`p-3.5 text-left border rounded-xl transition-colors cursor-pointer ${
                      purchaseOption === 'special'
                        ? 'border-[#8C1D2F] bg-[#8C1D2F]/6 dark:bg-[#8C1D2F]/15 ring-1 ring-[#8C1D2F]'
                        : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] hover:border-[#8C1D2F]/60'
                    }`}
                  >
                    <div className="text-[10px] uppercase tracking-[0.14em] font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                      {taskUnlocked ? 'Special Price Unlocked' : 'Special Challenge Price'}
                    </div>
                    <div className="font-mono-tabular text-base font-bold text-[#141413] dark:text-[#F5F3EE] mt-0.5">
                      {formatINR(effectiveSpecialUnitPrice * quantity)}
                    </div>
                    <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                      {taskUnlocked
                        ? 'All 6 challenges verified'
                        : 'Complete 6 challenges to unlock'}
                    </div>
                  </button>
                </div>
              </div>

              {!taskUnlocked && (
                <button
                  type="button"
                  onClick={() => {
                    setManualOptionChosen(true);
                    setPurchaseOption('special');
                    setLaunchChallengeKey((k) => k + 1);
                    window.setTimeout(() => {
                      taskPanelContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }, 40);
                  }}
                  className="w-full min-h-[46px] py-3 px-5 rounded-lg bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white dark:hover:bg-[#8C1D2F] dark:hover:text-white text-xs font-semibold uppercase tracking-[0.16em] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>
                    {challengeProgress.hasStarted && challengeProgress.totalRequired > 0
                      ? `Play & Unlock Special Price (${challengeProgress.approvedCount}/${challengeProgress.totalRequired} Done)`
                      : `Play & Unlock Special Price (${formatINR(effectiveSpecialUnitPrice * quantity)})`}
                  </span>
                </button>
              )}

              <div ref={taskPanelContainerRef} className={purchaseOption === 'special' ? 'block' : 'hidden'}>
                <CustomerTaskUnlockPanel
                  slug={product.slug}
                  productId={product.id}
                  customerToken={customerToken}
                  autoLaunchKey={launchChallengeKey}
                  onUnlockStateChange={handleTaskUnlockChange}
                />
              </div>
            </div>
          )}

          <p className="text-sm text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
            {product.description}
          </p>

          {/* Amazon-style Real-Photo Colour Variant Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#141413] dark:text-[#F5F3EE]">
                Colour: <span className="text-[#6B6862] dark:text-[#A39F97]">{activeVariant?.colorName}</span>
              </span>
              {activeVariant && activeVariant.priceAdjustment !== 0 && (
                <span className="font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                  {activeVariant.priceAdjustment > 0 ? `+${formatINR(activeVariant.priceAdjustment)}` : formatINR(activeVariant.priceAdjustment)}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {product.variants.map((variant, idx) => {
                const active = idx === selectedVariantIdx;
                const thumb = variant.images[0] || product.primaryImages[0] || '';
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => handleSelectColor(idx)}
                    className={`flex items-center gap-2.5 p-1.5 pr-3 rounded-lg border transition-all cursor-pointer ${
                      active
                        ? 'border-[#141413] dark:border-[#F5F3EE] bg-[#FFFFFF] dark:bg-[#19191F]'
                        : 'border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]/50'
                    }`}
                  >
                    <div className="w-8 h-10 rounded overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                      <SmartImage src={thumb} alt={variant.colorName} className="w-full h-full object-cover" />
                    </div>
                    <div className="text-left">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/20"
                          style={{ backgroundColor: variant.colorHex }}
                        />
                        <span className="text-xs font-medium text-[#141413] dark:text-[#F5F3EE] whitespace-nowrap">
                          {variant.colorName}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Size & Stock Selector */}
          <div
            ref={sizeSectionRef}
            className={`space-y-2.5 p-3.5 rounded-xl border transition-colors ${
              sizeError
                ? 'border-[#DC2626] bg-[#FEF2F2]/60 dark:bg-[#2A1418]/40'
                : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  {isCustom ? 'Select Size / Tailoring Mode' : 'Select Your Size'}
                </span>
                <span className="text-[11px] font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
                  {selectedSize ? `Selected: ${selectedSize}` : 'Required'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowSizeGuide((v) => !v)}
                className="inline-flex items-center gap-1 text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>Size Chart</span>
              </button>
            </div>

            <div className="grid grid-cols-3 min-[400px]:flex min-[400px]:flex-wrap gap-2">
              {(activeVariant?.inventory || []).map((inv) => {
                const disabled = !isCustom && inv.stockQty <= 0;
                const active = selectedSize === inv.sizeCode;
                return (
                  <button
                    key={inv.sizeCode}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    title={disabled ? `${inv.sizeCode} — Out of stock` : `Select size ${inv.sizeCode}`}
                    onClick={() => {
                      setSelectedSize(inv.sizeCode);
                      setSizeError(null);
                      if (!isCustom && inv.stockQty > 0 && quantity > inv.stockQty) {
                        setQuantity(inv.stockQty);
                      }
                    }}
                    className={`min-w-[52px] min-h-[44px] px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg border transition-all relative inline-flex items-center justify-center gap-1.5 ${
                      disabled
                        ? 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] text-[#8E8980] opacity-50 line-through cursor-not-allowed'
                        : active
                          ? 'border-[#141413] bg-[#141413] text-white dark:border-[#F5F3EE] dark:bg-[#F5F3EE] dark:text-[#141413] ring-2 ring-[#8C1D2F] dark:ring-[#E06D7E] ring-offset-1 cursor-pointer'
                          : 'border-[#D9D4CA] dark:border-[#32323A] bg-[#FAF9F7] dark:bg-[#121216] text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] cursor-pointer'
                    }`}
                  >
                    <span>{inv.sizeCode === 'Custom' ? 'Custom Measurements' : inv.sizeCode}</span>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {sizeError && (
              <p role="alert" className="text-xs font-semibold text-[#DC2626] dark:text-[#FCA5A5]">
                {sizeError}
              </p>
            )}

            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              {isAllOutOfStock
                ? `All sizes for ${activeVariant?.colorName} are currently out of stock.`
                : !selectedSize
                  ? availableVariantSizes.length > 0
                    ? `Available sizes: ${availableVariantSizes.map((i) => i.sizeCode).join(', ')}. Choose one to continue.`
                    : 'Choose an option above.'
                  : isCustom
                    ? `Tailored to order (${product.preparationOrStitchingTime}). Exact measurements collected via WhatsApp link after advance payment.`
                    : `${stockCount} pieces in stock for ${activeVariant?.colorName} (Size ${selectedSize})`}
            </p>

            {showSizeGuide && (() => {
              const hasNumericSizes = variantInventory.some((i) => /^\d+$/.test(i.sizeCode));
              const filteredSizes = sizes.filter((s) => {
                if (hasNumericSizes) {
                  return /^\d+$/.test(s.code) || variantInventory.some((i) => i.sizeCode === s.code);
                }
                return !/^\d+$/.test(s.code) && (isCustom || s.code !== 'Custom');
              });
              const chartRows = filteredSizes.length > 0 ? filteredSizes : sizes;
              return (
                <div className="p-3 sm:p-4 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs overflow-x-auto">
                  <table className="w-full min-w-[280px] text-left font-mono-tabular">
                    <thead>
                      <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                        <th className="py-1.5 pr-3">Size</th>
                        <th className="py-1.5 pr-3">{hasNumericSizes ? 'Thigh / Garment' : 'Chest'}</th>
                        <th className="py-1.5 pr-3">Waist</th>
                        <th className="py-1.5">Hip</th>
                      </tr>
                    </thead>
                    <tbody>
                      {chartRows.map((s) => (
                        <tr
                          key={s.code}
                          className={`border-b border-[#E8E4DC]/50 dark:border-[#27272C]/50 last:border-none ${
                            selectedSize === s.code ? 'bg-[#8C1D2F]/10 font-semibold' : ''
                          }`}
                        >
                          <td className="py-1.5 pr-3 font-semibold">{s.code}</td>
                          <td className="py-1.5 pr-3">{s.chestIn}</td>
                          <td className="py-1.5 pr-3">{s.waistIn}</td>
                          <td className="py-1.5">{s.hipIn}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>

          {/* Options & Custom Requests */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center gap-4">
              <label className="text-xs font-medium text-[#141413] dark:text-[#F5F3EE]">Quantity</label>
              <div className="inline-flex items-center border border-[#E8E4DC] dark:border-[#27272C] rounded-lg bg-[#FFFFFF] dark:bg-[#16161A]">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="min-w-[40px] min-h-[40px] px-3 py-1.5 text-sm cursor-pointer"
                >
                  −
                </button>
                <span className="px-3 py-1.5 text-xs font-mono-tabular">{quantity}</span>
                <button
                  type="button"
                  onClick={() =>
                    setQuantity((q) =>
                      Math.min(isCustom ? 5 : selectedSize ? Math.max(1, stockCount) : 5, q + 1)
                    )
                  }
                  className="min-w-[40px] min-h-[40px] px-3 py-1.5 text-sm cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            {pricingAddons.hasPremiumPackaging && (
              <label className="flex items-center gap-2.5 text-xs text-[#57544F] dark:text-[#B5B0A8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={premiumPackaging}
                  onChange={(e) => setPremiumPackaging(e.target.checked)}
                  className="rounded border-[#E8E4DC] accent-[#8C1D2F]"
                />
                <span>Add Luxury Keepsake Garment Box</span>
              </label>
            )}

            {isCustom && (
              <>
                {pricingAddons.hasUrgentStitching && (
                  <label className="flex items-center gap-2.5 text-xs text-[#57544F] dark:text-[#B5B0A8] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={urgentStitching}
                      onChange={(e) => setUrgentStitching(e.target.checked)}
                      className="rounded border-[#E8E4DC] accent-[#8C1D2F]"
                    />
                    <span>Request Priority 5-Day Stitching</span>
                  </label>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                    Preliminary Design Notes (optional — full form sent after advance)
                  </label>
                  <textarea
                    rows={2}
                    value={customizationNotes}
                    onChange={(e) => setCustomizationNotes(e.target.value)}
                    placeholder="E.g. Boat neck, 3/4th sleeves, extra 1 inch margin..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
                  />
                </div>
              </>
            )}
          </div>

          {/* Transparent Customer-Facing Price Breakdown */}
          <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-2 text-xs">
            <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] pb-1 border-b border-[#E8E4DC] dark:border-[#27272C]">
              Transparent Price Breakdown
            </div>
            <div className="flex justify-between text-[#57544F] dark:text-[#B5B0A8]">
              <span>Garment & Tailored Base ({quantity}x)</span>
              <span className="font-mono-tabular">{formatINR(breakdown.baseDressPrice * quantity)}</span>
            </div>
            {breakdown.fabricPrice > 0 && (
              <div className="flex justify-between text-[#57544F] dark:text-[#B5B0A8]">
                <span>Fabric Allocation</span>
                <span className="font-mono-tabular">{formatINR(breakdown.fabricPrice * quantity)}</span>
              </div>
            )}
            {breakdown.stitchingFee > 0 && (
              <div className="flex justify-between text-[#57544F] dark:text-[#B5B0A8]">
                <span>Stitching Craftsmanship</span>
                <span className="font-mono-tabular">{formatINR(breakdown.stitchingFee * quantity)}</span>
              </div>
            )}
            {breakdown.embroideryFee > 0 && (
              <div className="flex justify-between text-[#57544F] dark:text-[#B5B0A8]">
                <span>Embroidery & Handwork</span>
                <span className="font-mono-tabular">{formatINR(breakdown.embroideryFee * quantity)}</span>
              </div>
            )}
            {breakdown.customizationFee > 0 && (
              <div className="flex justify-between text-[#57544F] dark:text-[#B5B0A8]">
                <span>Pattern Customization</span>
                <span className="font-mono-tabular">{formatINR(breakdown.customizationFee * quantity)}</span>
              </div>
            )}
            {breakdown.packagingCharge > 0 && (
              <div className="flex justify-between text-[#57544F] dark:text-[#B5B0A8]">
                <span>Packaging</span>
                <span className="font-mono-tabular">{formatINR(breakdown.packagingCharge * quantity)}</span>
              </div>
            )}
            {breakdown.convenienceCharge > 0 && (
              <div className="flex justify-between text-[#57544F] dark:text-[#B5B0A8]">
                <span>Order Care & Convenience</span>
                <span className="font-mono-tabular">{formatINR(breakdown.convenienceCharge * quantity)}</span>
              </div>
            )}
            {breakdown.urgentStitchingCharge > 0 && (
              <div className="flex justify-between text-[#57544F] dark:text-[#B5B0A8]">
                <span>Priority Stitching</span>
                <span className="font-mono-tabular">{formatINR(breakdown.urgentStitchingCharge * quantity)}</span>
              </div>
            )}
            {breakdown.customCharges.map((cc) => (
              <div key={cc.name} className="flex justify-between text-[#57544F] dark:text-[#B5B0A8]">
                <span>{cc.name}</span>
                <span className="font-mono-tabular">{formatINR(cc.amount * quantity)}</span>
              </div>
            ))}
            {breakdown.discountAmount > 0 && (
              <div className="flex justify-between text-[#16A34A]">
                <span>Collection Discount</span>
                <span className="font-mono-tabular">−{formatINR(breakdown.discountAmount * quantity)}</span>
              </div>
            )}
            {(breakdown.taxRate > 0 || breakdown.taxAmount > 0) && (
              <div className="flex justify-between text-[#57544F] dark:text-[#B5B0A8]">
                <span>Taxes {breakdown.taxRate > 0 ? `(${breakdown.taxRate}%)` : ''}</span>
                <span className="font-mono-tabular">{formatINR(breakdown.taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between gap-2 font-semibold text-sm text-[#141413] dark:text-[#F5F3EE] pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <span className="min-w-0">Final Price (Free Delivery · No Extra Charges)</span>
              <span className="font-mono-tabular shrink-0">{formatINR(breakdown.lineTotal)}</span>
            </div>
            {isCustom && (
              <div className="flex justify-between gap-2 text-[#8C1D2F] dark:text-[#E06D7E] font-medium pt-1">
                <span className="min-w-0">Advance Due at Checkout ({breakdown.advancePercentage}%)</span>
                <span className="font-mono-tabular shrink-0">{formatINR(breakdown.advanceAmount)}</span>
              </div>
            )}
          </div>

          {/* Primary CTAs */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isOutOfStock}
                onClick={() => handleAdd(false)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-medium rounded-lg border border-[#141413] dark:border-[#F5F3EE] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] transition-colors disabled:opacity-40 cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>{isOutOfStock ? 'Out of Stock' : isSpecialUnlocked ? 'Add Special Price' : 'Add to Cart'}</span>
              </button>
              <button
                type="button"
                disabled={isOutOfStock}
                onClick={() => handleAdd(true)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-medium rounded-lg bg-[#8C1D2F] text-white hover:bg-[#701625] transition-colors disabled:opacity-40 cursor-pointer text-center"
              >
                <span>
                  {isCustom
                    ? isSpecialUnlocked
                      ? `GET THIS DRESS AT ${formatINR(breakdown.advanceAmount)} ADV`
                      : `ORDER AT ${formatINR(breakdown.advanceAmount)} ADV`
                    : isSpecialUnlocked
                      ? `GET THIS DRESS AT ${formatINR(breakdown.lineTotal)}`
                      : `ORDER AT ${formatINR(breakdown.lineTotal)}`}
                </span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                aria-label="Save to wishlist"
                title={isWishlisted ? 'Saved in Wishlist' : 'Save to Wishlist'}
                className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border text-xs font-medium bg-[#FFFFFF] dark:bg-[#16161A] cursor-pointer ${
                  isWishlisted
                    ? 'border-[#8C1D2F] text-[#8C1D2F] dark:text-[#E06D7E]'
                    : 'border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862] dark:text-[#A39F97] hover:border-[#141413]'
                }`}
              >
                <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`} />
                <span>{isWishlisted ? 'Saved' : 'Wishlist'}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleCompare(product.id)}
                aria-label={isCompared ? 'Remove from compare' : 'Compare dress'}
                title={isCompared ? 'In Compare list' : 'Compare Dress'}
                className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border text-xs font-medium cursor-pointer ${
                  isCompared
                    ? 'border-[#8C1D2F] bg-[#8C1D2F]/10 text-[#8C1D2F] dark:text-[#E06D7E]'
                    : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#6B6862] dark:text-[#A39F97] hover:border-[#141413]'
                }`}
              >
                <GitCompareArrows className="w-4 h-4" />
                <span>{isCompared ? 'Compared' : 'Compare'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5 sm:gap-3 text-xs text-[#6B6862] dark:text-[#A39F97] pt-2">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 shrink-0" />
              <span>{product.preparationOrStitchingTime}</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Verified Payment & Fit Care</span>
            </div>
          </div>
        </div>
      </div>

      {/* Complete Specifications & Craftsmanship Section */}
      <section className="mt-12 sm:mt-16 pt-10 sm:pt-12 border-t border-[#E8E4DC] dark:border-[#27272C] grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-10">
        <div className="space-y-4 min-w-0">
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Fabric, Silhouette & Craftsmanship Details
          </h2>
          <dl className="divide-y divide-[#E8E4DC] dark:divide-[#27272C] text-sm border-y border-[#E8E4DC] dark:border-[#27272C]">
            {[
              ['Fabric Name', product.fabricName],
              ['Composition', product.fabricComposition],
              ['Fabric Quality', product.fabricQuality],
              ['Dress Material', product.dressMaterial],
              ['Dress Length', product.dressLength],
              ['Neck Design', product.neckDesign],
              ['Sleeve Type & Length', `${product.sleeveType} ${product.sleeveLength ? `(${product.sleeveLength})` : ''}`],
              ['Fit & Pattern', `${product.fitType} · ${product.pattern}`],
              ['Shoulder & Waist', `${product.shoulderDetails} · ${product.waistDetails}`],
              ['Lining', product.liningDetails],
              ['Embroidery / Work', product.embroideryDetails],
              ['Washing Instructions', product.washingInstructions],
              ['Origin', product.countryOfOrigin],
            ]
              .filter(([, val]) => val && val.trim() !== '·')
              .map(([label, val]) => (
                <div key={label} className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                  <dt className="text-xs font-medium text-[#6B6862] dark:text-[#A39F97]">{label}</dt>
                  <dd className="sm:col-span-2 text-xs sm:text-sm text-[#141413] dark:text-[#F5F3EE] break-words">{val}</dd>
                </div>
              ))}
          </dl>
        </div>

        <div className="space-y-6">
          {isCustom && product.customizationOptions.length > 0 && (
            <div className="p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3">
              <h3 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Available Customizations
              </h3>
              <ul className="space-y-2 text-sm text-[#57544F] dark:text-[#B5B0A8]">
                {product.customizationOptions.map((opt) => (
                  <li key={opt} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0 mt-0.5" />
                    <span>{opt}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-2">
            <h3 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Return, Exchange & Cancellation Policy
            </h3>
            <p className="text-sm text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
              {product.returnPolicy}
            </p>
          </div>

          <div className="p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#141418] flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-1.5">
              <div className="text-[11px] uppercase tracking-[0.2em] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
                Authentic Finishing
              </div>
              <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Woven Garment Label &amp; Keepsake Box
              </h3>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
                Every piece ships with our woven ZENZE monogram tag and signature monochrome presentation packaging.
              </p>
            </div>
            <div className="shrink-0 flex items-center gap-3 px-4 py-3 rounded-lg bg-[#FFFFFF] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]">
              <BrandLogo variant="secondary" imgClassName="h-9" />
            </div>
          </div>
        </div>
      </section>

      {/* Customer Reviews & Real Photos Section */}
      <section
        id="customer-reviews"
        className="mt-12 sm:mt-16 pt-10 sm:pt-12 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8C1D2F] dark:text-[#E06D7E]">
              Verified Client Feedback
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE] mt-1">
              Customer Reviews &amp; Real Photos
            </h2>
          </div>
          {reviewSummary && reviewSummary.reviewCount > 0 && (
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <div className="flex items-center gap-1 text-lg font-bold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                <Star className="w-5 h-5 fill-[#B45309] text-[#B45309]" />
                <span>{reviewSummary.averageRating.toFixed(1)}</span>
              </div>
              <div className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Based on {reviewSummary.reviewCount} verified {reviewSummary.reviewCount === 1 ? 'review' : 'reviews'}
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left column: Rating Breakdown + Write Verified Review */}
          <div className="lg:col-span-5 space-y-5">
            {reviewSummary && reviewSummary.reviewCount > 0 && (
              <div className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-2.5">
                {([5, 4, 3, 2, 1] as const).map((star) => {
                  const count = reviewSummary.ratingCounts[star] || 0;
                  const pct =
                    reviewSummary.reviewCount > 0 ? Math.round((count / reviewSummary.reviewCount) * 100) : 0;
                  return (
                    <div key={star} className="flex items-center gap-3 text-xs">
                      <span className="w-10 font-mono-tabular font-medium text-[#141413] dark:text-[#F5F3EE]">
                        {star} ★
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-[#EFECE6] dark:bg-[#232329] overflow-hidden">
                        <div className="h-full bg-[#B45309]" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-9 text-right font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                        {count}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Verified Review Form */}
            <div className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                <CheckCircle2 className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E]" />
                <span>Write a Verified Review</span>
              </div>

              {!customerUser ? (
                <div className="space-y-3">
                  <p className="text-xs text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
                    Sign in to review dresses you have purchased and received as Delivered.
                  </p>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] cursor-pointer"
                  >
                    Sign In to Review
                  </button>
                </div>
              ) : eligiblePurchases.length === 0 ? (
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
                  Only customers with a verified Delivered purchase of this dress (not yet reviewed) can post a review.
                </p>
              ) : (
                <form onSubmit={handleSubmitReview} className="space-y-3.5 text-xs">
                  {eligiblePurchases.length > 1 && (
                    <div>
                      <label className="block font-medium mb-1">Select Delivered Purchase</label>
                      <select
                        value={selectedOrderItemId}
                        onChange={(e) => setSelectedOrderItemId(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      >
                        {eligiblePurchases.map((ep) => (
                          <option key={ep.orderItemId} value={ep.orderItemId}>
                            {ep.orderNumber} · {ep.colorName} ({ep.sizeCode})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block font-medium mb-1.5">Your Rating</label>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewRating(star)}
                          aria-label={`Rate ${star} stars`}
                          className="p-1 cursor-pointer"
                        >
                          <Star
                            className={`w-6 h-6 transition-colors ${
                              star <= reviewRating
                                ? 'fill-[#B45309] text-[#B45309]'
                                : 'text-[#D1CBC0] dark:text-[#3A3A44]'
                            }`}
                          />
                        </button>
                      ))}
                      <span className="ml-2 font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                        {reviewRating} / 5
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block font-medium mb-1">Review Title (optional)</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={reviewTitle}
                      onChange={(e) => setReviewTitle(e.target.value)}
                      placeholder="e.g. Gorgeous silk drape & true fit"
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium mb-1">Your Review</label>
                    <textarea
                      required
                      minLength={5}
                      maxLength={2000}
                      rows={3}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Share fabric quality, stitching accuracy, and how it fits..."
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block font-medium">Upload Real Product Photos (up to 5)</label>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-[#8C1D2F]/50 text-[#8C1D2F] dark:text-[#E06D7E] hover:bg-[#8C1D2F]/5 cursor-pointer">
                        <Camera className="w-3.5 h-3.5" />
                        <span>{uploadingPhoto ? 'Uploading...' : 'Add Photos'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          multiple
                          disabled={uploadingPhoto || reviewPhotos.length >= 5}
                          onChange={handleReviewPhotoSelect}
                          className="hidden"
                        />
                      </label>
                      {reviewPhotos.map((url, idx) => (
                        <div key={url} className="relative w-14 h-14 rounded-lg overflow-hidden border border-[#E8E4DC]">
                          <SmartImage src={url} alt={`Upload ${idx + 1}`} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setReviewPhotos((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label="Remove uploaded photo"
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submittingReview || uploadingPhoto}
                    className="w-full min-h-[40px] py-2.5 px-4 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {submittingReview ? 'Submitting Review...' : 'Submit Verified Review'}
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Right column: Approved Reviews List */}
          <div className="lg:col-span-7 space-y-4">
            {reviews.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
                <p className="text-sm text-[#6B6862] dark:text-[#A39F97]">
                  No verified customer reviews yet for this piece.
                </p>
              </div>
            ) : (
              reviews.map((rev) => (
                <article
                  key={rev.id}
                  className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-3.5 h-3.5 ${
                              s <= rev.rating ? 'fill-[#B45309] text-[#B45309]' : 'text-[#D1CBC0]'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        {rev.customerName}
                      </span>
                      {rev.verifiedPurchase && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0] text-[10px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          Verified Purchase
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      {formatDate(rev.createdAt)}
                    </span>
                  </div>

                  {rev.title && (
                    <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">{rev.title}</h3>
                  )}

                  <p className="text-sm text-[#57544F] dark:text-[#B5B0A8] leading-relaxed whitespace-pre-line">
                    {rev.comment}
                  </p>

                  {rev.photoUrls.length > 0 && (
                    <div className="flex flex-wrap gap-2.5 pt-1">
                      {rev.photoUrls.map((url, idx) => (
                        <button
                          key={`${rev.id}-img-${idx}`}
                          type="button"
                          onClick={() => setLightboxPhoto(url)}
                          className="w-20 h-24 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] hover:opacity-90 cursor-pointer"
                        >
                          <SmartImage src={url} alt={`Customer photo ${idx + 1}`} className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Personalized "You May Also Like" Section */}
      {recommendedProducts.length > 0 && (
        <section className="mt-12 sm:mt-16 pt-10 sm:pt-12 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8C1D2F] dark:text-[#E06D7E]">
                Personalized For You
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE] mt-1">
                You May Also Like
              </h2>
              {recommendBasis && (
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5">{recommendBasis}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => navigate('/shop')}
              className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
            >
              Browse Full Catalog →
            </button>
          </div>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6">
            {recommendedProducts.map((rec) => (
              <ProductCard key={`rec-${rec.id}`} product={rec} />
            ))}
          </div>
        </section>
      )}

      {/* Review Photo Lightbox */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div className="relative max-w-2xl w-full max-h-[85vh] flex items-center justify-center">
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              aria-label="Close photo preview"
              className="absolute -top-10 right-0 p-2 text-white hover:text-[#E06D7E] cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            <div onClick={(e) => e.stopPropagation()} className="flex items-center justify-center">
              <SmartImage
                src={lightboxPhoto}
                alt="Customer review upload"
                className="max-h-[82vh] max-w-full rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
