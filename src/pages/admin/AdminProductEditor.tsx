import React, { useMemo, useState } from 'react';
import { RefreshCw, Upload } from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import { isGirlsParentSection, isMensParentSection } from '../../shared/gender';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import {
  DEFAULT_UNLOCK_DISCOUNT_2_TO_5M,
  DEFAULT_UNLOCK_DISCOUNT_5_TO_7M,
  DEFAULT_UNLOCK_DISCOUNT_UNDER_2M,
} from '../../shared/cartUnlock';
import type { Category, PriceDisplayMode, Product, VariantInventory } from '../../shared/types';

export type ReadyMadeDepartment = 'boys' | 'girls';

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
}

const DEFAULT_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

function buildDefaultInventory(): VariantInventory[] {
  return DEFAULT_SIZES.map((sizeCode) => ({
    sizeCode,
    stockQty: 5,
    sku: '',
  }));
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
  const [sellingType, setSellingType] = useState<'normal' | 'zenze_unlock'>(() =>
    isEditing ? (initialProduct?.tasksEnabled ? 'zenze_unlock' : 'normal') : 'zenze_unlock'
  );
  const existingDiscounts = initialProduct?.unlockDiscounts;
  const existing5to7 =
    existingDiscounts && (existingDiscounts.between5And6m > 0 || existingDiscounts.between6And7m > 0)
      ? Math.max(existingDiscounts.between5And6m || 0, existingDiscounts.between6And7m || 0)
      : 0;
  const hasSavedAnyBand = Boolean(
    existingDiscounts &&
      (existingDiscounts.under2m > 0 || existingDiscounts.between2And5m > 0 || existing5to7 > 0)
  );
  const [discountUnder2mInput, setDiscountUnder2mInput] = useState<string>(() =>
    isEditing && hasSavedAnyBand
      ? String(Math.round(existingDiscounts!.under2m))
      : String(DEFAULT_UNLOCK_DISCOUNT_UNDER_2M)
  );
  const [discount2To5mInput, setDiscount2To5mInput] = useState<string>(() =>
    isEditing && hasSavedAnyBand
      ? String(Math.round(existingDiscounts!.between2And5m))
      : String(DEFAULT_UNLOCK_DISCOUNT_2_TO_5M)
  );
  const [discount5To7mInput, setDiscount5To7mInput] = useState<string>(() =>
    isEditing && hasSavedAnyBand
      ? String(Math.round(existing5to7))
      : String(DEFAULT_UNLOCK_DISCOUNT_5_TO_7M)
  );

  // 4. Details (Optional): Colour, Cloth / Fabric, Model (Optional)
  const [color, setColor] = useState(primaryVariant?.colorName || '');
  const [fabricName, setFabricName] = useState(initialProduct?.fabricName || '');
  const [dressModel, setDressModel] = useState(initialProduct?.dressModel || '');

  // 5. Extra Colours (Optional): Upload Pictures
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
      const dUnder2m = Math.max(0, Math.round(Number(discountUnder2mInput) || 0));
      const d2To5m = Math.max(0, Math.round(Number(discount2To5mInput) || 0));
      const d5To7m = Math.max(0, Math.round(Number(discount5To7mInput) || 0));
      if (preservedTasksEnabled) {
        if (dUnder2m <= 0 && d2To5m <= 0 && d5To7m <= 0) {
          setError('When ZENZE UNLOCK is enabled, enter at least one discount amount greater than ₹0.');
          setSaving(false);
          return;
        }
        if (dUnder2m > finalCustomerPrice || d2To5m > finalCustomerPrice || d5To7m > finalCustomerPrice) {
          setError('Discount amounts cannot be higher than the dress selling price.');
          setSaving(false);
          return;
        }
      }
      const preservedTaskPrice = null;
      const effectiveTasksEnabled = preservedTasksEnabled;
      const unlockDiscountsPayload = {
        under2m: dUnder2m,
        between2And5m: d2To5m,
        between5And7m: d5To7m,
        between5And6m: d5To7m,
        between6And7m: d5To7m,
      };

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
        inventory:
          primaryVariant?.inventory && primaryVariant.inventory.length > 0
            ? primaryVariant.inventory
            : buildDefaultInventory(),
      };

      const extraVariantPayloads = extraColors.map((item) => ({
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
        inventory:
          item.existingInventory && item.existingInventory.length > 0
            ? item.existingInventory
            : buildDefaultInventory(),
      }));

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

        {/* ZENZE UNLOCK – DISCOUNT SETTINGS */}
        <section
          data-testid="admin-zenze-unlock-discount-settings"
          className="space-y-4 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#0F6B4E] dark:text-[#34D399]">
                ZENZE UNLOCK – DISCOUNT SETTINGS
              </h3>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                Configure per-dress discount amounts unlocked by game completion time. Applies only to this dress.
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
            const d1 = Math.max(0, Math.round(Number(discountUnder2mInput) || 0));
            const d2 = Math.max(0, Math.round(Number(discount2To5mInput) || 0));
            const d3 = Math.max(0, Math.round(Number(discount5To7mInput) || 0));
            return (
              <div className="p-4 rounded-xl border border-[#0F6B4E]/30 bg-[#ECFDF5]/60 dark:bg-[#064E3B]/20 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label
                      htmlFor="unlock-discount-0-2"
                      className="block text-xs font-semibold text-[#064E3B] dark:text-[#6EE7B7]"
                    >
                      0–2 Minutes – Discount Amount (₹)
                    </label>
                    <input
                      id="unlock-discount-0-2"
                      type="number"
                      min={0}
                      step="1"
                      value={discountUnder2mInput}
                      onChange={(e) => setDiscountUnder2mInput(e.target.value)}
                      placeholder="150"
                      className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#0F6B4E]/35 bg-white dark:bg-[#16161A]"
                    />
                    {effectiveBase > 0 && (
                      <p className="text-[11px] font-mono-tabular text-[#065F46] dark:text-[#A7F3D0]">
                        Net: {formatINR(Math.max(0, effectiveBase - d1))}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="unlock-discount-2-4"
                      className="block text-xs font-semibold text-[#064E3B] dark:text-[#6EE7B7]"
                    >
                      2–4 Minutes – Discount Amount (₹)
                    </label>
                    <input
                      id="unlock-discount-2-4"
                      type="number"
                      min={0}
                      step="1"
                      value={discount2To5mInput}
                      onChange={(e) => setDiscount2To5mInput(e.target.value)}
                      placeholder="100"
                      className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#0F6B4E]/35 bg-white dark:bg-[#16161A]"
                    />
                    {effectiveBase > 0 && (
                      <p className="text-[11px] font-mono-tabular text-[#065F46] dark:text-[#A7F3D0]">
                        Net: {formatINR(Math.max(0, effectiveBase - d2))}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="unlock-discount-4-5"
                      className="block text-xs font-semibold text-[#064E3B] dark:text-[#6EE7B7]"
                    >
                      4–5 Minutes – Discount Amount (₹)
                    </label>
                    <input
                      id="unlock-discount-4-5"
                      type="number"
                      min={0}
                      step="1"
                      value={discount5To7mInput}
                      onChange={(e) => setDiscount5To7mInput(e.target.value)}
                      placeholder="70"
                      className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#0F6B4E]/35 bg-white dark:bg-[#16161A]"
                    />
                    {effectiveBase > 0 && (
                      <p className="text-[11px] font-mono-tabular text-[#065F46] dark:text-[#A7F3D0]">
                        Net: {formatINR(Math.max(0, effectiveBase - d3))}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </section>

        {/* 4. Details (Optional) */}
        <section className="space-y-3 pt-5 border-t border-[#E8E4DC] dark:border-[#27272C]">
          <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
            4. Details <span className="font-normal text-[#6B6862] dark:text-[#A39F97]">(Optional)</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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

          <div className="flex flex-wrap items-center gap-3">
            {extraColors.map((item, idx) => (
              <div
                key={item.key}
                className="relative w-24 h-28 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6] dark:bg-[#1E1E24]"
              >
                <SmartImage
                  src={item.imageUrl}
                  alt={`Extra colour ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  title="Remove image"
                  aria-label="Remove image"
                  onClick={() =>
                    setExtraColors((prev) => prev.filter((entry) => entry.key !== item.key))
                  }
                  className="absolute top-1 right-1 bg-black/75 hover:bg-[#DC2626] text-white rounded-full w-4 h-4 inline-flex items-center justify-center text-[10px] leading-none cursor-pointer"
                >
                  ✕
                </button>
              </div>
            ))}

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
