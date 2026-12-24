import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Edit3,
  Eye,
  Images,
  Monitor,
  Plus,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import type {
  BannerDestinationType,
  Category,
  HomepageBanner,
  Offer,
  Product,
} from '../../shared/types';

const DESTINATION_TYPE_OPTIONS: Array<{ value: BannerDestinationType; label: string }> = [
  { value: 'url', label: 'Internal Page / Custom URL' },
  { value: 'category', label: 'Category Page' },
  { value: 'product', label: 'Specific Product Page' },
  { value: 'offer', label: 'Offer Collection Page' },
  { value: 'section', label: 'Homepage Section' },
];

const INTERNAL_PAGE_PRESETS = [
  { value: '/shop', label: 'All Collections (/shop)' },
  { value: '/new-arrivals', label: 'New Arrivals (/new-arrivals)' },
  { value: '/explore', label: 'Explore Discovery (/explore)' },
  { value: '/categories', label: 'Categories Directory (/categories)' },
  { value: '/shop?type=custom_stitching', label: 'Custom-Stitching Studio (/shop?type=custom_stitching)' },
  { value: '/shop?type=ready_to_ship', label: 'Ready-to-Ship (/shop?type=ready_to_ship)' },
];

const HOMEPAGE_SECTION_TARGETS = [
  { value: 'deal_of_the_day', label: 'Deal of the Day' },
  { value: 'under_299', label: 'Under ₹299' },
  { value: 'under_599', label: 'Under ₹599' },
  { value: 'under_999', label: 'Under ₹999' },
  { value: 'grand_sale', label: 'Grand Sale' },
  { value: 'festival', label: 'Festival Specials' },
  { value: 'trending_now', label: 'Trending Now' },
  { value: 'womens_fashion', label: "Women's Fashion" },
  { value: 'mens_fashion', label: "Men's Fashion" },
  { value: 'kids_fashion', label: 'Kids Fashion' },
  { value: 'traditional_wear', label: 'Traditional Wear' },
  { value: 'custom_stitching', label: 'Custom Stitching' },
  { value: 'new_arrivals', label: 'New Arrivals' },
  { value: 'best_deals', label: 'Best Deals' },
];

function filenameToTitle(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  if (!base) return 'ZENZE Collection';
  return base.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function HeroSlidePreviewCard({
  title,
  subtitle,
  description,
  buttonText,
  bannerImage,
  viewport,
}: {
  title: string;
  subtitle: string;
  description: string;
  buttonText: string;
  bannerImage: string;
  viewport: 'desktop' | 'mobile';
}) {
  return (
    <div className={viewport === 'mobile' ? 'max-w-[375px] mx-auto' : 'w-full'}>
      <div
        className={`relative w-full overflow-hidden rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] ${
          viewport === 'mobile' ? 'h-[320px]' : 'h-[380px]'
        }`}
      >
        {bannerImage ? (
          <SmartImage
            src={bannerImage}
            alt={title || 'Hero banner preview'}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[#8E8980] text-xs">
            Upload a hero image to preview
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/15" />

        <div className="absolute inset-0 px-4 sm:px-10 flex flex-col justify-end pb-7 sm:pb-11">
          <div className="max-w-2xl space-y-2.5">
            {subtitle && (
              <p className="text-[11px] sm:text-xs tracking-[0.2em] uppercase text-[#E6D5B8] font-medium">
                {subtitle}
              </p>
            )}
            <h4
              className={`font-display font-semibold text-white leading-[1.08] ${
                viewport === 'mobile' ? 'text-2xl' : 'text-3xl sm:text-4xl'
              }`}
            >
              {title || 'Hero Banner Headline Preview'}
            </h4>
            {description && (
              <p className="text-xs sm:text-sm text-[#E7E3DC] max-w-xl leading-relaxed line-clamp-2">
                {description}
              </p>
            )}
            <div className="pt-1">
              <span className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium bg-[#FFFFFF] text-[#141413] rounded-md">
                <span>{buttonText.trim() || 'Explore Collection'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        </div>

        {/* Simulated Slide Indicators */}
        <div className="absolute bottom-3.5 right-6 flex items-center gap-1.5">
          <span className="w-5 h-1.5 rounded-full bg-white" />
          <span className="w-1.5 h-1.5 rounded-full bg-white/45" />
          <span className="w-1.5 h-1.5 rounded-full bg-white/45" />
        </div>
      </div>
    </div>
  );
}

export function AdminHeroBannerManagement({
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
  const [allBanners, setAllBanners] = useState<HomepageBanner[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create / Edit single hero banner state
  const [showForm, setShowForm] = useState(false);
  const [editingBannerId, setEditingBannerId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [buttonText, setButtonText] = useState('Explore Collection');
  const [bannerImage, setBannerImage] = useState('');
  const [destinationType, setDestinationType] = useState<BannerDestinationType>('url');
  const [destinationValue, setDestinationValue] = useState('/shop');
  const [displayOrder, setDisplayOrder] = useState<number>(1);
  const [heroPlacement, setHeroPlacement] = useState<'hero_slider' | 'mens_hero' | 'womens_hero'>('hero_slider');
  const [isActive, setIsActive] = useState(true);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [uploadingSingle, setUploadingSingle] = useState(false);
  const [saving, setSaving] = useState(false);

  // Bulk multi-image upload state (supports 20+ banners effortlessly)
  const [bulkProgress, setBulkProgress] = useState<{ current: number; total: number } | null>(null);

  // Modal preview state for existing banner row
  const [previewBanner, setPreviewBanner] = useState<HomepageBanner | null>(null);
  const [previewModalViewport, setPreviewModalViewport] = useState<'desktop' | 'mobile'>('desktop');

  const heroBanners = useMemo(
    () =>
      allBanners.filter(
        (b) => b.placement === 'hero_slider' || b.placement === 'mens_hero' || b.placement === 'womens_hero'
      ),
    [allBanners]
  );

  const activeHeroCount = useMemo(
    () => heroBanners.filter((b) => b.scheduleStatus === 'live').length,
    [heroBanners]
  );

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 5000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, oRes] = await Promise.all([
        apiRequest<{ banners: HomepageBanner[] }>('/api/admin/banners', { token: adminToken }),
        apiRequest<{ offers: Offer[] }>('/api/admin/offers', { token: adminToken }),
      ]);
      setAllBanners(bRes.banners);
      setOffers(oRes.offers);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load hero banners.');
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
    setDescription('');
    setButtonText('Explore Collection');
    setBannerImage('');
    setDestinationType('url');
    setDestinationValue('/shop');
    setDisplayOrder(heroBanners.length + 1);
    setHeroPlacement('hero_slider');
    setIsActive(true);
    setErrorMsg(null);
  };

  const openNewForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (b: HomepageBanner) => {
    setEditingBannerId(b.id);
    setTitle(b.title);
    setSubtitle(b.subtitle);
    setDescription(b.description);
    setButtonText(b.buttonText || 'Explore Collection');
    setBannerImage(b.bannerImage);
    setDestinationType(b.destinationType);
    setDestinationValue(b.destinationValue || '/shop');
    setDisplayOrder(b.displayOrder);
    setHeroPlacement(
      b.placement === 'mens_hero' || b.placement === 'womens_hero' ? b.placement : 'hero_slider'
    );
    setIsActive(b.isActive);
    setErrorMsg(null);
    setShowForm(true);
  };

  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const uploadSingleFileToServer = async (file: File): Promise<string> => {
    const res = await uploadMediaFile({
      file,
      token: adminToken,
      endpoint: '/api/admin/upload-image',
      purpose: 'admin_media',
      allowedKind: 'image_or_video',
      fileNameOverride: `hero-banner-${file.name}`,
      onProgress: (state) => setUploadState(state),
    });
    return res.url;
  };

  const handleSingleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingSingle(true);
    setErrorMsg(null);
    try {
      const url = await uploadSingleFileToServer(file);
      setBannerImage(url);
      if (!title.trim()) {
        setTitle(filenameToTitle(file.name));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingSingle(false);
    }
  };

  // Upload multiple images at once (supports 20+ images smoothly in sequence)
  const handleBulkMultiImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setErrorMsg(null);
    setBulkProgress({ current: 0, total: files.length });

    let nextOrder =
      heroBanners.reduce((max, b) => Math.max(max, b.displayOrder), 0) + 1;
    let successCount = 0;

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setBulkProgress({ current: i + 1, total: files.length });
        const uploadedUrl = await uploadSingleFileToServer(file);
        const nowIso = new Date().toISOString();
        const tenYearsIso = new Date(Date.now() + 3650 * 86400 * 1000).toISOString();
        await apiRequest('/api/admin/banners', {
          method: 'POST',
          token: adminToken,
          body: {
            title: filenameToTitle(file.name),
            subtitle: 'ZENZE · YOUR VISION, OUR CREATION',
            description: 'Discover Ready-to-Ship couture or commission a Custom-Stitched piece.',
            buttonText: 'Explore Collection',
            offerText: '',
            discountType: 'none',
            discountValue: 0,
            bannerImage: uploadedUrl,
            destinationType: 'url',
            destinationValue: '/shop',
            placement: 'hero_slider',
            displayOrder: nextOrder++,
            startDate: nowIso,
            endDate: tenYearsIso,
            isActive: true,
          },
        });
        successCount++;
      }
      await Promise.all([loadData(), onDataUpdated()]);
      flash(`Uploaded and published ${successCount} hero banner${successCount === 1 ? '' : 's'} to the homepage slider.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Uploaded ${successCount} of ${files.length} images before error: ${err.message}`
          : 'Multi-image upload encountered an error.'
      );
      if (successCount > 0) {
        await Promise.all([loadData(), onDataUpdated()]);
      }
    } finally {
      setBulkProgress(null);
    }
  };

  const handleDestinationTypeChange = (nextType: BannerDestinationType) => {
    setDestinationType(nextType);
    if (nextType === 'category') {
      setDestinationValue(categories[0]?.slug || '');
    } else if (nextType === 'product') {
      setDestinationValue(products.find((p) => p.isPublished)?.slug || '');
    } else if (nextType === 'offer') {
      setDestinationValue(offers[0] ? String(offers[0].id) : '');
    } else if (nextType === 'section') {
      setDestinationValue('new_arrivals');
    } else {
      setDestinationValue('/shop');
    }
  };

  const handleSaveHeroBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!bannerImage.trim()) {
      setErrorMsg('Please upload a hero banner image before saving.');
      return;
    }
    setSaving(true);
    try {
      const existing = editingBannerId ? heroBanners.find((b) => b.id === editingBannerId) : null;
      const nowIso = existing?.startDate || new Date().toISOString();
      const tenYearsIso = existing?.endDate || new Date(Date.now() + 3650 * 86400 * 1000).toISOString();
      const payload = {
        title,
        subtitle,
        description,
        buttonText: buttonText.trim() || 'Explore Collection',
        offerText: '',
        discountType: 'none',
        discountValue: 0,
        bannerImage,
        destinationType,
        destinationValue: destinationValue || '/shop',
        placement: heroPlacement,
        displayOrder,
        startDate: nowIso,
        endDate: tenYearsIso,
        isActive,
      };
      if (editingBannerId) {
        await apiRequest(`/api/admin/banners/${editingBannerId}`, {
          method: 'PUT',
          token: adminToken,
          body: payload,
        });
        flash('Hero banner updated and synced immediately to the homepage slider.');
      } else {
        await apiRequest('/api/admin/banners', {
          method: 'POST',
          token: adminToken,
          body: payload,
        });
        flash('Hero banner added to the homepage slider.');
      }
      setShowForm(false);
      resetForm();
      await Promise.all([loadData(), onDataUpdated()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save hero banner.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (b: HomepageBanner) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/admin/banners/${b.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { isActive: !b.isActive },
      });
      await Promise.all([loadData(), onDataUpdated()]);
      flash(`Hero banner "${b.title}" ${!b.isActive ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle hero banner status.');
    }
  };

  const handleDeleteBanner = async (b: HomepageBanner) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/admin/banners/${b.id}`, {
        method: 'DELETE',
        token: adminToken,
      });
      if (previewBanner?.id === b.id) setPreviewBanner(null);
      await Promise.all([loadData(), onDataUpdated()]);
      flash(`Hero banner "${b.title}" deleted.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete hero banner.');
    }
  };

  const handleReorder = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= heroBanners.length) return;
    const reorderedHero = [...heroBanners];
    const [moved] = reorderedHero.splice(index, 1);
    reorderedHero.splice(targetIdx, 0, moved);

    // Optimistic local state update preserving non-hero banners
    const otherBanners = allBanners.filter((b) => b.placement !== 'hero_slider');
    setAllBanners([
      ...reorderedHero.map((b, i) => ({ ...b, displayOrder: i + 1 })),
      ...otherBanners,
    ]);

    try {
      const res = await apiRequest<{ banners: HomepageBanner[] }>('/api/admin/banners/reorder', {
        method: 'PATCH',
        token: adminToken,
        body: { orderedIds: reorderedHero.map((b) => b.id) },
      });
      setAllBanners(res.banners);
      await onDataUpdated();
      flash('Hero slider display order updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reorder hero banners.');
      loadData().catch(() => {});
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Hero Banner Management</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Upload and sequence 20+ full-width homepage hero slides. Active banners automatically rotate every 3 seconds with a smooth fade transition; inactive or empty lists gracefully keep the default ZENZE hero banner.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] rounded-md whitespace-nowrap cursor-pointer">
            <Images className="w-3.5 h-3.5 text-[#8C1D2F]" />
            <span>
              {bulkProgress
                ? `Uploading ${bulkProgress.current}/${bulkProgress.total}...`
                : 'Bulk Upload Images'}
            </span>
            <input
              type="file"
              multiple
              accept={ALLOWED_MEDIA_ACCEPT}
              disabled={Boolean(bulkProgress)}
              onChange={handleBulkMultiImageUpload}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openNewForm())}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-md whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showForm ? 'Back to Hero Slides' : 'Add Hero Banner'}</span>
          </button>
        </div>
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">Total Hero Slides</div>
          <div className="font-display text-2xl font-semibold mt-0.5">{heroBanners.length}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">Active on Homepage</div>
          <div className="font-display text-2xl font-semibold text-[#166534] dark:text-[#4ADE80] mt-0.5">
            {activeHeroCount}
          </div>
        </div>
        <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">Slide Interval</div>
          <div className="font-display text-2xl font-semibold mt-0.5">3.0s</div>
        </div>
        <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">Capacity</div>
          <div className="font-display text-2xl font-semibold mt-0.5">20+ Slides</div>
        </div>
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

      {showForm && (
        <form onSubmit={handleSaveHeroBanner} className="space-y-6">
          <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
              <h3 className="font-display text-xl font-semibold">
                {editingBannerId ? 'Edit Hero Banner Slide' : 'Create Hero Banner Slide'}
              </h3>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="accent-[#8C1D2F]"
                />
                <span>Active on Homepage Slider</span>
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
                  placeholder="e.g. Modern Silhouettes, Tailored to Your Measure"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Subtitle / Kicker</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="e.g. ZENZE · FESTIVE EDIT"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">CTA Button Text</label>
                <input
                  type="text"
                  value={buttonText}
                  onChange={(e) => setButtonText(e.target.value)}
                  placeholder="e.g. Explore Collection"
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Hero Banner Placement</label>
                <select
                  value={heroPlacement}
                  onChange={(e) =>
                    setHeroPlacement(e.target.value as 'hero_slider' | 'mens_hero' | 'womens_hero')
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  <option value="hero_slider">Main Storefront Hero Slider</option>
                  <option value="mens_hero">Men&apos;s Fashion Page Hero (/mens)</option>
                  <option value="womens_hero">Women&apos;s Fashion Landing Hero (/womens)</option>
                </select>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block font-medium mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Discover Ready-to-Ship couture or commission a Custom-Stitched piece."
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Button Destination Type *</label>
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
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      value={destinationValue}
                      onChange={(e) => setDestinationValue(e.target.value)}
                      placeholder="/shop, /new-arrivals, or https://..."
                      className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                    <div className="flex flex-wrap gap-1">
                      {INTERNAL_PAGE_PRESETS.slice(0, 4).map((preset) => (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() => setDestinationValue(preset.value)}
                          className="px-2 py-0.5 text-[10px] rounded border border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F] cursor-pointer"
                        >
                          {preset.value}
                        </button>
                      ))}
                    </div>
                  </div>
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

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block font-medium mb-1">Hero Banner Image * (Upload JPEG/PNG/WebP or URL)</label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    required
                    value={bannerImage}
                    onChange={(e) => setBannerImage(e.target.value)}
                    placeholder="/uploads/hero-banner-... or /src/assets/..."
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                  <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] hover:border-[#8C1D2F] cursor-pointer shrink-0 font-medium">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingSingle ? 'Uploading...' : 'Upload Image'}</span>
                    <input
                      type="file"
                      accept={ALLOWED_MEDIA_ACCEPT}
                      onChange={handleSingleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Live Pre-Publish Hero Preview */}
          <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Eye className="w-4 h-4 text-[#8C1D2F]" />
                <span>Live Pre-Publish Hero Preview</span>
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

            <HeroSlidePreviewCard
              title={title}
              subtitle={subtitle}
              description={description}
              buttonText={buttonText}
              bannerImage={bannerImage}
              viewport={previewViewport}
            />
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
              {saving ? 'Saving...' : editingBannerId ? 'Save Hero Slide Changes' : 'Publish Hero Slide'}
            </button>
          </div>
        </form>
      )}

      {!showForm && (
        <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
          {loading ? (
            <p className="text-xs text-[#6B6862] py-8 text-center">Loading hero slides...</p>
          ) : heroBanners.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <Images className="w-9 h-9 text-[#8C1D2F] mx-auto opacity-80" />
              <p className="text-sm font-semibold">No dynamic hero banners uploaded yet</p>
              <p className="text-xs text-[#6B6862] max-w-md mx-auto">
                The customer homepage currently displays the default ZENZE hero banner. Upload single or multiple hero images (20+ supported) to enable automatic 3-second fade rotation.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Multiple Images</span>
                  <input
                    type="file"
                    multiple
                    accept={ALLOWED_MEDIA_ACCEPT}
                    onChange={handleBulkMultiImageUpload}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={openNewForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-md cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Hero Banner</span>
                </button>
              </div>
            </div>
          ) : (
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  <th className="py-2.5 pr-4">Order</th>
                  <th className="py-2.5 pr-4">Hero Slide</th>
                  <th className="py-2.5 pr-4">CTA & Destination</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                {heroBanners.map((b, idx) => (
                  <tr key={b.id}>
                    <td className="py-3 pr-4">
                      <div className="inline-flex items-center gap-1">
                        <span className="font-mono-tabular font-semibold w-6">#{b.displayOrder}</span>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleReorder(idx, -1)}
                          aria-label="Move hero slide up"
                          className="p-1 rounded border border-[#E8E4DC] dark:border-[#27272C] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === heroBanners.length - 1}
                          onClick={() => handleReorder(idx, 1)}
                          aria-label="Move hero slide down"
                          className="p-1 rounded border border-[#E8E4DC] dark:border-[#27272C] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-3 min-w-[240px]">
                        <div className="w-24 h-14 rounded-md overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#27272C]">
                          {b.bannerImage && (
                            <SmartImage src={b.bannerImage} alt={b.title} className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0">
                          {b.subtitle && (
                            <div className="text-[10px] uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E] truncate">
                              {b.subtitle}
                            </div>
                          )}
                          <div className="font-semibold truncate max-w-[260px]">{b.title}</div>
                          {b.description && (
                            <div className="text-[11px] text-[#6B6862] line-clamp-1 max-w-[280px]">
                              {b.description}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="font-medium">{b.buttonText || 'Explore Collection'}</div>
                      <div className="text-[11px] text-[#6B6862]">
                        → {b.destinationType}: {b.destinationValue || '/shop'}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(b)}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                          b.isActive && b.scheduleStatus === 'live'
                            ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                            : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]'
                        }`}
                      >
                        {b.isActive && b.scheduleStatus === 'live' ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setPreviewBanner(b)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditForm(b)}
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
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Preview Modal */}
      {previewBanner && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs overflow-y-auto flex items-center justify-center p-4">
          <div className="my-auto w-full max-w-4xl max-h-[92dvh] overflow-y-auto rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold min-w-0 break-words">
                Hero Slide #{previewBanner.displayOrder} Preview — {previewBanner.title}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex items-center border border-[#E8E4DC] dark:border-[#27272C] rounded-md overflow-hidden text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewModalViewport('desktop')}
                    className={`px-2.5 py-1 cursor-pointer ${
                      previewModalViewport === 'desktop'
                        ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                        : 'text-[#6B6862]'
                    }`}
                  >
                    Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewModalViewport('mobile')}
                    className={`px-2.5 py-1 cursor-pointer ${
                      previewModalViewport === 'mobile'
                        ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                        : 'text-[#6B6862]'
                    }`}
                  >
                    Mobile
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewBanner(null)}
                  aria-label="Close preview"
                  className="p-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <HeroSlidePreviewCard
              title={previewBanner.title}
              subtitle={previewBanner.subtitle}
              description={previewBanner.description}
              buttonText={previewBanner.buttonText}
              bannerImage={previewBanner.bannerImage}
              viewport={previewModalViewport}
            />
          </div>
        </div>
      )}
    </div>
  );
}
