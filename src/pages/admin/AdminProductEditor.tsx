import React, { useMemo, useState } from 'react';
import { ChevronDown, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import { isGirlsParentSection, isMensParentSection, resolveDepartmentGender } from '../../shared/gender';
import type { Category, Product, ProductType } from '../../shared/types';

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

const DEFAULT_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const INITIAL_SECTION_PRESETS: Array<{ placeholderColor: string; defaultHex: string }> = [
  { placeholderColor: 'White', defaultHex: '#FFFFFF' },
  { placeholderColor: 'Black', defaultHex: '#141413' },
  { placeholderColor: 'Blue', defaultHex: '#1E3A8A' },
  { placeholderColor: 'Green', defaultHex: '#166534' },
  { placeholderColor: 'Beige', defaultHex: '#D6C7B2' },
];

const SIZE_PRESETS: Array<{ id: string; label: string; sizes: string[] }> = [
  { id: 'mens_shirts', label: "Men's Shirts (S–XXL)", sizes: ['S', 'M', 'L', 'XL', 'XXL'] },
  { id: 'mens_pants', label: "Men's Pants / Jeans (28–38)", sizes: ['28', '30', '32', '34', '36', '38'] },
  { id: 'girls_standard', label: 'Girls Standard (XS–XXL)', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { id: 'girls_numeric', label: 'Girls Numeric / Jeans (26–36)', sizes: ['26', '28', '30', '32', '34', '36'] },
];

const QUICK_SIZE_SUGGESTIONS = [
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  '26',
  '28',
  '30',
  '32',
  '34',
  '36',
  '38',
  '40',
  'Custom',
];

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

function createEmptyVariantDraft(defaultHex = '#141413', pType: ProductType = 'ready_to_ship'): VariantDraft {
  const sizes = pType === 'custom_stitching' ? [...DEFAULT_SIZES, 'Custom'] : DEFAULT_SIZES;
  return {
    colorName: '',
    colorHex: defaultHex,
    priceAdjustment: 0,
    isEnabled: true,
    isOutOfStock: false,
    images: [],
    inventory: sizes.map((s) => ({
      sizeCode: s,
      stockQty: pType === 'custom_stitching' ? 99 : 5,
      sku: '',
    })),
  };
}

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

  const readyMadeCategories = useMemo(
    () => categories.filter((c) => c.slug.toLowerCase() !== 'stitching-dresses'),
    [categories]
  );

  // Section 1: Product Information
  const [name, setName] = useState(initialProduct?.name || '');
  const [description, setDescription] = useState(initialProduct?.description || '');
  const [categoryId, setCategoryId] = useState<number>(
    initialProduct?.categoryId || readyMadeCategories[0]?.id || categories[0]?.id || 1
  );
  const [productType, setProductType] = useState<ProductType>(
    initialProduct?.productType || 'ready_to_ship'
  );
  const advancePercentage = initialProduct?.advancePercentage || 30;
  const [isPublished, setIsPublished] = useState(
    canPublishDirect ? (initialProduct?.isPublished ?? true) : false
  );
  const [isTrending, setIsTrending] = useState(initialProduct?.isTrending ?? false);
  const [isNewArrival, setIsNewArrival] = useState(initialProduct?.isNewArrival ?? true);
  const [isBestSeller, setIsBestSeller] = useState(initialProduct?.isBestSeller ?? false);
  const [fourDayGuaranteeEnabled, setFourDayGuaranteeEnabled] = useState<boolean>(
    initialProduct?.fourDayGuaranteeEnabled ?? true
  );
  const [styleTags, setStyleTags] = useState<string[]>(initialProduct?.styleTags || []);
  const [estimatedStitchingDays, setEstimatedStitchingDays] = useState<number>(
    initialProduct?.estimatedStitchingDays ??
      (initialProduct?.productType === 'custom_stitching' ? 10 : 5)
  );

  // Fabric Details & Additional Specs
  const [fabricName, setFabricName] = useState(initialProduct?.fabricName || '');
  const [fabricComposition, setFabricComposition] = useState(initialProduct?.fabricComposition || '');
  const [fabricQuality, setFabricQuality] = useState(initialProduct?.fabricQuality || '');
  const [dressMaterial, setDressMaterial] = useState(initialProduct?.dressMaterial || '');
  const [collectionName, setCollectionName] = useState(initialProduct?.collectionName || 'ZENZE');
  const [supplierName, setSupplierName] = useState(initialProduct?.supplierName || '');
  const [supplierContact, setSupplierContact] = useState(initialProduct?.supplierContact || '');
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

  // Section 2: 3 Simple Pricing Inputs
  const ap = initialProduct?.adminPricing;
  const hasSavedSimplePricing =
    ap?.customerDressPrice !== null &&
    ap?.customerDressPrice !== undefined &&
    Number.isFinite(Number(ap.customerDressPrice));

  const initialDeliveryCharges = isEditing
    ? hasSavedSimplePricing
      ? Math.max(0, Number(ap?.deliveryCharges ?? 0))
      : Math.max(0, Number(ap?.deliveryExpense ?? 0))
    : 50;

  const initialCompanyProfit = isEditing
    ? hasSavedSimplePricing
      ? Math.max(0, Number(ap?.companyProfitInput ?? 0))
      : Math.max(0, Number(ap?.companyCommission ?? 0))
    : 30;

  const initialCustomerDressPrice = isEditing
    ? hasSavedSimplePricing
      ? Math.max(0, Number(ap?.customerDressPrice ?? 0))
      : Math.max(0, Number(ap?.sellingPrice ?? 499) - initialDeliveryCharges - initialCompanyProfit)
    : 150;

  const [customerDressPrice, setCustomerDressPrice] = useState<number>(initialCustomerDressPrice);
  const [deliveryCharges, setDeliveryCharges] = useState<number>(initialDeliveryCharges);
  const [companyProfit, setCompanyProfit] = useState<number>(initialCompanyProfit);

  const [tasksEnabled, setTasksEnabled] = useState<boolean>(
    isEditing ? Boolean(initialProduct?.tasksEnabled ?? ap?.tasksEnabled ?? false) : false
  );
  const [taskCompletionPrice, setTaskCompletionPrice] = useState<number>(
    isEditing ? Number(initialProduct?.taskCompletionPrice ?? ap?.taskCompletionPrice ?? 180) : 180
  );

  // Optional return policy overrides preserved in collapsed details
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

  const [primaryImages, setPrimaryImages] = useState<string[]>(initialProduct?.primaryImages || []);

  // Section 3: Initially 5 Photo & Colour Upload Sections when creating a new product
  const [variants, setVariants] = useState<VariantDraft[]>(() => {
    if (initialProduct?.variants && initialProduct.variants.length > 0) {
      return initialProduct.variants.map((v) => ({
        id: v.id,
        colorName: v.colorName,
        colorHex: v.colorHex || '#141413',
        priceAdjustment: v.priceAdjustment,
        isEnabled: v.isEnabled,
        isOutOfStock: Boolean(v.isOutOfStock),
        images: v.images,
        inventory: v.inventory,
      }));
    }
    return INITIAL_SECTION_PRESETS.map((preset) =>
      createEmptyVariantDraft(preset.defaultHex, initialProduct?.productType || 'ready_to_ship')
    );
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);
  const [newSizeInputs, setNewSizeInputs] = useState<Record<number, string>>({});

  // Live 3-input Pricing Calculation
  const pricingSummary = useMemo(() => {
    const baseDress = Math.max(0, Number(customerDressPrice) || 0);
    const profit = Math.max(0, Number(companyProfit) || 0);
    const delivery = Math.max(0, Number(deliveryCharges) || 0);
    const dressCost = Math.round((baseDress + profit) * 100) / 100;
    const finalCustomerPrice = Math.round((dressCost + delivery) * 100) / 100;
    return {
      customerDressPrice: baseDress,
      companyProfit: profit,
      deliveryCharges: delivery,
      dressCost,
      finalCustomerPrice,
    };
  }, [customerDressPrice, companyProfit, deliveryCharges]);

  const totalStockPreview = useMemo(
    () =>
      variants.reduce(
        (sum, v) =>
          v.images.length > 0 || v.colorName.trim() !== '' || Boolean(v.id)
            ? sum + v.inventory.reduce((s, inv) => s + Math.max(0, Number(inv.stockQty) || 0), 0)
            : sum,
        0
      ),
    [variants]
  );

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

  const handleFileUpload = async (
    file: File,
    onUrl: (url: string) => void,
    targetKey: string
  ) => {
    setUploadingTarget(targetKey);
    setError(null);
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
      if (!name.trim()) {
        setError('Please enter a Product Name.');
        setSaving(false);
        return;
      }

      if (
        !Number.isFinite(pricingSummary.customerDressPrice) ||
        pricingSummary.customerDressPrice < 0 ||
        !Number.isFinite(pricingSummary.deliveryCharges) ||
        pricingSummary.deliveryCharges < 0 ||
        !Number.isFinite(pricingSummary.companyProfit) ||
        pricingSummary.companyProfit < 0
      ) {
        setError('Pricing inputs cannot be negative.');
        setSaving(false);
        return;
      }

      if (pricingSummary.finalCustomerPrice <= 0) {
        setError('Total Price must be greater than ₹0.');
        setSaving(false);
        return;
      }

      // Filter out untouched blank new upload sections (where neither photo nor colour name was added)
      const activeVariantsToSubmit = variants
        .filter((v) => Boolean(v.id) || v.images.length > 0 || v.colorName.trim() !== '')
        .map((v) => ({
          ...v,
          colorName: v.colorName.trim(),
          colorHex: /^#[0-9A-Fa-f]{6}$/.test(v.colorHex.trim()) ? v.colorHex.trim().toUpperCase() : '#141413',
        }));

      if (activeVariantsToSubmit.length === 0) {
        setError('Please upload at least one product photo in an upload section before saving.');
        setSaving(false);
        return;
      }

      for (let i = 0; i < activeVariantsToSubmit.length; i++) {
        const v = activeVariantsToSubmit[i];
        if (!/^#[0-9A-Fa-f]{6}$/.test(v.colorHex)) {
          setError(`Please choose a valid hex colour code for Section #${i + 1}.`);
          setSaving(false);
          return;
        }
        if (v.isEnabled && v.images.length === 0) {
          setError(
            v.colorName
              ? `Please upload at least one product photo for colour "${v.colorName}", or remove this section.`
              : `Upload Section #${i + 1} needs at least one uploaded photo before saving.`
          );
          setSaving(false);
          return;
        }
      }

      const hasAnyUploadedPhoto = activeVariantsToSubmit.some((v) => v.images.length > 0);
      if (!hasAnyUploadedPhoto) {
        setError('Please upload at least one product photo before saving.');
        setSaving(false);
        return;
      }

      const effectiveTasksEnabled = canPublishDirect ? tasksEnabled : false;
      const numericTaskPrice = Math.max(0, Number(taskCompletionPrice) || 0);
      if (effectiveTasksEnabled) {
        if (!Number.isFinite(numericTaskPrice) || numericTaskPrice <= 0) {
          setError('Enter a valid Special Price greater than ₹0 when ZENZE Unlock is enabled.');
          setSaving(false);
          return;
        }
        if (numericTaskPrice >= pricingSummary.finalCustomerPrice) {
          setError(
            `Special Price (${formatINR(numericTaskPrice)}) must be lower than the Final Customer Price (${formatINR(pricingSummary.finalCustomerPrice)}).`
          );
          setSaving(false);
          return;
        }
      }

      const defaultPrimaryImg =
        activeVariantsToSubmit.find((v) => v.isEnabled && !v.isOutOfStock && v.images.length > 0)
          ?.images[0] ||
        activeVariantsToSubmit.find((v) => v.isEnabled && v.images.length > 0)?.images[0] ||
        activeVariantsToSubmit.find((v) => v.images.length > 0)?.images[0] ||
        '';

      const computedPrimaryImages = defaultPrimaryImg
        ? [defaultPrimaryImg, ...primaryImages.filter((u) => u && u !== defaultPrimaryImg)]
        : primaryImages;

      const payload = {
        name: name.trim(),
        productType,
        categoryId,
        collectionName: collectionName.trim() || 'ZENZE',
        supplierName: supplierName.trim(),
        supplierContact: supplierContact.trim(),
        description: description.trim(),
        isPublished,
        isTrending,
        isNewArrival,
        isBestSeller,
        fourDayGuaranteeEnabled,
        styleTags,
        estimatedStitchingDays: Math.max(1, Math.min(60, Math.round(Number(estimatedStitchingDays) || 5))),
        advancePercentage: Math.min(40, Math.max(20, Number(advancePercentage) || 30)),
        fabricName: fabricName.trim(),
        fabricComposition: fabricComposition.trim(),
        fabricQuality: fabricQuality.trim(),
        dressMaterial: dressMaterial.trim(),
        dressLength: dressLength.trim(),
        neckDesign: neckDesign.trim(),
        sleeveType: sleeveType.trim(),
        sleeveLength: sleeveLength.trim(),
        fitType: fitType.trim(),
        pattern: pattern.trim(),
        shoulderDetails: shoulderDetails.trim(),
        waistDetails: waistDetails.trim(),
        liningDetails: liningDetails.trim(),
        embroideryDetails: embroideryDetails.trim(),
        customizationOptions: customizationOptionsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        washingInstructions: washingInstructions.trim(),
        countryOfOrigin: countryOfOrigin.trim(),
        preparationOrStitchingTime: preparationTime.trim(),
        returnPolicy: returnPolicy.trim(),
        primaryImages: computedPrimaryImages,
        customCharges: [],
        tasksEnabled: effectiveTasksEnabled,
        taskCompletionPrice: effectiveTasksEnabled ? numericTaskPrice : null,
        pricing: {
          customerDressPrice: pricingSummary.customerDressPrice,
          deliveryCharges: pricingSummary.deliveryCharges,
          companyProfit: pricingSummary.companyProfit,
          sellingPrice: pricingSummary.finalCustomerPrice,
          tasksEnabled: effectiveTasksEnabled,
          taskCompletionPrice: effectiveTasksEnabled ? numericTaskPrice : null,
          returnPickupCharge: Math.max(0, Number(returnPickupCharge) || 0),
          refundAmountOverride:
            refundAmountOverride.trim() === '' ? null : Math.max(0, Number(refundAmountOverride) || 0),
          returnDeductionDisclosed,
          returnDeductionPolicy: returnDeductionPolicy.trim(),
        },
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
      setError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            {isEditing ? `Edit Product: ${initialProduct?.name}` : 'Add New Product'}
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Enter product details, upload photos (with optional colours), set colour-wise sizes &amp; stock, and configure transparent pricing.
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

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium"
        >
          {error}
        </div>
      )}

      {/* SECTION 1: PRODUCT INFORMATION */}
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
            1. Product Information
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular">
            <span className="px-2.5 py-1 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]">
              ID: <strong>{initialProduct?.productCode || 'Auto-generated'}</strong>
            </span>
            <span className="px-2.5 py-1 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]">
              Total Stock: <strong>{totalStockPreview} units</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Product Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Classic Linen Relaxed Shirt"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Product Type
            </label>
            <select
              value={productType}
              onChange={(e) => setProductType(e.target.value as ProductType)}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              <option value="ready_to_ship">Ready-to-Ship</option>
              <option value="custom_stitching">Custom-Stitching (Made to Order)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Category (Girls / Men &amp; Subcategories)
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(Number(e.target.value))}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              {readyMadeCategories.some((c) => isGirlsParentSection(c.parentSection)) && (
                <optgroup label="Girls Categories">
                  {readyMadeCategories
                    .filter((c) => isGirlsParentSection(c.parentSection))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </optgroup>
              )}
              {readyMadeCategories.some((c) => isMensParentSection(c.parentSection)) && (
                <optgroup label="Men's Categories">
                  {readyMadeCategories
                    .filter((c) => isMensParentSection(c.parentSection))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </optgroup>
              )}
              {readyMadeCategories.some((c) => resolveDepartmentGender(c.parentSection) === 'Kids') && (
                <optgroup label="Kids Categories">
                  {readyMadeCategories
                    .filter((c) => resolveDepartmentGender(c.parentSection) === 'Kids')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Fabric Details (Primary Fabric)
            </label>
            <input
              type="text"
              value={fabricName}
              onChange={(e) => setFabricName(e.target.value)}
              placeholder="e.g. 100% Breathable Pure Linen"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Product Availability
            </label>
            {canPublishDirect ? (
              <select
                value={isPublished ? 'published' : 'hidden'}
                onChange={(e) => setIsPublished(e.target.value === 'published')}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              >
                <option value="published">Active (Published on Storefront)</option>
                <option value="hidden">Inactive (Deactivated / Hidden)</option>
              </select>
            ) : (
              <div className="px-3 py-2 rounded-lg bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03] dark:text-[#FCD34D] text-xs font-medium">
                Requires Main Admin Approval
              </div>
            )}
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
              Product Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the fit, silhouette, weave, and styling..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isTrending} onChange={(e) => setIsTrending(e.target.checked)} className="accent-[#141413]" />
            <span>Trending</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isNewArrival} onChange={(e) => setIsNewArrival(e.target.checked)} className="accent-[#141413]" />
            <span>New Arrival</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isBestSeller} onChange={(e) => setIsBestSeller(e.target.checked)} className="accent-[#141413]" />
            <span>Best Seller</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer" title="Uncheck if this product is unavailable for the 4-Day Delivery Guarantee">
            <input
              type="checkbox"
              checked={fourDayGuaranteeEnabled}
              onChange={(e) => setFourDayGuaranteeEnabled(e.target.checked)}
              className="accent-[#8C1D2F]"
            />
            <span>4-Day Delivery Guarantee</span>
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

        {/* Style Tags */}
        <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-2">
          <p className="text-xs font-medium text-[#57544F] dark:text-[#B5B0A8]">
            Style &amp; Section Tags
          </p>
          <div className="flex flex-wrap gap-1.5">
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
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413] dark:border-[#F5F3EE]'
                      : 'bg-[#FAF9F7] dark:bg-[#0E0E10] border-[#E8E4DC] dark:border-[#27272C] hover:border-[#141413]'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        {/* Collapsible Extra Garment & Supplier Fields */}
        <details className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
          <summary className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] cursor-pointer select-none py-1">
            <ChevronDown className="w-3.5 h-3.5" />
            <span>Additional Fabric, Tailoring, Care &amp; Supplier Details (Optional)</span>
          </summary>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              ['Brand / Collection', collectionName, setCollectionName],
              ['Supplier / Shop (Internal)', supplierName, setSupplierName],
              ['Supplier Contact (Internal)', supplierContact, setSupplierContact],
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
              ['Return & Exchange Policy', returnPolicy, setReturnPolicy],
            ].map(([label, val, setter]) => (
              <div key={String(label)}>
                <label className="block text-[11px] font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  {String(label)}
                </label>
                <input
                  type="text"
                  value={String(val)}
                  onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            ))}
            {productType === 'custom_stitching' && (
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block text-[11px] font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  Customization Options (comma separated)
                </label>
                <input
                  type="text"
                  value={customizationOptionsText}
                  onChange={(e) => setCustomizationOptionsText(e.target.value)}
                  placeholder="Neckline depth, Sleeve length, Dress length, Lining preference"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            )}
          </div>
        </details>
      </div>

      {/* SECTION 2: 3-INPUT PRODUCT PRICING & ZENZE UNLOCK */}
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
        <div>
          <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
            2. Product Pricing (Customer Dress Price, Delivery Charges &amp; Company Profit)
          </h3>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5">
            Enter only these 3 amounts. ZENZE automatically calculates Dress Cost and Final Customer Price. Company Profit is strictly private and never shown to customers.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]">
            <label className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE] mb-1">
              1. Customer Dress Price (₹) *
            </label>
            <input
              type="number"
              min={0}
              step="1"
              required
              value={customerDressPrice}
              onChange={(e) => setCustomerDressPrice(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
            <span className="block text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1">
              Base garment amount before profit &amp; delivery.
            </span>
          </div>

          <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]">
            <label className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE] mb-1">
              2. Delivery Charges (₹) *
            </label>
            <input
              type="number"
              min={0}
              step="1"
              required
              value={deliveryCharges}
              onChange={(e) => setDeliveryCharges(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
            <span className="block text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1">
              Shown transparently to customers as Delivery Charges.
            </span>
          </div>

          <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]">
            <label className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE] mb-1">
              3. Company Profit (₹) *
            </label>
            <input
              type="number"
              min={0}
              step="1"
              required
              value={companyProfit}
              onChange={(e) => setCompanyProfit(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
            <span className="block text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1">
              Added internally to Dress Cost (hidden from customers).
            </span>
          </div>
        </div>

        {/* Live Automatic Price Preview */}
        <div className="p-4 rounded-xl border border-[#141413]/15 dark:border-[#F5F3EE]/15 bg-[#FAF9F7] dark:bg-[#0E0E10] grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <span className="block text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Customer Sees — Dress Cost
            </span>
            <strong className="text-lg font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
              {formatINR(pricingSummary.dressCost)}
            </strong>
            <span className="block text-[10px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
              ({formatINR(pricingSummary.customerDressPrice)} + {formatINR(pricingSummary.companyProfit)} profit)
            </span>
          </div>

          <div>
            <span className="block text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Customer Sees — Delivery Charges
            </span>
            <strong className="text-lg font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
              {formatINR(pricingSummary.deliveryCharges)}
            </strong>
            <span className="block text-[10px] text-[#6B6862] dark:text-[#A39F97]">
              No extra hidden packaging or platform fees
            </span>
          </div>

          <div className="sm:border-l sm:border-[#E8E4DC] dark:sm:border-[#27272C] sm:pl-4">
            <span className="block text-[11px] font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
              FINAL CUSTOMER PRICE (TOTAL)
            </span>
            <strong className="text-xl font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
              {formatINR(pricingSummary.finalCustomerPrice)}
            </strong>
            <span className="block text-[10px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
              {formatINR(pricingSummary.dressCost)} + {formatINR(pricingSummary.deliveryCharges)}
            </span>
          </div>
        </div>

        {/* Apply ZENZE Unlock Setting */}
        <div className="p-4 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Apply ZENZE Unlock?
              </span>
              <span className="block text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Controls whether customers can unlock a Special Total Price by completing 6 verified challenges for this product.
              </span>
            </div>
            {canPublishDirect && (
              <span
                className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                  tasksEnabled
                    ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                    : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]'
                }`}
              >
                {tasksEnabled ? 'YES – ZENZE Unlock Enabled' : 'NO – ZENZE Unlock Disabled'}
              </span>
            )}
          </div>

          {!canPublishDirect ? (
            <p className="text-xs text-[#92400E] dark:text-[#FCD34D]">
              ZENZE Unlock eligibility and Special Price are controlled exclusively by Main Admin during product approval.
            </p>
          ) : (
            <div className="space-y-3">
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
                    Show only normal Dress Cost + Delivery = Total Price.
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
                    Customers unlock the Special Price after completing 6 verified challenges.
                  </p>
                </button>
              </div>

              {tasksEnabled && (
                <div className="max-w-xs">
                  <label className="block text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] mb-1">
                    ZENZE UNLOCK Special Total Price (₹) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={Number(taskCompletionPrice)}
                    onChange={(e) => setTaskCompletionPrice(Number(e.target.value))}
                    placeholder="Must be below Final Customer Price"
                    className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#8C1D2F] bg-white dark:bg-[#16161A]"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Collapsed Optional Return Policy Settings */}
        <details className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
          <summary className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] cursor-pointer select-none py-1">
            <ChevronDown className="w-3.5 h-3.5" />
            <span>Optional Return Pickup Deduction Settings</span>
          </summary>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Return Pickup Charge (₹)
              </label>
              <input
                type="number"
                min={0}
                value={returnPickupCharge}
                onChange={(e) => setReturnPickupCharge(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Custom Refund Override (₹, optional)
              </label>
              <input
                type="number"
                min={0}
                value={refundAmountOverride}
                onChange={(e) => setRefundAmountOverride(e.target.value)}
                placeholder="Auto"
                className="w-full px-3 py-1.5 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Disclosed Return Deduction Policy
              </label>
              <input
                type="text"
                value={returnDeductionPolicy}
                onChange={(e) => setReturnDeductionPolicy(e.target.value)}
                placeholder="e.g. Reverse pickup charge for change-of-mind"
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <label className="sm:col-span-3 inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={returnDeductionDisclosed}
                onChange={(e) => setReturnDeductionDisclosed(e.target.checked)}
                className="accent-[#141413]"
              />
              <span>Disclose return pickup deduction on non-defect voluntary returns</span>
            </label>
          </div>
        </details>
      </div>

      {/* SECTION 3: MULTIPLE PHOTO & OPTIONAL COLOUR UPLOAD (INITIALLY 5 SECTIONS) */}
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
              3. Product Photos, Optional Colours &amp; Colour-Wise Sizes ({variants.length} Upload Section{variants.length === 1 ? '' : 's'})
            </h3>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5">
              Upload one or more photos per section (JPG, JPEG, PNG, WEBP). Colour name is optional — leave empty to upload photos without colour variations, or add colours so customers can click between them. Empty unused sections are ignored automatically on save.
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
                    colorHex: '#141413',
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
            <span>Add Another Colour / Photo Section</span>
          </button>
        </div>

        {/* Size Presets Bar */}
        <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2">
          <div>
            <h4 className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Available Sizes Preset (Applies to All Upload Sections)
            </h4>
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Quickly apply Men&apos;s Shirt, Men&apos;s Pants/Jeans, or Girlswear sizes — or edit stock qty per size inside each section below.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {SIZE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applySizePresetToAllVariants(preset.sizes)}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] hover:border-[#141413] transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Upload Sections List */}
        <div className="space-y-5">
          {variants.map((variant, vIdx) => {
            const colorTotalStock = variant.inventory.reduce(
              (s, inv) => s + Math.max(0, Number(inv.stockQty) || 0),
              0
            );
            const effectiveOutOfStock =
              variant.isOutOfStock || (productType === 'ready_to_ship' && colorTotalStock <= 0);
            const suggestion = INITIAL_SECTION_PRESETS[vIdx]?.placeholderColor || 'Navy';

            return (
              <div
                key={variant.id ?? `section-${vIdx}`}
                className={`p-4 rounded-xl border space-y-4 ${
                  !variant.isEnabled
                    ? 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7]/60 dark:bg-[#0E0E10]/60 opacity-85'
                    : variant.images.length > 0 && effectiveOutOfStock
                      ? 'border-[#DC2626]/40 bg-[#FEF2F2]/30 dark:bg-[#2A1518]/30'
                      : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]'
                }`}
              >
                {/* Section Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E8E4DC]/80 dark:border-[#27272C]/80">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-[10px] font-semibold uppercase tracking-wider">
                      Upload Section {vIdx + 1}
                    </span>
                    {variant.colorName.trim() ? (
                      <>
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                          style={{ backgroundColor: variant.colorHex }}
                        />
                        <strong className="text-[#141413] dark:text-[#F5F3EE]">
                          {variant.colorName}
                        </strong>
                      </>
                    ) : (
                      <span className="text-[#6B6862] dark:text-[#A39F97]">
                        Optional Colour (Default / Unnamed)
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        variant.images.length === 0
                          ? 'bg-[#E5E7EB] text-[#4B5563] dark:bg-[#27272C] dark:text-[#9CA3AF]'
                          : effectiveOutOfStock
                            ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                            : 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                      }`}
                    >
                      {variant.images.length === 0
                        ? 'No Photos Yet (Optional if unused)'
                        : effectiveOutOfStock
                          ? 'Out of Stock'
                          : `${variant.images.length} Photo${variant.images.length === 1 ? '' : 's'} · ${
                              productType === 'custom_stitching' ? 'Made to Order' : `${colorTotalStock} units`
                            }`}
                    </span>
                  </div>

                  {variants.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setVariants((prev) => prev.filter((_, i) => i !== vIdx))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#DC2626] hover:bg-[#FEE2E2]/60 dark:hover:bg-[#451A1A]/60 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove Section</span>
                    </button>
                  )}
                </div>

                {/* Optional Colour Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-medium text-[#141413] dark:text-[#F5F3EE] mb-1">
                      Colour Name <span className="text-[#6B6862] font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      placeholder={`Optional (e.g. ${suggestion})`}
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
                    <label className="block text-xs font-medium text-[#141413] dark:text-[#F5F3EE] mb-1">
                      Swatch &amp; Hex <span className="text-[#6B6862] font-normal">(Optional)</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label={`Pick colour for section ${vIdx + 1}`}
                        value={/^#[0-9A-Fa-f]{6}$/.test(variant.colorHex) ? variant.colorHex : '#141413'}
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((item, i) =>
                              i === vIdx ? { ...item, colorHex: e.target.value.toUpperCase() } : item
                            )
                          )
                        }
                        className="w-10 h-9 rounded-md border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer shrink-0"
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
                    <label className="block text-xs font-medium text-[#141413] dark:text-[#F5F3EE] mb-1">
                      Price Adj. (₹)
                    </label>
                    <input
                      type="number"
                      value={variant.priceAdjustment}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((item, i) =>
                            i === vIdx ? { ...item, priceAdjustment: Number(e.target.value) || 0 } : item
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
                      <span>Show on Storefront</span>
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

                {/* Multi-Photo Upload, Preview, Replace & Remove */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#141413] dark:text-[#F5F3EE]">
                      Uploaded Photos ({variant.images.length})
                    </span>
                    <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      Supports JPG, JPEG, PNG, WEBP
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {variant.images.map((imgUrl, imgIdx) => (
                      <div
                        key={`${imgUrl}-${imgIdx}`}
                        className="group relative w-20 h-24 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6] dark:bg-[#1E1E24]"
                      >
                        <SmartImage
                          src={imgUrl}
                          alt={variant.colorName || `Section ${vIdx + 1} Photo ${imgIdx + 1}`}
                          className="w-full h-full object-cover"
                        />

                        {/* Primary / Set Primary badge */}
                        {imgIdx === 0 ? (
                          <span className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[9px] text-center py-0.5 font-medium">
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
                                        images: [imgUrl, ...item.images.filter((_, j) => j !== imgIdx)],
                                      }
                                    : item
                                )
                              )
                            }
                            className="absolute bottom-0 inset-x-0 bg-black/60 hover:bg-black/85 text-white text-[9px] text-center py-0.5 cursor-pointer"
                          >
                            Set Primary
                          </button>
                        )}

                        {/* Replace Photo button */}
                        <label
                          title="Replace photo"
                          className="absolute top-1 left-1 bg-black/70 hover:bg-black text-white rounded p-1 cursor-pointer inline-flex items-center justify-center"
                        >
                          <RefreshCw className="w-2.5 h-2.5" />
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              await handleFileUpload(
                                file,
                                (newUrl) => {
                                  setVariants((prev) =>
                                    prev.map((item, i) =>
                                      i === vIdx
                                        ? {
                                            ...item,
                                            images: item.images.map((u, j) => (j === imgIdx ? newUrl : u)),
                                          }
                                        : item
                                    )
                                  );
                                },
                                `v-${vIdx}-replace-${imgIdx}`
                              );
                            }}
                          />
                        </label>

                        {/* Remove Photo button */}
                        <button
                          type="button"
                          title="Remove photo"
                          aria-label="Remove photo"
                          onClick={() =>
                            setVariants((prev) =>
                              prev.map((item, i) =>
                                i === vIdx
                                  ? { ...item, images: item.images.filter((_, j) => j !== imgIdx) }
                                  : item
                              )
                            )
                          }
                          className="absolute top-1 right-1 bg-black/75 hover:bg-[#DC2626] text-white rounded-full w-4 h-4 inline-flex items-center justify-center text-[10px] leading-none cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    ))}

                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium border border-dashed border-[#141413]/40 dark:border-[#F5F3EE]/40 text-[#141413] dark:text-[#F5F3EE] hover:border-[#141413] dark:hover:border-[#F5F3EE] rounded-lg cursor-pointer bg-[#FFFFFF] dark:bg-[#16161A]">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingTarget?.startsWith(`v-${vIdx}`)
                          ? 'Uploading...'
                          : variant.images.length > 0
                            ? 'Add More Photos'
                            : 'Upload Photos'}
                      </span>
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

                {/* Sizes & Stock per Colour/Section */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#141413] dark:text-[#F5F3EE]">
                      Sizes &amp; Stock Quantity ({variant.inventory.length} sizes)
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

                  <div className="grid grid-cols-2 min-[380px]:grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-2">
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
                                          j === sIdx
                                            ? { ...sItem, stockQty: Math.max(0, Number(e.target.value) || 0) }
                                            : sItem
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
                            {isZero ? 'Out of stock' : 'In stock'}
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

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving || Boolean(uploadingTarget)}
          className="px-6 py-3 text-sm font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:opacity-90 rounded-lg cursor-pointer disabled:opacity-50"
        >
          {saving
            ? 'Saving Product...'
            : !canPublishDirect
              ? isEditing
                ? 'Save & Submit for Admin Approval'
                : 'Submit Product for Admin Approval'
              : isEditing
                ? 'Save Product Changes'
                : 'Save & Publish Product'}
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
