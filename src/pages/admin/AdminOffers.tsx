import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import {
  AlertCircle,
  Calendar,
  Check,
  Edit3,
  Package,
  Plus,
  Search,
  Tag,
  Ticket,
  Trash2,
  Upload,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import type {
  Coupon,
  HomepageOfferSectionKey,
  Offer,
  OfferProductAssignment,
  OfferType,
  Product,
} from '../../shared/types';

const OFFER_TYPE_OPTIONS: Array<{ value: OfferType; label: string; defaultSection?: HomepageOfferSectionKey }> = [
  { value: 'deal_of_the_day', label: 'Deal of the Day', defaultSection: 'deal_of_the_day' },
  { value: 'first_order', label: 'First Order Offer', defaultSection: 'first_order' },
  { value: 'grand_sale', label: 'Grand Sale', defaultSection: 'grand_sale' },
  { value: 'festival', label: 'Festival Offer', defaultSection: 'festival' },
  { value: 'under_299', label: 'Under ₹299', defaultSection: 'under_299' },
  { value: 'under_599', label: 'Under ₹599', defaultSection: 'under_599' },
  { value: 'under_999', label: 'Under ₹999', defaultSection: 'under_999' },
  { value: 'percentage_discount', label: 'Percentage Discount', defaultSection: 'best_deals' },
  { value: 'flat_discount', label: 'Flat Discount', defaultSection: 'best_deals' },
  { value: 'best_deals', label: 'Best Deals', defaultSection: 'best_deals' },
  { value: 'trending_now', label: 'Trending Now', defaultSection: 'trending_now' },
  { value: 'new_arrivals', label: 'New Arrivals', defaultSection: 'new_arrivals' },
  { value: 'traditional_wear', label: 'Traditional Wear', defaultSection: 'traditional_wear' },
  { value: 'custom_banner', label: 'Custom Promotional Banner', defaultSection: 'banner_only' },
];

const TARGET_SECTION_OPTIONS: Array<{ value: HomepageOfferSectionKey; label: string }> = [
  { value: 'deal_of_the_day', label: 'Deal of the Day' },
  { value: 'under_299', label: 'Under ₹299' },
  { value: 'under_599', label: 'Under ₹599' },
  { value: 'under_999', label: 'Under ₹999' },
  { value: 'grand_sale', label: 'Grand Sale' },
  { value: 'festival', label: 'Festival Specials' },
  { value: 'first_order', label: 'First Order Exclusives' },
  { value: 'trending_now', label: 'Trending Now' },
  { value: 'womens_fashion', label: "Women's Fashion" },
  { value: 'mens_fashion', label: "Men's Fashion" },
  { value: 'kids_fashion', label: 'Kids Fashion' },
  { value: 'traditional_wear', label: 'Traditional Wear' },
  { value: 'custom_stitching', label: 'Custom Stitching' },
  { value: 'new_arrivals', label: 'New Arrivals' },
  { value: 'best_deals', label: 'Best Deals' },
  { value: 'banner_only', label: 'Promotional Banner Only' },
];

function toDatetimeLocalValue(isoOrSql: string): string {
  const s = String(isoOrSql || '').trim();
  if (!s) return '';
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)
    ? s.replace(' ', 'T') + 'Z'
    : s;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getSectionPriceCap(offerType: OfferType, targetSection: HomepageOfferSectionKey): number | null {
  if (targetSection === 'under_299' || offerType === 'under_299') return 299;
  if (targetSection === 'under_599' || offerType === 'under_599') return 599;
  if (targetSection === 'under_999' || offerType === 'under_999') return 999;
  return null;
}

export function AdminOffers({
  adminToken,
  products,
  onDataUpdated,
}: {
  adminToken: string;
  products: Product[];
  onDataUpdated: () => Promise<void>;
}) {
  const [activeTab, setActiveTab] = useState<'campaigns' | 'coupons'>('campaigns');
  const [offers, setOffers] = useState<Offer[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [editingOfferId, setEditingOfferId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);

  // Coupon Form State
  const [showCouponForm, setShowCouponForm] = useState(false);
  const [editingCouponId, setEditingCouponId] = useState<number | null>(null);
  const [cCode, setCCode] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cDescription, setCDescription] = useState('');
  const [cOfferCategory, setCOfferCategory] = useState<Coupon['offerCategory']>('general');
  const [cDiscountType, setCDiscountType] = useState<'percent' | 'flat'>('percent');
  const [cDiscountValue, setCDiscountValue] = useState<number>(10);
  const [cMinOrderValue, setCMinOrderValue] = useState<number>(0);
  const [cMaxDiscount, setCMaxDiscount] = useState<number>(0);
  const [cFirstOrderOnly, setCFirstOrderOnly] = useState(false);
  const [cUsageLimit, setCUsageLimit] = useState<number>(0);
  const [cApplicableProductIds, setCApplicableProductIds] = useState<number[]>([]);
  const [cStartDate, setCStartDate] = useState<string>(() => toDatetimeLocalValue(new Date().toISOString()));
  const [cEndDate, setCEndDate] = useState<string>(() =>
    toDatetimeLocalValue(new Date(Date.now() + 30 * 86400 * 1000).toISOString())
  );
  const [cIsActive, setCIsActive] = useState(true);

  // Offer Form Fields
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [offerCategory, setOfferCategory] = useState('All Collections');
  const [offerType, setOfferType] = useState<OfferType>('under_599');
  const [discountType, setDiscountType] = useState<'none' | 'percent' | 'flat'>('percent');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [minOrderValue, setMinOrderValue] = useState<number>(0);
  const [maxDiscount, setMaxDiscount] = useState<number>(0);
  const [startDate, setStartDate] = useState<string>(() => toDatetimeLocalValue(new Date().toISOString()));
  const [endDate, setEndDate] = useState<string>(() =>
    toDatetimeLocalValue(new Date(Date.now() + 30 * 86400 * 1000).toISOString())
  );
  const [bannerImage, setBannerImage] = useState('');
  const [displayPriority, setDisplayPriority] = useState<number>(1);
  const [targetSection, setTargetSection] = useState<HomepageOfferSectionKey>('under_599');
  const [isActive, setIsActive] = useState(true);
  const [selectedProducts, setSelectedProducts] = useState<OfferProductAssignment[]>([]);

  const [productSearch, setProductSearch] = useState('');
  const [productTypeFilter, setProductTypeFilter] = useState<'all' | 'ready_to_ship' | 'custom_stitching'>('all');
  const [saving, setSaving] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [previewPrices, setPreviewPrices] = useState<
    Record<number, { unitTotal: number; originalUnitPrice: number; discountPercentage: number }>
  >({});

  const approvedProducts = useMemo(
    () => products.filter((p) => p.isPublished),
    [products]
  );

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 4000);
  };

  const loadOffers = useCallback(async () => {
    setLoading(true);
    try {
      const [offerRes, couponRes] = await Promise.all([
        apiRequest<{ offers: Offer[] }>('/api/admin/offers', { token: adminToken }),
        apiRequest<{ coupons: Coupon[] }>('/api/admin/coupons', { token: adminToken }),
      ]);
      setOffers(offerRes.offers);
      setCoupons(couponRes.coupons);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load offers.');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    loadOffers().catch(() => {});
  }, [loadOffers]);

  const resetForm = () => {
    setEditingOfferId(null);
    setTitle('');
    setSubtitle('');
    setOfferCategory('All Collections');
    setOfferType('under_599');
    setDiscountType('percent');
    setDiscountValue(0);
    setMinOrderValue(0);
    setMaxDiscount(0);
    setStartDate(toDatetimeLocalValue(new Date().toISOString()));
    setEndDate(toDatetimeLocalValue(new Date(Date.now() + 30 * 86400 * 1000).toISOString()));
    setBannerImage('');
    setDisplayPriority(1);
    setTargetSection('under_599');
    setIsActive(true);
    setSelectedProducts([]);
    setPreviewPrices({});
    setErrorMsg(null);
  };

  const openNewOfferForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditOfferForm = (offer: Offer) => {
    setEditingOfferId(offer.id);
    setTitle(offer.title);
    setSubtitle(offer.subtitle);
    setOfferCategory(offer.offerCategory);
    setOfferType(offer.offerType);
    setDiscountType(offer.discountType);
    setDiscountValue(offer.discountValue);
    setMinOrderValue(offer.minOrderValue);
    setMaxDiscount(offer.maxDiscount);
    setStartDate(toDatetimeLocalValue(offer.startDate));
    setEndDate(toDatetimeLocalValue(offer.endDate));
    setBannerImage(offer.bannerImage);
    setDisplayPriority(offer.displayPriority);
    setTargetSection(offer.targetSection);
    setIsActive(offer.isActive);
    setSelectedProducts(offer.products);
    const initialPreviews: Record<number, { unitTotal: number; originalUnitPrice: number; discountPercentage: number }> = {};
    for (const p of offer.products) {
      if (p.computedUnitPrice !== undefined) {
        initialPreviews[p.productId] = {
          unitTotal: p.computedUnitPrice,
          originalUnitPrice: p.computedOriginalPrice ?? p.computedUnitPrice,
          discountPercentage: p.computedDiscountPercent ?? 0,
        };
      }
    }
    setPreviewPrices(initialPreviews);
    setErrorMsg(null);
    setShowForm(true);
  };

  const refreshProductPreview = async (
    productId: number,
    promoPrice: number | null,
    discountPercent: number | null
  ) => {
    try {
      const res = await apiRequest<{
        unitTotal: number;
        originalUnitPrice: number;
        discountPercentage: number;
      }>('/api/admin/offers/preview-price', {
        method: 'POST',
        token: adminToken,
        body: {
          productId,
          discountType,
          discountValue,
          minOrderValue,
          maxDiscount,
          promoPrice,
          discountPercent,
        },
      });
      setPreviewPrices((prev) => ({ ...prev, [productId]: res }));
    } catch {
      // ignore transient preview failures
    }
  };

  // Re-preview selected products when offer-level discount changes
  useEffect(() => {
    if (!showForm || selectedProducts.length === 0) return;
    selectedProducts.forEach((sp) => {
      refreshProductPreview(sp.productId, sp.promoPrice, sp.discountPercent);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discountType, discountValue, minOrderValue, maxDiscount, showForm]);

  const handleToggleProduct = (product: Product) => {
    const exists = selectedProducts.some((sp) => sp.productId === product.id);
    if (exists) {
      setSelectedProducts((prev) => prev.filter((sp) => sp.productId !== product.id));
    } else {
      const nextItem: OfferProductAssignment = {
        productId: product.id,
        promoPrice: null,
        discountPercent: null,
        sortOrder: selectedProducts.length,
        productName: product.name,
        productSlug: product.slug,
        productType: product.productType,
        categoryName: product.categoryName,
        isPublished: product.isPublished,
        baseSellingPrice: product.adminPricing?.sellingPrice ?? product.priceBreakdown.unitTotal,
      };
      setSelectedProducts((prev) => [...prev, nextItem]);
      refreshProductPreview(product.id, null, null);
    }
  };

  const handleUpdateAssignedProduct = (
    productId: number,
    field: 'promoPrice' | 'discountPercent' | 'sortOrder',
    rawVal: string
  ) => {
    const numVal = rawVal.trim() === '' ? null : Number(rawVal);
    setSelectedProducts((prev) =>
      prev.map((sp) => {
        if (sp.productId !== productId) return sp;
        const updated = {
          ...sp,
          [field]: field === 'sortOrder' ? (numVal ?? 0) : numVal,
        };
        if (field === 'promoPrice' || field === 'discountPercent') {
          refreshProductPreview(
            productId,
            field === 'promoPrice' ? numVal : updated.promoPrice,
            field === 'discountPercent' ? numVal : updated.discountPercent
          );
        }
        return updated;
      })
    );
  };

  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    try {
      const res = await uploadMediaFile({
        file,
        token: adminToken,
        endpoint: '/api/admin/upload-image',
        purpose: 'admin_media',
        allowedKind: 'image_or_video',
        fileNameOverride: `offer-banner-${file.name}`,
        onProgress: (state) => setUploadState(state),
      });
      setBannerImage(res.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Banner upload failed.');
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleSubmitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const payload = {
        title,
        subtitle,
        offerCategory,
        offerType,
        discountType,
        discountValue,
        minOrderValue,
        maxDiscount,
        startDate: startDate ? new Date(startDate).toISOString() : new Date().toISOString(),
        endDate: endDate
          ? new Date(endDate).toISOString()
          : new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
        bannerImage,
        displayPriority,
        targetSection,
        isActive,
        products: selectedProducts.map((sp, idx) => ({
          productId: sp.productId,
          promoPrice: sp.promoPrice,
          discountPercent: sp.discountPercent,
          sortOrder: sp.sortOrder ?? idx,
        })),
      };

      if (editingOfferId) {
        await apiRequest(`/api/admin/offers/${editingOfferId}`, {
          method: 'PUT',
          token: adminToken,
          body: payload,
        });
        flash('Offer updated and homepage refreshed.');
      } else {
        await apiRequest('/api/admin/offers', {
          method: 'POST',
          token: adminToken,
          body: payload,
        });
        flash('Offer created and published.');
      }

      setShowForm(false);
      resetForm();
      await Promise.all([loadOffers(), onDataUpdated()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save offer.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleOfferStatus = async (offer: Offer) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/admin/offers/${offer.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { isActive: !offer.isActive },
      });
      await Promise.all([loadOffers(), onDataUpdated()]);
      flash(`Offer "${offer.title}" ${!offer.isActive ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to change offer status.');
    }
  };

  const handleDeleteOffer = async (offer: Offer) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/admin/offers/${offer.id}`, {
        method: 'DELETE',
        token: adminToken,
      });
      await Promise.all([loadOffers(), onDataUpdated()]);
      flash(`Deleted offer "${offer.title}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete offer.');
    }
  };

  const resetCouponForm = () => {
    setEditingCouponId(null);
    setCCode('');
    setCTitle('');
    setCDescription('');
    setCOfferCategory('general');
    setCDiscountType('percent');
    setCDiscountValue(10);
    setCMinOrderValue(0);
    setCMaxDiscount(0);
    setCFirstOrderOnly(false);
    setCUsageLimit(0);
    setCApplicableProductIds([]);
    setCStartDate(toDatetimeLocalValue(new Date().toISOString()));
    setCEndDate(toDatetimeLocalValue(new Date(Date.now() + 30 * 86400 * 1000).toISOString()));
    setCIsActive(true);
    setErrorMsg(null);
  };

  const openNewCouponForm = () => {
    resetCouponForm();
    setShowCouponForm(true);
  };

  const openEditCouponForm = (c: Coupon) => {
    setEditingCouponId(c.id);
    setCCode(c.code);
    setCTitle(c.title);
    setCDescription(c.description);
    setCOfferCategory(c.offerCategory);
    setCDiscountType(c.discountType);
    setCDiscountValue(c.discountValue);
    setCMinOrderValue(c.minOrderValue);
    setCMaxDiscount(c.maxDiscount);
    setCFirstOrderOnly(c.firstOrderOnly);
    setCUsageLimit(c.usageLimit);
    setCApplicableProductIds(c.applicableProductIds || []);
    setCStartDate(toDatetimeLocalValue(c.startDate));
    setCEndDate(toDatetimeLocalValue(c.endDate));
    setCIsActive(c.isActive);
    setErrorMsg(null);
    setShowCouponForm(true);
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const payload = {
        code: cCode.trim().toUpperCase(),
        title: cTitle,
        description: cDescription,
        offerCategory: cOfferCategory,
        discountType: cDiscountType,
        discountValue: cDiscountValue,
        minOrderValue: cMinOrderValue,
        maxDiscount: cMaxDiscount,
        firstOrderOnly: cFirstOrderOnly,
        usageLimit: cUsageLimit,
        applicableProductIds: cApplicableProductIds,
        startDate: cStartDate ? new Date(cStartDate).toISOString() : new Date().toISOString(),
        endDate: cEndDate
          ? new Date(cEndDate).toISOString()
          : new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
        isActive: cIsActive,
      };
      if (editingCouponId) {
        await apiRequest(`/api/admin/coupons/${editingCouponId}`, {
          method: 'PUT',
          token: adminToken,
          body: payload,
        });
        flash(`Coupon ${payload.code} updated.`);
      } else {
        await apiRequest('/api/admin/coupons', {
          method: 'POST',
          token: adminToken,
          body: payload,
        });
        flash(`Coupon ${payload.code} created and published.`);
      }
      setShowCouponForm(false);
      resetCouponForm();
      await Promise.all([loadOffers(), onDataUpdated()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save coupon.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCouponStatus = async (c: Coupon) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/admin/coupons/${c.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { isActive: !c.isActive },
      });
      await Promise.all([loadOffers(), onDataUpdated()]);
      flash(`Coupon ${c.code} ${!c.isActive ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update coupon status.');
    }
  };

  const handleDeleteCoupon = async (c: Coupon) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/admin/coupons/${c.id}`, {
        method: 'DELETE',
        token: adminToken,
      });
      await Promise.all([loadOffers(), onDataUpdated()]);
      flash(`Deleted coupon ${c.code}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete coupon.');
    }
  };

  const filteredApprovedProducts = useMemo(() => {
    return approvedProducts.filter((p) => {
      if (productTypeFilter !== 'all' && p.productType !== productTypeFilter) return false;
      if (productSearch.trim()) {
        const q = productSearch.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.collectionName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [approvedProducts, productTypeFilter, productSearch]);

  const activePriceCap = getSectionPriceCap(offerType, targetSection);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Offers, Campaigns & Coupon Codes</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Manage First Order Offers, Grand Sale, Festival Offers, Deal of the Day, Under ₹299 / ₹599 / ₹999 collections, and Coupon Codes.
          </p>
        </div>
        {activeTab === 'campaigns' ? (
          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openNewOfferForm())}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showForm ? 'Back to All Offers' : 'Create New Offer'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => (showCouponForm ? setShowCouponForm(false) : openNewCouponForm())}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showCouponForm ? 'Back to All Coupons' : 'Create Coupon Code'}</span>
          </button>
        )}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-2">
        <button
          type="button"
          onClick={() => {
            setActiveTab('campaigns');
            setShowCouponForm(false);
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md cursor-pointer ${
            activeTab === 'campaigns'
              ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
              : 'text-[#6B6862] dark:text-[#A39F97] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24]'
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
          <span>Promotional Offers ({offers.length})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('coupons');
            setShowForm(false);
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md cursor-pointer ${
            activeTab === 'coupons'
              ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
              : 'text-[#6B6862] dark:text-[#A39F97] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24]'
          }`}
        >
          <Ticket className="w-3.5 h-3.5" />
          <span>Coupon Codes ({coupons.length})</span>
        </button>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#BBF7D0] text-xs font-medium flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {uploadState && (
        <UploadStatusIndicator state={uploadState} onDismiss={() => setUploadState(null)} />
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {activeTab === 'campaigns' && showForm && (
        <form onSubmit={handleSubmitOffer} className="space-y-6">
          <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
              <h3 className="font-display text-xl font-semibold">
                {editingOfferId ? 'Edit Offer & Assigned Products' : 'Create Promotional Offer'}
              </h3>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="accent-[#8C1D2F]"
                />
                <span>Active on Homepage</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-medium mb-1">Offer Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Under ₹599"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Offer Subtitle / Description</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="e.g. Fashion at affordable prices"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Offer Category</label>
                <input
                  type="text"
                  value={offerCategory}
                  onChange={(e) => setOfferCategory(e.target.value)}
                  placeholder="e.g. Festive Edit, Ready-to-Ship, Apparel"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Offer Type *</label>
                <select
                  value={offerType}
                  onChange={(e) => {
                    const nextType = e.target.value as OfferType;
                    setOfferType(nextType);
                    const matched = OFFER_TYPE_OPTIONS.find((o) => o.value === nextType);
                    if (matched?.defaultSection) setTargetSection(matched.defaultSection);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  {OFFER_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1">Target Homepage Section *</label>
                <select
                  value={targetSection}
                  onChange={(e) => setTargetSection(e.target.value as HomepageOfferSectionKey)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  {TARGET_SECTION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1">Display Priority (1 = Top)</label>
                <input
                  type="number"
                  min={1}
                  value={displayPriority}
                  onChange={(e) => setDisplayPriority(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Discount Mode</label>
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as 'none' | 'percent' | 'flat')}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  <option value="none">No Global Offer Discount (Use Product Promo Price)</option>
                  <option value="percent">Percentage Discount (%)</option>
                  <option value="flat">Fixed / Flat Discount (₹)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1">
                  {discountType === 'percent' ? 'Discount Percentage (%)' : 'Fixed Discount (₹)'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={discountType === 'percent' ? 95 : undefined}
                  disabled={discountType === 'none'}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] disabled:opacity-50"
                />
              </div>

              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium mb-1">Min Order (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={minOrderValue}
                    onChange={(e) => setMinOrderValue(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Max Discount (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={maxDiscount}
                    onChange={(e) => setMaxDiscount(Math.max(0, Number(e.target.value) || 0))}
                    placeholder="0 = No cap"
                    className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">Start Date & Time</label>
                <input
                  type="datetime-local"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">End Date & Time</label>
                <input
                  type="datetime-local"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Promotional Banner Image</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={bannerImage}
                    onChange={(e) => setBannerImage(e.target.value)}
                    placeholder="Paste URL or upload image"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                  <label className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingBanner ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept={ALLOWED_MEDIA_ACCEPT}
                      onChange={handleBannerUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>

            {bannerImage && (
              <div className="pt-2">
                <p className="text-[11px] text-[#6B6862] mb-1.5">Banner Preview</p>
                <div className="h-32 w-full sm:w-96 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6] dark:bg-[#1E1E24]">
                  <SmartImage src={bannerImage} alt="Offer Banner Preview" className="w-full h-full object-cover" />
                </div>
              </div>
            )}
          </div>

          {/* Product Selection & Offer Price Control */}
          <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-semibold">
                  Select Approved Products & Offer Pricing ({selectedProducts.length} selected)
                </h3>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                  Only published Ready-to-Ship and Custom-Stitching products can be assigned.
                  {activePriceCap !== null && (
                    <strong className="text-[#8C1D2F] dark:text-[#E06D7E] ml-1">
                      Strict rule: Final selling price must be below ₹{activePriceCap}.
                    </strong>
                  )}
                </p>
              </div>
            </div>

            {/* Selected Products Pricing Table */}
            {selectedProducts.length > 0 && (
              <div className="overflow-x-auto border border-[#E8E4DC] dark:border-[#27272C] rounded-lg">
                <table className="w-full min-w-[740px] text-left text-xs">
                  <thead>
                    <tr className="bg-[#FAF9F7] dark:bg-[#121216] border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                      <th className="py-2.5 px-3">Selected Product</th>
                      <th className="py-2.5 px-3">Base Price</th>
                      <th className="py-2.5 px-3">Promo Garment Price (₹)</th>
                      <th className="py-2.5 px-3">Offer Discount (%)</th>
                      <th className="py-2.5 px-3">Final Customer Price</th>
                      <th className="py-2.5 px-3">Order</th>
                      <th className="py-2.5 px-3 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                    {selectedProducts.map((sp) => {
                      const prod = approvedProducts.find((p) => p.id === sp.productId);
                      const prev = previewPrices[sp.productId];
                      const finalPrice = prev?.unitTotal ?? prod?.priceBreakdown.unitTotal ?? 0;
                      const exceedsCap = activePriceCap !== null && finalPrice >= activePriceCap;
                      return (
                        <tr key={sp.productId}>
                          <td className="py-2.5 px-3">
                            <div className="font-medium">{sp.productName || prod?.name}</div>
                            <div className="text-[11px] text-[#6B6862]">
                              {prod?.productType === 'custom_stitching' ? 'Custom Stitching' : 'Ready-to-Ship'} · {sp.categoryName || prod?.categoryName}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular">
                            {formatINR(prod?.adminPricing?.sellingPrice ?? sp.baseSellingPrice ?? 0)}
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              min={1}
                              value={sp.promoPrice ?? ''}
                              onChange={(e) =>
                                handleUpdateAssignedProduct(sp.productId, 'promoPrice', e.target.value)
                              }
                              placeholder="Optional ₹"
                              className="w-28 px-2 py-1 font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              min={0}
                              max={95}
                              value={sp.discountPercent ?? ''}
                              onChange={(e) =>
                                handleUpdateAssignedProduct(sp.productId, 'discountPercent', e.target.value)
                              }
                              placeholder="Optional %"
                              className="w-24 px-2 py-1 font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular">
                            <span
                              className={`font-semibold ${
                                exceedsCap
                                  ? 'text-[#DC2626]'
                                  : 'text-[#16A34A]'
                              }`}
                            >
                              {formatINR(finalPrice)}
                            </span>
                            {prev && prev.discountPercentage > 0 && (
                              <span className="ml-1.5 text-[11px] text-[#6B6862]">
                                ({prev.discountPercentage}% OFF)
                              </span>
                            )}
                            {exceedsCap && (
                              <div className="text-[10px] text-[#DC2626]">
                                Must be &lt; ₹{activePriceCap}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              min={0}
                              value={sp.sortOrder}
                              onChange={(e) =>
                                handleUpdateAssignedProduct(sp.productId, 'sortOrder', e.target.value)
                              }
                              className="w-16 px-2 py-1 font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => prod && handleToggleProduct(prod)}
                              className="text-[#DC2626] hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Catalog Picker */}
            <div className="space-y-3 pt-2">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search approved Ready-to-Ship or Custom-Stitching products..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <select
                  value={productTypeFilter}
                  onChange={(e) =>
                    setProductTypeFilter(e.target.value as 'all' | 'ready_to_ship' | 'custom_stitching')
                  }
                  className="px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  <option value="all">All Listing Types</option>
                  <option value="ready_to_ship">Ready-to-Ship Only</option>
                  <option value="custom_stitching">Custom Stitching Only</option>
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
                {filteredApprovedProducts.map((p) => {
                  const isSelected = selectedProducts.some((sp) => sp.productId === p.id);
                  const thumb = p.variants[0]?.images[0] || p.primaryImages[0] || '';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleToggleProduct(p)}
                      className={`flex items-center justify-between gap-3 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#8C1D2F] bg-[#8C1D2F]/5 dark:bg-[#8C1D2F]/15'
                          : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] hover:border-[#8C1D2F]/50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-12 rounded overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                          <SmartImage src={thumb} alt={p.name} className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{p.name}</div>
                          <div className="text-[11px] text-[#6B6862] truncate">
                            {p.productType === 'custom_stitching' ? 'Custom Stitching' : 'Ready-to-Ship'} · {formatINR(p.priceBreakdown.unitTotal)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded text-[11px] font-medium shrink-0 ${
                          isSelected
                            ? 'bg-[#8C1D2F] text-white'
                            : 'border border-[#E8E4DC] dark:border-[#27272C]'
                        }`}
                      >
                        {isSelected ? 'Added' : 'Select'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-4 py-2.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-md cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving Offer...' : editingOfferId ? 'Save Offer Changes' : 'Create & Publish Offer'}
            </button>
          </div>
        </form>
      )}

      {activeTab === 'campaigns' && !showForm && (
        <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
          {loading ? (
            <p className="text-xs text-[#6B6862] py-8 text-center">Loading offers & promotions...</p>
          ) : offers.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <Tag className="w-8 h-8 text-[#8C1D2F] mx-auto opacity-80" />
              <p className="text-sm font-medium">No promotional offers created yet.</p>
              <p className="text-xs text-[#6B6862] max-w-md mx-auto">
                Create Deal of the Day, First Order Offers, Grand Sale, Festival Offers, or Under ₹299 / ₹599 / ₹999 collections to dynamically update your storefront.
              </p>
              <button
                type="button"
                onClick={openNewOfferForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create First Offer</span>
              </button>
            </div>
          ) : (
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  <th className="py-2.5 pr-4">Offer</th>
                  <th className="py-2.5 pr-4">Type / Target</th>
                  <th className="py-2.5 pr-4">Discount</th>
                  <th className="py-2.5 pr-4">Schedule</th>
                  <th className="py-2.5 pr-4">Priority</th>
                  <th className="py-2.5 pr-4">Products</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                {offers.map((o) => {
                  const statusColor =
                    o.scheduleStatus === 'live'
                      ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                      : o.scheduleStatus === 'scheduled'
                        ? 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A8A] dark:text-[#BFDBFE]'
                        : o.scheduleStatus === 'expired'
                          ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                          : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]';
                  return (
                    <tr key={o.id}>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3">
                          {o.bannerImage && (
                            <div className="w-12 h-9 rounded overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                              <SmartImage src={o.bannerImage} alt={o.title} className="w-full h-full object-cover" />
                            </div>
                          )}
                          <div>
                            <div className="font-semibold">{o.title}</div>
                            <div className="text-[11px] text-[#6B6862] line-clamp-1">
                              {o.subtitle || o.offerCategory}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <div>{OFFER_TYPE_OPTIONS.find((t) => t.value === o.offerType)?.label || o.offerType}</div>
                        <div className="text-[11px] text-[#6B6862]">
                          → {TARGET_SECTION_OPTIONS.find((s) => s.value === o.targetSection)?.label || o.targetSection}
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        {o.discountType === 'percent' && o.discountValue > 0
                          ? `${o.discountValue}%`
                          : o.discountType === 'flat' && o.discountValue > 0
                            ? formatINR(o.discountValue)
                            : 'Per-Product'}
                      </td>
                      <td className="py-3 pr-4 text-[11px] text-[#6B6862]">
                        <div className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          <span>{new Date(o.startDate).toLocaleDateString()}</span>
                        </div>
                        <div>to {new Date(o.endDate).toLocaleDateString()}</div>
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">#{o.displayPriority}</td>
                      <td className="py-3 pr-4">
                        <span className="inline-flex items-center gap-1 font-mono-tabular">
                          <Package className="w-3 h-3" />
                          {o.products.length}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          onClick={() => handleToggleOfferStatus(o)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize cursor-pointer ${statusColor}`}
                        >
                          {o.scheduleStatus}
                        </button>
                      </td>
                      <td className="py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditOfferForm(o)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteOffer(o)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'coupons' && showCouponForm && (
        <form onSubmit={handleSaveCoupon} className="space-y-6">
          <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
              <h3 className="font-display text-xl font-semibold">
                {editingCouponId ? 'Edit Coupon Code' : 'Create Coupon Code'}
              </h3>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={cIsActive}
                  onChange={(e) => setCIsActive(e.target.checked)}
                  className="accent-[#8C1D2F]"
                />
                <span>Active at Checkout</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-medium mb-1">Coupon Code *</label>
                <input
                  type="text"
                  required
                  value={cCode}
                  onChange={(e) => setCCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                  placeholder="e.g. WELCOME20"
                  className="w-full px-3 py-2 font-mono-tabular uppercase rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Campaign Title</label>
                <input
                  type="text"
                  value={cTitle}
                  onChange={(e) => setCTitle(e.target.value)}
                  placeholder="e.g. First Order Welcome Saving"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Offer Category</label>
                <select
                  value={cOfferCategory}
                  onChange={(e) => setCOfferCategory(e.target.value as Coupon['offerCategory'])}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  <option value="first_order">First Order Offer</option>
                  <option value="grand_sale">Grand Sale</option>
                  <option value="festival">Festival Offer</option>
                  <option value="coupon">Standard Coupon</option>
                  <option value="general">General</option>
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1">Discount Type *</label>
                <select
                  value={cDiscountType}
                  onChange={(e) => setCDiscountType(e.target.value as 'percent' | 'flat')}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  <option value="percent">Percentage Discount (%)</option>
                  <option value="flat">Fixed Flat Discount (₹)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1">
                  {cDiscountType === 'percent' ? 'Discount Percentage (%) *' : 'Flat Discount Amount (₹) *'}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={cDiscountType === 'percent' ? 95 : undefined}
                  value={cDiscountValue}
                  onChange={(e) => setCDiscountValue(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium mb-1">Min Order (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={cMinOrderValue}
                    onChange={(e) => setCMinOrderValue(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Max Discount (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={cMaxDiscount}
                    onChange={(e) => setCMaxDiscount(Math.max(0, Number(e.target.value) || 0))}
                    placeholder="0 = No cap"
                    className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">Description (shown to shoppers)</label>
                <input
                  type="text"
                  value={cDescription}
                  onChange={(e) => setCDescription(e.target.value)}
                  placeholder="e.g. Valid on orders above ₹999"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Usage Limit (0 = Unlimited)</label>
                <input
                  type="number"
                  min={0}
                  value={cUsageLimit}
                  onChange={(e) => setCUsageLimit(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cFirstOrderOnly}
                    onChange={(e) => setCFirstOrderOnly(e.target.checked)}
                    className="accent-[#8C1D2F]"
                  />
                  <span>Restrict to Customer First Order Only</span>
                </label>
              </div>

              <div>
                <label className="block font-medium mb-1">Start Date & Time</label>
                <input
                  type="datetime-local"
                  required
                  value={cStartDate}
                  onChange={(e) => setCStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Expiry Date & Time</label>
                <input
                  type="datetime-local"
                  required
                  value={cEndDate}
                  onChange={(e) => setCEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            </div>

            {/* Optional Product Restriction */}
            <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-2">
              <p className="text-xs font-medium">
                Product Scope (leave empty to apply to all published products, or select specific dresses)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                {approvedProducts.map((p) => {
                  const checked = cApplicableProductIds.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer ${
                        checked
                          ? 'border-[#8C1D2F] bg-[#8C1D2F]/5'
                          : 'border-[#E8E4DC] dark:border-[#27272C]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setCApplicableProductIds((prev) =>
                            checked ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                          )
                        }
                        className="accent-[#8C1D2F]"
                      />
                      <span className="truncate">{p.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setShowCouponForm(false);
                resetCouponForm();
              }}
              className="px-4 py-2.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-md cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving Coupon...' : editingCouponId ? 'Update Coupon Code' : 'Publish Coupon Code'}
            </button>
          </div>
        </form>
      )}

      {activeTab === 'coupons' && !showCouponForm && (
        <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
          {loading ? (
            <p className="text-xs text-[#6B6862] py-8 text-center">Loading coupon codes...</p>
          ) : coupons.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <Ticket className="w-8 h-8 text-[#8C1D2F] mx-auto opacity-80" />
              <p className="text-sm font-medium">No coupon codes created yet.</p>
              <p className="text-xs text-[#6B6862] max-w-md mx-auto">
                Create promo codes for First Order discounts, Festival sales, or sitewide savings that customers can apply directly at checkout.
              </p>
              <button
                type="button"
                onClick={openNewCouponForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create First Coupon</span>
              </button>
            </div>
          ) : (
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  <th className="py-2.5 pr-4">Code</th>
                  <th className="py-2.5 pr-4">Campaign / Rules</th>
                  <th className="py-2.5 pr-4">Discount</th>
                  <th className="py-2.5 pr-4">Usage</th>
                  <th className="py-2.5 pr-4">Schedule</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                {coupons.map((c) => {
                  const statusColor =
                    c.scheduleStatus === 'live'
                      ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                      : c.scheduleStatus === 'scheduled'
                        ? 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A8A] dark:text-[#BFDBFE]'
                        : c.scheduleStatus === 'expired'
                          ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                          : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]';
                  return (
                    <tr key={c.id}>
                      <td className="py-3 pr-4">
                        <span className="font-mono-tabular font-semibold text-sm text-[#8C1D2F] dark:text-[#E06D7E]">
                          {c.code}
                        </span>
                        <div className="text-[11px] text-[#6B6862] capitalize">{c.offerCategory.replace('_', ' ')}</div>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-medium">{c.title || c.code}</div>
                        <div className="text-[11px] text-[#6B6862]">
                          {c.minOrderValue > 0 ? `Min ${formatINR(c.minOrderValue)}` : 'No minimum'}
                          {c.firstOrderOnly ? ' · First Order Only' : ''}
                          {c.applicableProductIds.length > 0 ? ` · ${c.applicableProductIds.length} products` : ''}
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        <div className="font-semibold">
                          {c.discountType === 'percent' ? `${c.discountValue}% OFF` : `${formatINR(c.discountValue)} OFF`}
                        </div>
                        {c.maxDiscount > 0 && (
                          <div className="text-[11px] text-[#6B6862]">Up to {formatINR(c.maxDiscount)}</div>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        {c.usedCount} / {c.usageLimit > 0 ? c.usageLimit : '∞'}
                      </td>
                      <td className="py-3 pr-4 text-[11px] text-[#6B6862]">
                        <div>{new Date(c.startDate).toLocaleDateString()}</div>
                        <div>to {new Date(c.endDate).toLocaleDateString()}</div>
                      </td>
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          onClick={() => handleToggleCouponStatus(c)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize cursor-pointer ${statusColor}`}
                        >
                          {c.scheduleStatus}
                        </button>
                      </td>
                      <td className="py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditCouponForm(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCoupon(c)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
