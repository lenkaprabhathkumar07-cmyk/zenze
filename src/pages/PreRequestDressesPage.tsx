import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock, ImagePlus, Trash2, Upload, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { isSupabaseConfigured } from '../config/supabaseConfig';
import { apiRequest } from '../lib/api';
import {
  fetchPreRequestCatalogFromSupabase,
  submitPreRequestToSupabase,
  uploadCatalogMediaToSupabase,
} from '../lib/supabaseCatalog';
import { formatDate } from '../lib/format';
import type {
  CustomerPreRequest,
  PreRequestCatalogItem,
  PreRequestCategory,
  PreRequestGender,
} from '../shared/preRequest';

const MAX_PHOTOS = 6;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function DesignImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="w-full h-full bg-[#EFECE6] dark:bg-[#1E1E24] flex flex-col items-center justify-center p-4 text-center">
        <span className="text-xs font-medium text-[#6B6862] dark:text-[#A39F97]">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.03]"
    />
  );
}

export function PreRequestDressesPage() {
  const { route, navigate, customerUser, customerToken, showToast } = useStore();

  const initialGender = useMemo<PreRequestGender>(() => {
    const query = (route || '').split('?')[1] || '';
    const g = new URLSearchParams(query).get('gender')?.toLowerCase();
    return g === 'boys' ? 'boys' : 'girls';
  }, [route]);

  const [gender, setGender] = useState<PreRequestGender>(initialGender);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [categories, setCategories] = useState<PreRequestCategory[]>([]);
  const [items, setItems] = useState<PreRequestCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Request This Dress modal
  const [requestTarget, setRequestTarget] = useState<PreRequestCatalogItem | null>(null);
  const [reqName, setReqName] = useState('');
  const [reqPhone, setReqPhone] = useState('');
  const [reqMessage, setReqMessage] = useState('');
  const [reqBusy, setReqBusy] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);

  // Upload My Own modal
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [upDressName, setUpDressName] = useState('');
  const [upDescription, setUpDescription] = useState('');
  const [upCustomerName, setUpCustomerName] = useState('');
  const [upPhone, setUpPhone] = useState('');
  const [upPhotos, setUpPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [upBusy, setUpBusy] = useState(false);
  const [upError, setUpError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Confirmation modal
  const [confirmation, setConfirmation] = useState<{
    request: CustomerPreRequest;
    isSignedIn: boolean;
  } | null>(null);

  useEffect(() => {
    setGender(initialGender);
  }, [initialGender]);

  const switchGender = (next: PreRequestGender) => {
    if (next === gender) return;
    setGender(next);
    setSelectedCategory('all');
    navigate(`/pre-request?gender=${next}`, { replace: true });
  };

  const loadCatalog = useCallback(async (activeGender: PreRequestGender) => {
    setLoading(true);
    setLoadError(null);
    try {
      if (isSupabaseConfigured()) {
        const data = await fetchPreRequestCatalogFromSupabase(activeGender);
        setCategories(data.categories);
        setItems(data.items);
        return;
      }
      const data = await apiRequest<{
        gender: PreRequestGender;
        categories: PreRequestCategory[];
        items: PreRequestCatalogItem[];
      }>(`/api/pre-request/catalog?gender=${activeGender}`);
      setCategories(data.categories || []);
      setItems(data.items || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load reference designs.');
      setCategories([]);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog(gender);
  }, [gender, loadCatalog]);

  const filteredItems = useMemo(() => {
    if (selectedCategory === 'all') return items;
    return items.filter((item) => String(item.categoryId) === selectedCategory);
  }, [items, selectedCategory]);

  const openRequestModal = (item: PreRequestCatalogItem) => {
    setRequestTarget(item);
    setReqName(customerUser?.name || '');
    setReqPhone(customerUser?.phone || '');
    setReqMessage('');
    setReqError(null);
  };

  const openUploadModal = () => {
    setUploadModalOpen(true);
    setUpDressName('');
    setUpDescription('');
    setUpCustomerName(customerUser?.name || '');
    setUpPhone(customerUser?.phone || '');
    setUpPhotos([]);
    setUpError(null);
  };

  const handleCatalogRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTarget) return;
    setReqError(null);
    if (!reqName.trim()) {
      setReqError('Please enter your name.');
      return;
    }
    if (reqPhone.replace(/[^\d]/g, '').length < 10) {
      setReqError('Please enter a valid 10-digit phone number.');
      return;
    }
    setReqBusy(true);
    try {
      if (isSupabaseConfigured()) {
        const saved = await submitPreRequestToSupabase({
          gender,
          userId: customerUser?.authUid || null,
          dressName: requestTarget.name,
          description: requestTarget.description,
          categoryId: requestTarget.categoryId,
          categoryName: requestTarget.categoryName,
          imageUrl: requestTarget.imageUrl,
          customerName: reqName.trim(),
          customerPhone: reqPhone.trim(),
          customerMessage: reqMessage.trim(),
        });
        const nowIso = new Date().toISOString();
        const deadlineIso = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
        setRequestTarget(null);
        setConfirmation({
          isSignedIn: Boolean(customerUser),
          request: {
            id: saved.id,
            requestCode: saved.requestCode,
            gender,
            requestType: 'catalog',
            catalogItemId: requestTarget.id,
            dressName: requestTarget.name,
            message: reqMessage.trim(),
            referenceImages: requestTarget.imageUrl ? [requestTarget.imageUrl] : [],
            customerName: reqName.trim(),
            customerPhone: reqPhone.trim(),
            status: 'pending',
            sourcedPrice: null,
            sourcedDetails: '',
            linkedProductId: null,
            linkedProductSlug: '',
            linkedProductName: '',
            responseDeadlineAt: deadlineIso,
            lastNotifiedAt: null,
            notificationStatus: 'pending',
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        });
        showToast('Pre-request submitted. We will respond within 24 hours.');
        return;
      }
      const res = await apiRequest<{ request: CustomerPreRequest; isSignedIn: boolean }>(
        '/api/pre-request/requests',
        {
          method: 'POST',
          token: customerToken,
          body: {
            gender,
            requestType: 'catalog',
            catalogItemId: requestTarget.id,
            customerName: reqName.trim(),
            customerPhone: reqPhone.trim(),
            message: reqMessage.trim(),
          },
        }
      );
      setRequestTarget(null);
      setConfirmation(res);
      showToast('Pre-request submitted. We will respond within 24 hours.');
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Unable to submit your request.');
    } finally {
      setReqBusy(false);
    }
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUpError(null);
    const remainingSlots = MAX_PHOTOS - upPhotos.length;
    if (remainingSlots <= 0) {
      setUpError(`You can upload up to ${MAX_PHOTOS} reference photos.`);
      return;
    }
    const chosen = Array.from(files).slice(0, remainingSlots);
    setUploadingPhoto(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of chosen) {
        if (!ALLOWED_TYPES.has(file.type)) {
          throw new Error('Only JPEG, PNG, and WebP images are supported.');
        }
        if (file.size > MAX_FILE_BYTES) {
          throw new Error('Each photo must be smaller than 5 MB.');
        }
        if (isSupabaseConfigured()) {
          const uploaded = await uploadCatalogMediaToSupabase(file, 'pre-request');
          uploadedUrls.push(uploaded.url);
          continue;
        }
        const dataUrl = await fileToDataUrl(file);
        const res = await apiRequest<{ url: string }>('/api/pre-request/upload-photo', {
          method: 'POST',
          token: customerToken,
          body: { dataUrl, fileName: file.name },
        });
        uploadedUrls.push(res.url);
      }
      setUpPhotos((prev) => [...prev, ...uploadedUrls].slice(0, MAX_PHOTOS));
    } catch (err) {
      setUpError(err instanceof Error ? err.message : 'Failed to upload photo.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleCustomUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpError(null);
    if (!upDressName.trim()) {
      setUpError('Please enter the dress name.');
      return;
    }
    if (upPhotos.length === 0) {
      setUpError('Please upload at least one reference photo.');
      return;
    }
    if (!upCustomerName.trim()) {
      setUpError('Please enter your name.');
      return;
    }
    if (upPhone.replace(/[^\d]/g, '').length < 10) {
      setUpError('Please enter a valid 10-digit phone number.');
      return;
    }

    setUpBusy(true);
    try {
      if (isSupabaseConfigured()) {
        const saved = await submitPreRequestToSupabase({
          gender,
          userId: customerUser?.authUid || null,
          dressName: upDressName.trim(),
          description: upDescription.trim(),
          referenceImages: upPhotos,
          customerName: upCustomerName.trim(),
          customerPhone: upPhone.trim(),
          customerMessage: upDescription.trim(),
        });
        const nowIso = new Date().toISOString();
        const deadlineIso = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
        setUploadModalOpen(false);
        setUpDressName('');
        setUpDescription('');
        setUpPhotos([]);
        setConfirmation({
          isSignedIn: Boolean(customerUser),
          request: {
            id: saved.id,
            requestCode: saved.requestCode,
            gender,
            requestType: 'custom_upload',
            catalogItemId: null,
            dressName: upDressName.trim(),
            message: upDescription.trim(),
            referenceImages: upPhotos,
            customerName: upCustomerName.trim(),
            customerPhone: upPhone.trim(),
            status: 'pending',
            sourcedPrice: null,
            sourcedDetails: '',
            linkedProductId: null,
            linkedProductSlug: '',
            linkedProductName: '',
            responseDeadlineAt: deadlineIso,
            lastNotifiedAt: null,
            notificationStatus: 'pending',
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        });
        showToast('Reference dress request submitted.');
        return;
      }
      const res = await apiRequest<{ request: CustomerPreRequest; isSignedIn: boolean }>(
        '/api/pre-request/requests',
        {
          method: 'POST',
          token: customerToken,
          body: {
            gender,
            requestType: 'custom_upload',
            dressName: upDressName.trim(),
            referenceImages: upPhotos,
            message: upDescription.trim(),
            customerName: upCustomerName.trim(),
            customerPhone: upPhone.trim(),
          },
        }
      );
      setUploadModalOpen(false);
      setConfirmation(res);
      showToast('Custom dress request submitted. We will respond within 24 hours.');
    } catch (err) {
      setUpError(err instanceof Error ? err.message : 'Unable to submit your request.');
    } finally {
      setUpBusy(false);
    }
  };

  return (
    <div className="bg-[#FAF9F7] dark:bg-[#0E0E10] min-h-[calc(100dvh-10rem)]">
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-12 space-y-6 sm:space-y-10">
        {/* Heading & Intro */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#E8E4DC] dark:border-[#27272C] pb-8">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs font-medium tracking-wide text-[#8C1D2F] dark:text-[#E06D7E]">
              Dress Sourcing Request · 24-Hour Response
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-[#141413] dark:text-[#F5F3EE] text-balance">
              Get My Dress
            </h1>
            <p className="text-sm sm:text-base text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
              Pick a style from our Girls or Boys reference catalog, or upload photos of the exact dress you want. This is a sourcing request, not a confirmed purchase.
            </p>
          </div>
          <button
            type="button"
            onClick={openUploadModal}
            data-testid="prereq-upload-own-btn"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-[#8C1D2F] hover:bg-[#701625] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Upload My Own</span>
          </button>
        </div>

        {/* Two Completely Separate Gender Cards: GIRLS & BOYS (Side-by-side on mobile & desktop) */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:gap-6">
          {(
            [
              {
                id: 'girls' as PreRequestGender,
                title: 'Girls',
                subtitle: 'Kurtis, Anarkali, Western, Co-ords, Gowns & Sarees',
                image: '/pre-request/girls-traditional-saree.jpg',
              },
              {
                id: 'boys' as PreRequestGender,
                title: 'Boys',
                subtitle: 'Casual Shirts, Oversized Tees, Hoodies, Cargos, Jeans & Formals',
                image: '/pre-request/boys-formal-shirt.jpg',
              },
            ] as const
          ).map((card) => {
            const active = gender === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => switchGender(card.id)}
                data-testid={`prereq-tab-${card.id}`}
                aria-pressed={active}
                className={`group text-center sm:text-left flex flex-col sm:flex-row items-center gap-2 sm:gap-4 md:gap-5 p-2.5 sm:p-4 rounded-xl border transition-all duration-200 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C1D2F] ${
                  active
                    ? 'bg-[#FFFFFF] dark:bg-[#16161A] border-[#141413] dark:border-[#F5F3EE] shadow-sm'
                    : 'bg-[#F4F2EE] dark:bg-[#141418] border-[#E8E4DC] dark:border-[#27272C] hover:border-[#B5AFA4] dark:hover:border-[#42424B]'
                }`}
              >
                <div className="w-full max-w-[116px] sm:max-w-none sm:w-24 aspect-[3/4] rounded-lg overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                  <DesignImage src={card.image} alt={`${card.title} pre-request collection`} />
                </div>
                <div className="min-w-0 w-full sm:flex-1 space-y-0.5 sm:space-y-1">
                  <div className="flex flex-col sm:flex-row items-center sm:justify-between gap-0.5 sm:gap-2">
                    <span className="font-display text-lg sm:text-2xl md:text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      {card.title}
                    </span>
                    <span
                      className={`text-[10px] sm:text-xs font-medium whitespace-nowrap ${
                        active
                          ? 'text-[#8C1D2F] dark:text-[#E06D7E]'
                          : 'text-[#6B6862] dark:text-[#8E8980]'
                      }`}
                    >
                      {active ? 'Selected' : 'View'}
                    </span>
                  </div>
                  <p className="hidden sm:block text-xs md:text-sm text-[#57544F] dark:text-[#A39F97] leading-snug">
                    {card.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Category Filters & Upload Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413]'
                  : 'text-[#57544F] dark:text-[#B5B0A8] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24]'
              }`}
            >
              All ({items.length})
            </button>
            {categories.map((cat) => {
              const count = items.filter((item) => item.categoryId === cat.id).length;
              const active = selectedCategory === String(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(String(cat.id))}
                  className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413]'
                      : 'text-[#57544F] dark:text-[#B5B0A8] hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24]'
                  }`}
                >
                  {cat.name} ({count})
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[#6B6862] dark:text-[#9CA3AF] whitespace-nowrap tabular-nums">
            Showing {filteredItems.length} {gender === 'girls' ? 'Girls' : 'Boys'} designs
          </p>
        </div>

        {/* Catalog Grid */}
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6 lg:gap-8">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="space-y-2.5 animate-pulse">
                <div className="aspect-[3/4] rounded-xl bg-[#EAE6DE] dark:bg-[#1C1C22]" />
                <div className="h-3.5 w-20 sm:w-24 rounded bg-[#EAE6DE] dark:bg-[#1C1C22]" />
                <div className="h-4 w-28 sm:w-44 rounded bg-[#EAE6DE] dark:bg-[#1C1C22]" />
              </div>
            ))}
          </div>
        ) : loadError ? (
          <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-8 text-center space-y-3">
            <p className="text-sm text-[#8C1D2F] dark:text-[#E06D7E]">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadCatalog(gender)}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-10 text-center space-y-3">
            <h2 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              No reference designs in this category yet
            </h2>
            <p className="text-sm text-[#57544F] dark:text-[#A39F97]">
              Upload photos of the dress you have in mind and our sourcing team will check availability within 24 hours.
            </p>
            <button
              type="button"
              onClick={openUploadModal}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 bg-[#8C1D2F] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Upload My Own</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6 lg:gap-8">
            {filteredItems.map((item) => (
              <article
                key={item.id}
                data-testid={`prereq-card-${item.id}`}
                className="group flex flex-col bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] rounded-xl overflow-hidden transition-transform duration-200 ease-out hover:-translate-y-0.5"
              >
                <div className="aspect-[3/4] w-full overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24]">
                  <DesignImage src={item.imageUrl} alt={item.name} />
                </div>
                <div className="flex flex-col flex-1 p-2.5 sm:p-4 md:p-5 gap-2 sm:gap-3">
                  <div className="space-y-0.5 sm:space-y-1 flex-1">
                    <p className="text-[10px] sm:text-xs text-[#6B6862] dark:text-[#9CA3AF] truncate">
                      {item.categoryName} · {gender === 'girls' ? 'Girls' : 'Boys'}
                    </p>
                    <h2 className="text-xs sm:text-base md:text-lg font-semibold text-[#141413] dark:text-[#F5F3EE] leading-snug line-clamp-2">
                      {item.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => openRequestModal(item)}
                    className="w-full min-h-[38px] sm:min-h-[44px] px-2 sm:px-4 py-2 sm:py-2.5 text-[10px] sm:text-xs font-semibold tracking-wide bg-[#141413] text-[#FAF9F7] hover:bg-[#8C1D2F] dark:bg-[#F5F3EE] dark:text-[#141413] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap truncate"
                  >
                    <span className="sm:hidden">Request</span>
                    <span className="hidden sm:inline">Request This Dress</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Quiet bottom callout for Upload My Own */}
        <section className="border-t border-[#E8E4DC] dark:border-[#27272C] pt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Looking for a specific {gender === 'girls' ? 'Girls' : 'Boys'} style?
            </h2>
            <p className="text-sm text-[#57544F] dark:text-[#A39F97]">
              Upload your own photos and our team will reply within 24 hours with market availability and pricing.
            </p>
          </div>
          <button
            type="button"
            onClick={openUploadModal}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 border border-[#141413] dark:border-[#F5F3EE] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#141413] hover:text-[#FAF9F7] dark:hover:bg-[#F5F3EE] dark:hover:text-[#141413] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Upload My Own</span>
          </button>
        </section>
      </div>

      {/* Modal 1: Request This Dress */}
      {requestTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prereq-request-title"
        >
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-2xl bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] p-4 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-14 aspect-[3/4] rounded-lg overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0">
                  <DesignImage src={requestTarget.imageUrl} alt={requestTarget.name} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#6B6862] dark:text-[#9CA3AF]">
                    {gender === 'girls' ? 'Girls' : 'Boys'} · {requestTarget.categoryName}
                  </p>
                  <h2
                    id="prereq-request-title"
                    className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE] truncate"
                  >
                    {requestTarget.name}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] rounded-lg p-3 leading-relaxed">
              This is a sourcing request, not a confirmed purchase. No payment is collected now. Our team will check availability and respond within 24 hours.
            </p>

            <form onSubmit={handleCatalogRequestSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#141413] dark:text-[#F5F3EE] mb-1.5">
                  Your Name *
                </label>
                <input
                  type="text"
                  required
                  value={reqName}
                  onChange={(e) => setReqName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#8C1D2F]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#141413] dark:text-[#F5F3EE] mb-1.5">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={reqPhone}
                  onChange={(e) => setReqPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#8C1D2F] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#141413] dark:text-[#F5F3EE] mb-1.5">
                  Optional Message (Size, colour, or occasion)
                </label>
                <textarea
                  rows={3}
                  value={reqMessage}
                  onChange={(e) => setReqMessage(e.target.value)}
                  placeholder="Example: Looking for Size M in pastel green or maroon."
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#8C1D2F] resize-none"
                />
              </div>

              {reqError && (
                <p className="text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5]">{reqError}</p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRequestTarget(null)}
                  className="min-h-[44px] px-4 py-2 text-xs font-medium border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reqBusy}
                  className="min-h-[44px] px-5 py-2 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#701625] disabled:opacity-60 text-white rounded-lg cursor-pointer"
                >
                  {reqBusy ? 'Submitting...' : 'Submit Pre-Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Upload My Own */}
      {uploadModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prereq-upload-title"
        >
          <div className="w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-2xl bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] p-4 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#8C1D2F] dark:text-[#E06D7E] font-medium">
                  {gender === 'girls' ? 'Girls Pre-Request' : 'Boys Pre-Request'}
                </p>
                <h2
                  id="prereq-upload-title"
                  className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]"
                >
                  Upload My Own Design
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCustomUploadSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#141413] dark:text-[#F5F3EE] mb-1.5">
                  Dress Name *
                </label>
                <input
                  type="text"
                  required
                  value={upDressName}
                  onChange={(e) => setUpDressName(e.target.value)}
                  placeholder="Example: Embroidered Festive Kurta or Oversized Linen Shirt"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#8C1D2F]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-[#141413] dark:text-[#F5F3EE]">
                    Reference Photos * (Up to {MAX_PHOTOS})
                  </label>
                  <span className="text-xs text-[#6B6862] dark:text-[#9CA3AF] tabular-nums">
                    {upPhotos.length}/{MAX_PHOTOS}
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(e) => void handleFilesSelected(e.target.files)}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={uploadingPhoto || upPhotos.length >= MAX_PHOTOS}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[84px] border border-dashed border-[#B5AFA4] dark:border-[#3E3E47] bg-[#FAF9F7] dark:bg-[#0E0E10] hover:border-[#8C1D2F] rounded-xl flex flex-col items-center justify-center gap-1.5 p-4 text-center transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <ImagePlus className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" aria-hidden="true" />
                  <span className="text-xs font-medium text-[#141413] dark:text-[#F5F3EE]">
                    {uploadingPhoto ? 'Uploading photos...' : 'Click to upload reference photos'}
                  </span>
                  <span className="text-[11px] text-[#6B6862] dark:text-[#9CA3AF]">
                    JPEG, PNG, or WebP · Max 5 MB each
                  </span>
                </button>

                {upPhotos.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 mt-3">
                    {upPhotos.map((url, idx) => (
                      <div
                        key={`${url}-${idx}`}
                        className="relative aspect-[3/4] rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6] dark:bg-[#1E1E24]"
                      >
                        <img
                          src={url}
                          alt={`Reference ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setUpPhotos((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`Remove photo ${idx + 1}`}
                          className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-[#8C1D2F] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#141413] dark:text-[#F5F3EE] mb-1.5">
                  Optional Description
                </label>
                <textarea
                  rows={2}
                  value={upDescription}
                  onChange={(e) => setUpDescription(e.target.value)}
                  placeholder="Preferred colour, fabric, size, or budget range"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#8C1D2F] resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#141413] dark:text-[#F5F3EE] mb-1.5">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={upCustomerName}
                    onChange={(e) => setUpCustomerName(e.target.value)}
                    placeholder="Full name"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#8C1D2F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#141413] dark:text-[#F5F3EE] mb-1.5">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={upPhone}
                    onChange={(e) => setUpPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-lg border border-[#D8D3C8] dark:border-[#2E2E34] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#8C1D2F] tabular-nums"
                  />
                </div>
              </div>

              {upError && (
                <p className="text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5]">{upError}</p>
              )}

              <p className="text-xs text-[#6B6862] dark:text-[#9CA3AF]">
                This submits a sourcing request only — no order is placed and no payment is charged.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setUploadModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 text-xs font-medium border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={upBusy || uploadingPhoto}
                  className="min-h-[44px] px-5 py-2 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#701625] disabled:opacity-60 text-white rounded-lg cursor-pointer"
                >
                  {upBusy ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Success Confirmation */}
      {confirmation && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] p-6 space-y-4 text-center">
            <div className="w-12 h-12 mx-auto rounded-full bg-[#ECFDF5] dark:bg-[#142F24] text-[#047857] dark:text-[#6EE7B7] flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Pre-Request Received
              </h2>
              <p className="text-xs text-[#6B6862] dark:text-[#9CA3AF] tabular-nums">
                Request ID: <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">{confirmation.request.requestCode}</span>
              </p>
            </div>
            <div className="text-left text-xs space-y-1.5 bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] rounded-xl p-4 text-[#57544F] dark:text-[#B5B0A8]">
              <p>
                <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">Dress:</span>{' '}
                {confirmation.request.dressName}
              </p>
              <p>
                <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">Section:</span>{' '}
                {confirmation.request.gender === 'girls' ? 'Girls' : 'Boys'}
              </p>
              <p className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  24-hour response deadline: {formatDate(confirmation.request.responseDeadlineAt)}
                </span>
              </p>
              <p className="pt-1 text-[11px]">
                This is a sourcing request, not a confirmed order. No payment was collected.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              {confirmation.isSignedIn ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmation(null);
                    navigate('/account?tab=pre_requests');
                  }}
                  className="flex-1 min-h-[44px] px-4 py-2 text-xs font-semibold bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
                >
                  Track in My Account
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setConfirmation(null)}
                className="flex-1 min-h-[44px] px-4 py-2 text-xs font-semibold border border-[#D8D3C8] dark:border-[#2E2E34] rounded-lg cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
