import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Film, GripVertical, RefreshCw, Upload } from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest } from '../../lib/api';
import { saveProductToSupabase, uploadCatalogMediaToSupabase } from '../../lib/supabaseCatalog';
import { formatINR } from '../../lib/format';
import { isGirlsParentSection, isMensParentSection } from '../../shared/gender';
import {
  ALLOWED_IMAGE_ACCEPT,
  ALLOWED_VIDEO_ACCEPT,
  isVideoMediaUrl,
} from '../../shared/mediaUpload';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { READY_MADE_SIZES, sortInventoryBySize } from '../../shared/types';
import type { Category, PriceDisplayMode, Product, VariantInventory } from '../../shared/types';

interface UploadQueueItem {
  id: string;
  fingerprint: string;
  section: 'photo' | 'video' | 'extra';
  file: File;
  state: UploadProgressState;
  uploadId?: string;
  abortController?: AbortController;
  onSuccess: (url: string, file: File) => void;
}

export type ReadyMadeDepartment = 'boys' | 'girls';

interface SizeStockRow {
  sizeCode: string;
  isEnabled: boolean;
  stockQty: string;
  sku: string;
}

interface ExtraColorItem {
  key: string;
  variantId?: number;
  images: string[];
  colorName: string;
  brand: string;
  fabricName: string;
  dressModel: string;
  existingColorHex?: string;
  existingPriceAdjustment?: number;
  existingIsEnabled?: boolean;
  existingIsOutOfStock?: boolean;
  sizeRows: SizeStockRow[];
}

function buildSizeStockRows(existing?: VariantInventory[], isNewProduct = false): SizeStockRow[] {
  const byCode = new Map<string, VariantInventory>();
  for (const inv of existing || []) {
    byCode.set(inv.sizeCode.trim().toUpperCase(), inv);
  }
  const rows: SizeStockRow[] = READY_MADE_SIZES.map((sizeCode) => {
    const match = byCode.get(sizeCode);
    if (match) {
      return {
        sizeCode: match.sizeCode,
        isEnabled: match.isEnabled !== false,
        stockQty: String(Math.max(0, Math.floor(Number(match.stockQty) || 0))),
        sku: match.sku || '',
      };
    }
    return {
      sizeCode,
      isEnabled: isNewProduct,
      stockQty: isNewProduct ? '5' : '0',
      sku: '',
    };
  });
  // Preserve any custom/numeric sizes from legacy products
  for (const inv of existing || []) {
    const upper = inv.sizeCode.trim().toUpperCase();
    if (!(READY_MADE_SIZES as readonly string[]).includes(upper)) {
      rows.push({
        sizeCode: inv.sizeCode,
        isEnabled: inv.isEnabled !== false,
        stockQty: String(Math.max(0, Math.floor(Number(inv.stockQty) || 0))),
        sku: inv.sku || '',
      });
    }
  }
  return rows;
}

function validateAndSerializeSizeRows(
  rows: SizeStockRow[],
  label: string
): { error?: string; inventory?: VariantInventory[] } {
  const inventory: VariantInventory[] = [];
  for (const row of rows) {
    const raw = row.stockQty.trim();
    const num = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) {
      return {
        error: `${label} — Size ${row.sizeCode}: stock quantity must be a whole number (0 or greater).`,
      };
    }
    inventory.push({
      sizeCode: row.sizeCode,
      stockQty: num,
      sku: row.sku || '',
      isEnabled: row.isEnabled,
    });
  }
  return { inventory: sortInventoryBySize(inventory) };
}

export function AdminProductEditor({
  adminToken,
  categories,
  department,
  initialProduct,
  staffMode,
  onSaved,
  onCancel,
}: {
  adminToken: string;
  categories: Category[];
  department?: ReadyMadeDepartment;
  initialProduct?: Product | null;
  staffMode?: { canPublish: boolean; canSubmitApproval: boolean };
  onSaved: () => Promise<void>;
  onCancel?: () => void;
}) {
  const isEditing = Boolean(initialProduct);
  const canPublishDirect = !staffMode || staffMode.canPublish;

  const effectiveDepartment: ReadyMadeDepartment = department
    ? department
    : initialProduct
      ? isMensParentSection(initialProduct.parentSection)
        ? 'boys'
        : 'girls'
      : 'girls';
  const isBoys = effectiveDepartment === 'boys';
  const deptTitle = isBoys ? 'Boys' : 'Girls';

  const departmentCategories = useMemo(
    () =>
      categories.filter((c) => {
        if (c.slug.toLowerCase() === 'stitching-dresses') return false;
        return isBoys
          ? isMensParentSection(c.parentSection)
          : isGirlsParentSection(c.parentSection);
      }),
    [categories, isBoys]
  );

  const resolvedCategoryId = useMemo(() => {
    if (
      initialProduct?.categoryId &&
      departmentCategories.some((c) => c.id === initialProduct.categoryId)
    ) {
      return initialProduct.categoryId;
    }
    return departmentCategories[0]?.id || initialProduct?.categoryId || 0;
  }, [departmentCategories, initialProduct]);

  const primaryVariant = initialProduct?.variants?.[0] || null;

  // 1. Dress Photos (unlimited photos, max 1 GB each) & Dress Videos (separate section, max 1 GB each)
  const initialPrimaryMedia = useMemo(() => {
    if (primaryVariant?.images && primaryVariant.images.length > 0) {
      return primaryVariant.images;
    }
    return initialProduct?.primaryImages || [];
  }, [primaryVariant, initialProduct]);

  const [mainImages, setMainImages] = useState<string[]>(() =>
    initialPrimaryMedia.filter((u) => !isVideoMediaUrl(u))
  );
  const [dressVideos, setDressVideos] = useState<string[]>(() =>
    initialPrimaryMedia.filter((u) => isVideoMediaUrl(u))
  );
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const previewUrlsRef = useRef<Record<string, string>>({});
  const [dragPhotoIdx, setDragPhotoIdx] = useState<number | null>(null);
  const [dragOverPhotoIdx, setDragOverPhotoIdx] = useState<number | null>(null);

  useEffect(() => {
    previewUrlsRef.current = previewUrls;
  }, [previewUrls]);

  useEffect(() => {
    return () => {
      for (const objUrl of Object.values(previewUrlsRef.current)) {
        try {
          URL.revokeObjectURL(objUrl);
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // 2. Dress Name
  const [name, setName] = useState(initialProduct?.name || '');

  // 3. Price Model (Customer Selling Price vs Customer Bill Breakdown)
  const ap = initialProduct?.adminPricing;
  const hasSavedSimplePricing =
    ap?.customerDressPrice !== null &&
    ap?.customerDressPrice !== undefined &&
    Number.isFinite(Number(ap.customerDressPrice));

  const initialDelivery = isEditing
    ? hasSavedSimplePricing
      ? Math.max(0, Number(ap?.deliveryCharges ?? 0))
      : Math.max(0, Number(initialProduct?.priceBreakdown?.unitDeliveryCharge ?? 0))
    : 0;

  const initialDressPrice = isEditing
    ? hasSavedSimplePricing
      ? Math.max(
          0,
          Number(ap?.customerDressPrice ?? 0) + Number(ap?.companyProfitInput ?? 0)
        )
      : Math.max(
          0,
          Number(initialProduct?.priceBreakdown?.originalUnitPrice ?? ap?.sellingPrice ?? 0) -
            initialDelivery
        )
    : 0;

  const initialSellingPrice = isEditing
    ? Math.max(
        0,
        Number(
          initialProduct?.priceBreakdown?.originalUnitPrice ??
            ap?.sellingPrice ??
            initialDressPrice + initialDelivery
        )
      )
    : 0;

  const [priceDisplayMode, setPriceDisplayMode] = useState<PriceDisplayMode>(() => {
    if (initialProduct?.priceDisplayMode === 'selling_price') return 'selling_price';
    if (initialProduct?.priceDisplayMode === 'bill_breakdown') return 'bill_breakdown';
    return 'selling_price';
  });
  const [sellingPriceInput, setSellingPriceInput] = useState<string>(
    isEditing && initialSellingPrice > 0 ? String(initialSellingPrice) : ''
  );
  const [dressPriceInput, setDressPriceInput] = useState<string>(
    isEditing && initialDressPrice > 0 ? String(initialDressPrice) : ''
  );
  const [deliveryChargeInput, setDeliveryChargeInput] = useState<string>(
    isEditing ? String(initialDelivery) : ''
  );
  const existingDino = initialProduct?.dinoRewards;
  const [sellingType, setSellingType] = useState<'normal' | 'zenze_unlock'>(() =>
    isEditing
      ? (existingDino ? existingDino.enabled : Boolean(initialProduct?.tasksEnabled))
        ? 'zenze_unlock'
        : 'normal'
      : 'zenze_unlock'
  );
  const [discount700Input, setDiscount700Input] = useState<string>(() =>
    isEditing && existingDino ? String(Math.round(existingDino.discountAt700)) : '70'
  );
  const [discount1500Input, setDiscount1500Input] = useState<string>(() =>
    isEditing && existingDino ? String(Math.round(existingDino.discountAt1500)) : '150'
  );
  const [discount2500Input, setDiscount2500Input] = useState<string>(() =>
    isEditing && existingDino ? String(Math.round(existingDino.discountAt2500)) : '250'
  );
  const [maxDiscountInput, setMaxDiscountInput] = useState<string>(() =>
    isEditing && existingDino
      ? existingDino.maxDiscount !== null && existingDino.maxDiscount !== undefined
        ? String(Math.round(existingDino.maxDiscount))
        : ''
      : '250'
  );

  // 4. Size & Stock Management (XS, S, M, L, XL, XXL)
  const [mainSizeRows, setMainSizeRows] = useState<SizeStockRow[]>(() =>
    buildSizeStockRows(primaryVariant?.inventory, !isEditing)
  );

  // 5. Details (Optional): Brand Name, Colour, Cloth / Fabric, Model (Optional)
  const [brand, setBrand] = useState(initialProduct?.brand || '');
  const [color, setColor] = useState(primaryVariant?.colorName || '');
  const [fabricName, setFabricName] = useState(initialProduct?.fabricName || '');
  const [dressModel, setDressModel] = useState(initialProduct?.dressModel || '');

  // 6. Extra Colours (Optional): Individual Details, Photos & Size/Stock Management
  const [extraColors, setExtraColors] = useState<ExtraColorItem[]>(() => {
    if (!initialProduct?.variants || initialProduct.variants.length <= 1) return [];
    return initialProduct.variants.slice(1).map((v, idx) => ({
      key: `existing-${v.id}-${idx}`,
      variantId: v.id,
      images: Array.isArray(v.images) ? v.images.filter((u) => Boolean(u && u.trim())) : [],
      colorName: v.colorName || '',
      brand: v.brand || '',
      fabricName: v.fabricName || '',
      dressModel: v.dressModel || '',
      existingColorHex: v.colorHex,
      existingPriceAdjustment: v.priceAdjustment,
      existingIsEnabled: v.isEnabled,
      existingIsOutOfStock: v.isOutOfStock,
      sizeRows: buildSizeStockRows(v.inventory, false),
    }));
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const activeFingerprintsRef = useRef<Set<string>>(new Set());

  const hasActiveUploads = uploadQueue.some(
    (item) => item.state.phase === 'uploading' || item.state.phase === 'processing'
  );
  const hasActivePhotoUploads = uploadQueue.some(
    (item) =>
      item.section === 'photo' &&
      (item.state.phase === 'uploading' || item.state.phase === 'processing')
  );
  const hasActiveVideoUploads = uploadQueue.some(
    (item) =>
      item.section === 'video' &&
      (item.state.phase === 'uploading' || item.state.phase === 'processing')
  );
  const hasActiveExtraUploads = uploadQueue.some(
    (item) =>
      item.section === 'extra' &&
      (item.state.phase === 'uploading' || item.state.phase === 'processing')
  );

  const numericSellingPrice = Math.max(0, Number(sellingPriceInput) || 0);
  const numericDressPrice = Math.max(0, Number(dressPriceInput) || 0);
  const numericDeliveryCharge = Math.max(0, Number(deliveryChargeInput) || 0);
  const breakdownTotal = Math.round((numericDressPrice + numericDeliveryCharge) * 100) / 100;

  const rememberLocalPreview = (serverUrl: string, file: File) => {
    try {
      const localUrl = URL.createObjectURL(file);
      setPreviewUrls((prev) => ({ ...prev, [serverUrl]: localUrl }));
    } catch {
      // Fallback to serverUrl if object URL creation fails
    }
  };

  const getDisplayMediaUrl = (serverUrl: string): string => previewUrls[serverUrl] || serverUrl;

  const moveItem = (list: string[], fromIdx: number, toIdx: number): string[] => {
    if (toIdx < 0 || toIdx >= list.length || fromIdx === toIdx) return list;
    const copy = [...list];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    return copy;
  };

  const runQueueItemUpload = async (item: UploadQueueItem, resumeUploadId?: string) => {
    const controller = new AbortController();
    activeFingerprintsRef.current.add(item.fingerprint);

    setUploadQueue((prev) =>
      prev.map((q) =>
        q.id === item.id
          ? {
              ...q,
              abortController: controller,
              state: {
                ...q.state,
                phase: 'uploading',
                error: undefined,
              },
            }
          : q
      )
    );

    const allowedKind =
      item.section === 'video' ? 'video' : item.section === 'photo' ? 'image' : 'image';

    try {
      let uploadedUrl = '';
      if (isSupabaseConfigured()) {
        const sbUploaded = await uploadCatalogMediaToSupabase(item.file, 'products');
        uploadedUrl = String(sbUploaded.url || '').trim();
        if (!uploadedUrl) {
          throw new Error('Supabase upload completed, but no public image URL was returned.');
        }
        setUploadQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  state: {
                    ...q.state,
                    phase: 'completed',
                    percent: 100,
                    loadedBytes: item.file.size,
                  },
                }
              : q
          )
        );
      } else {
        const res = await uploadMediaFile({
          file: item.file,
          token: adminToken,
          endpoint: '/api/admin/upload-image',
          purpose: 'admin_media',
          allowedKind,
          extraHeaders: initialProduct?.id ? { 'X-Product-Id': String(initialProduct.id) } : undefined,
          metadata: initialProduct?.id ? { productId: initialProduct.id } : undefined,
          existingUploadId: resumeUploadId,
          signal: controller.signal,
          onSessionCreated: (uploadId) => {
            setUploadQueue((prev) =>
              prev.map((q) => (q.id === item.id ? { ...q, uploadId } : q))
            );
          },
          onProgress: (state) => {
            setUploadQueue((prev) =>
              prev.map((q) => (q.id === item.id ? { ...q, state } : q))
            );
          },
        });
        uploadedUrl = res.url;
      }
      rememberLocalPreview(uploadedUrl, item.file);
      item.onSuccess(uploadedUrl, item.file);
      setUploadQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? { ...q, abortController: undefined, uploadId: undefined }
            : q
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Media upload failed';
      setUploadQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                abortController: undefined,
                state: {
                  ...q.state,
                  phase: 'error',
                  error: msg,
                },
              }
            : q
        )
      );
    } finally {
      activeFingerprintsRef.current.delete(item.fingerprint);
    }
  };

  const enqueueFiles = async (
    files: File[],
    section: 'photo' | 'video' | 'extra',
    targetKey: string,
    onSuccess: (url: string, file: File) => void
  ) => {
    setError(null);
    const queued: UploadQueueItem[] = [];
    for (const file of files) {
      const fingerprint = `${section}:${targetKey}:${file.name}:${file.size}:${file.lastModified}`;
      if (activeFingerprintsRef.current.has(fingerprint)) {
        continue; // Prevent duplicate concurrent upload from repeated clicks
      }
      const id = `up-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const item: UploadQueueItem = {
        id,
        fingerprint,
        section,
        file,
        state: {
          fileName: file.name,
          fileSize: file.size,
          loadedBytes: 0,
          percent: 0,
          phase: 'selected',
        },
        onSuccess,
      };
      activeFingerprintsRef.current.add(fingerprint);
      queued.push(item);
    }
    if (queued.length === 0) return;

    setUploadQueue((prev) => [...queued, ...prev]);

    // Upload sequentially so large 1 GB files don't compete for bandwidth or saturate connections.
    // A failure on one file never discards or stops already-uploaded files.
    for (const item of queued) {
      await runQueueItemUpload(item);
    }
  };

  const handleRetryUpload = (itemId: string) => {
    const item = uploadQueue.find((q) => q.id === itemId);
    if (!item || activeFingerprintsRef.current.has(item.fingerprint)) return;
    void runQueueItemUpload(item, item.uploadId);
  };

  const handleCancelUpload = (itemId: string) => {
    const item = uploadQueue.find((q) => q.id === itemId);
    if (!item) return;
    item.abortController?.abort();
    activeFingerprintsRef.current.delete(item.fingerprint);
  };

  const handleDismissUpload = (itemId: string) => {
    setUploadQueue((prev) => prev.filter((q) => q.id !== itemId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (hasActiveUploads) {
        setError('Please wait for active file uploads to finish before saving this dress.');
        setSaving(false);
        return;
      }
      if (mainImages.length === 0) {
        setError('Please upload at least one dress photo.');
        setSaving(false);
        return;
      }

      if (!name.trim()) {
        setError('Please enter a Dress Name.');
        setSaving(false);
        return;
      }

      const finalCustomerPrice =
        priceDisplayMode === 'selling_price' ? numericSellingPrice : breakdownTotal;

      if (priceDisplayMode === 'selling_price') {
        if (!Number.isFinite(numericSellingPrice) || numericSellingPrice <= 0) {
          setError('Please enter a valid Customer Selling Price greater than ₹0.');
          setSaving(false);
          return;
        }
      } else {
        if (!Number.isFinite(numericDressPrice) || numericDressPrice < 0) {
          setError('Dress Price cannot be negative.');
          setSaving(false);
          return;
        }
        if (!Number.isFinite(numericDeliveryCharge) || numericDeliveryCharge < 0) {
          setError('Delivery Charges cannot be negative.');
          setSaving(false);
          return;
        }
        if (breakdownTotal <= 0) {
          setError('Total Price must be greater than ₹0.');
          setSaving(false);
          return;
        }
      }

      const preservedTasksEnabled = sellingType === 'zenze_unlock';
      const d700 = Math.max(0, Math.round(Number(discount700Input) || 0));
      const d1500 = Math.max(0, Math.round(Number(discount1500Input) || 0));
      const d2500 = Math.max(0, Math.round(Number(discount2500Input) || 0));
      const rawMaxCap = maxDiscountInput.trim();
      const parsedMaxCap = rawMaxCap === '' ? null : Math.max(0, Math.round(Number(rawMaxCap) || 0));
      if (preservedTasksEnabled) {
        if (d700 <= 0 && d1500 <= 0 && d2500 <= 0) {
          setError('When Dino Runner rewards are enabled, enter at least one milestone discount greater than ₹0.');
          setSaving(false);
          return;
        }
        if (d700 > finalCustomerPrice || d1500 > finalCustomerPrice || d2500 > finalCustomerPrice) {
          setError('Milestone discount amounts cannot be higher than the dress selling price.');
          setSaving(false);
          return;
        }
        if (parsedMaxCap !== null && parsedMaxCap > finalCustomerPrice) {
          setError('Max discount limit cannot be higher than the dress selling price.');
          setSaving(false);
          return;
        }
      }
      const preservedTaskPrice = null;
      const effectiveTasksEnabled = preservedTasksEnabled;
      const dinoRewardsPayload = {
        enabled: preservedTasksEnabled,
        discountAt700: d700,
        discountAt1500: d1500,
        discountAt2500: d2500,
        maxDiscount: parsedMaxCap && parsedMaxCap > 0 ? parsedMaxCap : null,
      };
      const unlockDiscountsPayload = {
        under2m: d2500,
        between2And5m: d1500,
        between5And7m: d700,
        between5And6m: d700,
        between6And7m: d700,
      };

      const mainInvResult = validateAndSerializeSizeRows(
        mainSizeRows,
        color.trim() || 'Primary colour'
      );
      if (mainInvResult.error || !mainInvResult.inventory) {
        setError(mainInvResult.error || 'Invalid size stock values.');
        setSaving(false);
        return;
      }

      const combinedPrimaryMedia = [...mainImages, ...dressVideos];

      const mainEnabledStock = mainInvResult.inventory
        .filter((inv) => inv.isEnabled !== false)
        .reduce((sum, inv) => sum + inv.stockQty, 0);

      const mainVariantPayload = {
        id: primaryVariant?.id,
        colorName: color.trim(),
        colorHex:
          primaryVariant?.colorHex && /^#[0-9A-Fa-f]{6}$/.test(primaryVariant.colorHex)
            ? primaryVariant.colorHex.toUpperCase()
            : '#141413',
        brand: brand.trim(),
        fabricName: fabricName.trim(),
        dressModel: dressModel.trim(),
        priceAdjustment: primaryVariant?.priceAdjustment ?? 0,
        isEnabled: primaryVariant?.isEnabled ?? true,
        isOutOfStock: mainEnabledStock <= 0,
        images: combinedPrimaryMedia,
        inventory: mainInvResult.inventory,
      };

      const extraVariantPayloads = [];
      for (let i = 0; i < extraColors.length; i++) {
        const item = extraColors[i];
        const label = item.colorName.trim() || `Extra Colour #${i + 1}`;
        if (!item.colorName.trim()) {
          setError(`Extra Colour #${i + 1}: Colour Name is required.`);
          setSaving(false);
          return;
        }
        const extraInvResult = validateAndSerializeSizeRows(item.sizeRows, label);
        if (extraInvResult.error || !extraInvResult.inventory) {
          setError(extraInvResult.error || 'Invalid extra colour stock values.');
          setSaving(false);
          return;
        }
        const extraEnabledStock = extraInvResult.inventory
          .filter((inv) => inv.isEnabled !== false)
          .reduce((sum, inv) => sum + inv.stockQty, 0);
        const cleanImgs = item.images.map((u) => u.trim()).filter(Boolean);
        extraVariantPayloads.push({
          id: item.variantId,
          colorName: item.colorName.trim(),
          colorHex:
            item.existingColorHex && /^#[0-9A-Fa-f]{6}$/.test(item.existingColorHex)
              ? item.existingColorHex.toUpperCase()
              : '#141413',
          brand: item.brand.trim(),
          fabricName: item.fabricName.trim(),
          dressModel: item.dressModel.trim(),
          priceAdjustment: item.existingPriceAdjustment ?? 0,
          isEnabled: item.existingIsEnabled ?? true,
          isOutOfStock: extraEnabledStock <= 0,
          images: cleanImgs,
          inventory: extraInvResult.inventory,
        });
      }

      const activeVariantsToSubmit = [mainVariantPayload, ...extraVariantPayloads];

      const pricingPayload =
        priceDisplayMode === 'selling_price'
          ? {
              customerDressPrice: numericSellingPrice,
              deliveryCharges: 0,
              companyProfit: 0,
              sellingPrice: numericSellingPrice,
              tasksEnabled: effectiveTasksEnabled,
              taskCompletionPrice: preservedTaskPrice,
              returnPickupCharge: isEditing ? Math.max(0, Number(ap?.returnPickupCharge ?? 0)) : 0,
              refundAmountOverride: isEditing ? (ap?.refundAmountOverride ?? null) : null,
              returnDeductionDisclosed: isEditing ? Boolean(ap?.returnDeductionDisclosed) : false,
              returnDeductionPolicy: isEditing ? String(ap?.returnDeductionPolicy || '') : '',
            }
          : {
              customerDressPrice: numericDressPrice,
              deliveryCharges: numericDeliveryCharge,
              companyProfit: 0,
              sellingPrice: breakdownTotal,
              tasksEnabled: effectiveTasksEnabled,
              taskCompletionPrice: preservedTaskPrice,
              returnPickupCharge: isEditing ? Math.max(0, Number(ap?.returnPickupCharge ?? 0)) : 0,
              refundAmountOverride: isEditing ? (ap?.refundAmountOverride ?? null) : null,
              returnDeductionDisclosed: isEditing ? Boolean(ap?.returnDeductionDisclosed) : false,
              returnDeductionPolicy: isEditing ? String(ap?.returnDeductionPolicy || '') : '',
            };

      const payload = {
        name: name.trim(),
        productType: 'ready_to_ship',
        uploadScope: 'ready_made',
        department: effectiveDepartment,
        categoryId: resolvedCategoryId || undefined,
        priceDisplayMode,
        dressModel: dressModel.trim(),
        brand: brand.trim(),
        fabricName: fabricName.trim(),
        collectionName: isEditing ? initialProduct?.collectionName || 'ZENZE' : 'ZENZE',
        description: isEditing ? initialProduct?.description || '' : '',
        isPublished: isEditing
          ? canPublishDirect
            ? initialProduct?.isPublished ?? true
            : false
          : canPublishDirect,
        isTrending: isEditing ? initialProduct?.isTrending ?? false : false,
        isNewArrival: isEditing ? initialProduct?.isNewArrival ?? true : true,
        isBestSeller: isEditing ? initialProduct?.isBestSeller ?? false : false,
        fourDayGuaranteeEnabled: isEditing
          ? initialProduct?.fourDayGuaranteeEnabled ?? true
          : true,
        styleTags: isEditing ? initialProduct?.styleTags || [] : [],
        estimatedStitchingDays: isEditing ? initialProduct?.estimatedStitchingDays ?? 5 : 5,
        primaryImages: combinedPrimaryMedia,
        customCharges: isEditing ? undefined : [],
        tasksEnabled: effectiveTasksEnabled,
        taskCompletionPrice: preservedTaskPrice,
        unlockDiscounts: unlockDiscountsPayload,
        dinoRewards: dinoRewardsPayload,
        pricing: pricingPayload,
        variants: activeVariantsToSubmit,
      };

      if (isSupabaseConfigured()) {
        await saveProductToSupabase({
          existingProductId: isEditing && initialProduct ? initialProduct.id : undefined,
          name: name.trim(),
          department: effectiveDepartment,
          categoryId: resolvedCategoryId || undefined,
          priceDisplayMode,
          dressModel: dressModel.trim(),
          brand: brand.trim(),
          fabricName: fabricName.trim(),
          collectionName: payload.collectionName,
          description: payload.description,
          isPublished: payload.isPublished,
          isTrending: payload.isTrending,
          isNewArrival: payload.isNewArrival,
          isBestSeller: payload.isBestSeller,
          fourDayGuaranteeEnabled: payload.fourDayGuaranteeEnabled,
          styleTags: payload.styleTags,
          estimatedStitchingDays: payload.estimatedStitchingDays,
          primaryImages: combinedPrimaryMedia,
          basePrice: numericDressPrice,
          deliveryCharge: numericDeliveryCharge,
          tasksEnabled: effectiveTasksEnabled,
          taskCompletionPrice: preservedTaskPrice,
          dinoRewards: dinoRewardsPayload,
          unlockDiscounts: unlockDiscountsPayload,
          variants: activeVariantsToSubmit.map((v) => ({
            id: v.id,
            colorName: v.colorName,
            colorHex: v.colorHex,
            brand: v.brand,
            fabricName: v.fabricName,
            dressModel: v.dressModel,
            priceAdjustment: v.priceAdjustment,
            isEnabled: v.isEnabled,
            isOutOfStock: v.isOutOfStock,
            images: v.images || [],
            inventory: v.inventory || [],
          })),
        });
        await onSaved();
        return;
      }

      if (isEditing && initialProduct) {
        await apiRequest(`/api/admin/products/${initialProduct.id}`, {
          method: 'PUT',
          token: adminToken,
          body: payload,
        });
        const currentVariantIds = new Set(
          activeVariantsToSubmit
            .map((v) => v.id)
            .filter((id): id is number => typeof id === 'number' && id > 0)
        );
        const removedVariantIds = (initialProduct.variants || [])
          .map((v) => v.id)
          .filter((id) => !currentVariantIds.has(id));
        for (const removedId of removedVariantIds) {
          await apiRequest(`/api/admin/variants/${removedId}`, {
            method: 'DELETE',
            token: adminToken,
          });
        }
        for (let idx = 0; idx < activeVariantsToSubmit.length; idx++) {
          const v = activeVariantsToSubmit[idx];
          if (v.id) {
            await apiRequest(`/api/admin/variants/${v.id}`, {
              method: 'PUT',
              token: adminToken,
              body: { ...v, sortOrder: idx },
            });
          } else {
            await apiRequest(`/api/admin/products/${initialProduct.id}/variants`, {
              method: 'POST',
              token: adminToken,
              body: { ...v, sortOrder: idx },
            });
          }
        }
        if (staffMode && !staffMode.canPublish && staffMode.canSubmitApproval) {
          await apiRequest(`/api/admin/products/${initialProduct.id}/submit-approval`, {
            method: 'POST',
            token: adminToken,
            body: { notes: 'Updated by Product Manager for Main Admin review.' },
          });
        }
      } else {
        await apiRequest('/api/admin/products', {
          method: 'POST',
          token: adminToken,
          body: payload,
        });
      }

      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save dress.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            {isEditing
              ? `Edit ${deptTitle} Ready-Made Dress`
              : `${deptTitle} – Ready-Made Dress Upload`}
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5">
            Saved strictly under {deptTitle} Ready-Made dresses.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md cursor-pointer hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24]"
          >
            Cancel
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium"
        >
          {error}
        </div>
      )}

      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-7">
        {/* 1. Upload Dress Photos (unlimited photos, max 1 GB each) */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
              1. Dress Photos *{' '}
              <span className="font-normal text-[#6B6862] dark:text-[#A39F97]">
                ({mainImages.length})
              </span>
            </h3>
            <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Unlimited photos · JPG, JPEG, PNG, WEBP, GIF, AVIF, BMP, TIFF · Max 1 GB each
            </span>
          </div>

          {uploadQueue.filter((q) => q.section === 'photo').length > 0 && (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
              {uploadQueue
                .filter((q) => q.section === 'photo')
                .map((q) => (
                  <UploadStatusIndicator
                    key={q.id}
                    state={q.state}
                    onRetry={q.state.phase === 'error' ? () => handleRetryUpload(q.id) : undefined}
                    onCancel={
                      q.state.phase === 'uploading' ? () => handleCancelUpload(q.id) : undefined
                    }
                    onDismiss={
                      q.state.phase === 'completed' || q.state.phase === 'error'
                        ? () => handleDismissUpload(q.id)
                        : undefined
                    }
                  />
                ))}
            </div>
          )}

          <div className="flex flex-wrap items-start gap-3">
            {mainImages.map((imgUrl, imgIdx) => (
              <div
                key={`${imgUrl}-${imgIdx}`}
                draggable
                onDragStart={() => setDragPhotoIdx(imgIdx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverPhotoIdx !== imgIdx) setDragOverPhotoIdx(imgIdx);
                }}
                onDragLeave={() => {
                  if (dragOverPhotoIdx === imgIdx) setDragOverPhotoIdx(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragPhotoIdx !== null && dragPhotoIdx !== imgIdx) {
                    setMainImages((prev) => moveItem(prev, dragPhotoIdx, imgIdx));
                  }
                  setDragPhotoIdx(null);
                  setDragOverPhotoIdx(null);
                }}
                onDragEnd={() => {
                  setDragPhotoIdx(null);
                  setDragOverPhotoIdx(null);
                }}
                className={`space-y-1 transition-opacity ${
                  dragPhotoIdx === imgIdx ? 'opacity-50' : 'opacity-100'
                }`}
              >
                <div
                  className={`group relative w-24 h-28 rounded-lg overflow-hidden border bg-[#EFECE6] dark:bg-[#1E1E24] ${
                    dragOverPhotoIdx === imgIdx
                      ? 'border-[#8C1D2F] ring-2 ring-[#8C1D2F]/30'
                      : 'border-[#E8E4DC] dark:border-[#27272C]'
                  }`}
                >
                  <SmartImage
                    src={getDisplayMediaUrl(imgUrl)}
                    fallbackSrc={imgUrl}
                    alt={`Dress photo ${imgIdx + 1}`}
                    showLoading
                    showErrorMessage
                    className="w-full h-full object-cover"
                  />
                  {imgIdx === 0 ? (
                    <span className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[9px] text-center py-0.5 font-medium">
                      Main
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setMainImages((prev) => [imgUrl, ...prev.filter((_, i) => i !== imgIdx)])
                      }
                      className="absolute bottom-0 inset-x-0 bg-black/60 hover:bg-black/85 text-white text-[9px] text-center py-0.5 cursor-pointer"
                    >
                      Set Main
                    </button>
                  )}

                  <span
                    title="Drag to reorder"
                    className="absolute top-1 left-7 bg-black/65 text-white rounded p-0.5 cursor-grab inline-flex items-center justify-center"
                  >
                    <GripVertical className="w-2.5 h-2.5" />
                  </span>

                  <label
                    title="Replace photo"
                    className="absolute top-1 left-1 bg-black/70 hover:bg-black text-white rounded p-1 cursor-pointer inline-flex items-center justify-center"
                  >
                    <RefreshCw className="w-2.5 h-2.5" />
                    <input
                      type="file"
                      accept={ALLOWED_IMAGE_ACCEPT}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        await enqueueFiles([file], 'photo', `main-replace-${imgIdx}`, (newUrl) => {
                          setMainImages((prev) => {
                            const matchIdx = prev.indexOf(imgUrl);
                            const replaceAt = matchIdx >= 0 ? matchIdx : imgIdx;
                            return prev.map((u, idx) => (idx === replaceAt ? newUrl : u));
                          });
                        });
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    title="Remove photo"
                    aria-label="Remove photo"
                    onClick={() => setMainImages((prev) => prev.filter((_, i) => i !== imgIdx))}
                    className="absolute top-1 right-1 bg-black/75 hover:bg-[#DC2626] text-white rounded-full w-4 h-4 inline-flex items-center justify-center text-[10px] leading-none cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {mainImages.length > 1 && (
                  <div className="flex items-center justify-between gap-1 w-24">
                    <button
                      type="button"
                      disabled={imgIdx === 0}
                      title="Move photo left"
                      aria-label="Move photo left"
                      onClick={() => setMainImages((prev) => moveItem(prev, imgIdx, imgIdx - 1))}
                      className="flex-1 py-0.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#57544F] dark:text-[#B5B0A8] inline-flex items-center justify-center disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowLeft className="w-2.5 h-2.5" />
                    </button>
                    <span className="text-[9px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                      {imgIdx + 1}
                    </span>
                    <button
                      type="button"
                      disabled={imgIdx === mainImages.length - 1}
                      title="Move photo right"
                      aria-label="Move photo right"
                      onClick={() => setMainImages((prev) => moveItem(prev, imgIdx, imgIdx + 1))}
                      className="flex-1 py-0.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#57544F] dark:text-[#B5B0A8] inline-flex items-center justify-center disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowRight className="w-2.5 h-2.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}

            <label className="inline-flex flex-col items-center justify-center gap-1.5 w-24 h-28 rounded-lg border border-dashed border-[#141413]/40 dark:border-[#F5F3EE]/40 hover:border-[#8C1D2F] dark:hover:border-[#E06D7E] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] cursor-pointer text-center px-2 transition-colors">
              <Upload className="w-4 h-4" />
              <span className="text-[11px] font-medium leading-tight">
                {hasActivePhotoUploads
                  ? 'Uploading...'
                  : mainImages.length > 0
                    ? 'Add Photos'
                    : 'Upload Photos'}
              </span>
              <input
                type="file"
                multiple
                accept={ALLOWED_IMAGE_ACCEPT}
                className="hidden"
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  if (files.length === 0) return;
                  await enqueueFiles(files, 'photo', 'main-photos', (url) => {
                    setMainImages((prev) => (prev.includes(url) ? prev : [...prev, url]));
                  });
                }}
              />
            </label>
          </div>
        </section>

        {/* Separate Dress Video Upload Section (multiple videos, max 1 GB each) */}
        <section className="space-y-3 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Dress Videos{' '}
              <span className="font-normal text-[#6B6862] dark:text-[#A39F97]">
                (Optional · {dressVideos.length})
              </span>
            </h3>
            <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Multiple videos · MP4, MOV, WEBM · Max 1 GB per video
            </span>
          </div>

          {uploadQueue.filter((q) => q.section === 'video').length > 0 && (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
              {uploadQueue
                .filter((q) => q.section === 'video')
                .map((q) => (
                  <UploadStatusIndicator
                    key={q.id}
                    state={q.state}
                    onRetry={q.state.phase === 'error' ? () => handleRetryUpload(q.id) : undefined}
                    onCancel={
                      q.state.phase === 'uploading' ? () => handleCancelUpload(q.id) : undefined
                    }
                    onDismiss={
                      q.state.phase === 'completed' || q.state.phase === 'error'
                        ? () => handleDismissUpload(q.id)
                        : undefined
                    }
                  />
                ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {dressVideos.map((videoUrl, vidIdx) => (
              <div
                key={`${videoUrl}-${vidIdx}`}
                className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] overflow-hidden"
              >
                <div className="relative aspect-video bg-black">
                  <video
                    src={getDisplayMediaUrl(videoUrl)}
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-contain bg-black"
                  />
                </div>
                <div className="p-2 flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-medium text-[#141413] dark:text-[#F5F3EE] truncate">
                    <Film className="w-3.5 h-3.5 text-[#8C1D2F] shrink-0" />
                    Video {vidIdx + 1}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {dressVideos.length > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={vidIdx === 0}
                          title="Move video left"
                          onClick={() => setDressVideos((prev) => moveItem(prev, vidIdx, vidIdx - 1))}
                          className="p-1 rounded border border-[#E8E4DC] dark:border-[#27272C] disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={vidIdx === dressVideos.length - 1}
                          title="Move video right"
                          onClick={() => setDressVideos((prev) => moveItem(prev, vidIdx, vidIdx + 1))}
                          className="p-1 rounded border border-[#E8E4DC] dark:border-[#27272C] disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </>
                    )}
                    <label
                      title="Replace video"
                      className="px-2 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F] text-[10px] font-medium cursor-pointer inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-2.5 h-2.5" />
                      Replace
                      <input
                        type="file"
                        accept={ALLOWED_VIDEO_ACCEPT}
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          await enqueueFiles(
                            [file],
                            'video',
                            `video-replace-${vidIdx}`,
                            (newUrl) => {
                              setDressVideos((prev) => {
                                const matchIdx = prev.indexOf(videoUrl);
                                const replaceAt = matchIdx >= 0 ? matchIdx : vidIdx;
                                return prev.map((u, idx) => (idx === replaceAt ? newUrl : u));
                              });
                            }
                          );
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      title="Remove video"
                      onClick={() => setDressVideos((prev) => prev.filter((_, i) => i !== vidIdx))}
                      className="px-2 py-1 rounded bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-[10px] font-medium cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}

            <label className="inline-flex flex-col items-center justify-center gap-1.5 min-h-[120px] rounded-lg border border-dashed border-[#141413]/40 dark:border-[#F5F3EE]/40 hover:border-[#8C1D2F] dark:hover:border-[#E06D7E] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] cursor-pointer text-center px-3 py-4 transition-colors">
              <Film className="w-4 h-4" />
              <span className="text-[11px] font-medium leading-tight">
                {hasActiveVideoUploads
                  ? 'Uploading Video...'
                  : dressVideos.length > 0
                    ? 'Add More Videos'
                    : 'Upload Videos'}
              </span>
              <span className="text-[10px] text-[#6B6862] dark:text-[#A39F97]">
                MP4, MOV, WEBM · Up to 1 GB
              </span>
              <input
                type="file"
                multiple
                accept={ALLOWED_VIDEO_ACCEPT}
                className="hidden"
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  if (files.length === 0) return;
                  await enqueueFiles(files, 'video', 'main-videos', (url) => {
                    setDressVideos((prev) => (prev.includes(url) ? prev : [...prev, url]));
                  });
                }}
              />
            </label>
          </div>
        </section>

        {/* 2. Dress Name */}
        <section className="space-y-2 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]">
          <label
            htmlFor="ready-made-dress-name"
            className="block text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]"
          >
            2. Dress Name *
          </label>
          <input
            id="ready-made-dress-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={
              isBoys ? 'e.g. Classic Linen Casual Shirt' : 'e.g. Embroidered Silk Anarkali Dress'
            }
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
          />
        </section>

        {/* 3. Price Model */}
        <section className="space-y-4 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]">
          <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
            3. Price Model *
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setPriceDisplayMode('selling_price')}
              className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                priceDisplayMode === 'selling_price'
                  ? 'border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518]'
                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] hover:border-[#141413]/40'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                <input
                  type="radio"
                  name="price-model"
                  readOnly
                  checked={priceDisplayMode === 'selling_price'}
                  className="accent-[#8C1D2F]"
                />
                <span>Customer Selling Price</span>
              </div>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1 pl-5">
                Enter the final selling price that the customer will pay.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setPriceDisplayMode('bill_breakdown')}
              className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                priceDisplayMode === 'bill_breakdown'
                  ? 'border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518]'
                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] hover:border-[#141413]/40'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                <input
                  type="radio"
                  name="price-model"
                  readOnly
                  checked={priceDisplayMode === 'bill_breakdown'}
                  className="accent-[#8C1D2F]"
                />
                <span>Customer Bill Breakdown</span>
              </div>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1 pl-5">
                Enter dress price and delivery charges separately. Customer sees both with total.
              </p>
            </button>
          </div>

          {priceDisplayMode === 'selling_price' ? (
            <div className="p-4 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2 max-w-sm">
              <label
                htmlFor="customer-selling-price"
                className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]"
              >
                Customer Selling Price (₹) *
              </label>
              <input
                id="customer-selling-price"
                type="number"
                min={1}
                step="1"
                required
                value={sellingPriceInput}
                onChange={(e) => setSellingPriceInput(e.target.value)}
                placeholder="Enter final selling price"
                className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              />
              {numericSellingPrice > 0 && (
                <p className="text-xs text-[#57544F] dark:text-[#B5B0A8]">
                  Customer will pay:{' '}
                  <strong className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                    {formatINR(numericSellingPrice)}
                  </strong>
                </p>
              )}
            </div>
          ) : (
            <div className="p-4 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="dress-price-input"
                    className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE] mb-1"
                  >
                    Dress Price (₹) *
                  </label>
                  <input
                    id="dress-price-input"
                    type="number"
                    min={0}
                    step="1"
                    required
                    value={dressPriceInput}
                    onChange={(e) => setDressPriceInput(e.target.value)}
                    placeholder="Enter dress price"
                    className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="delivery-charges-input"
                    className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE] mb-1"
                  >
                    Delivery Charges (₹) *
                  </label>
                  <input
                    id="delivery-charges-input"
                    type="number"
                    min={0}
                    step="1"
                    required
                    value={deliveryChargeInput}
                    onChange={(e) => setDeliveryChargeInput(e.target.value)}
                    placeholder="Enter delivery charges"
                    className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-1 text-xs">
                <div className="flex items-center justify-between text-[#57544F] dark:text-[#B5B0A8]">
                  <span>Dress Price</span>
                  <span className="font-mono-tabular">{formatINR(numericDressPrice)}</span>
                </div>
                <div className="flex items-center justify-between text-[#57544F] dark:text-[#B5B0A8]">
                  <span>Delivery Charges</span>
                  <span className="font-mono-tabular">{formatINR(numericDeliveryCharge)}</span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-[#E8E4DC] dark:border-[#27272C] font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  <span>Total Amount</span>
                  <span className="font-mono-tabular text-sm">{formatINR(breakdownTotal)}</span>
                </div>
              </div>
            </div>
          )}

        </section>

        {/* ZENZE DINO RUNNER – REWARD CONFIGURATION */}
        <section
          data-testid="admin-zenze-unlock-discount-settings"
          className="space-y-4 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#0F6B4E] dark:text-[#34D399]">
                ZENZE DINO RUNNER – Reward Settings
              </h3>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                Milestone rewards are NOT cumulative per dress — only the highest reached score tier applies, capped by the Max Discount Limit.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-[#0F6B4E]/30 overflow-hidden bg-[#FAF9F7] dark:bg-[#0E0E10]">
              <button
                type="button"
                onClick={() => setSellingType('zenze_unlock')}
                className={`px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  sellingType === 'zenze_unlock'
                    ? 'bg-[#0F6B4E] text-white'
                    : 'text-[#4B5563] dark:text-[#A39F97] hover:bg-[#ECFDF5]'
                }`}
              >
                Enabled
              </button>
              <button
                type="button"
                onClick={() => setSellingType('normal')}
                className={`px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  sellingType === 'normal'
                    ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                    : 'text-[#4B5563] dark:text-[#A39F97] hover:bg-[#EFECE6]'
                }`}
              >
                Disabled
              </button>
            </div>
          </div>

          {sellingType === 'zenze_unlock' && (() => {
            const effectiveBase =
              priceDisplayMode === 'selling_price' ? numericSellingPrice : breakdownTotal;
            const capNum = maxDiscountInput.trim() === '' ? null : Math.max(0, Math.round(Number(maxDiscountInput) || 0));
            const clampPreview = (raw: number) => {
              let v = Math.max(0, Math.round(raw || 0));
              if (capNum !== null && capNum > 0) v = Math.min(v, capNum);
              if (effectiveBase > 0) v = Math.min(v, effectiveBase);
              return v;
            };
            const d7 = clampPreview(Number(discount700Input));
            const d15 = clampPreview(Number(discount1500Input));
            const d25 = clampPreview(Number(discount2500Input));
            return (
              <div className="p-4 rounded-xl border border-[#0F6B4E]/30 bg-[#ECFDF5]/60 dark:bg-[#064E3B]/20 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-1">
                    <label
                      htmlFor="dino-discount-700"
                      className="block text-xs font-semibold text-[#064E3B] dark:text-[#6EE7B7]"
                    >
                      Score 700 Discount (₹)
                    </label>
                    <input
                      id="dino-discount-700"
                      type="number"
                      min={0}
                      step="1"
                      value={discount700Input}
                      onChange={(e) => setDiscount700Input(e.target.value)}
                      placeholder="70"
                      className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#0F6B4E]/35 bg-white dark:bg-[#16161A]"
                    />
                    {effectiveBase > 0 && (
                      <p className="text-[11px] font-mono-tabular text-[#065F46] dark:text-[#A7F3D0]">
                        Applies: {formatINR(d7)} OFF · Net {formatINR(Math.max(0, effectiveBase - d7))}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="dino-discount-1500"
                      className="block text-xs font-semibold text-[#064E3B] dark:text-[#6EE7B7]"
                    >
                      Score 1500 Discount (₹)
                    </label>
                    <input
                      id="dino-discount-1500"
                      type="number"
                      min={0}
                      step="1"
                      value={discount1500Input}
                      onChange={(e) => setDiscount1500Input(e.target.value)}
                      placeholder="150"
                      className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#0F6B4E]/35 bg-white dark:bg-[#16161A]"
                    />
                    {effectiveBase > 0 && (
                      <p className="text-[11px] font-mono-tabular text-[#065F46] dark:text-[#A7F3D0]">
                        Applies: {formatINR(d15)} OFF · Net {formatINR(Math.max(0, effectiveBase - d15))}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="dino-discount-2500"
                      className="block text-xs font-semibold text-[#064E3B] dark:text-[#6EE7B7]"
                    >
                      Score 2500 Discount (₹)
                    </label>
                    <input
                      id="dino-discount-2500"
                      type="number"
                      min={0}
                      step="1"
                      value={discount2500Input}
                      onChange={(e) => setDiscount2500Input(e.target.value)}
                      placeholder="250"
                      className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#0F6B4E]/35 bg-white dark:bg-[#16161A]"
                    />
                    {effectiveBase > 0 && (
                      <p className="text-[11px] font-mono-tabular text-[#065F46] dark:text-[#A7F3D0]">
                        Applies: {formatINR(d25)} OFF · Net {formatINR(Math.max(0, effectiveBase - d25))}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="dino-max-discount"
                      className="block text-xs font-semibold text-[#064E3B] dark:text-[#6EE7B7]"
                    >
                      Max Discount Limit (₹)
                    </label>
                    <input
                      id="dino-max-discount"
                      type="number"
                      min={0}
                      step="1"
                      value={maxDiscountInput}
                      onChange={(e) => setMaxDiscountInput(e.target.value)}
                      placeholder="250"
                      className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#0F6B4E]/35 bg-white dark:bg-[#16161A]"
                    />
                    <p className="text-[11px] text-[#065F46]/80 dark:text-[#A7F3D0]/80">
                      {capNum && capNum > 0 ? `Hard cap: ${formatINR(capNum)}` : 'Capped at selling price'}
                    </p>
                  </div>
                </div>
              </div>
            );
          })()}
        </section>

        {/* Size & Stock Management (XS, S, M, L, XL, XXL) */}
        <section
          data-testid="admin-size-stock-management"
          className="space-y-4 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Size &amp; Stock Management
              </h3>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                Enable only the sizes available for this dress and enter stock quantity per size (whole number, minimum 0). Enabled sizes with 0 stock appear as &ldquo;Not Available&rdquo;. Disabled sizes are hidden from customers.
              </p>
            </div>
            <div className="text-[11px] font-mono-tabular text-[#57544F] dark:text-[#B5B0A8]">
              Enabled Total:{' '}
              <strong className="text-[#141413] dark:text-[#F5F3EE]">
                {mainSizeRows.reduce(
                  (sum, r) => sum + (r.isEnabled ? Math.max(0, Math.floor(Number(r.stockQty) || 0)) : 0),
                  0
                )}
              </strong>{' '}
              units
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {mainSizeRows.map((row) => {
              const qtyNum = Math.max(0, Math.floor(Number(row.stockQty) || 0));
              const isZero = row.isEnabled && qtyNum === 0;
              return (
                <div
                  key={row.sizeCode}
                  data-testid={`admin-size-row-${row.sizeCode}`}
                  className={`p-3 rounded-lg border transition-colors ${
                    !row.isEnabled
                      ? 'border-[#E8E4DC] dark:border-[#27272C] bg-[#F5F4F0]/70 dark:bg-[#101014] opacity-75'
                      : isZero
                        ? 'border-[#DC2626]/40 bg-[#FEF2F2]/60 dark:bg-[#2A1418]/40'
                        : 'border-[#D9D4CA] dark:border-[#32323A] bg-[#FAF9F7] dark:bg-[#0E0E10]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={row.isEnabled}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setMainSizeRows((prev) =>
                            prev.map((item) =>
                              item.sizeCode === row.sizeCode ? { ...item, isEnabled: checked } : item
                            )
                          );
                        }}
                        className="w-4 h-4 accent-[#8C1D2F] cursor-pointer"
                      />
                      <span className="font-mono-tabular text-sm font-bold text-[#141413] dark:text-[#F5F3EE]">
                        {row.sizeCode}
                      </span>
                    </label>
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                        !row.isEnabled
                          ? 'bg-[#E8E4DC] dark:bg-[#27272C] text-[#6B6862] dark:text-[#A39F97]'
                          : isZero
                            ? 'bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5]'
                            : 'bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#86EFAC]'
                      }`}
                    >
                      {!row.isEnabled ? 'Hidden' : isZero ? '0 – Not Avail.' : 'Available'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor={`main-size-qty-${row.sizeCode}`}
                      className="text-[11px] text-[#6B6862] dark:text-[#A39F97] shrink-0"
                    >
                      Stock Qty
                    </label>
                    <input
                      id={`main-size-qty-${row.sizeCode}`}
                      type="number"
                      min={0}
                      step={1}
                      disabled={!row.isEnabled}
                      value={row.stockQty}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val !== '' && !/^\d+$/.test(val)) return;
                        setMainSizeRows((prev) =>
                          prev.map((item) =>
                            item.sizeCode === row.sizeCode ? { ...item, stockQty: val } : item
                          )
                        );
                      }}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-sm font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] disabled:opacity-50"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. Details (Optional) */}
        <section className="space-y-3 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]">
          <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
            4. Details <span className="font-normal text-[#6B6862] dark:text-[#A39F97]">(Optional)</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label
                htmlFor="detail-brand"
                className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1"
              >
                Brand Name <span className="font-normal text-[#8E877B]">(Optional)</span>
              </label>
              <input
                id="detail-brand"
                type="text"
                maxLength={80}
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Raymond, Fabindia"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            <div>
              <label
                htmlFor="detail-colour"
                className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1"
              >
                Colour
              </label>
              <input
                id="detail-colour"
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g. Black, Maroon"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            <div>
              <label
                htmlFor="detail-fabric"
                className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1"
              >
                Cloth / Fabric
              </label>
              <input
                id="detail-fabric"
                type="text"
                value={fabricName}
                onChange={(e) => setFabricName(e.target.value)}
                placeholder="e.g. Pure Cotton, Silk"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            <div>
              <label
                htmlFor="detail-model"
                className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1"
              >
                Model (Optional)
              </label>
              <input
                id="detail-model"
                type="text"
                value={dressModel}
                onChange={(e) => setDressModel(e.target.value)}
                placeholder="e.g. Slim Fit, A-Line"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          </div>
        </section>

        {/* 5. Extra Colours (Optional): Individual Details, Photos & Size/Stock Management */}
        <section
          data-testid="admin-extra-colours-section"
          className="space-y-4 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                5. Extra Colours{' '}
                <span className="font-normal text-[#6B6862] dark:text-[#A39F97]">
                  (Optional · {extraColors.length})
                </span>
              </h3>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                Each extra colour has its own details, photos, enabled sizes, and independent stock quantities.
              </p>
            </div>
          </div>

          {uploadQueue.filter((q) => q.section === 'extra').length > 0 && (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
              {uploadQueue
                .filter((q) => q.section === 'extra')
                .map((q) => (
                  <UploadStatusIndicator
                    key={q.id}
                    state={q.state}
                    onRetry={q.state.phase === 'error' ? () => handleRetryUpload(q.id) : undefined}
                    onCancel={
                      q.state.phase === 'uploading' ? () => handleCancelUpload(q.id) : undefined
                    }
                    onDismiss={
                      q.state.phase === 'completed' || q.state.phase === 'error'
                        ? () => handleDismissUpload(q.id)
                        : undefined
                    }
                  />
                ))}
            </div>
          )}

          {extraColors.length > 0 && (
            <div className="space-y-4">
              {extraColors.map((item, idx) => {
                const colourTotalStock = item.sizeRows.reduce(
                  (sum, r) =>
                    sum + (r.isEnabled ? Math.max(0, Math.floor(Number(r.stockQty) || 0)) : 0),
                  0
                );
                const enabledCount = item.sizeRows.filter((r) => r.isEnabled).length;
                const displayTitle = item.colorName.trim() || `Extra Colour #${idx + 1}`;
                const updateCard = (updater: (entry: ExtraColorItem) => ExtraColorItem) => {
                  setExtraColors((prev) =>
                    prev.map((entry) => (entry.key === item.key ? updater(entry) : entry))
                  );
                };

                return (
                  <div
                    key={item.key}
                    data-testid={`admin-extra-colour-card-${idx}`}
                    className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-5"
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <span className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                          {displayTitle}
                        </span>
                        <span
                          className={`text-[11px] font-mono-tabular font-semibold px-2 py-0.5 rounded ${
                            colourTotalStock === 0
                              ? 'bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5]'
                              : 'bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#86EFAC]'
                          }`}
                        >
                          Total Stock: {colourTotalStock} {colourTotalStock === 1 ? 'unit' : 'units'}
                        </span>
                        <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                          {enabledCount} {enabledCount === 1 ? 'size' : 'sizes'} enabled
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setExtraColors((prev) => prev.filter((entry) => entry.key !== item.key))
                        }
                        className="px-2.5 py-1 text-[11px] font-medium text-[#991B1B] dark:text-[#FCA5A5] border border-[#DC2626]/35 hover:bg-[#FEE2E2] dark:hover:bg-[#451A1A] rounded-md cursor-pointer transition-colors"
                      >
                        Remove Colour
                      </button>
                    </div>

                    {/* Colour Photos */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                          Colour Photos{' '}
                          <span className="font-normal text-[#6B6862] dark:text-[#A39F97]">
                            ({item.images.length})
                          </span>
                        </span>
                        <span className="text-[10px] text-[#6B6862] dark:text-[#A39F97]">
                          JPG, JPEG, PNG, WEBP, GIF, AVIF, BMP, TIFF
                        </span>
                      </div>

                      <div className="flex flex-wrap items-start gap-2.5">
                        {item.images.map((imgUrl, imgIdx) => (
                          <div
                            key={`${item.key}-${imgUrl}-${imgIdx}`}
                            className="relative w-20 h-24 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6] dark:bg-[#1E1E24]"
                          >
                            <SmartImage
                              src={getDisplayMediaUrl(imgUrl)}
                              fallbackSrc={imgUrl}
                              alt={`${displayTitle} photo ${imgIdx + 1}`}
                              showLoading
                              showErrorMessage
                              className="w-full h-full object-cover"
                            />
                            {imgIdx === 0 ? (
                              <span className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[9px] text-center py-0.5 font-medium">
                                Main
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  updateCard((entry) => ({
                                    ...entry,
                                    images: [
                                      imgUrl,
                                      ...entry.images.filter((_, i) => i !== imgIdx),
                                    ],
                                  }))
                                }
                                className="absolute bottom-0 inset-x-0 bg-black/60 hover:bg-black/85 text-white text-[9px] text-center py-0.5 cursor-pointer"
                              >
                                Set Main
                              </button>
                            )}
                            <button
                              type="button"
                              title="Remove photo"
                              aria-label="Remove photo"
                              onClick={() =>
                                updateCard((entry) => ({
                                  ...entry,
                                  images: entry.images.filter((_, i) => i !== imgIdx),
                                }))
                              }
                              className="absolute top-1 right-1 bg-black/75 hover:bg-[#DC2626] text-white rounded-full w-4 h-4 inline-flex items-center justify-center text-[10px] leading-none cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ))}

                        <label className="inline-flex flex-col items-center justify-center gap-1 w-20 h-24 rounded-lg border border-dashed border-[#141413]/40 dark:border-[#F5F3EE]/40 hover:border-[#8C1D2F] dark:hover:border-[#E06D7E] bg-white dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] cursor-pointer text-center px-1.5 transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          <span className="text-[10px] font-medium leading-tight">
                            {hasActiveExtraUploads ? 'Uploading...' : 'Add Photos'}
                          </span>
                          <input
                            type="file"
                            multiple
                            accept={ALLOWED_IMAGE_ACCEPT}
                            className="hidden"
                            onChange={async (e) => {
                              const files = Array.from(e.target.files || []);
                              e.target.value = '';
                              if (files.length === 0) return;
                              await enqueueFiles(
                                files,
                                'extra',
                                `extra-card-${item.key}`,
                                (url) => {
                                  updateCard((entry) => ({
                                    ...entry,
                                    images: entry.images.includes(url)
                                      ? entry.images
                                      : [...entry.images, url],
                                  }));
                                }
                              );
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    {/* Extra Colour Details */}
                    <div className="space-y-2.5 pt-4 border-t border-[#E8E4DC] dark:border-[#27272C]">
                      <h4 className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        Colour Details
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label
                            htmlFor={`extra-colour-name-${item.key}`}
                            className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1"
                          >
                            Colour Name <span className="text-[#DC2626]">*</span>
                          </label>
                          <input
                            id={`extra-colour-name-${item.key}`}
                            type="text"
                            required
                            maxLength={80}
                            value={item.colorName}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateCard((entry) => ({ ...entry, colorName: val }));
                            }}
                            placeholder="e.g. Navy Blue, Olive"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`extra-colour-brand-${item.key}`}
                            className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1"
                          >
                            Brand Name <span className="font-normal text-[#8E877B]">(Optional)</span>
                          </label>
                          <input
                            id={`extra-colour-brand-${item.key}`}
                            type="text"
                            maxLength={80}
                            value={item.brand}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateCard((entry) => ({ ...entry, brand: val }));
                            }}
                            placeholder="e.g. Raymond, Fabindia"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`extra-colour-fabric-${item.key}`}
                            className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1"
                          >
                            Cloth / Fabric
                          </label>
                          <input
                            id={`extra-colour-fabric-${item.key}`}
                            type="text"
                            maxLength={100}
                            value={item.fabricName}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateCard((entry) => ({ ...entry, fabricName: val }));
                            }}
                            placeholder="e.g. Pure Cotton, Silk"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`extra-colour-model-${item.key}`}
                            className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1"
                          >
                            Model <span className="font-normal text-[#8E877B]">(Optional)</span>
                          </label>
                          <input
                            id={`extra-colour-model-${item.key}`}
                            type="text"
                            maxLength={100}
                            value={item.dressModel}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateCard((entry) => ({ ...entry, dressModel: val }));
                            }}
                            placeholder="e.g. Slim Fit, A-Line"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Individual Size & Stock Management */}
                    <div className="space-y-2.5 pt-4 border-t border-[#E8E4DC] dark:border-[#27272C]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                          Size &amp; Stock Management
                        </h4>
                        <span className="text-[11px] font-mono-tabular text-[#57544F] dark:text-[#B5B0A8]">
                          Enabled Total:{' '}
                          <strong className="text-[#141413] dark:text-[#F5F3EE]">
                            {colourTotalStock}
                          </strong>{' '}
                          units
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {item.sizeRows.map((row) => {
                          const qtyNum = Math.max(0, Math.floor(Number(row.stockQty) || 0));
                          const isZero = row.isEnabled && qtyNum === 0;
                          return (
                            <div
                              key={row.sizeCode}
                              data-testid={`extra-colour-${idx}-size-row-${row.sizeCode}`}
                              className={`p-3 rounded-lg border transition-colors ${
                                !row.isEnabled
                                  ? 'border-[#E8E4DC] dark:border-[#27272C] bg-[#F5F4F0]/70 dark:bg-[#101014] opacity-75'
                                  : isZero
                                    ? 'border-[#DC2626]/40 bg-[#FEF2F2]/60 dark:bg-[#2A1418]/40'
                                    : 'border-[#D9D4CA] dark:border-[#32323A] bg-white dark:bg-[#16161A]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-2">
                                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={row.isEnabled}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      updateCard((entry) => ({
                                        ...entry,
                                        sizeRows: entry.sizeRows.map((r) =>
                                          r.sizeCode === row.sizeCode
                                            ? { ...r, isEnabled: checked }
                                            : r
                                        ),
                                      }));
                                    }}
                                    className="w-4 h-4 accent-[#8C1D2F] cursor-pointer"
                                  />
                                  <span className="font-mono-tabular text-sm font-bold text-[#141413] dark:text-[#F5F3EE]">
                                    {row.sizeCode}
                                  </span>
                                </label>
                                <span
                                  className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                                    !row.isEnabled
                                      ? 'bg-[#E8E4DC] dark:bg-[#27272C] text-[#6B6862] dark:text-[#A39F97]'
                                      : isZero
                                        ? 'bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5]'
                                        : 'bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#86EFAC]'
                                  }`}
                                >
                                  {!row.isEnabled
                                    ? 'Hidden'
                                    : isZero
                                      ? '0 – Not Avail.'
                                      : 'Available'}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <label
                                  htmlFor={`extra-${item.key}-size-qty-${row.sizeCode}`}
                                  className="text-[11px] text-[#6B6862] dark:text-[#A39F97] shrink-0"
                                >
                                  Stock Qty
                                </label>
                                <input
                                  id={`extra-${item.key}-size-qty-${row.sizeCode}`}
                                  type="number"
                                  min={0}
                                  step={1}
                                  disabled={!row.isEnabled}
                                  value={row.stockQty}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (val !== '' && !/^\d+$/.test(val)) return;
                                    updateCard((entry) => ({
                                      ...entry,
                                      sizeRows: entry.sizeRows.map((r) =>
                                        r.sizeCode === row.sizeCode ? { ...r, stockQty: val } : r
                                      ),
                                    }));
                                  }}
                                  placeholder="0"
                                  className="w-full px-2.5 py-1.5 text-sm font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] disabled:opacity-50"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <label className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-dashed border-[#141413]/40 dark:border-[#F5F3EE]/40 hover:border-[#8C1D2F] dark:hover:border-[#E06D7E] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] cursor-pointer text-xs font-medium transition-colors">
            <Upload className="w-4 h-4" />
            <span>
              {hasActiveExtraUploads
                ? 'Uploading Extra Colour...'
                : extraColors.length > 0
                  ? 'Upload Pictures to Add Another Colour'
                  : 'Upload Pictures'}
            </span>
            <input
              type="file"
              multiple
              accept={ALLOWED_IMAGE_ACCEPT}
              className="hidden"
              onChange={async (e) => {
                const files = Array.from(e.target.files || []);
                e.target.value = '';
                if (files.length === 0) return;
                await enqueueFiles(files, 'extra', 'extra-colors', (url) => {
                  setExtraColors((prev) => [
                    ...prev,
                    {
                      key: `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                      images: [url],
                      colorName: '',
                      brand: '',
                      fabricName: '',
                      dressModel: '',
                      sizeRows: buildSizeStockRows(undefined, true),
                    },
                  ]);
                });
              }}
            />
          </label>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving || hasActiveUploads}
          className="px-6 py-3 text-sm font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:opacity-90 rounded-lg cursor-pointer disabled:opacity-50"
        >
          {saving
            ? 'Saving Dress...'
            : !canPublishDirect
              ? isEditing
                ? 'Save & Submit for Admin Approval'
                : 'Submit Dress for Admin Approval'
              : isEditing
                ? 'Save Changes'
                : `Upload ${deptTitle} Dress`}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-3 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
