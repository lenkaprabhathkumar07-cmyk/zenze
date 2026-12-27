import React, { useMemo, useState } from 'react';
import { RefreshCw, Upload } from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import { isGirlsParentSection, isMensParentSection } from '../../shared/gender';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { READY_MADE_SIZES, sortInventoryBySize } from '../../shared/types';
import type { Category, PriceDisplayMode, Product, VariantInventory } from '../../shared/types';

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
  imageUrl: string;
  existingImages?: string[];
  existingColorName?: string;
  existingColorHex?: string;
  existingPriceAdjustment?: number;
  existingIsEnabled?: boolean;
  existingIsOutOfStock?: boolean;
  existingInventory?: VariantInventory[];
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

  // 1. Upload Pictures (main dress/product images)
  const [mainImages, setMainImages] = useState<string[]>(() => {
    if (primaryVariant?.images && primaryVariant.images.length > 0) {
      return primaryVariant.images;
    }
    return initialProduct?.primaryImages || [];
  });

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
  const [editingExtraKey, setEditingExtraKey] = useState<string | null>(null);

  // 5. Details (Optional): Brand Name, Colour, Cloth / Fabric, Model (Optional)
  const [brand, setBrand] = useState(initialProduct?.brand || '');
  const [color, setColor] = useState(primaryVariant?.colorName || '');
  const [fabricName, setFabricName] = useState(initialProduct?.fabricName || '');
  const [dressModel, setDressModel] = useState(initialProduct?.dressModel || '');

  // 6. Extra Colours (Optional): Upload Pictures
  const [extraColors, setExtraColors] = useState<ExtraColorItem[]>(() => {
    if (!initialProduct?.variants || initialProduct.variants.length <= 1) return [];
    return initialProduct.variants
      .slice(1)
      .filter((v) => v.images && v.images.length > 0)
      .map((v, idx) => ({
        key: `existing-${v.id}-${idx}`,
        variantId: v.id,
        imageUrl: v.images[0],
        existingImages: v.images,
        existingColorName: v.colorName,
        existingColorHex: v.colorHex,
        existingPriceAdjustment: v.priceAdjustment,
        existingIsEnabled: v.isEnabled,
        existingIsOutOfStock: v.isOutOfStock,
        existingInventory: v.inventory,
        sizeRows: buildSizeStockRows(v.inventory, false),
      }));
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);
  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const numericSellingPrice = Math.max(0, Number(sellingPriceInput) || 0);
  const numericDressPrice = Math.max(0, Number(dressPriceInput) || 0);
  const numericDeliveryCharge = Math.max(0, Number(deliveryChargeInput) || 0);
  const breakdownTotal = Math.round((numericDressPrice + numericDeliveryCharge) * 100) / 100;

  const handleFileUpload = async (
    file: File,
    onUrl: (url: string) => void,
    targetKey: string
  ) => {
    setUploadingTarget(targetKey);
    setError(null);
    try {
      const res = await uploadMediaFile({
        file,
        token: adminToken,
        endpoint: '/api/admin/upload-image',
        purpose: 'admin_media',
        allowedKind: 'image_or_video',
        onProgress: (state) => setUploadState(state),
      });
      onUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media upload failed');
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (mainImages.length === 0) {
        setError('Please upload at least one main dress picture.');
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

      const mainVariantPayload = {
        id: primaryVariant?.id,
        colorName: color.trim(),
        colorHex:
          primaryVariant?.colorHex && /^#[0-9A-Fa-f]{6}$/.test(primaryVariant.colorHex)
            ? primaryVariant.colorHex.toUpperCase()
            : '#141413',
        priceAdjustment: primaryVariant?.priceAdjustment ?? 0,
        isEnabled: primaryVariant?.isEnabled ?? true,
        isOutOfStock: primaryVariant?.isOutOfStock ?? false,
        images: mainImages,
        inventory: mainInvResult.inventory,
      };

      const extraVariantPayloads = [];
      for (let i = 0; i < extraColors.length; i++) {
        const item = extraColors[i];
        const extraInvResult = validateAndSerializeSizeRows(
          item.sizeRows,
          item.existingColorName?.trim() || `Extra colour #${i + 1}`
        );
        if (extraInvResult.error || !extraInvResult.inventory) {
          setError(extraInvResult.error || 'Invalid extra colour stock values.');
          setSaving(false);
          return;
        }
        extraVariantPayloads.push({
          id: item.variantId,
          colorName: item.existingColorName?.trim() || '',
          colorHex:
            item.existingColorHex && /^#[0-9A-Fa-f]{6}$/.test(item.existingColorHex)
              ? item.existingColorHex.toUpperCase()
              : '#141413',
          priceAdjustment: item.existingPriceAdjustment ?? 0,
          isEnabled: item.existingIsEnabled ?? true,
          isOutOfStock: item.existingIsOutOfStock ?? false,
          images:
            item.existingImages && item.existingImages.length > 0
              ? [item.imageUrl, ...item.existingImages.filter((u) => u && u !== item.imageUrl)]
              : [item.imageUrl],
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
        primaryImages: mainImages,
        customCharges: isEditing ? undefined : [],
        tasksEnabled: effectiveTasksEnabled,
        taskCompletionPrice: preservedTaskPrice,
        unlockDiscounts: unlockDiscountsPayload,
        dinoRewards: dinoRewardsPayload,
        pricing: pricingPayload,
        variants: activeVariantsToSubmit,
      };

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
        {/* 1. Upload Pictures */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
              1. Upload Pictures *
            </h3>
            <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Photos &amp; videos (JPG, PNG, WEBP, GIF, MP4, WebM, MOV · Max 500 MB)
            </span>
          </div>
          {uploadState && (
            <UploadStatusIndicator
              state={uploadState}
              onDismiss={() => setUploadState(null)}
            />
          )}

          <div className="flex flex-wrap items-center gap-3">
            {mainImages.map((imgUrl, imgIdx) => (
              <div
                key={`${imgUrl}-${imgIdx}`}
                className="group relative w-24 h-28 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6] dark:bg-[#1E1E24]"
              >
                <SmartImage
                  src={imgUrl}
                  alt={`Dress picture ${imgIdx + 1}`}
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

                <label
                  title="Replace picture"
                  className="absolute top-1 left-1 bg-black/70 hover:bg-black text-white rounded p-1 cursor-pointer inline-flex items-center justify-center"
                >
                  <RefreshCw className="w-2.5 h-2.5" />
                  <input
                    type="file"
                    accept={ALLOWED_MEDIA_ACCEPT}
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      await handleFileUpload(
                        file,
                        (newUrl) => {
                          setMainImages((prev) =>
                            prev.map((u, idx) => (idx === imgIdx ? newUrl : u))
                          );
                        },
                        `main-replace-${imgIdx}`
                      );
                    }}
                  />
                </label>

                <button
                  type="button"
                  title="Remove picture"
                  aria-label="Remove picture"
                  onClick={() => setMainImages((prev) => prev.filter((_, i) => i !== imgIdx))}
                  className="absolute top-1 right-1 bg-black/75 hover:bg-[#DC2626] text-white rounded-full w-4 h-4 inline-flex items-center justify-center text-[10px] leading-none cursor-pointer"
                >
                  ✕
                </button>
              </div>
            ))}

            <label className="inline-flex flex-col items-center justify-center gap-1.5 w-24 h-28 rounded-lg border border-dashed border-[#141413]/40 dark:border-[#F5F3EE]/40 hover:border-[#8C1D2F] dark:hover:border-[#E06D7E] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] cursor-pointer text-center px-2 transition-colors">
              <Upload className="w-4 h-4" />
              <span className="text-[11px] font-medium leading-tight">
                {uploadingTarget?.startsWith('main')
                  ? 'Uploading...'
                  : mainImages.length > 0
                    ? 'Add More'
                    : 'Upload Pictures'}
              </span>
              <input
                type="file"
                multiple
                accept={ALLOWED_MEDIA_ACCEPT}
                className="hidden"
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  for (const file of files) {
                    await handleFileUpload(
                      file,
                      (url) => {
                        setMainImages((prev) => [...prev, url]);
                      },
                      'main-upload'
                    );
                  }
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

        {/* 5. Extra Colours (Optional): Upload Pictures only */}
        <section className="space-y-3 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]">
          <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
            5. Extra Colours <span className="font-normal text-[#6B6862] dark:text-[#A39F97]">(Optional)</span>
          </h3>

          <div className="flex flex-wrap items-start gap-3">
            {extraColors.map((item, idx) => {
              const isExpanded = editingExtraKey === item.key;
              return (
                <div key={item.key} className="space-y-1.5">
                  <div className="relative w-24 h-28 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6] dark:bg-[#1E1E24]">
                    <SmartImage
                      src={item.imageUrl}
                      alt={`Extra colour ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      title="Remove image"
                      aria-label="Remove image"
                      onClick={() => {
                        setExtraColors((prev) => prev.filter((entry) => entry.key !== item.key));
                        if (editingExtraKey === item.key) setEditingExtraKey(null);
                      }}
                      className="absolute top-1 right-1 bg-black/75 hover:bg-[#DC2626] text-white rounded-full w-4 h-4 inline-flex items-center justify-center text-[10px] leading-none cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingExtraKey(isExpanded ? null : item.key)}
                    className="w-24 text-[10px] font-medium px-1.5 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] hover:border-[#8C1D2F] cursor-pointer truncate"
                  >
                    {isExpanded ? 'Hide Sizes' : `Sizes (${item.sizeRows.filter((r) => r.isEnabled).length})`}
                  </button>
                </div>
              );
            })}

            <label className="inline-flex flex-col items-center justify-center gap-1.5 w-24 h-28 rounded-lg border border-dashed border-[#141413]/40 dark:border-[#F5F3EE]/40 hover:border-[#8C1D2F] dark:hover:border-[#E06D7E] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] cursor-pointer text-center px-2 transition-colors">
              <Upload className="w-4 h-4" />
              <span className="text-[11px] font-medium leading-tight">
                {uploadingTarget === 'extra-colors' ? 'Uploading...' : 'Upload Pictures'}
              </span>
              <input
                type="file"
                multiple
                accept={ALLOWED_MEDIA_ACCEPT}
                className="hidden"
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  for (const file of files) {
                    await handleFileUpload(
                      file,
                      (url) => {
                        setExtraColors((prev) => [
                          ...prev,
                          {
                            key: `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                            imageUrl: url,
                            sizeRows: buildSizeStockRows(undefined, true),
                          },
                        ]);
                      },
                      'extra-colors'
                    );
                  }
                }}
              />
            </label>
          </div>

          {editingExtraKey && (() => {
            const target = extraColors.find((c) => c.key === editingExtraKey);
            if (!target) return null;
            return (
              <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5">
                <p className="text-xs font-semibold">
                  Size &amp; Stock for {target.existingColorName?.trim() || 'Extra Colour'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {target.sizeRows.map((row) => (
                    <div
                      key={row.sizeCode}
                      className={`p-2 rounded border ${
                        !row.isEnabled
                          ? 'border-[#E8E4DC] dark:border-[#27272C] opacity-60'
                          : 'border-[#D9D4CA] dark:border-[#32323A] bg-white dark:bg-[#16161A]'
                      }`}
                    >
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer mb-1.5">
                        <input
                          type="checkbox"
                          checked={row.isEnabled}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setExtraColors((prev) =>
                              prev.map((c) =>
                                c.key === target.key
                                  ? {
                                      ...c,
                                      sizeRows: c.sizeRows.map((r) =>
                                        r.sizeCode === row.sizeCode ? { ...r, isEnabled: checked } : r
                                      ),
                                    }
                                  : c
                              )
                            );
                          }}
                          className="accent-[#8C1D2F]"
                        />
                        <span>{row.sizeCode}</span>
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        disabled={!row.isEnabled}
                        value={row.stockQty}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val !== '' && !/^\d+$/.test(val)) return;
                          setExtraColors((prev) =>
                            prev.map((c) =>
                              c.key === target.key
                                ? {
                                    ...c,
                                    sizeRows: c.sizeRows.map((r) =>
                                      r.sizeCode === row.sizeCode ? { ...r, stockQty: val } : r
                                    ),
                                  }
                                : c
                            )
                          );
                        }}
                        className="w-full px-2 py-1 text-xs font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-transparent disabled:opacity-50"
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving || Boolean(uploadingTarget)}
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
