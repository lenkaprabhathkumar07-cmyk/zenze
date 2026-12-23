import crypto from 'node:crypto';
import { db } from './db.ts';
import type {
  CustomDesignRequestRecord,
  CustomDesignRequestStatus,
  FashionDepartment,
  FashionExperienceConfig,
  FashionSectionConfig,
  StitchRequestDeliveryAddress,
  StitchRequestStatus,
  TailorDesignApprovalStatus,
  TailorDesignBookingRecord,
  TailorDesignRecord,
} from '../shared/types.ts';

export const DEFAULT_FASHION_CONFIG: FashionExperienceConfig = {
  welcomeHeading: 'CHOOSE YOUR STYLE',
  welcomeSubheading: 'Select your curated fashion experience.',
  boyLabel: "Men's Fashion",
  boyTitle: 'BOY',
  boySubtitle: "Explore men's collections.",
  boyCta: 'EXPLORE MEN',
  boyImage: '/src/assets/images/style_boy_mens_editorial_1796642620556.jpg',
  girlLabel: "Women's Fashion",
  girlTitle: 'GIRL',
  girlSubtitle: "Explore women's collections.",
  girlCta: 'EXPLORE WOMEN',
  girlImage: '/src/assets/images/style_girl_womens_editorial_1796642619911.jpg',
  mensHeroTitle: "Men's Editorial & Tailored Wardrobe",
  mensHeroSubtitle: 'Architectural blazers, handloom silk bandhgalas, crisp shirts, and relaxed essentials.',
  mensHeroImage: '/src/assets/images/hero_mens_editorial_1796642621215.jpg',
  womensHeroTitle: "Women's Curated Couture & Bespoke Studio",
  womensHeroSubtitle: 'Choose instant ready-to-wear silhouettes or collaborate with our master tailors.',
  womensHeroImage: '/src/assets/images/style_girl_womens_editorial_1796642619911.jpg',
  instantTitle: 'Instant Order',
  instantSubtitle: 'Discover your perfect outfit and order it instantly.',
  instantCta: 'Shop Ready-Made Dresses',
  instantImage: '/src/assets/images/womens_instant_order_1796642621650.jpg',
  stitchTitle: 'Stitch My Dress',
  stitchSubtitle: 'Your Design. Your Measurements. Our Creation.',
  stitchCta: 'Enter Bespoke Studio',
  stitchImage: '/src/assets/images/womens_stitch_atelier_1796642623268.jpg',
  stitchCoutureBannerImage: '/src/assets/images/stitch_service_couture_1796642622465.jpg',
  customStitchingBasePrice: 1450,
  customStitchingEstimatedDays: 10,
  customDressTypeRates: {
    'Anarkali Suit / Gown': 1850,
    'Bridal / Festive Lehenga': 3400,
    'Evening Couture Gown': 2400,
    'Kurti & Trouser Set': 1250,
    'Designer Saree Blouse': 950,
    'Western Midi / Wrap Dress': 1600,
    'Co-ord Set': 1400,
  },
};

export function isSafeAssetOrUploadUrl(url: string): boolean {
  const clean = url.trim();
  if (!clean) return true;
  if (
    !clean.includes('..') &&
    (clean.startsWith('/uploads/') ||
      clean.startsWith('/src/assets/') ||
      clean.startsWith('/brand/') ||
      clean.startsWith('/demo-products/'))
  ) {
    return true;
  }
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getFashionExperienceConfig(): FashionExperienceConfig {
  const row = db
    .prepare(`SELECT value_json FROM admin_settings WHERE key = 'fashion_experience_config'`)
    .get() as { value_json: string } | undefined;

  if (!row) return { ...DEFAULT_FASHION_CONFIG };
  try {
    const parsed = JSON.parse(row.value_json) as Partial<FashionExperienceConfig>;
    return {
      ...DEFAULT_FASHION_CONFIG,
      ...parsed,
      customDressTypeRates: {
        ...DEFAULT_FASHION_CONFIG.customDressTypeRates,
        ...(parsed.customDressTypeRates && typeof parsed.customDressTypeRates === 'object'
          ? parsed.customDressTypeRates
          : {}),
      },
    };
  } catch {
    return { ...DEFAULT_FASHION_CONFIG };
  }
}

export function saveFashionExperienceConfig(
  patch: Partial<FashionExperienceConfig>
): FashionExperienceConfig {
  const current = getFashionExperienceConfig();
  const nextRates: Record<string, number> = { ...current.customDressTypeRates };
  if (patch.customDressTypeRates && typeof patch.customDressTypeRates === 'object') {
    for (const [key, val] of Object.entries(patch.customDressTypeRates)) {
      const k = key.trim();
      const num = Number(val);
      if (k && Number.isFinite(num) && num >= 0) {
        nextRates[k] = Math.round(num);
      }
    }
  }

  const imageFields = [
    'boyImage',
    'girlImage',
    'mensHeroImage',
    'womensHeroImage',
    'instantImage',
    'stitchImage',
    'stitchCoutureBannerImage',
  ] as const;

  const cleanedPatch: Partial<FashionExperienceConfig> = { ...patch };
  for (const field of imageFields) {
    if (cleanedPatch[field] !== undefined) {
      const val = String(cleanedPatch[field] || '').trim();
      cleanedPatch[field] = isSafeAssetOrUploadUrl(val) && val ? val : current[field];
    }
  }

  const merged: FashionExperienceConfig = {
    ...current,
    ...cleanedPatch,
    customStitchingBasePrice: Math.max(
      0,
      Math.round(Number(cleanedPatch.customStitchingBasePrice ?? current.customStitchingBasePrice) || 0)
    ),
    customStitchingEstimatedDays: Math.max(
      1,
      Math.round(Number(cleanedPatch.customStitchingEstimatedDays ?? current.customStitchingEstimatedDays) || 10)
    ),
    customDressTypeRates: nextRates,
  };

  db.prepare(
    `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at)
     VALUES ('fashion_experience_config', ?, datetime('now'))`
  ).run(JSON.stringify(merged));

  return merged;
}

function mapFashionSection(row: Record<string, unknown>): FashionSectionConfig {
  return {
    id: Number(row.id),
    department: row.department === 'Womens_Instant' ? 'Womens_Instant' : 'Mens',
    sectionKey: String(row.section_key),
    title: String(row.title),
    subtitle: String(row.subtitle || ''),
    filterType: (['flag', 'tag', 'price_tier', 'product_type', 'recommended'].includes(String(row.filter_type))
      ? String(row.filter_type)
      : 'tag') as FashionSectionConfig['filterType'],
    filterValue: String(row.filter_value || ''),
    isActive: Boolean(row.is_active),
    displayOrder: Number(row.display_order ?? 1),
  };
}

export function listFashionSections(onlyActive = false): FashionSectionConfig[] {
  const rows = db
    .prepare(
      onlyActive
        ? `SELECT * FROM fashion_sections WHERE is_active = 1 ORDER BY department ASC, display_order ASC, id ASC`
        : `SELECT * FROM fashion_sections ORDER BY department ASC, display_order ASC, id ASC`
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapFashionSection);
}

export function mapCustomDesignRequest(row: Record<string, unknown>): CustomDesignRequestRecord {
  let referenceImages: string[] = [];
  let measurements: Record<string, string> = {};
  try {
    const parsed = JSON.parse(String(row.reference_images_json || '[]')) as unknown[];
    if (Array.isArray(parsed)) {
      referenceImages = parsed.map((x) => String(x)).filter(Boolean);
    }
  } catch {
    referenceImages = [];
  }
  try {
    const parsedMeas = JSON.parse(String(row.measurements_json || '{}')) as Record<string, unknown>;
    if (parsedMeas && typeof parsedMeas === 'object') {
      for (const [k, v] of Object.entries(parsedMeas)) {
        if (v !== undefined && v !== null && String(v).trim()) {
          measurements[k] = String(v).trim();
        }
      }
    }
  } catch {
    measurements = {};
  }

  return {
    id: Number(row.id),
    requestNumber: String(row.request_number),
    userId: Number(row.user_id),
    customerName: String(row.customer_name || ''),
    customerEmail: String(row.customer_email || ''),
    customerPhone: String(row.customer_phone || ''),
    dressType: String(row.dress_type || ''),
    fabricPreference: String(row.fabric_preference || ''),
    colorPreference: String(row.color_preference || ''),
    description: String(row.description || ''),
    referenceImages,
    measurements,
    specialInstructions: String(row.special_instructions || ''),
    estimatedBasePrice: Number(row.estimated_base_price || 0),
    quotedPrice: row.quoted_price === null || row.quoted_price === undefined ? null : Number(row.quoted_price),
    estimatedDeliveryDays: Number(row.estimated_delivery_days || 10),
    status: (['Pending Review', 'Quoted', 'Approved', 'Rejected', 'In Stitching', 'Completed'].includes(
      String(row.status)
    )
      ? String(row.status)
      : 'Pending Review') as CustomDesignRequestStatus,
    adminNotes: String(row.admin_notes || ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function generateCustomDesignRequestNumber(): string {
  const stamp = Date.now().toString().slice(-6);
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `ZK-CD-${stamp}-${rand}`;
}

export const STITCH_REQUEST_STATUSES: StitchRequestStatus[] = [
  'New Request',
  'Contact Pending',
  'Contacted',
  'Discussion in Progress',
  'Confirmed',
  'Rejected',
  'Order Confirmed',
  'Order Rejected',
  'Cancelled',
];

export function mapTailorDesign(
  row: Record<string, unknown>,
  options?: { includeAdminFields?: boolean }
): TailorDesignRecord {
  const includeAdminFields = typeof options === 'object' && options !== null && Boolean(options.includeAdminFields);
  let images: string[] = [];
  try {
    const parsed = JSON.parse(String(row.images_json || '[]')) as unknown[];
    if (Array.isArray(parsed)) {
      images = parsed.map((x) => String(x)).filter(Boolean);
    }
  } catch {
    images = [];
  }
  const fabricPrice = Number(
    row.fabric_price !== undefined && row.fabric_price !== null
      ? row.fabric_price
      : row.starting_price || 0
  );
  const stitchingCharges = Number(row.stitching_charges || 0);
  const computedTotal = Math.max(0, fabricPrice + stitchingCharges);
  const totalPrice =
    row.total_price !== undefined && row.total_price !== null && Number(row.total_price) > 0
      ? Number(row.total_price)
      : computedTotal;
  const dressType = String(row.dress_type || row.category_name || 'Bespoke Dress');
  const categoryName = String(row.category_name || row.dress_type || 'Bespoke Dress');
  const tasksEnabled = Boolean(row.tasks_enabled);
  const rawTaskPrice = row.task_completion_price;
  const parsedTaskPrice =
    rawTaskPrice !== null && rawTaskPrice !== undefined && Number(rawTaskPrice) > 0
      ? Number(rawTaskPrice)
      : null;

  let availableColors: Array<{ name: string; hex?: string; imageUrl?: string }> = [];
  try {
    const parsedColors = JSON.parse(String(row.available_colors_json || '[]')) as unknown[];
    if (Array.isArray(parsedColors)) {
      availableColors = parsedColors
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => {
          const name = String(c.name || '').trim();
          const hex = typeof c.hex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c.hex.trim()) ? c.hex.trim() : undefined;
          const rawImg = typeof c.imageUrl === 'string' ? c.imageUrl.trim() : '';
          const imageUrl = rawImg && isSafeAssetOrUploadUrl(rawImg) ? rawImg : undefined;
          return { name, hex, imageUrl };
        })
        .filter((c) => Boolean(c.name));
    }
  } catch {
    availableColors = [];
  }

  return {
    id: Number(row.id),
    designCode: String(row.design_code),
    title: String(row.title),
    tailorStaffId: row.tailor_staff_id ? Number(row.tailor_staff_id) : null,
    tailorName: String(row.tailor_name || ''),
    description: String(row.description || ''),
    fabricType: String(row.fabric_type || ''),
    fabricInfo: String(row.fabric_info || ''),
    fabricAvailability: String(row.fabric_availability || ''),
    stitchingDetails: String(row.stitching_details || ''),
    department: (row.department === 'Mens' ? 'Mens' : 'Womens') as FashionDepartment,
    dressType,
    categoryName,
    fabricPrice,
    startingPrice: fabricPrice,
    stitchingCharges,
    totalPrice,
    estimatedDeliveryDays: Number(row.estimated_delivery_days || 10),
    customizationAvailable: Boolean(row.customization_available),
    otherDetails: String(row.other_details || ''),
    images,
    availableColors,
    customColorsAccepted: Boolean(row.custom_colors_accepted),
    doubleStitchingLocations: String(row.double_stitching_locations || ''),
    stitchingType: String(row.stitching_type || ''),
    specialStitchingInstructions: String(row.special_stitching_instructions || ''),
    extraCareAreas: String(row.extra_care_areas || ''),
    fabricQualityDescription: String(row.fabric_quality_description || ''),
    dupattaAvailability: String(row.dupatta_availability || ''),
    liningAvailability: String(row.lining_availability || ''),
    sleevesDetails: String(row.sleeves_details || ''),
    neckDesignDetails: String(row.neck_design_details || ''),
    dressSpecificInfo: String(row.dress_specific_info || ''),
    tailorNotes: String(row.tailor_notes || ''),
    designLimitations: String(row.design_limitations || ''),
    approvalStatus: (['pending', 'approved', 'rejected'].includes(String(row.approval_status))
      ? String(row.approval_status)
      : 'pending') as TailorDesignApprovalStatus,
    approvalNotes: String(row.approval_notes || ''),
    isActive: Boolean(row.is_active),
    tasksEnabled,
    taskCompletionPrice: includeAdminFields || tasksEnabled ? parsedTaskPrice : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function generateTailorDesignCode(): string {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ZKT-${rand}`;
}

export function mapTailorDesignBooking(
  row: Record<string, unknown>,
  options: { includeAdminFields?: boolean } = {}
): TailorDesignBookingRecord {
  const includeAdminFields = Boolean(options.includeAdminFields);
  let measurements: Record<string, string> = {};
  try {
    const parsedMeas = JSON.parse(String(row.measurements_json || '{}')) as Record<string, unknown>;
    if (parsedMeas && typeof parsedMeas === 'object') {
      for (const [k, v] of Object.entries(parsedMeas)) {
        if (v !== undefined && v !== null && String(v).trim()) {
          measurements[k] = String(v).trim();
        }
      }
    }
  } catch {
    measurements = {};
  }

  let deliveryAddress: StitchRequestDeliveryAddress = {};
  try {
    const parsedAddr = JSON.parse(String(row.delivery_address_json || '{}')) as Record<string, unknown>;
    if (parsedAddr && typeof parsedAddr === 'object') {
      deliveryAddress = {
        fullName: parsedAddr.fullName ? String(parsedAddr.fullName).trim() : '',
        phone: parsedAddr.phone ? String(parsedAddr.phone).trim() : '',
        line1: parsedAddr.line1 ? String(parsedAddr.line1).trim() : '',
        line2: parsedAddr.line2 ? String(parsedAddr.line2).trim() : '',
        city: parsedAddr.city ? String(parsedAddr.city).trim() : '',
        state: parsedAddr.state ? String(parsedAddr.state).trim() : '',
        pincode: parsedAddr.pincode ? String(parsedAddr.pincode).trim() : '',
      };
    }
  } catch {
    deliveryAddress = {};
  }

  let designImages: string[] = [];
  if (row.design_images_json) {
    try {
      const parsedImgs = JSON.parse(String(row.design_images_json || '[]')) as unknown[];
      if (Array.isArray(parsedImgs)) {
        designImages = parsedImgs.map((x) => String(x)).filter(Boolean);
      }
    } catch {
      designImages = [];
    }
  }
  const designImageSnapshot = String(row.design_image_snapshot || designImages[0] || '');
  if (designImages.length === 0 && designImageSnapshot) {
    designImages = [designImageSnapshot];
  }

  const legacyMappedStatus =
    row.status === 'Requested'
      ? 'New Request'
      : row.status === 'In Stitching' ||
          row.status === 'Completed' ||
          row.status === 'Deal Confirmed'
        ? 'Order Confirmed'
        : row.status === 'Deal Rejected'
          ? 'Order Rejected'
          : String(row.status || 'New Request');
  const status = (STITCH_REQUEST_STATUSES.includes(legacyMappedStatus as StitchRequestStatus)
    ? legacyMappedStatus
    : 'New Request') as StitchRequestStatus;

  const quotedPriceSnapshot = Number(row.quoted_price_snapshot ?? row.total_price ?? 0);
  const agreedPrice =
    row.agreed_price === null || row.agreed_price === undefined || row.agreed_price === ''
      ? null
      : Number(row.agreed_price);
  const customerAge =
    row.customer_age !== null && row.customer_age !== undefined && row.customer_age !== ''
      ? Number(row.customer_age)
      : null;

  return {
    id: Number(row.id),
    bookingNumber: String(row.booking_number),
    tailorDesignId: Number(row.tailor_design_id),
    tailorStaffId: row.tailor_staff_id ? Number(row.tailor_staff_id) : null,
    designCode: row.design_code ? String(row.design_code) : undefined,
    designTitle: String(row.design_title || row.design_title_snapshot || 'Tailor Design'),
    designDescription: row.design_description ? String(row.design_description) : undefined,
    dressCategory: row.dress_category ? String(row.dress_category) : undefined,
    designImages,
    designImageSnapshot,
    fabricDetails: row.fabric_details ? String(row.fabric_details) : undefined,
    stitchingDetails: row.stitching_details ? String(row.stitching_details) : undefined,
    tailorName: String(row.tailor_name || row.tailor_name_snapshot || 'Master Tailor'),
    userId: Number(row.user_id),
    customerName: String(row.customer_name || ''),
    customerAge,
    customerEmail: String(row.customer_email || ''),
    customerPhone: includeAdminFields
      ? String(row.customer_phone || row.registered_customer_phone || '')
      : row.customer_phone
        ? String(row.customer_phone)
        : undefined,
    selectedSize: String(row.selected_size || ''),
    colorPreference: String(row.color_preference || ''),
    fabricPreference: String(row.fabric_preference || ''),
    colorReferenceImages: (() => {
      try {
        const parsed = JSON.parse(String(row.color_reference_images_json || '[]')) as unknown[];
        return Array.isArray(parsed)
          ? parsed.map((u) => String(u || '').trim()).filter((u) => u && isSafeAssetOrUploadUrl(u))
          : [];
      } catch {
        return [];
      }
    })(),
    customColorRequested: Boolean(row.custom_color_requested),
    customColorDescription: String(row.custom_color_description || ''),
    designTailorNotesSnapshot: String(
      row.design_tailor_notes_snapshot || row.design_tailor_notes || ''
    ),
    designStitchingNotesSnapshot: String(
      row.design_stitching_notes_snapshot || row.stitching_details || ''
    ),
    measurements,
    specialInstructions: String(row.special_instructions || ''),
    deliveryAddress,
    requiredDate: String(row.required_date || ''),
    fabricPriceSnapshot: Number(row.fabric_price_snapshot || 0),
    stitchingPriceSnapshot: Number(row.stitching_price_snapshot || 0),
    quotedPriceSnapshot,
    totalPrice: Number(row.total_price ?? quotedPriceSnapshot),
    agreedPrice,
    tasksEnabledSnapshot: Boolean(row.tasks_enabled_snapshot),
    pricingMode: row.pricing_mode === 'task_completion' ? 'task_completion' : 'normal',
    specialPriceSnapshot:
      row.special_price_snapshot !== null && row.special_price_snapshot !== undefined && Number(row.special_price_snapshot) > 0
        ? Number(row.special_price_snapshot)
        : null,
    estimatedDeliveryDays: Number(row.estimated_delivery_days || 10),
    status,
    adminNotes: includeAdminFields ? String(row.admin_notes || '') : '',
    internalNotes: includeAdminFields ? String(row.internal_notes || row.admin_notes || '') : undefined,
    confirmedAt: row.confirmed_at ? String(row.confirmed_at) : null,
    convertedOrderId: row.converted_order_id ? Number(row.converted_order_id) : null,
    convertedOrderNumber: String(row.converted_order_number || ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function generateTailorBookingNumber(): string {
  const stamp = Date.now().toString().slice(-6);
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `ZK-TB-${stamp}-${rand}`;
}
