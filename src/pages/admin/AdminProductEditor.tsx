import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import type { Category, Product, ProductCustomCharge, ProductType } from '../../shared/types';

interface VariantDraft {
  id?: number;
  colorName: string;
  colorHex: string;
  priceAdjustment: number;
  isEnabled: boolean;
  isOutOfStock: boolean;
  images: string[];
  inventory: Array<{ sizeCode: string; stockQty: number; sku: string }>;
}

const DEFAULT_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const SIZE_PRESETS: Array<{ id: string; label: string; sizes: string[] }> = [
  { id: 'mens_shirts', label: "Men's Shirts (S–XXL)", sizes: ['S', 'M', 'L', 'XL', 'XXL'] },
  { id: 'mens_pants', label: "Men's Pants / Jeans (28–38)", sizes: ['28', '30', '32', '34', '36', '38'] },
  { id: 'girls_standard', label: 'Girls Standard (XS–XXL)', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { id: 'girls_numeric', label: 'Girls Numeric / Jeans (26–36)', sizes: ['26', '28', '30', '32', '34', '36'] },
];
const QUICK_SIZE_SUGGESTIONS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '26', '28', '30', '32', '34', '36', '38', '40', 'Custom'];
const FASHION_STYLE_TAG_OPTIONS = [
  'Casual Wear',
  'Streetwear',
  'Formal Wear',
  'Party Wear',
  'Traditional Wear',
  'Wedding Wear',
  'Ethnic Wear',
  'Western Wear',
  'Shirts',
  'T-Shirts',
  'Trousers',
  'Jeans',
  'Kurtis',
  'Sarees',
  'Co-ord Sets',
  'Tops',
];

export function AdminProductEditor({
  adminToken,
  categories,
  initialProduct,
  staffMode,
  onSaved,
  onCancel,
}: {
  adminToken: string;
  categories: Category[];
  initialProduct?: Product | null;
  staffMode?: { canPublish: boolean; canSubmitApproval: boolean };
  onSaved: () => Promise<void>;
  onCancel?: () => void;
}) {
  const isEditing = Boolean(initialProduct);
  const canPublishDirect = !staffMode || staffMode.canPublish;

  const [name, setName] = useState(initialProduct?.name || '');
  const [productType, setProductType] = useState<ProductType>(
    initialProduct?.productType || 'ready_to_ship'
  );
  const [categoryId, setCategoryId] = useState<number>(
    initialProduct?.categoryId || categories[0]?.id || 1
  );
  const [collectionName, setCollectionName] = useState(
    initialProduct?.collectionName || 'ZENZE'
  );
  const [supplierName, setSupplierName] = useState(initialProduct?.supplierName || '');
  const [supplierContact, setSupplierContact] = useState(initialProduct?.supplierContact || '');
  const [description, setDescription] = useState(initialProduct?.description || '');
  const [isPublished, setIsPublished] = useState(
    canPublishDirect ? (initialProduct?.isPublished ?? true) : false
  );
  const [isTrending, setIsTrending] = useState(initialProduct?.isTrending ?? false);
  const [isNewArrival, setIsNewArrival] = useState(initialProduct?.isNewArrival ?? true);
  const [isBestSeller, setIsBestSeller] = useState(initialProduct?.isBestSeller ?? false);
  const [styleTags, setStyleTags] = useState<string[]>(initialProduct?.styleTags || []);
  const [estimatedStitchingDays, setEstimatedStitchingDays] = useState<number>(
    initialProduct?.estimatedStitchingDays ??
      (initialProduct?.productType === 'custom_stitching' ? 10 : 5)
  );
  const [advancePercentage, setAdvancePercentage] = useState(
    initialProduct?.advancePercentage || 30
  );

  // Garment Specs
  const [fabricName, setFabricName] = useState(initialProduct?.fabricName || '');
  const [fabricComposition, setFabricComposition] = useState(initialProduct?.fabricComposition || '');
  const [fabricQuality, setFabricQuality] = useState(initialProduct?.fabricQuality || '');
  const [dressMaterial, setDressMaterial] = useState(initialProduct?.dressMaterial || '');
  const [dressLength, setDressLength] = useState(initialProduct?.dressLength || '');
  const [neckDesign, setNeckDesign] = useState(initialProduct?.neckDesign || '');
  const [sleeveType, setSleeveType] = useState(initialProduct?.sleeveType || '');
  const [sleeveLength, setSleeveLength] = useState(initialProduct?.sleeveLength || '');
  const [fitType, setFitType] = useState(initialProduct?.fitType || '');
  const [pattern, setPattern] = useState(initialProduct?.pattern || '');
  const [shoulderDetails, setShoulderDetails] = useState(initialProduct?.shoulderDetails || '');
  const [waistDetails, setWaistDetails] = useState(initialProduct?.waistDetails || '');
  const [liningDetails, setLiningDetails] = useState(initialProduct?.liningDetails || '');
  const [embroideryDetails, setEmbroideryDetails] = useState(initialProduct?.embroideryDetails || '');
  const [customizationOptionsText, setCustomizationOptionsText] = useState(
    (initialProduct?.customizationOptions || []).join(', ')
  );
  const [washingInstructions, setWashingInstructions] = useState(
    initialProduct?.washingInstructions || 'Professional dry clean only'
  );
  const [countryOfOrigin, setCountryOfOrigin] = useState(initialProduct?.countryOfOrigin || 'India');
  const [preparationTime, setPreparationTime] = useState(
    initialProduct?.preparationOrStitchingTime || '3-5 business days'
  );
  const [returnPolicy, setReturnPolicy] = useState(
    initialProduct?.returnPolicy || '7-day exchange policy on unworn garments.'
  );

  // Pricing & Cost Control
  const ap = initialProduct?.adminPricing;
  const [dressCost, setDressCost] = useState(ap?.dressCost ?? 150);
  const [fabricCost, setFabricCost] = useState(ap?.fabricCost ?? 0);
  const [stitchingCost, setStitchingCost] = useState(ap?.stitchingCost ?? 0);
  const [designCost, setDesignCost] = useState(ap?.designCost ?? 0);
  const [embroideryCost, setEmbroideryCost] = useState(ap?.embroideryCost ?? 0);
  const [customizationCost, setCustomizationCost] = useState(ap?.customizationCost ?? 0);
  const [additionalMaterialCost, setAdditionalMaterialCost] = useState(ap?.additionalMaterialCost ?? 0);
  const [packagingExpense, setPackagingExpense] = useState(ap?.packagingExpense ?? 50);
  const [deliveryExpense, setDeliveryExpense] = useState(ap?.deliveryExpense ?? 50);
  const [otherExpenses, setOtherExpenses] = useState(ap?.otherExpenses ?? 0);
  const [companyCommission, setCompanyCommission] = useState(ap?.companyCommission ?? 50);
  const [gstRate, setGstRate] = useState(ap?.gstRate ?? 0);
  const [gstMode, setGstMode] = useState<'exclusive' | 'inclusive'>(ap?.gstMode ?? 'inclusive');
  const [sellingPrice, setSellingPrice] = useState(ap?.sellingPrice ?? 499);
  const [tasksEnabled, setTasksEnabled] = useState<boolean>(
    isEditing
      ? Boolean(initialProduct?.tasksEnabled ?? ap?.tasksEnabled ?? false)
      : false
  );
  const [taskCompletionPrice, setTaskCompletionPrice] = useState<number>(
    isEditing
      ? Number(initialProduct?.taskCompletionPrice ?? ap?.taskCompletionPrice ?? 350)
      : 350
  );
  const [discountType, setDiscountType] = useState<'none' | 'flat' | 'percent'>(ap?.discountType ?? 'none');
  const [discountValue, setDiscountValue] = useState(ap?.discountValue ?? 0);
  const [taxType, setTaxType] = useState<'global' | 'flat' | 'percent'>(ap?.taxType ?? 'global');
  const [taxValue, setTaxValue] = useState(ap?.taxValue ?? ap?.gstRate ?? 0);
  const [overridePackaging, setOverridePackaging] = useState<string>(
    ap?.overridePackagingCharge !== null && ap?.overridePackagingCharge !== undefined
      ? String(ap.overridePackagingCharge)
      : ''
  );
  const [overrideDelivery, setOverrideDelivery] = useState<string>(
    ap?.overrideDeliveryCharge !== null && ap?.overrideDeliveryCharge !== undefined
      ? String(ap.overrideDeliveryCharge)
      : ''
  );
  const [returnPickupCharge, setReturnPickupCharge] = useState<number>(ap?.returnPickupCharge ?? 0);
  const [refundAmountOverride, setRefundAmountOverride] = useState<string>(
    ap?.refundAmountOverride !== null && ap?.refundAmountOverride !== undefined
      ? String(ap.refundAmountOverride)
      : ''
  );
  const [returnDeductionDisclosed, setReturnDeductionDisclosed] = useState<boolean>(
    ap?.returnDeductionDisclosed ?? false
  );
  const [returnDeductionPolicy, setReturnDeductionPolicy] = useState<string>(
    ap?.returnDeductionPolicy || ''
  );

  const [customCharges, setCustomCharges] = useState<ProductCustomCharge[]>(
    initialProduct?.customCharges || []
  );

  const [primaryImages, setPrimaryImages] = useState<string[]>(
    initialProduct?.primaryImages || []
  );

  const [variants, setVariants] = useState<VariantDraft[]>(
    initialProduct?.variants?.map((v) => ({
      id: v.id,
      colorName: v.colorName,
      colorHex: v.colorHex,
      priceAdjustment: v.priceAdjustment,
      isEnabled: v.isEnabled,
      isOutOfStock: Boolean(v.isOutOfStock),
      images: v.images,
      inventory: v.inventory,
    })) || [
      {
        colorName: 'Crimson Red',
        colorHex: '#8C1D2F',
        priceAdjustment: 0,
        isEnabled: true,
        isOutOfStock: false,
        images: [],
        inventory: DEFAULT_SIZES.map((s) => ({ sizeCode: s, stockQty: 5, sku: '' })),
      },
    ]
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);
  const [newSizeInputs, setNewSizeInputs] = useState<Record<number, string>>({});

  const applySizePresetToAllVariants = (presetSizes: string[]) => {
    const finalSizes =
      productType === 'custom_stitching' && !presetSizes.includes('Custom')
        ? [...presetSizes, 'Custom']
        : presetSizes;
    setVariants((prev) =>
      prev.map((variant) => {
        const existingMap = new Map(variant.inventory.map((i) => [i.sizeCode.toUpperCase(), i]));
        return {
          ...variant,
          inventory: finalSizes.map((code) => {
            const match = existingMap.get(code.toUpperCase());
            return match
              ? { ...match, sizeCode: code }
              : { sizeCode: code, stockQty: productType === 'custom_stitching' ? 99 : 5, sku: '' };
          }),
        };
      })
    );
  };

  const handleAddSizeToVariant = (vIdx: number, rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;
    setVariants((prev) =>
      prev.map((item, i) => {
        if (i !== vIdx) return item;
        if (item.inventory.some((inv) => inv.sizeCode.toLowerCase() === code.toLowerCase())) {
          return item;
        }
        return {
          ...item,
          inventory: [
            ...item.inventory,
            { sizeCode: code, stockQty: productType === 'custom_stitching' ? 99 : 5, sku: '' },
          ],
        };
      })
    );
    setNewSizeInputs((prev) => ({ ...prev, [vIdx]: '' }));
  };

  const handleRemoveSizeFromVariant = (vIdx: number, sIdx: number) => {
    setVariants((prev) =>
      prev.map((item, i) => {
        if (i !== vIdx || item.inventory.length <= 1) return item;
        return {
          ...item,
          inventory: item.inventory.filter((_, j) => j !== sIdx),
        };
      })
    );
  };

  const totalProductCost = useMemo(
    () =>
      Number(dressCost) +
      Number(fabricCost) +
      Number(stitchingCost) +
      Number(designCost) +
      Number(embroideryCost) +
      Number(customizationCost),
    [dressCost, fabricCost, stitchingCost, designCost, embroideryCost, customizationCost]
  );

  const totalAdditionalExpenses = useMemo(() => {
    const internalExtras = customCharges
      .filter((c) => c.isEnabled && c.chargeScope === 'internal_cost')
      .reduce((s, c) => s + Number(c.amount || 0), 0);
    return (
      Number(packagingExpense) +
      Number(deliveryExpense) +
      Number(otherExpenses) +
      Number(additionalMaterialCost) +
      internalExtras
    );
  }, [packagingExpense, deliveryExpense, otherExpenses, additionalMaterialCost, customCharges]);

  const internalCostSum = totalProductCost + totalAdditionalExpenses;

  const netSellingPreview = useMemo(() => {
    const disc =
      discountType === 'flat'
        ? Number(discountValue)
        : discountType === 'percent'
          ? Math.round((Number(sellingPrice) * Number(discountValue)) / 100)
          : 0;
    const customerExtras = customCharges
      .filter((c) => c.isEnabled && c.chargeScope === 'customer_visible')
      .reduce((s, c) => s + Number(c.amount || 0), 0);
    return Math.max(0, Number(sellingPrice) - disc) + customerExtras;
  }, [sellingPrice, discountType, discountValue, customCharges]);

  const gstPreview = useMemo(() => {
    const rate = Math.max(0, Number(gstRate) || 0);
    const taskRaw = Math.max(0, Number(taskCompletionPrice) || 0);
    const alloc = Math.max(0, Number(companyCommission) || 0);
    const totalWithAllocation = Math.round((internalCostSum + alloc) * 100) / 100;
    if (gstMode === 'inclusive') {
      const finalPrice = netSellingPreview;
      const netExGst = rate > 0 ? Math.round((finalPrice / (1 + rate / 100)) * 100) / 100 : finalPrice;
      const gstAmount = Math.round((finalPrice - netExGst) * 100) / 100;
      const taskNetExGst = rate > 0 ? Math.round((taskRaw / (1 + rate / 100)) * 100) / 100 : taskRaw;
      return {
        netExGst,
        gstAmount,
        finalCustomerPrice: finalPrice,
        companyProfit: Math.round((netExGst - internalCostSum) * 100) / 100,
        taskEstimatedBalance: Math.round((taskNetExGst - internalCostSum) * 100) / 100,
        companyAllocation: alloc,
        totalWithAllocation,
      };
    }
    const netExGst = netSellingPreview;
    const gstAmount = Math.round(((netExGst * rate) / 100) * 100) / 100;
    return {
      netExGst,
      gstAmount,
      finalCustomerPrice: Math.round((netExGst + gstAmount) * 100) / 100,
      companyProfit: Math.round((netExGst - internalCostSum) * 100) / 100,
      taskEstimatedBalance: Math.round((taskRaw - internalCostSum) * 100) / 100,
      companyAllocation: alloc,
      totalWithAllocation,
    };
  }, [netSellingPreview, taskCompletionPrice, companyCommission, gstRate, gstMode, internalCostSum]);

  const refundPricingPreview = useMemo(() => {
    const customerPaidAmount = gstPreview.finalCustomerPrice;
    const pickupCharge = Math.max(0, Number(returnPickupCharge) || 0);
    const applicableDisclosedDeductions = returnDeductionDisclosed
      ? Math.min(customerPaidAmount, pickupCharge)
      : 0;
    const computedRefund = Math.max(
      0,
      Math.round((customerPaidAmount - applicableDisclosedDeductions) * 100) / 100
    );
    const parsedOverride =
      refundAmountOverride.trim() !== '' ? Number(refundAmountOverride) : null;
    const finalRefundAmount =
      parsedOverride !== null && Number.isFinite(parsedOverride)
        ? Math.min(customerPaidAmount, Math.max(0, Math.round(parsedOverride * 100) / 100))
        : computedRefund;
    return {
      customerPaidAmount,
      pickupCharge,
      applicableDisclosedDeductions,
      finalRefundAmount,
    };
  }, [
    gstPreview.finalCustomerPrice,
    returnPickupCharge,
    returnDeductionDisclosed,
    refundAmountOverride,
  ]);

  const totalStockPreview = useMemo(
    () =>
      variants.reduce(
        (sum, v) => sum + v.inventory.reduce((s, inv) => s + Math.max(0, Number(inv.stockQty) || 0), 0),
        0
      ),
    [variants]
  );

  const applyCommissionToSellingPrice = () => {
    const targetNet = internalCostSum + Math.max(0, Number(companyCommission) || 0);
    const rate = Math.max(0, Number(gstRate) || 0);
    const computedSelling =
      gstMode === 'inclusive' ? Math.round(targetNet * (1 + rate / 100)) : Math.round(targetNet);
    setSellingPrice(computedSelling);
    setTaxType('percent');
    setTaxValue(rate);
  };

  const handleFileUpload = async (
    file: File,
    onUrl: (url: string) => void,
    targetKey: string
  ) => {
    setUploadingTarget(targetKey);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest<{ url: string }>('/api/admin/upload-image', {
        method: 'POST',
        token: adminToken,
        body: { dataUrl, fileName: file.name },
      });
      onUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const effectiveTasksEnabled = canPublishDirect ? tasksEnabled : false;
      const numericTaskPrice = Math.max(0, Number(taskCompletionPrice) || 0);
      if (effectiveTasksEnabled) {
        if (!Number.isFinite(numericTaskPrice) || numericTaskPrice <= 0) {
          setError('Enter a valid Special Price greater than ₹0 when ZENZE Unlock is enabled.');
          setSaving(false);
          return;
        }
        if (numericTaskPrice >= netSellingPreview) {
          setError('Special Price must be lower than the Normal Price.');
          setSaving(false);
          return;
        }
      }

      const payload = {
        name,
        productType,
        categoryId,
        collectionName,
        supplierName,
        supplierContact,
        description,
        isPublished,
        isTrending,
        isNewArrival,
        isBestSeller,
        styleTags,
        estimatedStitchingDays: Math.max(1, Math.min(60, Math.round(Number(estimatedStitchingDays) || 5))),
        advancePercentage: Math.min(40, Math.max(20, Number(advancePercentage) || 30)),
        fabricName,
        fabricComposition,
        fabricQuality,
        dressMaterial,
        dressLength,
        neckDesign,
        sleeveType,
        sleeveLength,
        fitType,
        pattern,
        shoulderDetails,
        waistDetails,
        liningDetails,
        embroideryDetails,
        customizationOptions: customizationOptionsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        washingInstructions,
        countryOfOrigin,
        preparationOrStitchingTime: preparationTime,
        returnPolicy,
        primaryImages: (() => {
          const defaultVarImg =
            variants.find((v) => v.isEnabled && !v.isOutOfStock && v.images.length > 0)?.images[0] ||
            variants.find((v) => v.isEnabled && v.images.length > 0)?.images[0] ||
            variants.find((v) => v.images.length > 0)?.images[0] ||
            '';
          if (!defaultVarImg) return primaryImages;
          const rest = primaryImages.filter((u) => u && u !== defaultVarImg);
          return [defaultVarImg, ...rest];
        })(),
        customCharges,
        tasksEnabled: effectiveTasksEnabled,
        taskCompletionPrice: effectiveTasksEnabled ? numericTaskPrice : null,
        pricing: {
          dressCost,
          fabricCost,
          stitchingCost,
          designCost,
          embroideryCost,
          customizationCost,
          additionalMaterialCost,
          packagingExpense,
          deliveryExpense,
          otherExpenses,
          companyCommission,
          gstRate,
          gstMode,
          sellingPrice,
          tasksEnabled: effectiveTasksEnabled,
          taskCompletionPrice: effectiveTasksEnabled ? numericTaskPrice : null,
          discountType,
          discountValue,
          taxType,
          taxValue: taxType === 'percent' ? gstRate : taxValue,
          overridePackagingCharge: overridePackaging === '' ? null : Number(overridePackaging),
          overrideDeliveryCharge: overrideDelivery === '' ? null : Number(overrideDelivery),
          returnPickupCharge: Math.max(0, Number(returnPickupCharge) || 0),
          refundAmountOverride:
            refundAmountOverride.trim() === '' ? null : Math.max(0, Number(refundAmountOverride) || 0),
          returnDeductionDisclosed,
          returnDeductionPolicy: returnDeductionPolicy.trim(),
        },
        variants,
      };

      if (variants.length === 0) {
        setError('Please add at least one product colour.');
        setSaving(false);
        return;
      }
      for (const v of variants) {
        if (!v.colorName.trim()) {
          setError('Every product colour must have a Colour Name.');
          setSaving(false);
          return;
        }
        if (!/^#[0-9A-Fa-f]{6}$/.test(v.colorHex.trim())) {
          setError(`Please select a valid colour code for ${v.colorName}.`);
          setSaving(false);
          return;
        }
        if (v.isEnabled && v.images.length === 0) {
          setError(`Please upload a separate product photo for colour: ${v.colorName}.`);
          setSaving(false);
          return;
        }
      }

      if (isEditing && initialProduct) {
        await apiRequest(`/api/admin/products/${initialProduct.id}`, {
          method: 'PUT',
          token: adminToken,
          body: payload,
        });
        const currentVariantIds = new Set(
          variants.map((v) => v.id).filter((id): id is number => typeof id === 'number' && id > 0)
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
        for (let idx = 0; idx < variants.length; idx++) {
          const v = variants[idx];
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
    <form onSubmit={handleSubmit} className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            {isEditing ? `Edit Dress: ${initialProduct?.name}` : 'Upload New Dress or Bespoke Design'}
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Configure garment specifications, procurement costs, selling price, charges, and real colour-variant photography.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md cursor-pointer"
          >
            Cancel
          </button>
        )}
      </div>

      {initialProduct?.isDemo && (
        <div className="p-3.5 rounded-lg bg-[#FEF3C7] dark:bg-[#422006]/60 border border-[#F59E0B]/40 text-[#92400E] dark:text-[#FCD34D] text-xs flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>DEMO / TEST PRODUCT:</strong> This item is part of the 100-item catalog test dataset. Any edits to price, stock, images, or status will persist cleanly in the database.
          </span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
          {error}
        </div>
      )}

      {/* Section A: Listing Type & Core Info */}
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">1. Listing Type, Supplier & Core Information</h3>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs font-mono-tabular">
            <span className="px-2.5 py-1 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]">
              Product ID: <strong>{initialProduct?.productCode || 'Auto-generated (ZKP-YYYY-XXXX)'}</strong>
            </span>
            <span className="px-2.5 py-1 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]">
              Total Stock: <strong>{totalStockPreview} units</strong>
            </span>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Dress / Design Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Banarasi Tissue Silk Anarkali"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Product Listing Type
            </label>
            <select
              value={productType}
              onChange={(e) => setProductType(e.target.value as ProductType)}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              <option value="ready_to_ship">Type 1 — Ready-to-Ship Dress</option>
              <option value="custom_stitching">Type 2 — Custom-Stitching Design</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Category (Men / Women / Kids / Traditional)
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(Number(e.target.value))}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.parentSection})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Brand / Collection Name
            </label>
            <input
              type="text"
              value={collectionName}
              onChange={(e) => setCollectionName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Supplier / Shop Name (Internal Only)
            </label>
            <input
              type="text"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="e.g. Banaras Weaves & Boutique"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Supplier Contact Details (Internal Only)
            </label>
            <input
              type="text"
              value={supplierContact}
              onChange={(e) => setSupplierContact(e.target.value)}
              placeholder="Phone / contact person / city"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          {productType === 'custom_stitching' && (
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Advance Percentage (20%–40%)
              </label>
              <input
                type="number"
                min={20}
                max={40}
                value={advancePercentage}
                onChange={(e) => setAdvancePercentage(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          )}

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Design Description & Stitching Overview
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs">
          {canPublishDirect ? (
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} className="accent-[#8C1D2F]" />
              <span>Published on Storefront</span>
            </label>
          ) : (
            <span className="px-2.5 py-1 rounded bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03] dark:text-[#FCD34D] text-[11px] font-medium">
              Requires Main Admin Approval Before Going Live
            </span>
          )}
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isTrending} onChange={(e) => setIsTrending(e.target.checked)} className="accent-[#8C1D2F]" />
            <span>Mark as Trending</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isNewArrival} onChange={(e) => setIsNewArrival(e.target.checked)} className="accent-[#8C1D2F]" />
            <span>Mark as New Arrival</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isBestSeller} onChange={(e) => setIsBestSeller(e.target.checked)} className="accent-[#8C1D2F]" />
            <span>Mark as Best Seller</span>
          </label>
          <label className="inline-flex items-center gap-2">
            <span className="text-[#57544F] dark:text-[#B5B0A8]">Est. Prep / Stitching Days:</span>
            <input
              type="number"
              min={1}
              max={60}
              value={estimatedStitchingDays}
              onChange={(e) => setEstimatedStitchingDays(Math.max(1, Number(e.target.value) || 5))}
              className="w-16 px-2 py-1 text-xs font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </label>
        </div>

        <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-2">
          <p className="text-xs font-medium text-[#57544F] dark:text-[#B5B0A8]">
            Fashion Section Tags (Places product into /mens & /womens/instant curated sections)
          </p>
          <div className="flex flex-wrap gap-2">
            {FASHION_STYLE_TAG_OPTIONS.map((tag) => {
              const selected = styleTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    setStyleTags((prev) =>
                      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                    )
                  }
                  className={`px-3 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#8C1D2F] text-white border-[#8C1D2F]'
                      : 'bg-[#FAF9F7] dark:bg-[#0E0E10] border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Section B: Garment Specifications */}
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
        <h3 className="text-sm font-semibold">2. Fabric, Tailoring & Care Specifications</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            ['Fabric Name', fabricName, setFabricName],
            ['Fabric Composition', fabricComposition, setFabricComposition],
            ['Fabric Quality', fabricQuality, setFabricQuality],
            ['Dress Material', dressMaterial, setDressMaterial],
            ['Dress Length', dressLength, setDressLength],
            ['Neck Design', neckDesign, setNeckDesign],
            ['Sleeve Type', sleeveType, setSleeveType],
            ['Sleeve Length', sleeveLength, setSleeveLength],
            ['Fit Type', fitType, setFitType],
            ['Pattern', pattern, setPattern],
            ['Shoulder Details', shoulderDetails, setShoulderDetails],
            ['Waist Details', waistDetails, setWaistDetails],
            ['Lining Details', liningDetails, setLiningDetails],
            ['Embroidery / Work Details', embroideryDetails, setEmbroideryDetails],
            ['Washing Instructions', washingInstructions, setWashingInstructions],
            ['Country of Origin', countryOfOrigin, setCountryOfOrigin],
            [
              productType === 'custom_stitching' ? 'Estimated Stitching Time' : 'Delivery Prep Time',
              preparationTime,
              setPreparationTime,
            ],
            ['Return & Cancellation Policy', returnPolicy, setReturnPolicy],
          ].map(([label, val, setter]) => (
            <div key={String(label)}>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                {String(label)}
              </label>
              <input
                type="text"
                value={String(val)}
                onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          ))}
          {productType === 'custom_stitching' && (
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Available Customization Options (comma separated)
              </label>
              <input
                type="text"
                value={customizationOptionsText}
                onChange={(e) => setCustomizationOptionsText(e.target.value)}
                placeholder="Neckline depth, Sleeve length, Dress length, Lining preference"
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Section C: Complete Cost, Selling Price, GST & Profit Control */}
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold">3. Complete Product Cost Breakdown & Profit Engine</h3>
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              GST is tracked separately and never counted as company profit. Customers only see final selling pricing.
            </p>
          </div>
          <button
            type="button"
            onClick={applyCommissionToSellingPrice}
            className="px-3.5 py-1.5 text-xs font-medium border border-[#8C1D2F] text-[#8C1D2F] dark:text-[#E06D7E] rounded-md cursor-pointer"
          >
            Auto-Calculate Price from Cost + Commission + GST
          </button>
        </div>

        {/* Live Costing Summary Cards */}
        <div className="p-4 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-2.5">
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono-tabular">
            <div>
              <span className="block text-[10px] text-[#6B6862]">Direct Internal Cost</span>
              <strong className="text-sm">{formatINR(internalCostSum)}</strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862]">Company Allocation (Separate)</span>
              <strong className="text-sm">{formatINR(gstPreview.companyAllocation)}</strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862]">Total Cost + Allocation</span>
              <strong className="text-sm">{formatINR(gstPreview.totalWithAllocation)}</strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862]">Normal Balance (Est.)</span>
              <strong className={`text-sm ${gstPreview.companyProfit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                {formatINR(gstPreview.companyProfit)}
              </strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862]">Task Balance (Est.)</span>
              {canPublishDirect && tasksEnabled ? (
                <strong className={`text-sm ${gstPreview.taskEstimatedBalance >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                  {formatINR(gstPreview.taskEstimatedBalance)}
                </strong>
              ) : (
                <strong className="text-sm text-[#6B6862]">Disabled</strong>
              )}
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862]">Customer Prices</span>
              <strong className="text-sm text-[#8C1D2F] dark:text-[#E06D7E]">
                {formatINR(gstPreview.finalCustomerPrice)}
                {canPublishDirect && tasksEnabled && ` / ${formatINR(Number(taskCompletionPrice) || 0)}`}
              </strong>
            </div>
          </div>
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            Estimated balances before other applicable expenses and taxes (not guaranteed net profit).
          </p>
        </div>

        {/* Apply ZENZE Unlock Setting */}
        <div className="p-4 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Apply ZENZE Unlock?
              </span>
              <span className="block text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Controls whether customers can unlock the Special Price by completing 6 verified challenges for this product.
              </span>
            </div>
            {canPublishDirect && (
              <span className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                tasksEnabled
                  ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                  : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]'
              }`}>
                {tasksEnabled ? 'YES – ZENZE Unlock Enabled' : 'NO – ZENZE Unlock Disabled'}
              </span>
            )}
          </div>

          {!canPublishDirect ? (
            <p className="text-xs text-[#92400E] dark:text-[#FCD34D]">
              ZENZE Unlock eligibility and Special Price are controlled exclusively by Main Admin during product approval.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTasksEnabled(false)}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  !tasksEnabled
                    ? 'border-[#141413] bg-white dark:border-[#F5F3EE] dark:bg-[#16161A]'
                    : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75 hover:opacity-100'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <input type="radio" readOnly checked={!tasksEnabled} className="accent-[#141413]" />
                  <span>NO – Disable ZENZE Unlock</span>
                </div>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1 pl-5">
                  Show only Normal Price. Customers order directly without any challenge UI.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setTasksEnabled(true)}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  tasksEnabled
                    ? 'border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518]'
                    : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75 hover:opacity-100'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                  <input type="radio" readOnly checked={tasksEnabled} className="accent-[#8C1D2F]" />
                  <span>YES – Enable ZENZE Unlock</span>
                </div>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1 pl-5">
                  Customers unlock the configured Special Price after backend verification of 6 challenges.
                </p>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            ['1. Wholesale / Dress Cost (₹)', dressCost, setDressCost],
            ['Fabric Cost (₹)', fabricCost, setFabricCost],
            ['Tailor / Stitching Charges (₹)', stitchingCost, setStitchingCost],
            ['Design / Pattern Cost (₹)', designCost, setDesignCost],
            ['Embroidery Cost (₹)', embroideryCost, setEmbroideryCost],
            ['Customization Cost (₹)', customizationCost, setCustomizationCost],
            ['2. Packaging Cost (₹)', packagingExpense, setPackagingExpense],
            ['3. Delivery Cost (₹)', deliveryExpense, setDeliveryExpense],
            ['Other Expenses (₹)', otherExpenses, setOtherExpenses],
            ['Additional Material Cost (₹)', additionalMaterialCost, setAdditionalMaterialCost],
            ['4. Company Allocation (₹)', companyCommission, setCompanyCommission],
            ['5. Normal Price (₹)', sellingPrice, setSellingPrice],
          ].map(([label, val, setter]) => (
            <div key={String(label)}>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                {String(label)}
              </label>
              <input
                type="number"
                min={0}
                value={Number(val)}
                onChange={(e) => (setter as (v: number) => void)(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          ))}

          {canPublishDirect && tasksEnabled && (
            <div>
              <label className="block text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] mb-1">
                6. Special Price (₹) *
              </label>
              <input
                type="number"
                min={1}
                required
                value={Number(taskCompletionPrice)}
                onChange={(e) => setTaskCompletionPrice(Number(e.target.value))}
                placeholder="e.g. 350"
                className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518]"
              />
            </div>
          )}

          <div className="sm:col-span-2 lg:col-span-3 p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <span className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Optional Tax / GST Configuration (For GST-registered businesses only)
              </span>
              <span className="block text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Defaults to 0% / disabled for ZENZE. Storewide GST calculation must also be enabled in Tax Settings before customer tax lines appear.
              </span>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Product GST Rate (%)
              </label>
              <input
                type="number"
                min={0}
                max={40}
                step="0.5"
                value={gstRate}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setGstRate(v);
                  setTaxType('percent');
                  setTaxValue(v);
                }}
                className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                GST Calculation Method
              </label>
              <select
                value={gstMode}
                onChange={(e) => setGstMode(e.target.value as 'exclusive' | 'inclusive')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              >
                <option value="inclusive">Inclusive (GST included in price)</option>
                <option value="exclusive">Exclusive (GST added on price)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">Discount Type</label>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as 'none' | 'flat' | 'percent')}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              <option value="none">No Discount</option>
              <option value="flat">Flat ₹ Off</option>
              <option value="percent">% Off</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">Discount Value</label>
            <input
              type="number"
              min={0}
              value={discountValue}
              onChange={(e) => setDiscountValue(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Override Customer Packaging Fee (₹)
            </label>
            <input
              type="number"
              value={overridePackaging}
              onChange={(e) => setOverridePackaging(e.target.value)}
              placeholder="Global default"
              className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Override Customer Delivery Fee (₹)
            </label>
            <input
              type="number"
              value={overrideDelivery}
              onChange={(e) => setOverrideDelivery(e.target.value)}
              placeholder="Global default"
              className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
        </div>

        {/* Custom Product-Specific Charges */}
        <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold">Custom Product Charges</span>
            <button
              type="button"
              onClick={() =>
                setCustomCharges((prev) => [
                  ...prev,
                  { chargeName: '', amount: 0, isEnabled: true, chargeScope: 'customer_visible' },
                ])
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Custom Charge</span>
            </button>
          </div>
          {customCharges.map((cc, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <input
                type="text"
                placeholder="Charge name (e.g. Zari Tassel Finishing)"
                value={cc.chargeName}
                onChange={(e) =>
                  setCustomCharges((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, chargeName: e.target.value } : item))
                  )
                }
                className="sm:col-span-5 px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
              <input
                type="number"
                placeholder="₹ Amount"
                value={cc.amount}
                onChange={(e) =>
                  setCustomCharges((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, amount: Number(e.target.value) } : item))
                  )
                }
                className="sm:col-span-3 px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
              <select
                value={cc.chargeScope}
                onChange={(e) =>
                  setCustomCharges((prev) =>
                    prev.map((item, i) =>
                      i === idx
                        ? { ...item, chargeScope: e.target.value as 'customer_visible' | 'internal_cost' }
                        : item
                    )
                  )
                }
                className="sm:col-span-3 px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="customer_visible">Customer Visible Charge</option>
                <option value="internal_cost">Internal Procurement Cost</option>
              </select>
              <button
                type="button"
                onClick={() => setCustomCharges((prev) => prev.filter((_, i) => i !== idx))}
                className="sm:col-span-1 p-2 text-[#DC2626] cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Return & Refund Pricing Subsection */}
        <div className="pt-4 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Return &amp; Refund Pricing
            </h4>
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Configure transparent customer refund terms. Company commission and GST are never silently deducted; any return pickup fee applies only when explicitly disclosed and never on damaged, wrong, or defective items.
            </p>
          </div>

          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] text-[11px] font-mono-tabular">
            <div>
              <span className="block text-[10px] text-[#6B6862]">Original Dress Purchase</span>
              <strong>{formatINR(Number(dressCost) || 0)}</strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862]">Tailor / Stitching</span>
              <strong>{formatINR(Number(stitchingCost) || 0)}</strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862]">Delivery Expense</span>
              <strong>{formatINR(Number(deliveryExpense) || 0)}</strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862]">Company Commission</span>
              <strong>{formatINR(Number(companyCommission) || 0)}</strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862]">GST ({gstRate}%)</span>
              <strong>{formatINR(gstPreview.gstAmount)}</strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862]">Customer Selling Price</span>
              <strong>{formatINR(gstPreview.finalCustomerPrice)}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Return Pickup Charge (₹, if applicable)
              </label>
              <input
                type="number"
                min={0}
                value={returnPickupCharge}
                onChange={(e) => setReturnPickupCharge(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Custom Refund Amount (₹, optional override)
              </label>
              <input
                type="number"
                min={0}
                max={refundPricingPreview.customerPaidAmount}
                value={refundAmountOverride}
                onChange={(e) => setRefundAmountOverride(e.target.value)}
                placeholder={`Auto (${refundPricingPreview.customerPaidAmount - refundPricingPreview.applicableDisclosedDeductions})`}
                className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Disclosed Return Deduction Policy Text
              </label>
              <input
                type="text"
                value={returnDeductionPolicy}
                onChange={(e) => setReturnDeductionPolicy(e.target.value)}
                placeholder="e.g. Reverse pickup charge deducted only on change-of-mind returns"
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={returnDeductionDisclosed}
              onChange={(e) => setReturnDeductionDisclosed(e.target.checked)}
              className="accent-[#8C1D2F]"
            />
            <span>
              Disclose return pickup deduction before checkout &amp; return submission (applies only to non-defect voluntary returns)
            </span>
          </label>

          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-lg bg-[#8C1D2F]/6 dark:bg-[#8C1D2F]/15 border border-[#8C1D2F]/25 text-xs font-mono-tabular">
            <div>
              <span className="block text-[10px] text-[#6B6862] dark:text-[#A39F97]">Customer Paid Amount</span>
              <strong className="text-sm">{formatINR(refundPricingPreview.customerPaidAmount)}</strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862] dark:text-[#A39F97]">Return Pickup Charge</span>
              <strong className="text-sm">{formatINR(refundPricingPreview.pickupCharge)}</strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862] dark:text-[#A39F97]">Applicable Disclosed Deductions</span>
              <strong className="text-sm text-[#D97706]">
                -{formatINR(refundPricingPreview.applicableDisclosedDeductions)}
              </strong>
            </div>
            <div>
              <span className="block text-[10px] text-[#6B6862] dark:text-[#A39F97]">Final Customer Refund Amount</span>
              <strong className="text-sm text-[#16A34A]">
                {formatINR(refundPricingPreview.finalRefundAmount)}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Section D: Product Colours, Colour Images, Availability & Per-Colour Stock */}
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">4. Product Colours</h3>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              Add multiple colours to this product. Upload a dedicated product image for each colour, set independent availability, mark individual colours Out of Stock, and manage sizes &amp; stock per colour.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setVariants((prev) => {
                const templateSizes =
                  prev[0]?.inventory.map((i) => i.sizeCode) ||
                  (productType === 'custom_stitching' ? [...DEFAULT_SIZES, 'Custom'] : DEFAULT_SIZES);
                return [
                  ...prev,
                  {
                    colorName: '',
                    colorHex: '#1E3A8A',
                    priceAdjustment: 0,
                    isEnabled: true,
                    isOutOfStock: false,
                    images: [],
                    inventory: templateSizes.map((s) => ({
                      sizeCode: s,
                      stockQty: productType === 'custom_stitching' ? 99 : 5,
                      sku: '',
                    })),
                  },
                ];
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Colour</span>
          </button>
        </div>

        {/* Category Size Presets (Men Shirts / Men Pants / Girls Standard / Girls Numeric) */}
        <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Available Sizes Preset (Applies to All Product Colours)
              </h4>
              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Choose a size set for Men&apos;s Shirts, Men&apos;s Pants/Jeans, or Girlswear — or customize individual sizes &amp; stock per colour below. Set stock to 0 to mark a size unavailable.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {SIZE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applySizePresetToAllVariants(preset.sizes)}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#8C1D2F] hover:text-[#8C1D2F] dark:hover:text-[#E06D7E] transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          {variants.map((variant, vIdx) => {
            const colorTotalStock = variant.inventory.reduce((s, inv) => s + Math.max(0, Number(inv.stockQty) || 0), 0);
            const effectiveOutOfStock =
              variant.isOutOfStock || (productType === 'ready_to_ship' && colorTotalStock <= 0);
            return (
            <div
              key={variant.id ?? `draft-${vIdx}`}
              className={`p-4 rounded-lg border space-y-4 ${
                !variant.isEnabled
                  ? 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7]/60 dark:bg-[#0E0E10]/60 opacity-85'
                  : effectiveOutOfStock
                    ? 'border-[#DC2626]/40 bg-[#FEF2F2]/30 dark:bg-[#2A1518]/30'
                    : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E8E4DC]/80 dark:border-[#27272C]/80">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className="w-4 h-4 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                    style={{ backgroundColor: variant.colorHex }}
                  />
                  <strong className="text-[#141413] dark:text-[#F5F3EE]">
                    {variant.colorName.trim() || `Colour #${vIdx + 1}`}
                  </strong>
                  <span className="font-mono-tabular text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                    {variant.colorHex.toUpperCase()}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      !variant.isEnabled
                        ? 'bg-[#E5E7EB] text-[#374151] dark:bg-[#27272C] dark:text-[#9CA3AF]'
                        : effectiveOutOfStock
                          ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                          : 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                    }`}
                  >
                    {!variant.isEnabled
                      ? 'Disabled / Hidden'
                      : effectiveOutOfStock
                        ? 'Out of Stock'
                        : `Available (${productType === 'custom_stitching' ? 'Made to Order' : `${colorTotalStock} units`})`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {variants.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setVariants((prev) => prev.filter((_, i) => i !== vIdx))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#DC2626] hover:bg-[#FEE2E2]/60 dark:hover:bg-[#451A1A]/60 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove Colour</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium mb-1">Colour Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Black, White, Olive Green, Beige"
                    value={variant.colorName}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((item, i) => (i === vIdx ? { ...item, colorName: e.target.value } : item))
                      )
                    }
                    className="w-full px-3 py-2 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium mb-1">Colour Picker &amp; Hex</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={`Pick colour for ${variant.colorName || `colour ${vIdx + 1}`}`}
                      value={/^#[0-9A-Fa-f]{6}$/.test(variant.colorHex) ? variant.colorHex : '#141413'}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((item, i) =>
                            i === vIdx ? { ...item, colorHex: e.target.value.toUpperCase() } : item
                          )
                        )
                      }
                      className="w-11 h-9 rounded-md border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={variant.colorHex}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((item, i) => (i === vIdx ? { ...item, colorHex: e.target.value } : item))
                        )
                      }
                      placeholder="#141413"
                      className="w-full px-2.5 py-2 text-xs font-mono-tabular uppercase rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Price Adj. (₹)</label>
                  <input
                    type="number"
                    value={variant.priceAdjustment}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((item, i) =>
                          i === vIdx ? { ...item, priceAdjustment: Number(e.target.value) } : item
                        )
                      )
                    }
                    className="w-full px-3 py-2 text-xs font-mono-tabular rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                  />
                </div>
                <div className="sm:col-span-3 flex flex-col gap-1.5 pb-0.5">
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={variant.isEnabled}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((item, i) => (i === vIdx ? { ...item, isEnabled: e.target.checked } : item))
                        )
                      }
                    />
                    <span>Show Colour on Storefront</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs cursor-pointer text-[#991B1B] dark:text-[#FCA5A5] font-medium">
                    <input
                      type="checkbox"
                      checked={variant.isOutOfStock}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((item, i) => (i === vIdx ? { ...item, isOutOfStock: e.target.checked } : item))
                        )
                      }
                    />
                    <span>Mark Out of Stock</span>
                  </label>
                </div>
              </div>

              {/* Variant Image Gallery Upload */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#141413] dark:text-[#F5F3EE]">
                    Colour Product Image{variant.images.length > 1 ? 's' : ''} ({variant.images.length})
                  </span>
                  {variant.images.length === 0 && (
                    <span className="text-[11px] text-[#B45309] dark:text-[#FCD34D]">
                      Upload a separate image for {variant.colorName.trim() || 'this colour'} so customers see it immediately on click
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {variant.images.map((imgUrl, imgIdx) => (
                    <div key={`${imgUrl}-${imgIdx}`} className="relative w-16 h-20 rounded-md overflow-hidden border border-[#E8E4DC] dark:border-[#27272C]">
                      <SmartImage src={imgUrl} alt={variant.colorName} className="w-full h-full object-cover" />
                      {imgIdx === 0 ? (
                        <span className="absolute bottom-0 inset-x-0 bg-black/70 text-white text-[9px] text-center py-0.5">
                          Primary
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setVariants((prev) =>
                              prev.map((item, i) =>
                                i === vIdx
                                  ? {
                                      ...item,
                                      images: [
                                        imgUrl,
                                        ...item.images.filter((_, j) => j !== imgIdx),
                                      ],
                                    }
                                  : item
                              )
                            )
                          }
                          className="absolute bottom-0 inset-x-0 bg-black/55 hover:bg-black/80 text-white text-[9px] text-center py-0.5 cursor-pointer"
                        >
                          Set Primary
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setVariants((prev) =>
                            prev.map((item, i) =>
                              i === vIdx
                                ? { ...item, images: item.images.filter((_, j) => j !== imgIdx) }
                                : item
                            )
                          )
                        }
                        className="absolute top-0.5 right-0.5 bg-black/70 text-white rounded-full p-0.5 text-[10px] cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-dashed border-[#8C1D2F] text-[#8C1D2F] dark:text-[#E06D7E] rounded-md cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingTarget === `v-${vIdx}` ? 'Uploading...' : 'Upload Colour Photo'}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const files = Array.from(e.target.files || []);
                        e.target.value = '';
                        for (const file of files) {
                          await handleFileUpload(
                            file,
                            (url) => {
                              setVariants((prev) =>
                                prev.map((item, i) =>
                                  i === vIdx ? { ...item, images: [...item.images, url] } : item
                                )
                              );
                              if (primaryImages.length === 0) setPrimaryImages([url]);
                            },
                            `v-${vIdx}`
                          );
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Available Sizes & Stock per Size */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#141413] dark:text-[#F5F3EE]">
                    Available Sizes &amp; Stock ({variant.inventory.length} sizes)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value=""
                      aria-label="Quick add size"
                      onChange={(e) => {
                        if (e.target.value) handleAddSizeToVariant(vIdx, e.target.value);
                      }}
                      className="px-2 py-1 text-xs rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                    >
                      <option value="">+ Quick Size</option>
                      {QUICK_SIZE_SUGGESTIONS.filter(
                        (code) => !variant.inventory.some((inv) => inv.sizeCode === code)
                      ).map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={newSizeInputs[vIdx] || ''}
                      onChange={(e) =>
                        setNewSizeInputs((prev) => ({ ...prev, [vIdx]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddSizeToVariant(vIdx, newSizeInputs[vIdx] || '');
                        }
                      }}
                      placeholder="Custom e.g. 42"
                      className="w-24 px-2 py-1 text-xs rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddSizeToVariant(vIdx, newSizeInputs[vIdx] || '')}
                      className="px-2.5 py-1 text-xs font-medium rounded bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 min-[380px]:grid-cols-3 sm:grid-cols-6 gap-2">
                  {variant.inventory.map((inv, sIdx) => {
                    const isZero = (Number(inv.stockQty) || 0) <= 0;
                    return (
                      <div
                        key={inv.sizeCode}
                        className={`p-2 rounded border ${
                          isZero
                            ? 'border-[#DC2626]/40 bg-[#FEF2F2]/60 dark:bg-[#2A1518]/50'
                            : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                            {inv.sizeCode}
                          </label>
                          {variant.inventory.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSizeFromVariant(vIdx, sIdx)}
                              title={`Remove size ${inv.sizeCode}`}
                              aria-label={`Remove size ${inv.sizeCode}`}
                              className="text-[11px] px-1 text-[#8E8980] hover:text-[#DC2626] cursor-pointer"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          min={0}
                          value={inv.stockQty}
                          onChange={(e) =>
                            setVariants((prev) =>
                              prev.map((item, i) =>
                                i === vIdx
                                  ? {
                                      ...item,
                                      inventory: item.inventory.map((sItem, j) =>
                                        j === sIdx ? { ...sItem, stockQty: Math.max(0, Number(e.target.value) || 0) } : sItem
                                      ),
                                    }
                                  : item
                              )
                            )
                          }
                          className="w-full px-2 py-1 text-xs font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                        <span
                          className={`block text-[10px] mt-1 ${
                            isZero ? 'text-[#DC2626]' : 'text-[#6B6862] dark:text-[#A39F97]'
                          }`}
                        >
                          {isZero ? 'Out of stock' : 'Available'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-3 text-sm font-medium bg-[#8C1D2F] text-white hover:bg-[#701625] rounded-lg cursor-pointer disabled:opacity-50"
        >
          {saving
            ? 'Saving Dress...'
            : !canPublishDirect
              ? isEditing
                ? 'Save & Submit for Admin Approval'
                : 'Submit Dress for Admin Approval'
              : isEditing
                ? 'Save Dress Changes'
                : 'Publish Dress to ZENZE'}
        </button>
      </div>
    </form>
  );
}
