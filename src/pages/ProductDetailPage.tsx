import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  Check,
  CheckCircle2,
  Edit3,
  Heart,
  Lock,
  RotateCw,
  Ruler,
  ShoppingBag,
  X,
} from 'lucide-react';
import { StarRatingDisplay } from '../components/AnimatedStarRating';
import { CustomerTaskUnlockPanel } from '../components/CustomerTaskUnlockPanel';
import { DirectReadyMadeOrderModal } from '../components/DirectReadyMadeOrderModal';
import { DressReviewForm } from '../components/DressReviewForm';
import { ProductCard } from '../components/ProductCard';
import { ProductReturnPolicyCard } from '../components/ProductReturnPolicyCard';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatDate, formatINR } from '../lib/format';
import { DELIVERY_POLICY_INLINE_NOTE } from '../shared/deliveryGuarantee';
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
    goBack,
    products,
    sizes,
    addToCart,
    wishlistIds,
    toggleWishlist,
    customerUser,
    customerToken,
    setAuthModalOpen,
    recentlyViewedIds,
    recordRecentlyViewed,
    refreshStorefront,
    showToast,
  } = useStore();
  const [product, setProduct] = useState<Product | null>(() => products.find((p) => p.slug === slug) || null);
  const [loading, setLoading] = useState(!product);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(() => {
    const initial = products.find((p) => p.slug === slug);
    if (!initial) return 0;
    const isCust = initial.productType === 'custom_stitching';
    const idx = initial.variants.findIndex(
      (v) => v.isEnabled && !v.isOutOfStock && (isCust || v.inventory.some((i) => i.stockQty > 0))
    );
    return idx >= 0 ? idx : 0;
  });
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [sizeError, setSizeError] = useState<string | null>(null);
  const sizeSectionRef = useRef<HTMLDivElement | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [customizationNotes, setCustomizationNotes] = useState('');
  const [liveBreakdown, setLiveBreakdown] = useState<CustomerPriceBreakdown | null>(null);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [taskUnlocked, setTaskUnlocked] = useState(false);
  const [taskSessionKey, setTaskSessionKey] = useState<string>('');
  const [specialPriceValue, setSpecialPriceValue] = useState<number | null>(null);
  const [activeStudioSlot, setActiveStudioSlot] = useState<ProductViewSlot | null>(null);
  const [turntableDeg, setTurntableDeg] = useState(0);
  const [directOrderModalOpen, setDirectOrderModalOpen] = useState(false);

  // Reviews state
  const [reviewSummary, setReviewSummary] = useState<ProductReviewSummary | null>(null);
  const [reviews, setReviews] = useState<ProductReviewRecord[]>([]);
  const [myReviews, setMyReviews] = useState<ProductReviewRecord[]>([]);
  const [editingMyReviewId, setEditingMyReviewId] = useState<number | null>(null);
  const [eligiblePurchases, setEligiblePurchases] = useState<ReviewEligibilityPurchase[]>([]);
  const [selectedOrderItemId, setSelectedOrderItemId] = useState<number>(0);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);

  // You May Also Like recommendations
  const [recommendedProducts, setRecommendedProducts] = useState<Product[]>([]);
  const [recommendBasis, setRecommendBasis] = useState<string>('');
  const recentlyViewedIdsRef = useRef<number[]>(recentlyViewedIds);
  recentlyViewedIdsRef.current = recentlyViewedIds;
  const prevUnlockedRef = useRef<boolean>(false);

  const handleTaskUnlockChange = useCallback(
    (
      unlocked: boolean,
      sessionKey: string,
      specialPrice?: number | null
    ) => {
      setTaskUnlocked(unlocked);
      setTaskSessionKey(sessionKey);
      if (typeof specialPrice === 'number') {
        setSpecialPriceValue(specialPrice);
      }
      if (unlocked && !prevUnlockedRef.current) {
        prevUnlockedRef.current = true;
        refreshStorefront();
      }
    },
    [refreshStorefront]
  );

  const loadReviews = useCallback(
    async (targetSlug: string) => {
      try {
        const res = await apiRequest<{
          summary: ProductReviewSummary;
          reviews: ProductReviewRecord[];
          eligiblePurchases: ReviewEligibilityPurchase[];
          myReviews?: ProductReviewRecord[];
        }>(`/api/products/${encodeURIComponent(targetSlug)}/reviews`, {
          token: customerToken || undefined,
        });
        setReviewSummary(res.summary);
        setReviews(res.reviews || []);
        setMyReviews(res.myReviews || []);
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
    setLoadError(null);
    setLiveBreakdown(null);
    setTaskUnlocked(false);
    setTaskSessionKey('');
    setSpecialPriceValue(null);
    setActiveStudioSlot(null);
    setTurntableDeg(0);
    setReviewSummary(null);
    setReviews([]);
    setMyReviews([]);
    setEditingMyReviewId(null);
    setEligiblePurchases([]);
    prevUnlockedRef.current = false;
    apiRequest<{ product: Product }>(`/api/products/${encodeURIComponent(slug)}`, {
      token: customerToken || undefined,
    })
      .then((res) => {
        setProduct(res.product);
        setLiveBreakdown(res.product.priceBreakdown || null);
        if (res.product.specialPriceUnlocked || res.product.priceBreakdown?.taskSpecialPriceApplied) {
          setTaskUnlocked(true);
          prevUnlockedRef.current = true;
        }
        if (res.product.reviewSummary) {
          setReviewSummary(res.product.reviewSummary);
        }
        recordRecentlyViewed(res.product.id);
        const isCust = res.product.productType === 'custom_stitching';
        const firstAvailIdx = res.product.variants.findIndex(
          (v) => v.isEnabled && !v.isOutOfStock && (isCust || v.inventory.some((i) => i.stockQty > 0))
        );
        setSelectedVariantIdx(firstAvailIdx >= 0 ? firstAvailIdx : 0);
        setSelectedImageIdx(0);
        setSelectedSize('');
        setQuantity(1);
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
      .catch((err: unknown) => {
        const status =
          err && typeof err === 'object' && 'status' in err
            ? Number((err as { status?: number }).status)
            : 0;
        if (status !== 404) {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to load product details right now.'
          );
        }
        setProduct(null);
      })
      .finally(() => setLoading(false));
  }, [slug, recordRecentlyViewed, customerToken, retryTick]);

  // Keep ready-to-ship size stock automatically synced with the latest database quantities
  useEffect(() => {
    if (!product || product.productType !== 'ready_to_ship') return;
    let active = true;

    const refreshLiveStock = async () => {
      try {
        const res = await fetch(`/api/products/${encodeURIComponent(slug)}/stock`, {
          cache: 'no-store',
          headers: { 'X-Requested-With': 'fetch' },
        });
        if (!res.ok || !active) return;
        const live = (await res.json()) as {
          variants: Array<{
            variantId: number;
            isEnabled: boolean;
            isOutOfStock: boolean;
            inventory: Array<{ sizeCode: string; stockQty: number; sku: string }>;
          }>;
        };
        if (!active || !Array.isArray(live.variants)) return;
        const byId = new Map(live.variants.map((v) => [v.variantId, v]));

        setProduct((prev) => {
          if (!prev || prev.slug !== slug) return prev;
          let changed = false;
          const nextVariants = prev.variants.map((v) => {
            const match = byId.get(v.id);
            if (!match) return v;
            const prevInvStr = v.inventory.map((i) => `${i.sizeCode}:${i.stockQty}`).join('|');
            const nextInvStr = match.inventory.map((i) => `${i.sizeCode}:${i.stockQty}`).join('|');
            if (
              prevInvStr !== nextInvStr ||
              v.isOutOfStock !== match.isOutOfStock ||
              v.isEnabled !== match.isEnabled
            ) {
              changed = true;
              return {
                ...v,
                isEnabled: match.isEnabled,
                isOutOfStock: match.isOutOfStock,
                inventory: match.inventory,
              };
            }
            return v;
          });
          return changed ? { ...prev, variants: nextVariants } : prev;
        });

        const currentVar = product.variants[selectedVariantIdx] || product.variants[0];
        const liveVar = currentVar ? byId.get(currentVar.id) : undefined;
        if (liveVar && selectedSize) {
          const liveInv = liveVar.inventory.find((i) => i.sizeCode === selectedSize);
          const available = liveInv ? liveInv.stockQty : 0;
          if (available <= 0) {
            setSelectedSize('');
            setSizeError(`Size ${selectedSize} just sold out. Please choose another size.`);
          } else if (quantity > available) {
            setQuantity(available);
          }
        }
      } catch {
        // Silent background refresh
      }
    };

    const interval = window.setInterval(refreshLiveStock, 12000);
    const onFocus = () => {
      refreshLiveStock();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshLiveStock();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [slug, product?.id, product?.productType, selectedVariantIdx, selectedSize, quantity]);

  useEffect(() => {
    loadReviews(slug);
  }, [slug, loadReviews]);

  const activeVariant = useMemo(() => {
    if (!product) return null;
    return product.variants[selectedVariantIdx] || product.variants[0] || null;
  }, [product, selectedVariantIdx]);

  const normalCompareBasePrice = product
    ? Math.max(
        Number(product.priceBreakdown?.unitTotal ?? 0),
        Number(product.priceBreakdown?.originalUnitPrice ?? 0)
      )
    : 0;

  const hasTasksOffer = Boolean(
    product &&
      product.tasksEnabled &&
      product.taskCompletionPrice != null &&
      product.taskCompletionPrice > 0 &&
      product.taskCompletionPrice < normalCompareBasePrice
  );

  // Recalculate price breakdown dynamically from backend pricing engine when colour/qty/options/task unlock change
  useEffect(() => {
    if (!product || !activeVariant) return;
    const shouldApplyTaskSession = Boolean(
      hasTasksOffer && (taskUnlocked || product.specialPriceUnlocked)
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
            urgentStitching: false,
            premiumPackaging: false,
            taskSessionKey: shouldApplyTaskSession ? taskSessionKey || undefined : undefined,
          },
        ],
        deliveryMode: 'standard',
        includeDelivery: false,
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
    customerToken,
    hasTasksOffer,
    taskUnlocked,
    taskSessionKey,
  ]);

  const isColorVariantAvailable = useCallback(
    (v: Product['variants'][number] | null | undefined): boolean => {
      if (!v || !product) return false;
      if (!v.isEnabled || v.isOutOfStock) return false;
      if (product.productType === 'custom_stitching') return true;
      return v.inventory.some((inv) => inv.stockQty > 0);
    },
    [product]
  );

  const handleSelectColor = (idx: number) => {
    const v = product?.variants[idx];
    if (!v || !isColorVariantAvailable(v)) return;
    setSelectedVariantIdx(idx);
    setSelectedImageIdx(0);
    setActiveStudioSlot(null);
    setSizeError(null);
    if (selectedSize) {
      const stillValid = v.inventory.find(
        (i) => i.sizeCode === selectedSize && (product?.productType === 'custom_stitching' || i.stockQty > 0)
      );
      if (!stillValid) {
        setSelectedSize('');
        setQuantity(1);
      } else if (product?.productType !== 'custom_stitching' && stillValid.stockQty > 0 && quantity > stillValid.stockQty) {
        setQuantity(stillValid.stockQty);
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
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold">
          {loadError ? 'Unable to Load Design' : 'Design Not Found'}
        </h1>
        <p className="text-sm text-[#6B6862] dark:text-[#A39F97]">
          {loadError || 'This piece may have been archived or moved to a private collection.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {loadError && (
            <button
              type="button"
              onClick={() => setRetryTick((n) => n + 1)}
              className="px-5 py-2.5 text-xs font-medium bg-[#8C1D2F] text-white rounded-md cursor-pointer"
            >
              Retry
            </button>
          )}
          <button
            type="button"
            onClick={() => goBack('/shop')}
            className="px-5 py-2.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md cursor-pointer"
          >
            Go Back
          </button>
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="px-5 py-2.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
          >
            Return to Shop
          </button>
        </div>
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
  const activeColorAvailable = isColorVariantAvailable(activeVariant);
  const variantInventory = activeVariant?.inventory || [];
  const availableVariantSizes = activeColorAvailable
    ? variantInventory.filter((i) => isCustom || i.stockQty > 0)
    : [];
  const selectedInv = selectedSize ? variantInventory.find((i) => i.sizeCode === selectedSize) : undefined;
  const stockCount = selectedInv?.stockQty ?? 0;
  const isAllOutOfStock = !activeColorAvailable || (!isCustom && availableVariantSizes.length === 0);
  const hasValidSizeSelected = Boolean(
    activeColorAvailable && selectedSize && selectedInv && (isCustom || selectedInv.stockQty > 0)
  );
  const isOutOfStock = isAllOutOfStock;
  const isWishlisted = wishlistIds.includes(product.id);
  const isSpecialUnlocked = Boolean(
    hasTasksOffer &&
      (breakdown.taskSpecialPriceApplied || taskUnlocked || product.specialPriceUnlocked)
  );
  const effectiveSpecialUnitPrice = specialPriceValue ?? product.taskCompletionPrice ?? null;
  const normalUnitTotalDisplay = Math.max(breakdown.unitTotal, breakdown.originalUnitPrice) * quantity;
  const activeDressCostDisplay = Math.round(breakdown.baseDressPrice * quantity * 100) / 100;
  const activeDeliveryDisplay = Math.round((breakdown.deliveryCharge ?? (breakdown.unitDeliveryCharge ?? 0) * quantity) * 100) / 100;
  const zenzeUnlockTotalDisplay = isSpecialUnlocked
    ? breakdown.lineTotal
    : (Math.round(Number(effectiveSpecialUnitPrice || 0)) + Number(activeVariant?.priceAdjustment || 0)) * quantity;
  const activeColorDisplayName = activeVariant?.colorName?.trim() || '';
  const hasNamedColors = product.variants.some((v) => v.colorName.trim() !== '');
  const showColorSelector = product.variants.length > 1 || hasNamedColors;
  const readyMadeAvailableColors = !isCustom
    ? product.variants
        .map((variant, idx) => ({ variant, idx }))
        .filter(({ variant }) => {
          const hasUploadedImage =
            Array.isArray(variant.images) && variant.images.some((u) => Boolean(u && u.trim()));
          return hasUploadedImage && isColorVariantAvailable(variant);
        })
    : [];
  const isSellingPriceMode =
    (breakdown.priceDisplayMode || product.priceDisplayMode) === 'selling_price';

  const handleAdd = (goCheckout: boolean) => {
    if (!activeVariant || isAllOutOfStock || !activeColorAvailable) return;
    if (!isCustom && goCheckout) {
      setSizeError(null);
      setDirectOrderModalOpen(true);
      return;
    }
    if (!hasValidSizeSelected) {
      setSizeError('Please select your size before adding to cart or ordering.');
      showToast('Please select a size first.');
      sizeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setSizeError(null);
    const chosenColorImage = activeVariant.images[selectedImageIdx] || activeVariant.images[0] || mainImage;
    addToCart({
      product,
      variantId: activeVariant.id,
      colorName: activeVariant.colorName,
      colorHex: activeVariant.colorHex,
      colorImage: chosenColorImage,
      sizeCode: selectedSize,
      quantity,
      fabricSelected: product.fabricName,
      urgentStitching: false,
      premiumPackaging: false,
      customizationNotes,
      taskSessionKey: isSpecialUnlocked ? (taskSessionKey || undefined) : undefined,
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
    <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left: Colour-Specific Gallery & 6-View Studio */}
        <div className="lg:col-span-7 lg:sticky lg:top-24 space-y-4 min-w-0">
          <div className="relative aspect-[3/4] w-full rounded-xl overflow-hidden bg-[#EFECE6] dark:bg-[#18181D] border border-[#E8E4DC] dark:border-[#27272C]">
            <div className="w-full h-full transition-transform duration-300" style={studioStageStyle}>
              <SmartImage
                src={mainImage}
                alt={activeColorDisplayName ? `${product.name} in ${activeColorDisplayName}` : product.name}
                className="w-full h-full object-cover"
              />
            </div>
            {activeStudioView && (
              <div className="absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] truncate px-2.5 py-1 rounded bg-black/75 text-white text-[10px]">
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
          {!isCustom ? (
            <>
              {/* Ready-Made exact order: Dress Picture (left/top) -> Dress Name -> Available Colours -> Price */}
              <div className="space-y-4 pb-5 border-b border-[#E8E4DC] dark:border-[#27272C]">
                {/* 2. Dress Name */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
                    <span>Ready-to-Ship</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#6B6862] dark:text-[#A39F97]">{product.collectionName}</span>
                  </div>
                  <h1 className="font-display text-[clamp(1.75rem,3.6vw,2.5rem)] leading-[1.12] font-semibold text-[#141413] dark:text-[#F5F3EE] text-balance break-words">
                    {product.name}
                  </h1>
                </div>

                {/* 3. Available Colours (only colours actually uploaded by admin and currently available) */}
                {readyMadeAvailableColors.length > 0 && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-[0.08em] text-[#141413] dark:text-[#F5F3EE]">
                        <span>Available Colours</span>
                        {activeColorDisplayName && activeVariant && (
                          <span className="inline-flex items-center gap-1.5 normal-case tracking-normal font-medium text-[#57544F] dark:text-[#C5C1B9]">
                            <span
                              className="w-3 h-3 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                              style={{ backgroundColor: activeVariant.colorHex }}
                            />
                            <span>{activeColorDisplayName}</span>
                          </span>
                        )}
                      </span>
                      {activeVariant && activeVariant.priceAdjustment !== 0 && (
                        <span className="font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                          {activeVariant.priceAdjustment > 0
                            ? `+${formatINR(activeVariant.priceAdjustment)}`
                            : formatINR(activeVariant.priceAdjustment)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {readyMadeAvailableColors.map(({ variant, idx }) => {
                        const active = idx === selectedVariantIdx;
                        const thumb = variant.images.find((u) => Boolean(u && u.trim())) || '';
                        const namedColor = variant.colorName.trim();
                        const ariaLabel = namedColor
                          ? `Select colour ${namedColor}`
                          : `Select colour option ${idx + 1}`;
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            aria-pressed={active}
                            aria-label={ariaLabel}
                            title={namedColor || `Colour option ${idx + 1}`}
                            onClick={() => handleSelectColor(idx)}
                            className={`flex items-center gap-2 max-w-full rounded-lg border transition-all cursor-pointer ${
                              namedColor ? 'p-1 pr-2.5' : 'p-1'
                            } ${
                              active
                                ? 'border-[#141413] dark:border-[#F5F3EE] ring-2 ring-[#8C1D2F]/35 dark:ring-[#E5C98B]/40 bg-[#FFFFFF] dark:bg-[#19191F]'
                                : 'border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]/60 bg-[#FAF9F7] dark:bg-[#121216]'
                            }`}
                          >
                            <div
                              className={`${
                                namedColor ? 'w-11 h-14' : 'w-14 h-[72px]'
                              } rounded-md overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]`}
                            >
                              <SmartImage
                                src={thumb}
                                alt={namedColor || `${product.name} colour option ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            {namedColor && (
                              <span className="inline-flex items-center gap-1.5 min-w-0 text-left">
                                <span
                                  className="w-2.5 h-2.5 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                                  style={{ backgroundColor: variant.colorHex }}
                                />
                                <span className="text-xs font-medium truncate text-[#141413] dark:text-[#F5F3EE]">
                                  {namedColor}
                                </span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 4. Price (follows admin Price Model: Selling Price vs Bill Breakdown) */}
                <div className="pt-1">
                  {hasTasksOffer && effectiveSpecialUnitPrice != null ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-1.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6B6862] dark:text-[#A39F97]">
                          Normal Price
                        </span>
                        {!isSpecialUnlocked && !isSellingPriceMode && (
                          <div className="space-y-0.5 text-xs text-[#57544F] dark:text-[#B5B0A8] font-mono-tabular">
                            <div className="flex items-center justify-between gap-2">
                              <span>Dress Price</span>
                              <span>{formatINR(activeDressCostDisplay)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span>Delivery Charges</span>
                              <span>{formatINR(activeDeliveryDisplay)}</span>
                            </div>
                          </div>
                        )}
                        <div className="pt-1 border-t border-[#E8E4DC] dark:border-[#27272C] flex items-baseline justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                            {isSellingPriceMode ? 'SELLING PRICE' : 'TOTAL PRICE'}
                          </span>
                          <span
                            className={`text-xl font-semibold font-mono-tabular ${
                              isSpecialUnlocked
                                ? 'line-through text-[#8E8980]'
                                : 'text-[#141413] dark:text-[#F5F3EE]'
                            }`}
                          >
                            {formatINR(normalUnitTotalDisplay)}
                          </span>
                        </div>
                      </div>

                      <div
                        className={`p-3.5 rounded-xl border space-y-1.5 transition-colors ${
                          isSpecialUnlocked
                            ? 'border-[#16A34A]/60 bg-[#F0FDF4] dark:bg-[#10261A]'
                            : 'border-[#8C1D2F]/35 bg-[#FAF9F7] dark:bg-[#121216]'
                        }`}
                      >
                        <span
                          className={`block text-[10px] font-semibold uppercase tracking-[0.16em] ${
                            isSpecialUnlocked
                              ? 'text-[#15803D] dark:text-[#86EFAC]'
                              : 'text-[#8C1D2F] dark:text-[#E06D7E]'
                          }`}
                        >
                          ZENZE UNLOCK Price
                        </span>
                        {isSpecialUnlocked && !isSellingPriceMode && (
                          <div className="space-y-0.5 text-xs text-[#15803D] dark:text-[#86EFAC] font-mono-tabular">
                            <div className="flex items-center justify-between gap-2">
                              <span>Dress Price</span>
                              <span>{formatINR(activeDressCostDisplay)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span>Delivery Charges</span>
                              <span>{formatINR(activeDeliveryDisplay)}</span>
                            </div>
                          </div>
                        )}
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                            TOTAL PRICE
                          </span>
                          <span
                            className={`text-xl font-bold font-mono-tabular ${
                              isSpecialUnlocked
                                ? 'text-[#15803D] dark:text-[#86EFAC]'
                                : 'text-[#6B6862] dark:text-[#A39F97]'
                            }`}
                          >
                            {formatINR(zenzeUnlockTotalDisplay)}
                          </span>
                        </div>
                        <div
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            isSpecialUnlocked
                              ? 'text-[#15803D] dark:text-[#86EFAC]'
                              : 'text-[#8C1D2F] dark:text-[#E06D7E]'
                          }`}
                        >
                          {isSpecialUnlocked ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Unlocked</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3 shrink-0" />
                              <span>Locked · Complete 5 Mystery Levels</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : isSellingPriceMode ? (
                    <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#141413] dark:text-[#F5F3EE]">
                        Selling Price
                      </span>
                      <span className="text-2xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                        {formatINR(breakdown.lineTotal)}
                      </span>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#57544F] dark:text-[#B5B0A8]">
                        <span>Dress Price</span>
                        <span className="font-mono-tabular font-medium text-[#141413] dark:text-[#F5F3EE]">
                          {formatINR(activeDressCostDisplay)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#57544F] dark:text-[#B5B0A8]">
                        <span>Delivery Charges</span>
                        <span className="font-mono-tabular font-medium text-[#141413] dark:text-[#F5F3EE]">
                          {formatINR(activeDeliveryDisplay)}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#141413] dark:text-[#F5F3EE]">
                          TOTAL AMOUNT
                        </span>
                        <span className="text-2xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                          {formatINR(breakdown.lineTotal)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {reviewSummary && reviewSummary.reviewCount > 0 && (
                  <a
                    href="#customer-reviews"
                    className="inline-flex items-center gap-2 text-xs font-medium text-[#141413] dark:text-[#F5F3EE] hover:text-[#8C1D2F] dark:hover:text-[#E06D7E]"
                  >
                    <StarRatingDisplay rating={reviewSummary.averageRating} size="sm" showNumeric />
                    <span className="text-[#6B6862] dark:text-[#A39F97]">
                      · {reviewSummary.reviewCount} verified {reviewSummary.reviewCount === 1 ? 'review' : 'reviews'}
                    </span>
                  </a>
                )}

                <p className="text-[11px] sm:text-xs text-[#57544F] dark:text-[#B5B0A8] leading-snug">
                  {DELIVERY_POLICY_INLINE_NOTE}
                </p>
              </div>

              <ProductReturnPolicyCard />

              {/* ONE ZENZE UNLOCK Challenge Section */}
              {hasTasksOffer && effectiveSpecialUnitPrice != null && (
                <CustomerTaskUnlockPanel
                  slug={product.slug}
                  productId={product.id}
                  customerToken={customerToken}
                  hidePriceComparison
                  completionMessage="All 5 Mystery Levels verified. Select your size below and add to cart at your unlocked ZENZE UNLOCK price."
                  onUnlockStateChange={handleTaskUnlockChange}
                />
              )}

              {product.description?.trim() && (
                <p className="text-sm text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                  {product.description}
                </p>
              )}
            </>
          ) : (
            <>
              {/* Custom Stitching pages kept strictly unchanged */}
              <div className="space-y-2 pb-5 border-b border-[#E8E4DC] dark:border-[#27272C]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
                  <span>Custom Stitching – Made to Order</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#6B6862] dark:text-[#A39F97]">{product.collectionName}</span>
                </div>

                <h1 className="font-display text-[clamp(1.75rem,3.6vw,2.5rem)] leading-[1.12] font-semibold text-[#141413] dark:text-[#F5F3EE] text-balance break-words">
                  {product.name}
                </h1>

                {reviewSummary && reviewSummary.reviewCount > 0 && (
                  <a
                    href="#customer-reviews"
                    className="inline-flex items-center gap-2 text-xs font-medium text-[#141413] dark:text-[#F5F3EE] hover:text-[#8C1D2F] dark:hover:text-[#E06D7E]"
                  >
                    <StarRatingDisplay rating={reviewSummary.averageRating} size="sm" showNumeric />
                    <span className="text-[#6B6862] dark:text-[#A39F97]">
                      · {reviewSummary.reviewCount} verified {reviewSummary.reviewCount === 1 ? 'review' : 'reviews'}
                    </span>
                  </a>
                )}

                <p className="pt-1 text-[11px] sm:text-xs text-[#57544F] dark:text-[#B5B0A8] leading-snug">
                  {DELIVERY_POLICY_INLINE_NOTE}
                </p>

                {hasTasksOffer && effectiveSpecialUnitPrice != null ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-1.5">
                      <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6B6862] dark:text-[#A39F97]">
                        Normal Price
                      </span>
                      {!isSpecialUnlocked && !isSellingPriceMode && (
                        <div className="space-y-0.5 text-xs text-[#57544F] dark:text-[#B5B0A8] font-mono-tabular">
                          <div className="flex items-center justify-between gap-2">
                            <span>Dress Price</span>
                            <span>{formatINR(activeDressCostDisplay)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span>Delivery Charges</span>
                            <span>{formatINR(activeDeliveryDisplay)}</span>
                          </div>
                        </div>
                      )}
                      <div className="pt-1 border-t border-[#E8E4DC] dark:border-[#27272C] flex items-baseline justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                          {isSellingPriceMode ? 'SELLING PRICE' : 'TOTAL PRICE'}
                        </span>
                        <span
                          className={`text-xl font-semibold font-mono-tabular ${
                            isSpecialUnlocked
                              ? 'line-through text-[#8E8980]'
                              : 'text-[#141413] dark:text-[#F5F3EE]'
                          }`}
                        >
                          {formatINR(normalUnitTotalDisplay)}
                        </span>
                      </div>
                    </div>

                    <div
                      className={`p-3.5 rounded-xl border space-y-1.5 transition-colors ${
                        isSpecialUnlocked
                          ? 'border-[#16A34A]/60 bg-[#F0FDF4] dark:bg-[#10261A]'
                          : 'border-[#8C1D2F]/35 bg-[#FAF9F7] dark:bg-[#121216]'
                      }`}
                    >
                      <span
                        className={`block text-[10px] font-semibold uppercase tracking-[0.16em] ${
                          isSpecialUnlocked
                            ? 'text-[#15803D] dark:text-[#86EFAC]'
                            : 'text-[#8C1D2F] dark:text-[#E06D7E]'
                        }`}
                      >
                        ZENZE UNLOCK Price
                      </span>
                      {isSpecialUnlocked && !isSellingPriceMode && (
                        <div className="space-y-0.5 text-xs text-[#15803D] dark:text-[#86EFAC] font-mono-tabular">
                          <div className="flex items-center justify-between gap-2">
                            <span>Dress Price</span>
                            <span>{formatINR(activeDressCostDisplay)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span>Delivery Charges</span>
                            <span>{formatINR(activeDeliveryDisplay)}</span>
                          </div>
                        </div>
                      )}
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                          TOTAL PRICE
                        </span>
                        <span
                          className={`text-xl font-bold font-mono-tabular ${
                            isSpecialUnlocked
                              ? 'text-[#15803D] dark:text-[#86EFAC]'
                              : 'text-[#6B6862] dark:text-[#A39F97]'
                          }`}
                        >
                          {formatINR(zenzeUnlockTotalDisplay)}
                        </span>
                      </div>
                      <div
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                          isSpecialUnlocked
                            ? 'text-[#15803D] dark:text-[#86EFAC]'
                            : 'text-[#8C1D2F] dark:text-[#E06D7E]'
                        }`}
                      >
                        {isSpecialUnlocked ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Unlocked</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>Locked · Complete 5 Mystery Levels</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ) : isSellingPriceMode ? (
                  <div className="mt-2 p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#141413] dark:text-[#F5F3EE]">
                      Selling Price
                    </span>
                    <span className="text-2xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                      {formatINR(breakdown.lineTotal)}
                    </span>
                  </div>
                ) : (
                  <div className="mt-2 p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#57544F] dark:text-[#B5B0A8]">
                      <span>Dress Price</span>
                      <span className="font-mono-tabular font-medium text-[#141413] dark:text-[#F5F3EE]">
                        {formatINR(activeDressCostDisplay)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#57544F] dark:text-[#B5B0A8]">
                      <span>Delivery Charges</span>
                      <span className="font-mono-tabular font-medium text-[#141413] dark:text-[#F5F3EE]">
                        {formatINR(activeDeliveryDisplay)}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#141413] dark:text-[#F5F3EE]">
                        TOTAL AMOUNT
                      </span>
                      <span className="text-2xl font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                        {formatINR(breakdown.lineTotal)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <ProductReturnPolicyCard />

              {/* ONE ZENZE UNLOCK Challenge Section directly under the two-price section */}
              {hasTasksOffer && effectiveSpecialUnitPrice != null && (
                <CustomerTaskUnlockPanel
                  slug={product.slug}
                  productId={product.id}
                  customerToken={customerToken}
                  hidePriceComparison
                  completionMessage="All 5 Mystery Levels verified. Select your size below and add to cart at your unlocked ZENZE UNLOCK price."
                  onUnlockStateChange={handleTaskUnlockChange}
                />
              )}

              {product.description?.trim() && (
                <p className="text-sm text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                  {product.description}
                </p>
              )}

              {/* Product Colours Selector (shown when extra colour images or named colours are configured) */}
              {showColorSelector && product.variants.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#141413] dark:text-[#F5F3EE]">
                      <span>{activeColorDisplayName ? 'Colour:' : 'Available Colours'}</span>
                      {activeColorDisplayName && activeVariant && (
                        <span
                          className="w-3 h-3 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                          style={{ backgroundColor: activeVariant.colorHex }}
                        />
                      )}
                      {activeColorDisplayName && (
                        <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                          {activeColorDisplayName}
                        </span>
                      )}
                      {!activeColorAvailable && (
                        <span className="px-1.5 py-0.5 rounded bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5] text-[10px] font-semibold">
                          Out of Stock
                        </span>
                      )}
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
                      const available = isColorVariantAvailable(variant);
                      const thumb = variant.images[0] || product.primaryImages[0] || '';
                      const namedColor = variant.colorName.trim();
                      const ariaLabel = namedColor || `Colour option ${idx + 1}`;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          disabled={!available}
                          aria-disabled={!available}
                          aria-label={available ? ariaLabel : `${ariaLabel} — Out of Stock`}
                          title={available ? ariaLabel : `${ariaLabel} — Out of Stock`}
                          onClick={() => handleSelectColor(idx)}
                          className={`flex items-center gap-2.5 max-w-full rounded-lg border transition-all ${
                            namedColor ? 'p-1.5 pr-3' : 'p-1'
                          } ${
                            !available
                              ? 'border-[#E8E4DC] dark:border-[#27272C] opacity-55 cursor-not-allowed bg-[#FAF9F7] dark:bg-[#121216]'
                              : active
                                ? 'border-[#141413] dark:border-[#F5F3EE] ring-1 ring-[#141413] dark:ring-[#F5F3EE] bg-[#FFFFFF] dark:bg-[#19191F] cursor-pointer'
                                : 'border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]/50 cursor-pointer'
                          }`}
                        >
                          <div
                            className={`${
                              namedColor ? 'w-8 h-10' : 'w-12 h-14'
                            } rounded overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]`}
                          >
                            <SmartImage src={thumb} alt={ariaLabel} className="w-full h-full object-cover" />
                          </div>
                          {namedColor && (
                            <div className="text-left min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                                  style={{ backgroundColor: variant.colorHex }}
                                />
                                <span className={`text-xs font-medium truncate ${!available ? 'line-through text-[#6B6862] dark:text-[#A39F97]' : 'text-[#141413] dark:text-[#F5F3EE]'}`}>
                                  {namedColor}
                                </span>
                              </div>
                              {!available && (
                                <span className="block text-[10px] font-semibold text-[#DC2626] dark:text-[#FCA5A5]">
                                  Out of Stock
                                </span>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Size & Stock Selector (Strictly shows sizes available for selected colour) */}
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
                  {isAllOutOfStock
                    ? 'Out of Stock'
                    : selectedSize
                      ? `Selected: ${selectedSize}`
                      : 'Required'}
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

            {variantInventory.length > 0 && activeColorAvailable ? (
              <div className="grid grid-cols-2 min-[400px]:flex min-[400px]:flex-wrap gap-2">
                {variantInventory.map((inv) => {
                  const isSizeOut = !isCustom && inv.stockQty <= 0;
                  const active = selectedSize === inv.sizeCode && !isSizeOut;
                  const isLow = !isCustom && inv.stockQty > 0 && inv.stockQty <= 3;
                  return (
                    <button
                      key={inv.sizeCode}
                      type="button"
                      disabled={isSizeOut}
                      aria-disabled={isSizeOut}
                      aria-pressed={active}
                      title={
                        isCustom
                          ? `Select ${inv.sizeCode}`
                          : isSizeOut
                            ? `Size ${inv.sizeCode} — Out of Stock`
                            : `Select size ${inv.sizeCode} (${inv.stockQty} in stock)`
                      }
                      onClick={() => {
                        if (isSizeOut) return;
                        setSelectedSize(inv.sizeCode);
                        setSizeError(null);
                        if (!isCustom && inv.stockQty > 0 && quantity > inv.stockQty) {
                          setQuantity(inv.stockQty);
                        }
                      }}
                      className={`min-w-[56px] min-h-[44px] px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg border transition-all relative inline-flex items-center justify-center gap-1.5 ${
                        isSizeOut
                          ? 'border-[#E8E4DC] dark:border-[#27272C] bg-[#F3F1EC] dark:bg-[#17171B] text-[#9E9990] dark:text-[#66635E] line-through opacity-75 cursor-not-allowed'
                          : active
                            ? 'border-[#141413] bg-[#141413] text-white dark:border-[#F5F3EE] dark:bg-[#F5F3EE] dark:text-[#141413] ring-2 ring-[#8C1D2F] dark:ring-[#E06D7E] ring-offset-1 cursor-pointer'
                            : 'border-[#D9D4CA] dark:border-[#32323A] bg-[#FAF9F7] dark:bg-[#121216] text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] cursor-pointer'
                      }`}
                    >
                      <span>{inv.sizeCode === 'Custom' ? 'Custom Measurements' : inv.sizeCode}</span>
                      {!isCustom && (
                        <span
                          className={`text-[10px] font-mono-tabular no-underline ${
                            isSizeOut
                              ? 'text-[#991B1B] dark:text-[#FCA5A5]'
                              : active
                                ? 'opacity-80'
                                : isLow
                                  ? 'text-[#B45309] dark:text-[#FCD34D] font-semibold'
                                  : 'text-[#6B6862] dark:text-[#A39F97]'
                          }`}
                        >
                          {isSizeOut ? 'Out' : `(${inv.stockQty})`}
                        </span>
                      )}
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-[#FEE2E2]/70 dark:bg-[#451A1A]/50 text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5]">
                Out of Stock — No available sizes{activeColorDisplayName ? ` for ${activeColorDisplayName}` : ''}.
              </div>
            )}

            {sizeError && (
              <p role="alert" className="text-xs font-semibold text-[#DC2626] dark:text-[#FCA5A5]">
                {sizeError}
              </p>
            )}

            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              {isAllOutOfStock
                ? `${activeColorDisplayName || 'This option'} is currently out of stock.${showColorSelector ? ' Please select another available option.' : ''}`
                : !selectedSize
                  ? availableVariantSizes.length > 0
                    ? `Available sizes${activeColorDisplayName ? ` for ${activeColorDisplayName}` : ''}: ${availableVariantSizes.map((i) => i.sizeCode).join(', ')}. Choose one to continue.`
                    : 'Choose an option above.'
                  : isCustom
                    ? `Tailored to order${activeColorDisplayName ? ` in ${activeColorDisplayName}` : ''} (${product.preparationOrStitchingTime}). Exact measurements collected via WhatsApp link after placing your order.`
                    : stockCount <= 3
                      ? <span className="font-semibold text-[#B45309] dark:text-[#FCD34D]">Only {stockCount} left in stock{activeColorDisplayName ? ` for ${activeColorDisplayName}` : ''} (Size {selectedSize})</span>
                      : `${stockCount} pieces in stock${activeColorDisplayName ? ` for ${activeColorDisplayName}` : ''} (Size ${selectedSize})`}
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

            {isCustom && (
              <div>
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  Preliminary Design Notes (optional — full measurement form sent after placing order)
                </label>
                <textarea
                  rows={2}
                  value={customizationNotes}
                  onChange={(e) => setCustomizationNotes(e.target.value)}
                  placeholder="E.g. Boat neck, 3/4th sleeves, extra 1 inch margin..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE]"
                />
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
                <span>{isOutOfStock ? 'Out of Stock' : isSpecialUnlocked ? 'Add Unlocked Price' : 'Add to Cart'}</span>
              </button>
              <button
                type="button"
                disabled={isOutOfStock}
                onClick={() => handleAdd(true)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-medium rounded-lg bg-[#8C1D2F] text-white hover:bg-[#701625] transition-colors disabled:opacity-40 cursor-pointer text-center"
              >
                <span>
                  {hasTasksOffer
                    ? isSpecialUnlocked
                      ? 'BUY AT UNLOCKED PRICE'
                      : 'ORDER NOW'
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
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#15803D] dark:text-[#86EFAC] font-medium pt-1">
            <Banknote className="w-4 h-4 shrink-0" />
            <span>Cash on Delivery Available</span>
          </div>
        </div>
      </div>

      {/* Complete Specifications & Craftsmanship Section */}
      {(() => {
        const specRows = [
          ['Colour', activeColorDisplayName || product.variants[0]?.colorName?.trim() || ''],
          ['Cloth / Fabric', product.fabricName],
          ['Model', product.dressModel || ''],
          ['Composition', product.fabricComposition],
          ['Fabric Quality', product.fabricQuality],
          ['Dress Material', product.dressMaterial],
          ['Dress Length', product.dressLength],
          ['Neck Design', product.neckDesign],
          [
            'Sleeve Type & Length',
            [product.sleeveType, product.sleeveLength ? `(${product.sleeveLength})` : '']
              .filter((part) => part && part.trim() !== '')
              .join(' '),
          ],
          [
            'Fit & Pattern',
            [product.fitType, product.pattern]
              .filter((part) => part && part.trim() !== '')
              .join(' · '),
          ],
          [
            'Shoulder & Waist',
            [product.shoulderDetails, product.waistDetails]
              .filter((part) => part && part.trim() !== '')
              .join(' · '),
          ],
          ['Lining', product.liningDetails],
          ['Embroidery / Work', product.embroideryDetails],
          ['Washing Instructions', product.washingInstructions],
          ['Origin', product.countryOfOrigin],
        ].filter(([, val]) => Boolean(val && val.trim() !== '' && val.trim() !== '·'));

        const hasCustomizations = isCustom && product.customizationOptions.length > 0;
        if (specRows.length === 0 && !hasCustomizations) {
          return null;
        }

        return (
          <section
            className={`mt-12 sm:mt-16 pt-10 sm:pt-12 border-t border-[#E8E4DC] dark:border-[#27272C] grid grid-cols-1 gap-8 lg:gap-10 ${
              specRows.length > 0 && hasCustomizations ? 'lg:grid-cols-2' : ''
            }`}
          >
            {specRows.length > 0 && (
              <div className="space-y-4 min-w-0">
                <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Product Details
                </h2>
                <dl className="divide-y divide-[#E8E4DC] dark:divide-[#27272C] text-sm border-y border-[#E8E4DC] dark:border-[#27272C]">
                  {specRows.map(([label, val]) => (
                    <div key={label} className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                      <dt className="text-xs font-medium text-[#6B6862] dark:text-[#A39F97]">{label}</dt>
                      <dd className="sm:col-span-2 text-xs sm:text-sm text-[#141413] dark:text-[#F5F3EE] break-words">{val}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

        {hasCustomizations && (
          <div className="space-y-6">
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
          </div>
        )}
      </section>
        );
      })()}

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
              <StarRatingDisplay rating={reviewSummary.averageRating} size="md" showNumeric />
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
                <span>Rate &amp; Review This Dress</span>
              </div>

              {!customerUser || !customerToken ? (
                <div className="space-y-3">
                  <p className="text-xs text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
                    Sign in to rate dresses you have purchased and received as Delivered.
                  </p>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] cursor-pointer"
                  >
                    Sign In to Review
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {eligiblePurchases.length > 0 ? (
                    <div className="space-y-3">
                      {eligiblePurchases.length > 1 && (
                        <div>
                          <label className="block text-xs font-medium mb-1">Select Delivered Purchase</label>
                          <select
                            value={selectedOrderItemId}
                            onChange={(e) => setSelectedOrderItemId(Number(e.target.value))}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                          >
                            {eligiblePurchases.map((ep) => (
                              <option key={ep.orderItemId} value={ep.orderItemId}>
                                {ep.orderNumber} · {ep.colorName} ({ep.sizeCode})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <DressReviewForm
                        token={customerToken}
                        productSlug={slug}
                        orderItemId={selectedOrderItemId || eligiblePurchases[0]?.orderItemId}
                        compact
                        onSuccess={async (res) => {
                          if (res.summary) setReviewSummary(res.summary);
                          await loadReviews(slug);
                          showToast('Thank you! Your dress feedback has been published.');
                        }}
                      />
                    </div>
                  ) : myReviews.length === 0 ? (
                    <p className="text-xs text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
                      Only customers with a verified Delivered purchase of this dress can submit a review. You can also rate delivered dresses anytime inside <strong>My Orders → Order Details</strong>.
                    </p>
                  ) : null}

                  {myReviews.length > 0 && (
                    <div className="space-y-3 pt-2 border-t border-[#E8E4DC]/80 dark:border-[#27272C]/80">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
                        Your Submitted Feedback
                      </div>
                      {myReviews.map((mr) =>
                        editingMyReviewId === mr.id ? (
                          <DressReviewForm
                            key={mr.id}
                            token={customerToken}
                            existingReview={mr}
                            compact
                            onCancel={() => setEditingMyReviewId(null)}
                            onSuccess={async (res) => {
                              setEditingMyReviewId(null);
                              if (res.summary) setReviewSummary(res.summary);
                              await loadReviews(slug);
                              showToast('Your dress feedback has been updated.');
                            }}
                          />
                        ) : (
                          <div
                            key={mr.id}
                            className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <StarRatingDisplay rating={mr.rating} size="xs" showNumeric />
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                                    mr.moderationStatus === 'approved'
                                      ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                                      : mr.moderationStatus === 'hidden'
                                        ? 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#24242B] dark:text-[#9CA3AF]'
                                        : mr.moderationStatus === 'rejected'
                                          ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                                          : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D]'
                                  }`}
                                >
                                  {mr.moderationStatus === 'approved'
                                    ? 'Published'
                                    : mr.moderationStatus === 'hidden'
                                      ? 'Hidden'
                                      : mr.moderationStatus === 'rejected'
                                        ? 'Rejected'
                                        : 'Pending'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setEditingMyReviewId(mr.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#DCD7CE] dark:border-[#2E2E35] text-[11px] font-medium hover:border-[#141413] dark:hover:border-[#F5F3EE] cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                            </div>
                            {mr.title && <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">{mr.title}</div>}
                            <p className="text-[#57544F] dark:text-[#B5B0A8] whitespace-pre-line">{mr.comment}</p>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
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
                    <div className="flex flex-wrap items-center gap-2">
                      <StarRatingDisplay rating={rev.rating} size="sm" />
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
      {directOrderModalOpen && product && (
        <DirectReadyMadeOrderModal
          product={product}
          initialVariantId={activeVariant?.id}
          initialSize={selectedSize}
          onClose={() => setDirectOrderModalOpen(false)}
        />
      )}
    </div>
  );
}
