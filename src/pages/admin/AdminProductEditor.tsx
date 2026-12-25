import React, { useEffect, useMemo, useState } from 'react';
import { Gamepad2, RefreshCw, Upload } from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import { isGirlsParentSection, isMensParentSection } from '../../shared/gender';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import type { GameLibraryRecord } from '../../shared/gameLibrary';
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

  // 6. ZENZE UNLOCK DISCOUNT SETTINGS (5 time bands per product)
  const [unlockEnabled, setUnlockEnabled] = useState<boolean>(
    isEditing ? Boolean(initialProduct?.tasksEnabled ?? false) : false
  );
  const [udUnder2m, setUdUnder2m] = useState<string>(
    String(initialProduct?.unlockDiscounts?.under2m ?? 0)
  );
  const [ud2To5m, setUd2To5m] = useState<string>(
    String(initialProduct?.unlockDiscounts?.between2And5m ?? 0)
  );
  const [ud5To6m, setUd5To6m] = useState<string>(
    String(initialProduct?.unlockDiscounts?.between5And6m ?? 0)
  );
  const [ud6To7m, setUd6To7m] = useState<string>(
    String(initialProduct?.unlockDiscounts?.between6And7m ?? 0)
  );
  const [udAfter7m, setUdAfter7m] = useState<string>(
    String(initialProduct?.unlockDiscounts?.after7m ?? 0)
  );
  const [assignedGameId, setAssignedGameId] = useState<string>(
    initialProduct?.assignedGameId ? String(initialProduct.assignedGameId) : ''
  );
  const [availableGames, setAvailableGames] = useState<GameLibraryRecord[]>([]);

  useEffect(() => {
    let active = true;
    apiRequest<{ games: GameLibraryRecord[] }>('/api/admin/game-library', {
      token: adminToken || undefined,
    })
      .then((res) => {
        if (!active) return;
        const list = res.games || [];
        setAvailableGames(list);
        if (unlockEnabled && !assignedGameId && list[0]) {
          setAssignedGameId(String(list[0].id));
        }
      })
      .catch(() => {
        if (active) setAvailableGames([]);
      });
    return () => {
      active = false;
    };
  }, [adminToken, unlockEnabled, assignedGameId]);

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

      const parsedUnlockDiscounts = {
        under2m: Math.round(Number(udUnder2m || 0)),
        between2And5m: Math.round(Number(ud2To5m || 0)),
        between5And6m: Math.round(Number(ud5To6m || 0)),
        between6And7m: Math.round(Number(ud6To7m || 0)),
        after7m: Math.round(Number(udAfter7m || 0)),
      };
      const bandEntries: Array<[string, number]> = [
        ['0 to <2 minutes', parsedUnlockDiscounts.under2m],
        ['2 to <5 minutes', parsedUnlockDiscounts.between2And5m],
        ['5 to <6 minutes', parsedUnlockDiscounts.between5And6m],
        ['6 to 7 minutes', parsedUnlockDiscounts.between6And7m],
        ['After 7 minutes / not completed', parsedUnlockDiscounts.after7m],
      ];
      for (const [label, val] of bandEntries) {
        if (!Number.isFinite(val) || val < 0) {
          setError(`ZENZE UNLOCK discount for "${label}" cannot be negative.`);
          setSaving(false);
          return;
        }
        if (val > finalCustomerPrice) {
          setError(
            `ZENZE UNLOCK discount for "${label}" (₹${val}) cannot exceed the selling price (${formatINR(finalCustomerPrice)}).`
          );
          setSaving(false);
          return;
        }
      }
      const hasAnyBand = bandEntries.some(([, v]) => v > 0);
      const preservedTaskPrice =
        initialProduct?.taskCompletionPrice != null &&
        initialProduct.taskCompletionPrice > 0 &&
        initialProduct.taskCompletionPrice < finalCustomerPrice
          ? initialProduct.taskCompletionPrice
          : null;
      if (unlockEnabled && !hasAnyBand && preservedTaskPrice === null) {
        setError('Enter at least one ZENZE UNLOCK time-band discount greater than ₹0 when enabled.');
        setSaving(false);
        return;
      }
      const effectiveTasksEnabled = unlockEnabled;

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
        unlockDiscounts: parsedUnlockDiscounts,
        assignedGameId: effectiveTasksEnabled
          ? assignedGameId
            ? Number(assignedGameId)
            : availableGames[0]?.id ?? null
          : null,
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

        <section className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#111115] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8C1D2F] dark:text-[#E06D7E]">
                ZENZE UNLOCK DISCOUNT SETTINGS
              </h3>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-0.5">
                Configure product-specific ₹ discounts earned when a customer completes the 5-level cart game within each time band. Price can never go below ₹0.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={unlockEnabled}
                onChange={(e) => setUnlockEnabled(e.target.checked)}
                className="accent-[#8C1D2F] w-4 h-4"
              />
              <span>{unlockEnabled ? 'Enabled for this product' : 'Disabled'}</span>
            </label>
          </div>

          {unlockEnabled && (
            <div className="space-y-4">
              {/* ASSIGN ZENZE UNLOCK GAME selector */}
              <div className="p-3.5 rounded-lg border border-[#C6A769]/45 bg-white dark:bg-[#16161A] space-y-2.5">
                <div className="flex items-center gap-2">
                  <Gamepad2 className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E]" />
                  <label
                    htmlFor="assign-zenze-unlock-game"
                    className="text-xs font-bold uppercase tracking-[0.12em] text-[#141413] dark:text-[#F5F3EE]"
                  >
                    ASSIGN ZENZE UNLOCK GAME
                  </label>
                </div>
                <select
                  id="assign-zenze-unlock-game"
                  value={assignedGameId}
                  onChange={(e) => setAssignedGameId(e.target.value)}
                  data-testid="assign-game-select"
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115] text-[#141413] dark:text-[#F5F3EE]"
                >
                  {availableGames.map((game) => (
                    <option key={game.id} value={String(game.id)}>
                      {game.title} · {game.category}
                      {game.status !== 'published' ? ' (Inactive — hidden in Cart)' : ''}
                    </option>
                  ))}
                </select>
                {(() => {
                  const chosen =
                    availableGames.find((g) => String(g.id) === assignedGameId) || availableGames[0];
                  if (!chosen) return null;
                  return (
                    <div className="flex items-center gap-3 pt-0.5">
                      {chosen.coverImageUrl && (
                        <SmartImage
                          src={chosen.coverImageUrl}
                          alt={chosen.title}
                          className="w-14 h-10 rounded object-cover border border-[#E8E4DC] dark:border-[#27272C] shrink-0"
                        />
                      )}
                      <div className="min-w-0 text-xs">
                        <p className="font-bold text-[#141413] dark:text-[#F5F3EE] truncate">
                          {chosen.title}
                        </p>
                        <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                          {chosen.engineKey === 'grand_meridian'
                            ? '3D Action Survival · 4 Stages · 10 Hostiles'
                            : '5 Levels (EASY → EXTREME)'}{' '}
                          · {chosen.status === 'published' ? 'Active in Cart' : 'Inactive — enable in Game Management'}
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {(
                [
                  { label: '0 to <2 min (₹)', val: udUnder2m, set: setUdUnder2m },
                  { label: '2 to <5 min (₹)', val: ud2To5m, set: setUd2To5m },
                  { label: '5 to <6 min (₹)', val: ud5To6m, set: setUd5To6m },
                  { label: '6 to 7 min (₹)', val: ud6To7m, set: setUd6To7m },
                  { label: 'After 7m / Incomplete (₹)', val: udAfter7m, set: setUdAfter7m },
                ] as const
              ).map((band) => {
                const maxP = priceDisplayMode === 'selling_price' ? numericSellingPrice : breakdownTotal;
                const num = Number(band.val || 0);
                const over = maxP > 0 && num > maxP;
                return (
                  <label key={band.label} className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#57544F] dark:text-[#B5B0A8]">
                      {band.label}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={maxP > 0 ? maxP : undefined}
                      value={band.val}
                      onChange={(e) => band.set(e.target.value)}
                      placeholder="0"
                      className={`w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border bg-white dark:bg-[#16161A] ${
                        over
                          ? 'border-[#DC2626] text-[#DC2626]'
                          : 'border-[#E8E4DC] dark:border-[#2E2E36]'
                      }`}
                    />
                    {maxP > 0 && !over && num > 0 && (
                      <span className="text-[10px] text-[#15803D] dark:text-[#86EFAC]">
                        Final: {formatINR(Math.max(0, maxP - num))}
                      </span>
                    )}
                    {over && (
                      <span className="text-[10px] text-[#DC2626]">
                        Max {formatINR(maxP)}
                      </span>
                    )}
                  </label>
                );
              })}
              </div>
            </div>
          )}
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
