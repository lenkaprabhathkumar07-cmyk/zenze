import React, { useCallback, useEffect, useState } from 'react';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  Edit3,
  Eye,
  Image as ImageIcon,
  Layers,
  Monitor,
  Plus,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import type {
  BannerDestinationType,
  BannerPlacement,
  Category,
  HomepageBanner,
  Offer,
  Product,
} from '../../shared/types';

const PLACEMENT_OPTIONS: Array<{ value: BannerPlacement; label: string; description: string }> = [
  {
    value: 'top_promo',
    label: 'Top Promotional Offer Banner',
    description: 'Appears immediately at the top of the homepage above category shortcuts.',
  },
  {
    value: 'grand_sale',
    label: 'Grand Sale Showcase Banner',
    description: 'Featured large campaign banner highlighting major seasonal or grand sales.',
  },
  {
    value: 'deal_banner',
    label: 'Deal of the Day Banner',
    description: 'Appears alongside the Deal of the Day curated showcase.',
  },
  {
    value: 'mid_strip',
    label: 'Mid-Page Offer Strip',
    description: 'Appears between price-based collections and department showcases.',
  },
  {
    value: 'account_carousel',
    label: 'My Account Promotional Carousel',
    description: 'Appears in the customer My Account carousel (Special Customer Offers).',
  },
  {
    value: 'mens_hero',
    label: "Men's Fashion Hero Banner",
    description: "Replaces or highlights the primary editorial hero banner on the /mens storefront page.",
  },
  {
    value: 'mens_promo',
    label: "Men's Fashion Promotional Strip",
    description: "Appears as a promotional showcase strip inside the Men's Fashion collection page.",
  },
  {
    value: 'womens_hero',
    label: "Women's Fashion Hero Banner",
    description: "Highlights the primary editorial hero banner on the /womens landing experience.",
  },
  {
    value: 'womens_promo',
    label: "Women's Fashion Promotional Strip",
    description: "Appears inside Women's Instant Order & Women's Fashion curated pages.",
  },
];

const DESTINATION_TYPE_OPTIONS: Array<{ value: BannerDestinationType; label: string }> = [
  { value: 'category', label: 'Category Page' },
  { value: 'product', label: 'Specific Product Page' },
  { value: 'offer', label: 'Offer Collection Page' },
  { value: 'section', label: 'Homepage Section' },
  { value: 'url', label: 'Custom Internal / HTTPS URL' },
];

const HOMEPAGE_SECTION_TARGETS = [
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

export function AdminHomepageManagement({
  adminToken,
  categories,
  products,
  onDataUpdated,
}: {
  adminToken: string;
  categories: Category[];
  products: Product[];
  onDataUpdated: () => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<'banners' | 'categories'>('banners');
  const [banners, setBanners] = useState<HomepageBanner[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Banner Editor state
  const [showForm, setShowForm] = useState(false);
  const [editingBannerId, setEditingBannerId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [offerText, setOfferText] = useState('');
  const [discountType, setDiscountType] = useState<'none' | 'percent' | 'flat'>('none');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [bannerImage, setBannerImage] = useState('');
  const [placement, setPlacement] = useState<BannerPlacement>('top_promo');
  const [destinationType, setDestinationType] = useState<BannerDestinationType>('section');
  const [destinationValue, setDestinationValue] = useState('grand_sale');
  const [displayOrder, setDisplayOrder] = useState<number>(1);
  const [startDate, setStartDate] = useState<string>(() => toDatetimeLocalValue(new Date().toISOString()));
  const [endDate, setEndDate] = useState<string>(() =>
    toDatetimeLocalValue(new Date(Date.now() + 30 * 86400 * 1000).toISOString())
  );
  const [isActive, setIsActive] = useState(true);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);

  // Category Shortcut quick upload tracking
  const [updatingCatId, setUpdatingCatId] = useState<number | null>(null);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 4000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, oRes] = await Promise.all([
        apiRequest<{ banners: HomepageBanner[] }>('/api/admin/banners', { token: adminToken }),
        apiRequest<{ offers: Offer[] }>('/api/admin/offers', { token: adminToken }),
      ]);
      setBanners(bRes.banners.filter((b) => b.placement !== 'hero_slider'));
      setOffers(oRes.offers);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load homepage banners.');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    loadData().catch(() => {});
  }, [loadData]);

  const resetForm = () => {
    setEditingBannerId(null);
    setTitle('');
    setSubtitle('');
    setOfferText('');
    setDiscountType('none');
    setDiscountValue(0);
    setBannerImage('');
    setPlacement('top_promo');
    setDestinationType('section');
    setDestinationValue('grand_sale');
    setDisplayOrder(banners.length + 1);
    setStartDate(toDatetimeLocalValue(new Date().toISOString()));
    setEndDate(toDatetimeLocalValue(new Date(Date.now() + 30 * 86400 * 1000).toISOString()));
    setIsActive(true);
    setErrorMsg(null);
  };

  const openNewBannerForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditBannerForm = (b: HomepageBanner) => {
    setEditingBannerId(b.id);
    setTitle(b.title);
    setSubtitle(b.subtitle);
    setOfferText(b.offerText);
    setDiscountType(b.discountType);
    setDiscountValue(b.discountValue);
    setBannerImage(b.bannerImage);
    setPlacement(b.placement);
    setDestinationType(b.destinationType);
    setDestinationValue(b.destinationValue);
    setDisplayOrder(b.displayOrder);
    setStartDate(toDatetimeLocalValue(b.startDate));
    setEndDate(toDatetimeLocalValue(b.endDate));
    setIsActive(b.isActive);
    setErrorMsg(null);
    setShowForm(true);
  };

  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setErrorMsg(null);
    try {
      const res = await uploadMediaFile({
        file,
        token: adminToken,
        endpoint: '/api/admin/upload-image',
        purpose: 'admin_media',
        allowedKind: 'image_or_video',
        fileNameOverride: `homepage-banner-${file.name}`,
        onProgress: (state) => setUploadState(state),
      });
      setBannerImage(res.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Banner upload failed.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleDestinationTypeChange = (nextType: BannerDestinationType) => {
    setDestinationType(nextType);
    if (nextType === 'category') {
      setDestinationValue(categories[0]?.slug || '');
    } else if (nextType === 'product') {
      setDestinationValue(products[0]?.slug || '');
    } else if (nextType === 'offer') {
      setDestinationValue(offers[0] ? String(offers[0].id) : '');
    } else if (nextType === 'section') {
      setDestinationValue('grand_sale');
    } else {
      setDestinationValue('/shop');
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const payload = {
        title,
        subtitle,
        offerText,
        discountType,
        discountValue,
        bannerImage,
        destinationType,
        destinationValue,
        placement,
        displayOrder,
        startDate: startDate ? new Date(startDate).toISOString() : new Date().toISOString(),
        endDate: endDate
          ? new Date(endDate).toISOString()
          : new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
        isActive,
      };
      if (editingBannerId) {
        await apiRequest(`/api/admin/banners/${editingBannerId}`, {
          method: 'PUT',
          token: adminToken,
          body: payload,
        });
        flash('Banner updated and synced to customer homepage.');
      } else {
        await apiRequest('/api/admin/banners', {
          method: 'POST',
          token: adminToken,
          body: payload,
        });
        flash('Banner published to customer homepage.');
      }
      setShowForm(false);
      resetForm();
      await Promise.all([loadData(), onDataUpdated()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save banner.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBannerStatus = async (b: HomepageBanner) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/admin/banners/${b.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { isActive: !b.isActive },
      });
      await Promise.all([loadData(), onDataUpdated()]);
      flash(`Banner "${b.title}" ${!b.isActive ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update banner status.');
    }
  };

  const handleDeleteBanner = async (b: HomepageBanner) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/admin/banners/${b.id}`, {
        method: 'DELETE',
        token: adminToken,
      });
      await Promise.all([loadData(), onDataUpdated()]);
      flash(`Banner "${b.title}" deleted.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete banner.');
    }
  };

  const handleReorder = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= banners.length) return;
    const reordered = [...banners];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setBanners(reordered);
    try {
      const res = await apiRequest<{ banners: HomepageBanner[] }>('/api/admin/banners/reorder', {
        method: 'PATCH',
        token: adminToken,
        body: { orderedIds: reordered.map((b) => b.id) },
      });
      setBanners(res.banners.filter((b) => b.placement !== 'hero_slider'));
      await onDataUpdated();
      flash('Banner display order updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reorder banners.');
      loadData().catch(() => {});
    }
  };

  const handleCategoryImageUpload = async (cat: Category, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUpdatingCatId(cat.id);
    setErrorMsg(null);
    try {
      const uploadRes = await uploadMediaFile({
        file,
        token: adminToken,
        endpoint: '/api/admin/upload-image',
        purpose: 'admin_media',
        allowedKind: 'image_or_video',
        fileNameOverride: `category-${cat.slug}-${file.name}`,
        onProgress: (state) => setUploadState(state),
      });
      await apiRequest(`/api/admin/categories/${cat.id}`, {
        method: 'PUT',
        token: adminToken,
        body: { imageUrl: uploadRes.url },
      });
      await onDataUpdated();
      flash(`Updated shortcut image for ${cat.name}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Category image upload failed.');
    } finally {
      setUpdatingCatId(null);
    }
  };

  const discountLabel =
    discountType === 'percent' && discountValue > 0
      ? `UP TO ${discountValue}% OFF`
      : discountType === 'flat' && discountValue > 0
        ? `FLAT ${formatINR(discountValue)} OFF`
        : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Homepage Management</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Publish live promotional banners, control banner placements and expiry schedules, preview desktop/mobile layouts, and customize horizontal category shortcut images.
          </p>
        </div>

        {subTab === 'banners' && (
          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openNewBannerForm())}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showForm ? 'Back to All Banners' : 'Create Homepage Banner'}</span>
          </button>
        )}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-2">
        <button
          type="button"
          onClick={() => {
            setSubTab('banners');
            setShowForm(false);
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md cursor-pointer ${
            subTab === 'banners'
              ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
              : 'text-[#6B6862] dark:text-[#A39F97] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24]'
          }`}
        >
          <ImageIcon className="w-3.5 h-3.5" />
          <span>Promotional Banners ({banners.length})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab('categories');
            setShowForm(false);
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md cursor-pointer ${
            subTab === 'categories'
              ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
              : 'text-[#6B6862] dark:text-[#A39F97] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Category Shortcuts ({categories.length})</span>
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

      {subTab === 'banners' && showForm && (
        <form onSubmit={handleSaveBanner} className="space-y-6">
          <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
              <h3 className="font-display text-xl font-semibold">
                {editingBannerId ? 'Edit Homepage Banner' : 'Create Homepage Promotional Banner'}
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
                <label className="block font-medium mb-1">Banner Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Grand Festive Couture Sale"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Subtitle</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="e.g. Handwoven silks & modern tailoring"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Offer Highlight Text</label>
                <input
                  type="text"
                  value={offerText}
                  onChange={(e) => setOfferText(e.target.value)}
                  placeholder="e.g. EXTRA ₹300 OFF FIRST ORDER"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Homepage Placement *</label>
                <select
                  value={placement}
                  onChange={(e) => setPlacement(e.target.value as BannerPlacement)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  {PLACEMENT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[#6B6862] mt-1">
                  {PLACEMENT_OPTIONS.find((p) => p.value === placement)?.description}
                </p>
              </div>

              <div>
                <label className="block font-medium mb-1">Discount Type</label>
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as 'none' | 'percent' | 'flat')}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  <option value="none">No Numeric Discount Label</option>
                  <option value="percent">Percentage Discount (%)</option>
                  <option value="flat">Fixed Flat Discount (₹)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1">
                  {discountType === 'percent' ? 'Discount (%)' : 'Flat Discount (₹)'}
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

              <div>
                <label className="block font-medium mb-1">Click Destination Type *</label>
                <select
                  value={destinationType}
                  onChange={(e) => handleDestinationTypeChange(e.target.value as BannerDestinationType)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  {DESTINATION_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1">Destination Target *</label>
                {destinationType === 'category' ? (
                  <select
                    value={destinationValue}
                    onChange={(e) => setDestinationValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.slug}>
                        {c.name} ({c.parentSection})
                      </option>
                    ))}
                  </select>
                ) : destinationType === 'product' ? (
                  <select
                    value={destinationValue}
                    onChange={(e) => setDestinationValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  >
                    {products
                      .filter((p) => p.isPublished)
                      .map((p) => (
                        <option key={p.id} value={p.slug}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                ) : destinationType === 'offer' ? (
                  <select
                    value={destinationValue}
                    onChange={(e) => setDestinationValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  >
                    {offers.length === 0 ? (
                      <option value="">No active offers created yet</option>
                    ) : (
                      offers.map((o) => (
                        <option key={o.id} value={String(o.id)}>
                          {o.title} ({o.scheduleStatus})
                        </option>
                      ))
                    )}
                  </select>
                ) : destinationType === 'section' ? (
                  <select
                    value={destinationValue}
                    onChange={(e) => setDestinationValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  >
                    {HOMEPAGE_SECTION_TARGETS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={destinationValue}
                    onChange={(e) => setDestinationValue(e.target.value)}
                    placeholder="/shop?section=Kids or https://..."
                    className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                )}
              </div>

              <div>
                <label className="block font-medium mb-1">Display Order</label>
                <input
                  type="number"
                  min={1}
                  value={displayOrder}
                  onChange={(e) => setDisplayOrder(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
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
                <label className="block font-medium mb-1">Expiry Date & Time</label>
                <input
                  type="datetime-local"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Banner Image (Upload or URL)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={bannerImage}
                    onChange={(e) => setBannerImage(e.target.value)}
                    placeholder="/uploads/... or /src/assets/..."
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                  <label className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingImage ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept={ALLOWED_MEDIA_ACCEPT}
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Live Banner Preview Before Publishing */}
          <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Eye className="w-4 h-4 text-[#8C1D2F]" />
                <span>Live Pre-Publish Banner Preview ({PLACEMENT_OPTIONS.find((p) => p.value === placement)?.label})</span>
              </div>
              <div className="inline-flex items-center border border-[#E8E4DC] dark:border-[#27272C] rounded-md overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 cursor-pointer ${
                    previewViewport === 'desktop'
                      ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                      : 'text-[#6B6862]'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 cursor-pointer ${
                    previewViewport === 'mobile'
                      ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                      : 'text-[#6B6862]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Mobile</span>
                </button>
              </div>
            </div>

            <div className={previewViewport === 'mobile' ? 'max-w-[375px] mx-auto' : 'w-full'}>
              <div
                className={`relative overflow-hidden rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] flex items-end ${
                  placement === 'grand_sale'
                    ? previewViewport === 'mobile'
                      ? 'min-h-[220px]'
                      : 'min-h-[280px]'
                    : placement === 'top_promo'
                      ? 'min-h-[120px]'
                      : 'min-h-[180px]'
                }`}
              >
                {bannerImage && (
                  <SmartImage
                    src={bannerImage}
                    alt={title || 'Banner preview'}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/25" />
                <div className="relative z-10 p-5 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 w-full">
                  <div className="space-y-1.5 max-w-xl">
                    {(offerText || discountLabel) && (
                      <p className="text-[11px] font-semibold tracking-[0.16em] uppercase text-[#E6D5B8]">
                        {[offerText, discountLabel].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    <h4 className="font-display text-xl sm:text-3xl font-semibold text-white">
                      {title || 'Your Banner Title Preview'}
                    </h4>
                    {subtitle && (
                      <p className="text-xs sm:text-sm text-[#E7E3DC] line-clamp-2">{subtitle}</p>
                    )}
                  </div>
                  <span className="inline-flex items-center px-4 py-2 text-xs font-medium bg-[#FFFFFF] text-[#141413] rounded-md whitespace-nowrap shrink-0 self-start sm:self-auto">
                    Explore Now
                  </span>
                </div>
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
              {saving ? 'Publishing...' : editingBannerId ? 'Save Banner Changes' : 'Publish Banner to Homepage'}
            </button>
          </div>
        </form>
      )}

      {subTab === 'banners' && !showForm && (
        <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
          {loading ? (
            <p className="text-xs text-[#6B6862] py-8 text-center">Loading homepage banners...</p>
          ) : banners.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <ImageIcon className="w-8 h-8 text-[#8C1D2F] mx-auto opacity-80" />
              <p className="text-sm font-medium">No homepage banners published yet.</p>
              <p className="text-xs text-[#6B6862] max-w-md mx-auto">
                Publish a Top Promotional Banner, Grand Sale Banner, Deal of the Day Banner, or Mid-Page Offer Strip to automatically update the customer storefront.
              </p>
              <button
                type="button"
                onClick={openNewBannerForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create First Banner</span>
              </button>
            </div>
          ) : (
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  <th className="py-2.5 pr-4">Order</th>
                  <th className="py-2.5 pr-4">Banner</th>
                  <th className="py-2.5 pr-4">Placement & Target</th>
                  <th className="py-2.5 pr-4">Offer / Discount</th>
                  <th className="py-2.5 pr-4">Schedule</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                {banners.map((b, idx) => {
                  const statusColor =
                    b.scheduleStatus === 'live'
                      ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                      : b.scheduleStatus === 'scheduled'
                        ? 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A8A] dark:text-[#BFDBFE]'
                        : b.scheduleStatus === 'expired'
                          ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                          : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]';
                  return (
                    <tr key={b.id}>
                      <td className="py-3 pr-4">
                        <div className="inline-flex items-center gap-1">
                          <span className="font-mono-tabular font-semibold w-5">#{b.displayOrder}</span>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleReorder(idx, -1)}
                            aria-label="Move banner up"
                            className="p-1 rounded border border-[#E8E4DC] dark:border-[#27272C] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === banners.length - 1}
                            onClick={() => handleReorder(idx, 1)}
                            aria-label="Move banner down"
                            className="p-1 rounded border border-[#E8E4DC] dark:border-[#27272C] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3">
                          {b.bannerImage && (
                            <div className="w-16 h-10 rounded overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                              <SmartImage src={b.bannerImage} alt={b.title} className="w-full h-full object-cover" />
                            </div>
                          )}
                          <div>
                            <div className="font-semibold">{b.title}</div>
                            <div className="text-[11px] text-[#6B6862] line-clamp-1">{b.subtitle}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-medium">
                          {PLACEMENT_OPTIONS.find((p) => p.value === b.placement)?.label || b.placement}
                        </div>
                        <div className="text-[11px] text-[#6B6862]">
                          → {b.destinationType}: {b.destinationValue}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
                          {b.discountType === 'percent' && b.discountValue > 0
                            ? `${b.discountValue}% OFF`
                            : b.discountType === 'flat' && b.discountValue > 0
                              ? `${formatINR(b.discountValue)} OFF`
                              : b.offerText || 'Featured'}
                        </div>
                        {b.offerText && b.discountType !== 'none' && (
                          <div className="text-[11px] text-[#6B6862]">{b.offerText}</div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-[11px] text-[#6B6862]">
                        <div className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          <span>{new Date(b.startDate).toLocaleDateString()}</span>
                        </div>
                        <div>to {new Date(b.endDate).toLocaleDateString()}</div>
                      </td>
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          onClick={() => handleToggleBannerStatus(b)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize cursor-pointer ${statusColor}`}
                        >
                          {b.scheduleStatus}
                        </button>
                      </td>
                      <td className="py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditBannerForm(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBanner(b)}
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

      {subTab === 'categories' && (
        <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
          <div>
            <h3 className="font-display text-xl font-semibold">Horizontal Category Shortcuts</h3>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              Upload or replace thumbnail photos shown in the customer homepage horizontal category strip.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] flex items-center gap-4"
              >
                <div className="w-16 h-16 rounded-lg overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#27272C]">
                  {cat.imageUrl ? (
                    <SmartImage src={cat.imageUrl} alt={cat.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#8E8980]">
                      <ImageIcon className="w-5 h-5" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="text-[11px] font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
                    {cat.parentSection}
                  </div>
                  <div className="text-sm font-semibold truncate">{cat.name}</div>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] rounded cursor-pointer">
                    <Upload className="w-3 h-3" />
                    <span>{updatingCatId === cat.id ? 'Uploading...' : 'Change Image'}</span>
                    <input
                      type="file"
                      accept={ALLOWED_MEDIA_ACCEPT}
                      onChange={(e) => handleCategoryImageUpload(cat, e)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
