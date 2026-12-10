import crypto from 'node:crypto';
import { db } from './db.ts';
import type {
  CustomDesignRequestRecord,
  CustomDesignRequestStatus,
  FashionDepartment,
  FashionExperienceConfig,
  FashionSectionConfig,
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
  if (clean.startsWith('/uploads/') || clean.startsWith('/src/assets/') || clean.startsWith('/brand/')) return true;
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

export function mapTailorDesign(row: Record<string, unknown>): TailorDesignRecord {
  let images: string[] = [];
  try {
    const parsed = JSON.parse(String(row.images_json || '[]')) as unknown[];
    if (Array.isArray(parsed)) {
      images = parsed.map((x) => String(x)).filter(Boolean);
    }
  } catch {
    images = [];
  }
  return {
    id: Number(row.id),
    designCode: String(row.design_code),
    title: String(row.title),
    tailorStaffId: row.tailor_staff_id ? Number(row.tailor_staff_id) : null,
    tailorName: String(row.tailor_name || ''),
    description: String(row.description || ''),
    fabricInfo: String(row.fabric_info || ''),
    department: (row.department === 'Mens' ? 'Mens' : 'Womens') as FashionDepartment,
    dressType: String(row.dress_type || ''),
    startingPrice: Number(row.starting_price || 0),
    stitchingCharges: Number(row.stitching_charges || 0),
    estimatedDeliveryDays: Number(row.estimated_delivery_days || 10),
    customizationAvailable: Boolean(row.customization_available),
    images,
    approvalStatus: (['pending', 'approved', 'rejected'].includes(String(row.approval_status))
      ? String(row.approval_status)
      : 'pending') as TailorDesignApprovalStatus,
    approvalNotes: String(row.approval_notes || ''),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function generateTailorDesignCode(): string {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ZKT-${rand}`;
}

export function mapTailorDesignBooking(row: Record<string, unknown>): TailorDesignBookingRecord {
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

  return {
    id: Number(row.id),
    bookingNumber: String(row.booking_number),
    tailorDesignId: Number(row.tailor_design_id),
    designTitle: String(row.design_title || 'Tailor Design'),
    tailorName: String(row.tailor_name || 'Atelier Master Tailor'),
    userId: Number(row.user_id),
    customerName: String(row.customer_name || ''),
    customerEmail: String(row.customer_email || ''),
    customerPhone: String(row.customer_phone || ''),
    colorPreference: String(row.color_preference || ''),
    measurements,
    specialInstructions: String(row.special_instructions || ''),
    totalPrice: Number(row.total_price || 0),
    estimatedDeliveryDays: Number(row.estimated_delivery_days || 10),
    status: (['Requested', 'Confirmed', 'In Stitching', 'Completed', 'Cancelled'].includes(
      String(row.status)
    )
      ? String(row.status)
      : 'Requested') as TailorDesignBookingRecord['status'],
    adminNotes: String(row.admin_notes || ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function generateTailorBookingNumber(): string {
  const stamp = Date.now().toString().slice(-6);
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `ZK-TB-${stamp}-${rand}`;
}
