import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import { db, generateUnique7DigitOrderNumber, UPLOAD_ROOT } from './db.ts';
import {
  ADMIN_SESSION_COOKIE_NAME,
  CUSTOMER_SESSION_COOKIE_NAME,
  clearAdminSessionCookie,
  clearCustomerSessionCookie,
  PRIMARY_ADMIN_EMAIL,
  consumeAdminPasswordResetToken,
  createAdminPasswordResetToken,
  extractBearerJti,
  getAdminSetupState,
  getAdminUserFromSessionCookie,
  getAuthorizedAdminEmail,
  getCustomerUserFromSessionCookie,
  hashEnvSecretFingerprint,
  hashPassword,
  isAuthorizedAdminEmail,
  isEnvAdminActive,
  isStrongAdminPassword,
  normalizeEnvEmail,
  normalizeEnvSecret,
  optionalAuth,
  requireAdmin,
  requireAuth,
  requireDriver,
  requirePermission,
  revokeAllAdminSessions,
  revokeSessionFromToken,
  setAdminSessionCookie,
  setCustomerSessionCookie,
  signAuthToken,
  signMfaChallengeToken,
  verifyAuthToken,
  verifyMeasurementToken,
  verifyMfaChallengeToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import { getAdminMfaStatus, verifyAdminMfaLoginCode } from './mfa.ts';
import { hashClientIp } from './logger.ts';
import { matchesImageMagicBytesForMime } from './security.ts';
import {
  checkAdminLoginLockout,
  clearAdminLoginFailures,
  recordAdminLoginFailure,
  recordCustomerLoginFailure,
  recordSecurityEvent,
} from './securityEvents.ts';
import {
  normalizePhoneNumber,
  type NormalizedPhone,
} from './smsOtp.ts';
import {
  getProductCompletedSalesCountsMap,
  getProductSalesCountsMap,
  getUnlockedProductIdsForCustomerOrSession,
  hydrateProduct,
  isProductUnlockedForCustomerOrSession,
  slugify,
} from './catalog.ts';
import { resolveDepartmentGender } from '../shared/gender.ts';
import { calculatePromisedDeliveryDeadline } from '../shared/deliveryGuarantee.ts';
import {
  ALLOWED_DELIVERY_CITY,
  ALLOWED_DELIVERY_STATE,
  UNSUPPORTED_DELIVERY_AREA_MESSAGE,
  validateCheckoutAddress,
  validateDeliveryCoordinates,
} from '../shared/checkoutValidation.ts';
import {
  registerDeliveryAreaRoutes,
  validateHyderabadDeliveryArea,
} from './deliveryAreas.ts';
import {
  extractPublicClientIp,
  normalizePublicIp,
} from './ipUtils.ts';
import { registerIpTutorialVideoRoutes } from './ipTutorialVideo.ts';
import { registerGpsTutorialVideoRoutes } from './gpsTutorialVideo.ts';
import { MAX_UPLOAD_FILE_BYTES, MAX_UPLOAD_SIZE_ERROR } from '../shared/mediaUpload.ts';
import {
  handleDirectBinaryUpload,
  handleLegacyBase64ImageUpload,
  recordMediaAttachmentSafe,
  registerAttachmentRecorder,
  registerMultipartFinalizer,
  registerMultipartUploadRoutes,
  type SavedMediaFileInfo,
} from './mediaUploadEngine.ts';
import {
  buildDeliveryGuaranteeOrderSummary,
  evaluateAndApplyDelayedDeliveryBenefits,
} from './deliveryGuaranteeService.ts';
import {
  calculateCartUnlockDiscountForLine,
  calculateDinoCartDiscountForCaller,
  redeemCartUnlockRewardForOrder,
  redeemDinoCartRewardForOrderAtomic,
} from './cartUnlockService.ts';
import {
  calculateCustomerPriceBreakdown,
  calculateReturnRefundBreakdown,
  computeProductCostSummary,
  DEFAULT_PRICING_STRUCTURE,
  evaluateCouponDiscount,
  getAllPricingRules,
  getTaxRegistrationConfig,
  saveTaxRegistrationConfig,
} from './pricing.ts';
import {
  bindGuestMysterySessionToUser,
  buildCustomerMysterySessionResponse,
  buildTailorDesignMysterySessionResponse,
} from './mysteryService.ts';
import { bindGuestCartUnlockRecordsToUser } from './cartUnlockService.ts';
import { registerSmartAdminAndTaskRoutes } from './smartRoutes.ts';
import { registerPreRequestRoutes } from './preRequest.ts';
import { registerSystemAdminRoutes } from './systemRoutes.ts';
import { mirrorSupportEnquiryToSupabase } from './supabaseClient.ts';
import {
  fetchOrdersFromSupabase,
  mirrorOrderStatusToSupabase,
  syncOrderToSupabaseById,
} from './supabaseOrders.ts';
import {
  applyCustomerDateFilters,
  buildCustomersCsv,
  getActiveCustomerSessionCountsMap,
  getAdminHomeUserAnalyticsOverview,
  getCustomerDashboardStats,
  getTrackedLoginCountsMap,
  initiateCustomerPasswordReset,
  listCustomerLoginHistory,
  markCustomerSessionEnded,
  recordCustomerLoginEvent,
  requestCustomerSelfPasswordReset,
} from './customerAnalytics.ts';
import {
  getCustomerSecurityAlertById,
  listCustomerSecurityAlerts,
  recordCustomerAccountPasswordFailure,
  resetCustomerAccountFailureCounter,
  updateCustomerSecurityAlertStatus,
  type SecurityAlertStatus,
} from './loginSecurityAlerts.ts';
import {
  addSalaryAdjustment,
  ALLOWED_JOB_ROLES,
  ALLOWED_PARCEL_STATUSES,
  assignParcelToStaff,
  createBusinessExpense,
  createOrSyncParcelForOrder,
  createStaff,
  createSupplier,
  generateUniqueProductCode,
  getCompanyFinancialSummary,
  getMonthlyEmployeeReports,
  getParcelDetail,
  getStaffById,
  getStaffByUserId,
  listBusinessAuditLogs,
  listDeliveryAssignments,
  listParcels,
  listSalaryRecords,
  listStaff,
  listSuppliers,
  logBusinessAudit,
  markBusinessExpensePaid,
  recalculateAllStaffSalaries,
  recalculateSalaryRecord,
  recordSalaryPayment,
  resetStaffPassword,
  resolveOrCreateSupplierForProduct,
  StaffValidationError,
  updateParcelStatus,
  updateStaff,
  updateSupplier,
} from './business.ts';
import {
  ALL_PERMISSION_KEYS,
  createSupportTicket,
  getEmployeeMonitoringSummaries,
  getRoleDisplayName,
  listRolePermissions,
  listStaffActivityLogs,
  listStitchingTasks,
  listSupportTickets,
  logStaffActivity,
  PERMISSION_METADATA,
  STAFF_PORTAL_ROLE_KEYS,
  updateRolePermissions,
  updateStitchingTask,
  updateSupportTicket,
} from './rbac.ts';
import { getCodPaymentConfig } from './payments.ts';
import {
  buildManualWhatsAppUrl,
  dispatchCustomMeasurementWhatsApp,
  getWhatsAppConfigStatus,
} from './whatsapp.ts';
import {
  getResendConfigStatus,
  sendAdminOrderEmailNotification,
  sendAdminPasswordResetEmail,
  type AdminEmailEventType,
} from './email.ts';
import {
  buildDynamicHomepageSections,
  getAllBannersForAdmin,
  getAllCouponsForAdmin,
  getAllOffersForAdmin,
  getBannerById,
  getCouponById,
  getLiveBannersForStorefront,
  getLiveCouponsForStorefront,
  getOfferById,
  getPriceCapForOffer,
  isSafeBannerUrl,
  parseOfferDateMs,
  previewOfferProductPrice,
  validateBannerInput,
  validateCouponInput,
  validateOfferInput,
} from './offers.ts';
import {
  computeOrderItemEligibility,
  generateReturnNumber,
  getAdminReturnsDashboard,
  getCustomerReturnRequests,
  getDriverPickupDashboard,
  getExchangeStockOptionsForOrderItem,
  hydrateReturnRequest,
  isSafeReturnImageUrl,
  recordCustomerReturnNotification,
  RETURN_REASON_CATALOG,
  computeThreeCalendarDayDeadline,
} from './returns.ts';
import {
  generateCustomDesignRequestNumber,
  generateTailorBookingNumber,
  generateTailorDesignCode,
  getFashionExperienceConfig,
  isSafeAssetOrUploadUrl,
  listFashionSections,
  mapCustomDesignRequest,
  mapTailorDesign,
  mapTailorDesignBooking,
  saveFashionExperienceConfig,
  STITCH_REQUEST_STATUSES,
} from './fashion.ts';
import type {
  Address,
  BrandIdentityConfig,
  CartItemInput,
  CustomerNotificationItem,
  CustomerPreferences,
  CustomerRewardsSummary,
  CustomerUsedCoupon,
  CustomDesignRequestStatus,
  LanguageCode,
  ParcelStatus,
  PermissionKey,
  PreferredPaymentMethod,
  ProductType,
  ReturnReasonCode,
  StitchRequestStatus,
  ReturnRequestType,
  SalaryPaymentMethod,
  StaffJobRole,
  StaffPaymentType,
  StaffPortalRoleKey,
  StitchingTaskStatus,
  SupportTicketCategory,
  SupportTicketStatus,
} from '../shared/types.ts';
import {
  createVerifiedReview,
  deleteAdminReview,
  getCustomerReviewsByOrderItemIds,
  getPersonalizedRecommendations,
  getProductReviewsData,
  getSupportCenterSettings,
  listAdminReviews,
  listOrderStatusHistory,
  moderateReview,
  recordOrderStatusHistory,
  recordProductView,
  saveSupportCenterSettings,
  setManualOrderStatus,
  updateVerifiedReview,
} from './featureService.ts';
import {
  InsufficientStockError,
  addStockArrival,
  findExistingOrderByIdempotencyKey,
  getAdminInventoryOverview,
  getLiveProductStock,
  logInventoryMovement,
  normalizeIdempotencyKey,
  reserveReadyStockLine,
  setSizeInventory,
  syncVariantOutOfStockFlag,
} from './inventoryService.ts';

function parseJsonObject(raw: unknown): Record<string, unknown> {
  try {
    const parsed = JSON.parse(String(raw || '{}'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function normalizeVariantColorHex(raw: unknown): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
    const chars = trimmed.slice(1).split('');
    return `#${chars.map((c) => `${c}${c}`).join('')}`.toUpperCase();
  }
  return null;
}

function isSafeVariantImageUrl(url: string): boolean {
  const clean = url.trim();
  if (!clean) return false;
  if (!clean.includes('..') && clean.startsWith('/brand/')) return true;
  return isSafeBannerUrl(clean);
}

function sanitizeVariantPayload(raw: Record<string, unknown>, isCreate: boolean): {
  error?: string;
  colorName?: string;
  colorHex?: string;
  priceAdjustment?: number;
  isEnabled?: number;
  isOutOfStock?: number;
  sortOrder?: number;
  images?: string[];
  inventory?: Array<{ sizeCode: string; stockQty: number; sku: string; isEnabled: boolean }>;
} {
  const colorName = raw.colorName !== undefined ? String(raw.colorName).trim() : isCreate ? '' : undefined;

  let colorHex: string | undefined;
  if (raw.colorHex !== undefined || isCreate) {
    const parsedHex = normalizeVariantColorHex(raw.colorHex ?? (isCreate ? '#141413' : ''));
    if (!parsedHex) {
      return { error: 'Please select a valid colour hex value (e.g. #141413).' };
    }
    colorHex = parsedHex;
  }

  let images: string[] | undefined;
  if (Array.isArray(raw.images)) {
    images = [];
    for (const imgEntry of raw.images) {
      const url = String(imgEntry || '').trim();
      if (!url) continue;
      if (!isSafeVariantImageUrl(url)) {
        return { error: 'Each colour image must be a valid uploaded asset path or http(s) URL.' };
      }
      images.push(url);
    }
  } else if (isCreate) {
    images = [];
  }

  let inventory: Array<{ sizeCode: string; stockQty: number; sku: string; isEnabled: boolean }> | undefined;
  if (Array.isArray(raw.inventory)) {
    inventory = [];
    const seen = new Set<string>();
    for (const entry of raw.inventory as Array<Record<string, unknown>>) {
      const cleanSize = String(entry.sizeCode || '').trim();
      if (!cleanSize) continue;
      const dedupeKey = cleanSize.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const qtyNum = Number(entry.stockQty);
      if (!Number.isFinite(qtyNum) || !Number.isInteger(qtyNum) || qtyNum < 0) {
        return { error: `Stock quantity for size ${cleanSize} must be a whole number (0 or greater).` };
      }
      inventory.push({
        sizeCode: cleanSize,
        stockQty: qtyNum,
        sku: String(entry.sku || '').trim(),
        isEnabled: entry.isEnabled === undefined ? true : Boolean(entry.isEnabled),
      });
    }
  } else if (isCreate) {
    inventory = [];
  }

  return {
    colorName,
    colorHex,
    priceAdjustment:
      raw.priceAdjustment !== undefined ? (Number.isFinite(Number(raw.priceAdjustment)) ? Number(raw.priceAdjustment) : 0) : undefined,
    isEnabled: raw.isEnabled !== undefined ? (raw.isEnabled === false ? 0 : 1) : isCreate ? 1 : undefined,
    isOutOfStock: raw.isOutOfStock !== undefined ? (raw.isOutOfStock === true ? 1 : 0) : isCreate ? 0 : undefined,
    sortOrder: raw.sortOrder !== undefined ? Math.max(0, Math.floor(Number(raw.sortOrder) || 0)) : isCreate ? 0 : undefined,
    images,
    inventory,
  };
}

class CheckoutValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function getRequestTaskSessionKey(req: Request): string {
  const headerVal = req.headers['x-zenze-task-session'];
  if (typeof headerVal === 'string' && headerVal.trim()) return headerVal.trim();
  const qSess = req.query.sessionKey;
  if (typeof qSess === 'string' && qSess.trim()) return qSess.trim();
  const qVis = req.query.visitorKey;
  if (typeof qVis === 'string' && qVis.trim()) return qVis.trim();
  return '';
}

function parseFiniteCoord(raw: unknown): number | null {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function extractOrderGpsFields(
  orderRow: Record<string, unknown>,
  parsedAddr: Record<string, unknown>
): {
  deliveryLatitude: number | null;
  deliveryLongitude: number | null;
  deliveryLocationAccuracyM: number | null;
  deliveryLocationCapturedAt: string | null;
} {
  const lat =
    parseFiniteCoord(orderRow.delivery_latitude) ??
    parseFiniteCoord(parsedAddr.deliveryLatitude);
  const lng =
    parseFiniteCoord(orderRow.delivery_longitude) ??
    parseFiniteCoord(parsedAddr.deliveryLongitude);
  const validPair =
    lat !== null &&
    lng !== null &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0);
  const acc =
    parseFiniteCoord(orderRow.delivery_location_accuracy_m) ??
    parseFiniteCoord(parsedAddr.deliveryLocationAccuracyM);
  const captured = String(
    orderRow.delivery_location_captured_at ?? parsedAddr.deliveryLocationCapturedAt ?? ''
  ).trim();
  return {
    deliveryLatitude: validPair ? lat : null,
    deliveryLongitude: validPair ? lng : null,
    deliveryLocationAccuracyM: validPair && acc !== null && acc >= 0 ? acc : null,
    deliveryLocationCapturedAt: validPair && captured ? captured : null,
  };
}

function mapAddressRow(row: Record<string, unknown>): Address {
  const lat = parseFiniteCoord(row.delivery_latitude);
  const lng = parseFiniteCoord(row.delivery_longitude);
  const validPair =
    lat !== null &&
    lng !== null &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0);
  const acc = parseFiniteCoord(row.delivery_location_accuracy_m);
  const capturedAt = String(row.delivery_location_captured_at || '').trim();
  return {
    id: Number(row.id),
    label: String(row.label || 'Home'),
    fullName: String(row.full_name || ''),
    phone: String(row.phone || ''),
    line1: String(row.line1 || ''),
    line2: String(row.line2 || ''),
    city: String(row.city || ''),
    state: String(row.state || ''),
    postalCode: String(row.postal_code || ''),
    country: String(row.country || 'India'),
    distanceKm: Number(row.distance_km ?? 12),
    isDefault: Boolean(row.is_default),
    deliveryLatitude: validPair ? lat : null,
    deliveryLongitude: validPair ? lng : null,
    deliveryLocationAccuracyM: validPair && acc !== null && acc >= 0 ? acc : null,
    deliveryLocationCapturedAt: validPair && capturedAt ? capturedAt : null,
  };
}

function ensureCustomerPreferences(userId: number, fullName: string, phone: string): CustomerPreferences {
  let row = db
    .prepare(
      `SELECT preferred_language, preferred_payment_method, notify_order_updates, notify_promotions
       FROM customers WHERE user_id = ?`
    )
    .get(userId) as Record<string, unknown> | undefined;

  if (!row) {
    db.prepare(
      `INSERT INTO customers (user_id, full_name, phone, whatsapp_number) VALUES (?, ?, ?, ?)`
    ).run(userId, fullName, phone, phone);
    return {
      preferredLanguage: 'en',
      preferredPaymentMethod: 'cod',
      notifyOrderUpdates: true,
      notifyPromotions: true,
    };
  }

  const lang = String(row.preferred_language || 'en');

  return {
    preferredLanguage: (['en', 'te', 'hi'].includes(lang) ? lang : 'en') as LanguageCode,
    preferredPaymentMethod: 'cod',
    notifyOrderUpdates: row.notify_order_updates === undefined ? true : Boolean(row.notify_order_updates),
    notifyPromotions: row.notify_promotions === undefined ? true : Boolean(row.notify_promotions),
  };
}

function getAppBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl && envUrl !== 'MY_APP_URL') return envUrl;
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function getWebsiteSettings(): Record<string, unknown> {
  const row = db
    .prepare(`SELECT value_json FROM admin_settings WHERE key = 'website_settings'`)
    .get() as { value_json: string } | undefined;
  if (!row) return { brandName: 'ZENZE', tagline: 'STYLE WITHOUT LIMITS.' };
  try {
    return JSON.parse(row.value_json) as Record<string, unknown>;
  } catch {
    return { brandName: 'ZENZE', tagline: 'STYLE WITHOUT LIMITS.' };
  }
}

const DEFAULT_BRAND_IDENTITY_CONFIG: BrandIdentityConfig = {
  brandName: 'ZENZE',
  tagline: 'STYLE WITHOUT LIMITS.',
  subTagline: 'Crafted Couture & Modern Ready-to-Wear',
  logoVersion: 'zenze-v1-monochrome',
  primaryLogoLight: '/brand/zenze-primary-black.svg',
  primaryLogoDark: '/brand/zenze-primary-white.svg',
  secondaryLogoLight: '/brand/zenze-secondary-black.svg',
  secondaryLogoDark: '/brand/zenze-secondary-white.svg',
  simplifiedLogoLight: '/brand/zenze-simplified-black.svg',
  simplifiedLogoDark: '/brand/zenze-simplified-white.svg',
  submarkLogoLight: '/brand/zenze-submark-black.svg',
  submarkLogoDark: '/brand/zenze-submark-white.svg',
  faviconUrl: '/brand/favicon.svg',
  supportEmail: 'concierge@zenze.fashion',
  footerHeritageLine: 'ZENZE · Modern Black & White Couture',
};

function getBrandIdentityConfig(): BrandIdentityConfig {
  const row = db
    .prepare(`SELECT value_json, updated_at FROM admin_settings WHERE key = 'brand_identity'`)
    .get() as { value_json: string; updated_at?: string } | undefined;
  if (!row) return { ...DEFAULT_BRAND_IDENTITY_CONFIG };
  try {
    const parsed = JSON.parse(row.value_json) as Partial<BrandIdentityConfig>;
    return {
      ...DEFAULT_BRAND_IDENTITY_CONFIG,
      ...parsed,
      updatedAt: row.updated_at || parsed.updatedAt,
    };
  } catch {
    return { ...DEFAULT_BRAND_IDENTITY_CONFIG };
  }
}

function saveBrandIdentityConfig(input: Partial<BrandIdentityConfig>): BrandIdentityConfig {
  const current = getBrandIdentityConfig();
  const safeLogo = (val: unknown, fallback: string): string => {
    if (typeof val !== 'string') return fallback;
    const clean = val.trim();
    if (!clean) return fallback;
    return isSafeAssetOrUploadUrl(clean) ? clean : fallback;
  };
  const nextVersion =
    input.logoVersion === 'zenze-v1-inverted' ||
    input.logoVersion === 'custom' ||
    input.logoVersion === 'zenze-v1-monochrome'
      ? input.logoVersion
      : current.logoVersion;

  const merged: BrandIdentityConfig = {
    brandName: String(input.brandName ?? current.brandName).trim().slice(0, 48) || 'ZENZE',
    tagline: String(input.tagline ?? current.tagline).trim().slice(0, 120) || 'STYLE WITHOUT LIMITS.',
    subTagline: String(input.subTagline ?? current.subTagline).trim().slice(0, 140),
    logoVersion: nextVersion,
    primaryLogoLight: safeLogo(input.primaryLogoLight, current.primaryLogoLight),
    primaryLogoDark: safeLogo(input.primaryLogoDark, current.primaryLogoDark),
    secondaryLogoLight: safeLogo(input.secondaryLogoLight, current.secondaryLogoLight),
    secondaryLogoDark: safeLogo(input.secondaryLogoDark, current.secondaryLogoDark),
    simplifiedLogoLight: safeLogo(input.simplifiedLogoLight, current.simplifiedLogoLight),
    simplifiedLogoDark: safeLogo(input.simplifiedLogoDark, current.simplifiedLogoDark),
    submarkLogoLight: safeLogo(input.submarkLogoLight, current.submarkLogoLight),
    submarkLogoDark: safeLogo(input.submarkLogoDark, current.submarkLogoDark),
    faviconUrl: safeLogo(input.faviconUrl, current.faviconUrl),
    supportEmail: String(input.supportEmail ?? current.supportEmail).trim().slice(0, 100) || 'concierge@zenze.fashion',
    footerHeritageLine:
      String(input.footerHeritageLine ?? current.footerHeritageLine).trim().slice(0, 140) ||
      'ZENZE · Modern Black & White Couture',
    updatedAt: new Date().toISOString(),
  };

  db.prepare(
    `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES ('brand_identity', ?, datetime('now'))`
  ).run(JSON.stringify(merged));

  const ws = getWebsiteSettings();
  const syncedWs = {
    ...ws,
    brandName: merged.brandName,
    tagline: merged.tagline,
    supportEmail: merged.supportEmail,
  };
  db.prepare(
    `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES ('website_settings', ?, datetime('now'))`
  ).run(JSON.stringify(syncedWs));

  return merged;
}

export function registerApiRoutes(app: Express): void {
  // Wire non-blocking attachment metadata persistence into the shared upload engine
  registerAttachmentRecorder((input) => {
    const mediaType =
      input.mediaType === 'video' || input.mediaType === 'document' || input.mediaType === 'other'
        ? input.mediaType
        : 'image';
    db.prepare(
      `INSERT INTO media_attachments (
        user_id, uploader_role, category, entity_type, entity_id,
        storage_provider, storage_bucket, storage_path, url,
        original_name, mime_type, media_type, file_size
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      input.userId ?? null,
      String(input.uploaderRole || 'customer').slice(0, 32),
      String(input.category || 'general').slice(0, 64),
      String(input.entityType || '').slice(0, 64),
      input.entityId != null ? String(input.entityId).slice(0, 64) : '',
      String(input.storageProvider || 'local').slice(0, 32),
      String(input.storageBucket || 'product-media').slice(0, 64),
      String(input.storagePath || '').slice(0, 260),
      String(input.url || '').slice(0, 500),
      String(input.originalName || '').slice(0, 200),
      String(input.mimeType || '').slice(0, 120),
      mediaType,
      Math.max(0, Number(input.fileSize || 0))
    );
  });

  const largeJsonParser = express.json({ limit: '20mb' });
  const defaultJsonParser = express.json({ limit: '2mb' });
  const LARGE_PAYLOAD_PATH_RE = /upload|\/admin\/products|\/advertisements|\/pre-request|\/custom-designs|\/tailor|\/returns|\/reviews/i;
  app.use((req, res, next) => {
    if (LARGE_PAYLOAD_PATH_RE.test(req.path)) {
      largeJsonParser(req, res, next);
    } else {
      defaultJsonParser(req, res, next);
    }
  });
  app.use('/uploads', (req: Request, res: Response, next) => {
    try {
      const requestedName = path.basename(decodeURIComponent(req.path || ''));
      if (!requestedName || requestedName.includes('\0') || requestedName.startsWith('.')) {
        res.status(404).end();
        return;
      }
      const mediaUrl = `/uploads/${requestedName}`;
      const publishedRef = db
        .prepare(
          `SELECT 1 AS ok
             FROM product_images pi
             JOIN products p ON p.id = pi.product_id
            WHERE pi.image_url = ? AND p.is_published = 1
           UNION
           SELECT 1 AS ok
             FROM variant_images vi
             JOIN product_variants pv ON pv.id = vi.variant_id
             JOIN products p ON p.id = pv.product_id
            WHERE vi.image_url = ? AND p.is_published = 1
           LIMIT 1`
        )
        .get(mediaUrl, mediaUrl) as { ok?: number } | undefined;
      if (!publishedRef?.ok) {
        const unpublishedRef = db
          .prepare(
            `SELECT 1 AS ok
               FROM product_images pi
               JOIN products p ON p.id = pi.product_id
              WHERE pi.image_url = ? AND p.is_published = 0
             UNION
             SELECT 1 AS ok
               FROM variant_images vi
               JOIN product_variants pv ON pv.id = vi.variant_id
               JOIN products p ON p.id = pv.product_id
              WHERE vi.image_url = ? AND p.is_published = 0
             LIMIT 1`
          )
          .get(mediaUrl, mediaUrl) as { ok?: number } | undefined;
        if (unpublishedRef?.ok) {
          const authHeader = String(req.headers.authorization || '');
          const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
          const bearerPayload = bearerToken ? verifyAuthToken(bearerToken) : null;
          const cookieSession = getAdminUserFromSessionCookie(req);
          const isAuthorizedAdmin =
            (bearerPayload && (bearerPayload.role === 'admin' || bearerPayload.role === 'staff')) ||
            (cookieSession &&
              cookieSession.user.role === 'admin' &&
              isAuthorizedAdminEmail(cookieSession.user.email));
          if (!isAuthorizedAdmin) {
            res.status(404).end();
            return;
          }
        }
      }
    } catch {
      // Allow static handler to handle unexpected decode errors safely
    }
    next();
  });
  app.use('/uploads', express.static(UPLOAD_ROOT, {
    dotfiles: 'deny',
    maxAge: '7d',
    acceptRanges: true,
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; img-src 'self'; media-src 'self'; sandbox"
      );
    },
  }));

  const resolveDirectOrderUserId = (authUser?: AuthenticatedRequest['user']): number => {
    if (authUser?.id && Number(authUser.id) > 0) {
      return Number(authUser.id);
    }
    const existingGuest = db
      .prepare(`SELECT id FROM users WHERE LOWER(email) = 'guest-direct@zenze.fashion' LIMIT 1`)
      .get() as { id: number } | undefined;
    if (existingGuest?.id) {
      return Number(existingGuest.id);
    }
    const lockedHash = `locked:${crypto.randomBytes(32).toString('hex')}`;
    const info = db
      .prepare(
        `INSERT INTO users (email, name, phone, password_hash, role, is_active)
         VALUES ('guest-direct@zenze.fashion', 'ZENZE Direct Order Guest', '', ?, 'customer', 0)`
      )
      .run(lockedHash);
    return Number(info.lastInsertRowid);
  };

  // ==================== PUBLIC STOREFRONT ====================
  app.get('/api/storefront/init', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const settings = getWebsiteSettings();
    const supportSettings = getSupportCenterSettings();
    settings.supportPhone = supportSettings.isCallable ? supportSettings.supportPhone : '';
    const categories = db
      .prepare(`SELECT * FROM categories WHERE is_active = 1 ORDER BY display_order ASC, id ASC`)
      .all()
      .map((c) => ({
        id: Number(c.id),
        name: String(c.name),
        slug: String(c.slug),
        description: String(c.description),
        parentSection: String(c.parent_section),
        imageUrl: String(c.image_url || ''),
        displayOrder: Number(c.display_order),
        isActive: Boolean(c.is_active),
      }));

    const sizes = db.prepare(`SELECT * FROM sizes ORDER BY sort_order ASC`).all().map((s) => ({
      code: String(s.code),
      label: String(s.label),
      chestIn: String(s.chest_in),
      waistIn: String(s.waist_in),
      hipIn: String(s.hip_in),
    }));

    const prodRows = db
      .prepare(
        `SELECT p.* FROM products p
         JOIN categories c ON c.id = p.category_id
         WHERE p.is_published = 1 AND c.is_active = 1
         ORDER BY p.is_trending DESC, p.created_at DESC`
      )
      .all();
    const salesMap = getProductSalesCountsMap();
    const completedSalesMap = getProductCompletedSalesCountsMap();
    const taskSessionKey = getRequestTaskSessionKey(req);
    if (req.user?.id && taskSessionKey) {
      bindGuestMysterySessionToUser(taskSessionKey, req.user.id);
    }
    const unlockedProductIds = getUnlockedProductIdsForCustomerOrSession({
      userId: req.user?.id ?? null,
      sessionKey: taskSessionKey,
    });
    const products = prodRows.map((r) => hydrateProduct(r, false, salesMap, unlockedProductIds, completedSalesMap));
    const paymentGateway = getCodPaymentConfig();
    const { sections: offerSections, activeOffers, promoBanners } = buildDynamicHomepageSections(products);
    const homepageBanners = getLiveBannersForStorefront();
    const activeCoupons = getLiveCouponsForStorefront();
    const fashionConfig = getFashionExperienceConfig();
    const brandIdentity = getBrandIdentityConfig();
    const fashionSections = listFashionSections(true);
    const tailorDesignRows = db
      .prepare(
        `SELECT * FROM tailor_designs WHERE approval_status = 'approved' AND is_active = 1 ORDER BY id DESC`
      )
      .all() as Array<Record<string, unknown>>;
    const tailorDesigns = tailorDesignRows.map((r) => mapTailorDesign(r));
    const taxConfig = getTaxRegistrationConfig();
    const activeRules = getAllPricingRules().filter((r) => r.isEnabled && r.amount > 0);
    const pricingAddons = {
      hasPremiumPackaging: activeRules.some((r) => r.ruleType === 'premium_packaging' || r.ruleType === 'packaging'),
      hasUrgentStitching: activeRules.some((r) => r.ruleType === 'urgent_stitching'),
    };

    res.json({
      settings,
      supportSettings,
      brandIdentity,
      categories,
      sizes,
      products,
      offerSections,
      activeOffers,
      promoBanners,
      homepageBanners,
      activeCoupons,
      fashionConfig,
      fashionSections,
      tailorDesigns,
      taxConfig,
      pricingAddons,
      paymentGateway,
    });
  });

  app.get('/api/support-settings', (_req: Request, res: Response) => {
    res.json({ supportSettings: getSupportCenterSettings() });
  });

  app.get('/api/offers/active', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const prodRows = db
      .prepare(`SELECT * FROM products WHERE is_published = 1 ORDER BY is_trending DESC, created_at DESC`)
      .all();
    const salesMap = getProductSalesCountsMap();
    const unlockedIds = getUnlockedProductIdsForCustomerOrSession({
      userId: req.user?.id ?? null,
      sessionKey: getRequestTaskSessionKey(req),
    });
    const products = prodRows.map((r) => hydrateProduct(r, false, salesMap, unlockedIds));
    const data = buildDynamicHomepageSections(products);
    res.json(data);
  });

  app.get('/api/girls/categories/:slug', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const catRow = db
      .prepare(`SELECT * FROM categories WHERE LOWER(slug) = LOWER(?) AND is_active = 1 LIMIT 1`)
      .get(slug) as Record<string, unknown> | undefined;
    if (!catRow || resolveDepartmentGender(String(catRow.parent_section || '')) !== 'Girls') {
      res.status(404).json({ error: 'Girls category not found.' });
      return;
    }
    const category = {
      id: Number(catRow.id),
      name: String(catRow.name),
      slug: String(catRow.slug),
      description: String(catRow.description || ''),
      parentSection: String(catRow.parent_section),
      imageUrl: String(catRow.image_url || ''),
      displayOrder: Number(catRow.display_order || 0),
      isActive: Boolean(catRow.is_active),
    };
    if (category.slug === 'stitching-dresses') {
      const designRows = db
        .prepare(
          `SELECT * FROM tailor_designs
           WHERE department = 'Womens' AND approval_status = 'approved' AND is_active = 1
           ORDER BY id DESC`
        )
        .all() as Array<Record<string, unknown>>;
      res.json({
        category,
        products: [],
        designs: designRows.map((r) => mapTailorDesign(r)),
      });
      return;
    }
    let rows = db
      .prepare(
        `SELECT p.* FROM products p
         WHERE p.category_id = ? AND p.is_published = 1
         ORDER BY p.is_demo ASC, p.is_trending DESC, p.created_at DESC, p.id DESC`
      )
      .all(category.id);

    if (rows.length === 0) {
      const fallbackMap: Record<string, { slugs: string[]; keywords: string[] }> = {
        'western-dresses': {
          slugs: ['womens-dresses-party', 'tailored-evening', 'maxi-dresses'],
          keywords: ['dress', 'maxi', 'midi', 'wrap'],
        },
        'tops-bottom-wear': {
          slugs: ['womens-coord-tops', 'womens-shirts-jeans-trousers', 'co-ord-sets'],
          keywords: ['top', 'shirt', 'trouser', 'jean', 'co-ord'],
        },
        'bridal-lehengas': {
          slugs: ['lehengas'],
          keywords: ['lehenga'],
        },
        'tailored-evening': {
          slugs: ['party-wear', 'womens-dresses-party'],
          keywords: ['anarkali', 'party', 'gown'],
        },
        'draped-saree-gowns': {
          slugs: ['sarees'],
          keywords: ['saree'],
        },
      };
      const fallback = fallbackMap[category.slug];
      if (fallback) {
        const placeholders = fallback.slugs.map(() => '?').join(', ');
        rows = db
          .prepare(
            `SELECT p.* FROM products p
             JOIN categories c ON c.id = p.category_id
             WHERE LOWER(c.slug) IN (${placeholders}) AND p.is_published = 1 AND c.is_active = 1
             ORDER BY p.is_demo ASC, p.is_trending DESC, p.created_at DESC, p.id DESC`
          )
          .all(...fallback.slugs);
      }
    }

    const salesMap = getProductSalesCountsMap();
    const unlockedIds = getUnlockedProductIdsForCustomerOrSession({
      userId: req.user?.id ?? null,
      sessionKey: getRequestTaskSessionKey(req),
    });
    const products = rows.map((r) => hydrateProduct(r, false, salesMap, unlockedIds));
    res.json({ category, products });
  });

  app.get('/api/products', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const type = typeof req.query.type === 'string' ? req.query.type : '';
    const categorySlug = typeof req.query.category === 'string' ? req.query.category : '';
    const section = typeof req.query.section === 'string' ? req.query.section : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const color = typeof req.query.color === 'string' ? req.query.color.trim().toLowerCase() : '';
    const tag = typeof req.query.tag === 'string' ? req.query.tag.trim().toLowerCase() : '';
    const sizeParam =
      typeof req.query.sizes === 'string' && req.query.sizes.trim()
        ? req.query.sizes
        : typeof req.query.size === 'string'
          ? req.query.size
          : '';
    const requestedSizes = sizeParam
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const brandParam =
      typeof req.query.brands === 'string' && req.query.brands.trim()
        ? req.query.brands
        : typeof req.query.brand === 'string'
          ? req.query.brand
          : '';
    const requestedBrands = brandParam
      .split(',')
      .map((b) => b.trim().toLowerCase())
      .filter(Boolean);
    const minPrice =
      req.query.minPrice !== undefined && req.query.minPrice !== '' ? Number(req.query.minPrice) : null;
    const maxPrice =
      req.query.maxPrice !== undefined && req.query.maxPrice !== '' ? Number(req.query.maxPrice) : null;
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'featured';

    let rows = db
      .prepare(`SELECT p.* FROM products p JOIN categories c ON c.id = p.category_id WHERE p.is_published = 1 AND c.is_active = 1`)
      .all();

    if (type === 'ready_to_ship' || type === 'custom_stitching') {
      rows = rows.filter((r) => r.product_type === type);
    }
    if (categorySlug) {
      const cat = db.prepare(`SELECT id FROM categories WHERE slug = ? AND is_active = 1`).get(categorySlug) as
        | { id: number }
        | undefined;
      if (cat) rows = rows.filter((r) => Number(r.category_id) === cat.id);
    }
    if (section) {
      const sectionLower = section.trim().toLowerCase();
      if (['mens', 'men', 'boy', 'boys', 'womens', 'women', 'girl', 'girls', 'kids', 'kid'].includes(sectionLower)) {
        const targetGender = resolveDepartmentGender(sectionLower);
        const allCats = db.prepare(`SELECT id, parent_section FROM categories`).all() as Array<{
          id: number;
          parent_section: string;
        }>;
        const idSet = new Set(
          allCats
            .filter((c) => resolveDepartmentGender(c.parent_section) === targetGender)
            .map((c) => Number(c.id))
        );
        rows = rows.filter((r) => idSet.has(Number(r.category_id)));
      } else {
        const matchingCats = db
          .prepare(`SELECT id FROM categories WHERE LOWER(parent_section) = LOWER(?)`)
          .all(section) as Array<{ id: number }>;
        const idSet = new Set(matchingCats.map((c) => c.id));
        rows = rows.filter((r) => idSet.has(Number(r.category_id)));
      }
    }

    const salesMap = getProductSalesCountsMap();
    const completedSalesMap = getProductCompletedSalesCountsMap();
    const unlockedIds = getUnlockedProductIdsForCustomerOrSession({
      userId: req.user?.id ?? null,
      sessionKey: getRequestTaskSessionKey(req),
    });
    let products = rows.map((r) => hydrateProduct(r, false, salesMap, unlockedIds, completedSalesMap));

    if (search) {
      products = products.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          p.description.toLowerCase().includes(search) ||
          p.collectionName.toLowerCase().includes(search) ||
          (p.brand || '').toLowerCase().includes(search) ||
          p.fabricName.toLowerCase().includes(search) ||
          p.categoryName.toLowerCase().includes(search) ||
          (p.styleTags || []).some((t) => t.toLowerCase().includes(search))
      );
    }
    if (color) {
      products = products.filter((p) =>
        p.variants.some((v) => v.colorName.toLowerCase().includes(color))
      );
    }
    if (tag) {
      products = products.filter((p) => (p.styleTags || []).some((t) => t.toLowerCase() === tag));
    }
    if (requestedBrands.length > 0) {
      const brandSet = new Set(requestedBrands);
      products = products.filter((p) => {
        const cleanBrand = (p.brand || '').trim().toLowerCase();
        return cleanBrand !== '' && brandSet.has(cleanBrand);
      });
    }
    if (requestedSizes.length > 0) {
      const sizeSet = new Set(requestedSizes);
      products = products.filter((p) =>
        p.variants.some(
          (v) =>
            v.isEnabled &&
            !v.isOutOfStock &&
            v.inventory.some(
              (inv) =>
                inv.isEnabled !== false &&
                sizeSet.has(inv.sizeCode.trim().toUpperCase()) &&
                inv.stockQty > 0
            )
        )
      );
    }
    if (minPrice !== null && Number.isFinite(minPrice)) {
      products = products.filter((p) => p.priceBreakdown.unitTotal >= minPrice);
    }
    if (maxPrice !== null && Number.isFinite(maxPrice)) {
      products = products.filter((p) => p.priceBreakdown.unitTotal <= maxPrice);
    }

    const hasVerifiedBestSellers = products.some((p) => (p.completedSalesCount ?? 0) > 0);

    if (sort === 'price_asc') {
      products.sort((a, b) => a.priceBreakdown.unitTotal - b.priceBreakdown.unitTotal);
    } else if (sort === 'price_desc') {
      products.sort((a, b) => b.priceBreakdown.unitTotal - a.priceBreakdown.unitTotal);
    } else if (sort === 'best_sellers' || sort === 'best_selling') {
      if (hasVerifiedBestSellers) {
        products = products
          .filter((p) => (p.completedSalesCount ?? 0) > 0)
          .sort((a, b) => {
            const sa = a.completedSalesCount ?? 0;
            const sb = b.completedSalesCount ?? 0;
            if (sb !== sa) return sb - sa;
            return a.id - b.id;
          });
      } else if (sort === 'best_sellers') {
        products = [];
      }
    } else if (sort === 'low_selling') {
      products.sort((a, b) => {
        const sa = a.unitsSold ?? 0;
        const sb = b.unitsSold ?? 0;
        if (sa !== sb) return sa - sb;
        const ta = Date.parse(a.createdAt || '') || 0;
        const tb = Date.parse(b.createdAt || '') || 0;
        if (tb !== ta) return tb - ta;
        return b.id - a.id;
      });
    } else if (sort === 'newest') {
      products.sort((a, b) => {
        const ta = Date.parse(a.createdAt || '') || 0;
        const tb = Date.parse(b.createdAt || '') || 0;
        if (tb !== ta) return tb - ta;
        return b.id - a.id;
      });
    }

    res.json({ products, hasVerifiedBestSellers });
  });

  app.get('/api/recommendations', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const rawProductId = req.query.productId || req.query.currentProductId;
    const productId = rawProductId ? Number(rawProductId) : null;
    const department = typeof req.query.department === 'string' ? req.query.department.trim() : '';
    const limit = req.query.limit ? Number(req.query.limit) : 4;
    const rawViewed = typeof req.query.viewedIds === 'string' ? req.query.viewedIds : '';
    const viewedIds = rawViewed
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    const visitorKey = String(req.headers['x-zenze-task-session'] || req.query.visitorKey || '').trim();

    const data = getPersonalizedRecommendations({
      currentProductId: productId,
      userId: req.user?.id ?? null,
      visitorKey,
      viewedIds,
      department,
      limit,
    });
    res.json(data);
  });

  app.post('/api/products/:slug/view', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const slug = String(req.params.slug || '');
    const row = db
      .prepare(`SELECT id FROM products WHERE slug = ? AND is_published = 1`)
      .get(slug) as { id: number } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const visitorKey = String(
      (req.body as { visitorKey?: string })?.visitorKey || req.headers['x-zenze-task-session'] || ''
    ).trim();
    recordProductView(Number(row.id), req.user?.id ?? null, visitorKey);
    res.json({ recorded: true });
  });

  app.get('/api/products/:slug/reviews', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const slug = String(req.params.slug || '');
    const row = db
      .prepare(`SELECT id FROM products WHERE slug = ? AND is_published = 1`)
      .get(slug) as { id: number } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const data = getProductReviewsData(Number(row.id), req.user?.id ?? null);
    res.json(data);
  });

  app.post('/api/products/:slug/reviews', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const slug = String(req.params.slug || '');
    const row = db
      .prepare(`SELECT id FROM products WHERE slug = ? AND is_published = 1`)
      .get(slug) as { id: number } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const body = (req.body || {}) as {
      orderItemId?: number;
      rating?: number;
      title?: string;
      comment?: string;
      photoUrls?: string[];
    };
    const result = createVerifiedReview({
      userId: req.user!.id,
      productId: Number(row.id),
      orderItemId: body.orderItemId,
      rating: Number(body.rating),
      title: body.title,
      comment: String(body.comment || ''),
      photoUrls: body.photoUrls,
    });
    if (result.error) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }
    res.status(201).json({
      review: result.review,
      summary: result.summary,
    });
  });

  app.post('/api/reviews/upload-photo', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { dataUrl, fileName } = req.body as { dataUrl?: string; fileName?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Image data is required.' });
      return;
    }
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Only JPEG, PNG, and WebP review photos are permitted.' });
      return;
    }
    const mime = match[1];
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Photo must be non-empty and under 5MB.' });
      return;
    }
    if (!matchesImageMagicBytesForMime(buffer, mime)) {
      recordSecurityEvent({
        eventType: 'invalid_upload_blocked',
        severity: 'warn',
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        ip: req.ip || req.socket.remoteAddress,
        userAgent: String(req.headers['user-agent'] || ''),
        path: req.path,
        detail: `Blocked review photo upload with mismatched content type (${mime}).`,
      });
      res.status(400).json({ error: 'Uploaded file content does not match a valid JPEG, PNG, or WebP image.' });
      return;
    }
    const safePrefix =
      String(fileName || 'review')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 18) || 'review';
    const targetName = `rev-${safePrefix}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const resolvedPath = path.resolve(UPLOAD_ROOT, targetName);
    if (!resolvedPath.startsWith(UPLOAD_ROOT + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
    fs.writeFileSync(resolvedPath, buffer, { mode: 0o640 });
    recordMediaAttachmentSafe({
      userId: req.user?.id ?? null,
      uploaderRole: req.user?.role ?? 'customer',
      category: 'review_photo',
      storageBucket: 'review-photos',
      storagePath: targetName,
      url: `/uploads/${targetName}`,
      originalName: String(fileName || 'review'),
      mimeType: mime,
      mediaType: 'image',
      fileSize: buffer.length,
    });
    res.status(201).json({ url: `/uploads/${targetName}` });
  });

  app.put('/api/reviews/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const reviewId = Number(req.params.id);
    const body = (req.body || {}) as {
      rating?: number;
      title?: string;
      comment?: string;
      photoUrls?: string[];
    };
    const result = updateVerifiedReview({
      reviewId,
      userId: req.user!.id,
      rating: Number(body.rating),
      title: body.title,
      comment: String(body.comment || ''),
      photoUrls: body.photoUrls,
    });
    if (result.error) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }
    res.json({
      review: result.review,
      summary: result.summary,
    });
  });

  app.get('/api/products/:slug', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const slug = String(req.params.slug || '');
    const row = db
      .prepare(`SELECT * FROM products WHERE slug = ? AND is_published = 1`)
      .get(slug) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const salesMap = getProductSalesCountsMap();
    const completedSalesMap = getProductCompletedSalesCountsMap();
    const unlockedIds = getUnlockedProductIdsForCustomerOrSession({
      userId: req.user?.id ?? null,
      sessionKey: getRequestTaskSessionKey(req),
    });
    res.json({ product: hydrateProduct(row, false, salesMap, unlockedIds, completedSalesMap) });
  });

  app.get('/api/products/:slug/stock', (_req: AuthenticatedRequest, res: Response) => {
    const slug = String(_req.params.slug || '').trim();
    const live = getLiveProductStock(slug);
    if (!live) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json(live);
  });

  app.post('/api/pricing/preview', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as {
      items?: CartItemInput[];
      deliveryMode?: 'standard' | 'express';
      distanceKm?: number;
      couponCode?: string;
      includeDelivery?: boolean;
    };
    const items = Array.isArray(body.items) ? body.items : [];
    const deliveryMode = body.deliveryMode === 'express' ? 'express' : 'standard';
    const distanceKm = Number(body.distanceKm) || 10;
    const couponCode = String(body.couponCode || '').trim();
    const allowDelivery = body.includeDelivery !== false;

    if (items.length === 0) {
      res.json({
        items: [],
        subtotal: 0,
        discountTotal: 0,
        couponDiscountTotal: 0,
        couponCode: '',
        couponTitle: '',
        couponError: '',
        packagingTotal: 0,
        convenienceTotal: 0,
        urgentStitchingTotal: 0,
        deliveryTotal: 0,
        taxTotal: 0,
        grandTotal: 0,
        dueNow: 0,
        remainingBalance: 0,
      });
      return;
    }

    let subtotal = 0;
    let discountTotal = 0;
    let cartUnlockDiscountTotal = 0;
    let packagingTotal = 0;
    let convenienceTotal = 0;
    let urgentStitchingTotal = 0;
    let deliveryTotal = 0;
    let taxTotal = 0;
    let grandTotal = 0;
    let dueNow = 0;
    let remainingBalance = 0;

    const itemBreakdowns = items.map((item, idx) => {
      const prod = db
        .prepare(`SELECT * FROM products WHERE id = ? AND is_published = 1`)
        .get(item.productId) as Record<string, unknown> | undefined;
      if (!prod) {
        throw new Error(`Product ${item.productId} not found`);
      }
      const variant = db
        .prepare(`SELECT * FROM product_variants WHERE id = ? AND product_id = ? AND is_enabled = 1`)
        .get(item.variantId, item.productId) as Record<string, unknown> | undefined;

      const prodTasksEnabled = Boolean(prod.tasks_enabled);
      const taskKey = prodTasksEnabled
        ? String(item.taskSessionKey || req.headers['x-zenze-task-session'] || '').trim()
        : '';
      const taskUnlocked =
        prodTasksEnabled &&
        (isProductUnlockedForCustomerOrSession({
          productId: Number(prod.id),
          tasksEnabled: prodTasksEnabled,
          taskCompletionPrice: prod.task_completion_price,
          userId: req.user?.id ?? null,
          sessionKey: taskKey,
        }) ||
          (Boolean(taskKey) &&
            Boolean(
              buildCustomerMysterySessionResponse({
                productRow: prod,
                sessionKey: taskKey,
                userId: req.user?.id ?? null,
              }).unlockedSpecialPrice
            )));

      const breakdown = calculateCustomerPriceBreakdown({
        productId: Number(prod.id),
        productType: prod.product_type as ProductType,
        categoryId: Number(prod.category_id),
        advancePercentage: Number(prod.advance_percentage),
        variantPriceAdjustment: variant ? Number(variant.price_adjustment) : 0,
        quantity: Math.max(1, Number(item.quantity) || 1),
        deliveryMode,
        distanceKm,
        urgentStitching: false,
        premiumPackaging: false,
        includeDelivery: false,
        userId: req.user?.id ?? null,
        taskUnlockedSpecialPrice: taskUnlocked,
      });

      const qty = Math.max(1, Number(item.quantity) || 1);
      const unlockCalc = prodTasksEnabled && !taskUnlocked
        ? calculateCartUnlockDiscountForLine({
            productId: Number(prod.id),
            quantity: qty,
            unitNormalPrice: breakdown.unitTotal,
            userId: req.user?.id ?? null,
            sessionKey: taskKey,
          })
        : { discountedUnits: 0, totalDiscount: 0, discountPerUnit: 0, reward: null };
      const lineUnlockDiscount = Math.min(breakdown.lineTotal, Math.max(0, Math.round(unlockCalc.totalDiscount)));
      const effectiveLineTotal = Math.max(0, breakdown.lineTotal - lineUnlockDiscount);

      subtotal += (breakdown.baseDressPrice + breakdown.fabricPrice + breakdown.stitchingFee + breakdown.embroideryFee + breakdown.customizationFee) * qty;
      discountTotal += breakdown.discountAmount * qty + lineUnlockDiscount;
      cartUnlockDiscountTotal += lineUnlockDiscount;
      packagingTotal += breakdown.packagingCharge * qty;
      convenienceTotal += breakdown.convenienceCharge * qty;
      urgentStitchingTotal += breakdown.urgentStitchingCharge * qty;
      deliveryTotal += breakdown.deliveryCharge;
      taxTotal += breakdown.taxAmount;
      grandTotal += effectiveLineTotal;
      dueNow += breakdown.advanceAmount;
      remainingBalance += Math.max(0, breakdown.remainingBalance - lineUnlockDiscount);

      return {
        productId: item.productId,
        variantId: item.variantId,
        sizeCode: item.sizeCode,
        quantity: qty,
        taskUnlocked: taskUnlocked || lineUnlockDiscount > 0,
        normalLineTotal: breakdown.lineTotal,
        cartUnlockDiscount: lineUnlockDiscount,
        cartUnlockUnitsDiscounted: unlockCalc.discountedUnits,
        cartUnlockExpiresAt: unlockCalc.reward?.expiresAt || null,
        breakdown: lineUnlockDiscount > 0
          ? {
              ...breakdown,
              lineTotal: effectiveLineTotal,
              discountAmount: breakdown.discountAmount + (qty > 0 ? lineUnlockDiscount / qty : 0),
            }
          : breakdown,
      };
    });

    const previewSessionKey =
      String(req.headers['x-zenze-task-session'] || '').trim() ||
      String(items.find((it) => it.taskSessionKey)?.taskSessionKey || '').trim();
    const dinoPreviewItems = itemBreakdowns.map((ib) => ({
      productId: Number(ib.productId),
      quantity: Math.max(1, Number(ib.quantity) || 1),
      unitNormalPrice: Number(ib.breakdown.unitTotal || 0),
    }));
    const dinoCalc = calculateDinoCartDiscountForCaller({
      userId: req.user?.id ?? null,
      sessionKey: previewSessionKey,
      items: dinoPreviewItems,
    });
    const dinoCartDiscount = Math.min(grandTotal, Math.max(0, Math.round(dinoCalc.discountAmount)));
    const adjustedGrandTotal = Math.max(0, grandTotal - dinoCartDiscount);
    const adjustedDinoSummary =
      dinoCalc.summary && dinoCalc.summary.eligibleDressCount > 0
        ? {
            ...dinoCalc.summary,
            discountAmount: dinoCartDiscount,
            finalPayableAmount: Math.max(0, dinoCalc.summary.eligiblePayableTotal - dinoCartDiscount),
          }
        : dinoCalc.summary;
    const totalUnlockDiscount = cartUnlockDiscountTotal + dinoCartDiscount;
    const totalDiscountWithDino = discountTotal + dinoCartDiscount;

    const couponDiscountTotal = 0;
    const appliedCouponCode = '';
    const couponTitle = '';
    const couponError = '';
    const allItemsGuaranteeEligible = itemBreakdowns.every((ib) => {
      const prodRow = db
        .prepare(`SELECT four_day_guarantee_enabled FROM products WHERE id = ?`)
        .get(ib.productId) as { four_day_guarantee_enabled?: number | null } | undefined;
      return prodRow?.four_day_guarantee_enabled === undefined ||
        prodRow?.four_day_guarantee_enabled === null ||
        Number(prodRow.four_day_guarantee_enabled) === 1;
    });

    res.json({
      items: itemBreakdowns,
      subtotal,
      discountTotal: totalDiscountWithDino,
      cartUnlockDiscountTotal: totalUnlockDiscount,
      dinoCartDiscount,
      dinoRewardSummary: adjustedDinoSummary,
      couponDiscountTotal,
      couponCode: appliedCouponCode,
      couponTitle,
      couponError,
      packagingTotal,
      convenienceTotal,
      urgentStitchingTotal,
      deliveryTotal,
      taxTotal,
      grandTotal: adjustedGrandTotal,
      dueNow: 0,
      remainingBalance: adjustedGrandTotal,
      paymentMethod: 'COD',
      fourDayGuaranteeEligible: allItemsGuaranteeEligible,
      estimatedDeliveryDeadline: allItemsGuaranteeEligible ? calculatePromisedDeliveryDeadline() : null,
    });
  });

  app.post('/api/coupons/validate', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as {
      code?: string;
      items?: Array<{ productId: number; variantId?: number; quantity?: number }>;
    };
    const items = Array.isArray(body.items) ? body.items : [];
    const evalItems = items
      .map((item) => {
        const prod = db
          .prepare(`SELECT id, product_type, category_id, advance_percentage FROM products WHERE id = ? AND is_published = 1`)
          .get(Number(item.productId)) as Record<string, unknown> | undefined;
        if (!prod) return null;
        const variant = item.variantId
          ? (db
              .prepare(`SELECT price_adjustment FROM product_variants WHERE id = ? AND product_id = ? AND is_enabled = 1`)
              .get(Number(item.variantId), Number(item.productId)) as { price_adjustment: number } | undefined)
          : undefined;
        const breakdown = calculateCustomerPriceBreakdown({
          productId: Number(prod.id),
          productType: prod.product_type as ProductType,
          categoryId: Number(prod.category_id),
          advancePercentage: Number(prod.advance_percentage),
          variantPriceAdjustment: variant ? Number(variant.price_adjustment) : 0,
          quantity: Math.max(1, Number(item.quantity) || 1),
          includeDelivery: false,
          userId: req.user?.id ?? null,
        });
        return { productId: Number(prod.id), lineTotal: breakdown.lineTotal };
      })
      .filter((x): x is { productId: number; lineTotal: number } => Boolean(x));

    const result = evaluateCouponDiscount({
      code: String(body.code || ''),
      userId: req.user?.id ?? null,
      items: evalItems,
    });
    res.json(result);
  });

  // ==================== AUTHENTICATION ====================
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function findCustomerByNormalizedPhone(norm: NormalizedPhone): Record<string, unknown> | undefined {
    if (!norm.valid) return undefined;
    const direct = db
      .prepare(`SELECT * FROM users WHERE role = 'customer' AND phone_normalized = ? LIMIT 1`)
      .get(norm.e164) as Record<string, unknown> | undefined;
    if (direct) return direct;

    // Fallback scan for legacy customer accounts that stored non-E.164 formatting
    const candidates = db
      .prepare(`SELECT * FROM users WHERE role = 'customer' AND phone != ''`)
      .all() as Array<Record<string, unknown>>;
    for (const row of candidates) {
      const candidateNorm = normalizePhoneNumber(String(row.phone || ''));
      if (candidateNorm.valid && candidateNorm.e164 === norm.e164) {
        db.prepare(
          `UPDATE users SET phone_normalized = ? WHERE id = ? AND (phone_normalized IS NULL OR phone_normalized = '')`
        ).run(norm.e164, Number(row.id));
        return row;
      }
    }
    return undefined;
  }

  function isStrongCustomerPassword(password: string): boolean {
    return password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
  }

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const {
      fullName,
      name,
      phone,
      email,
      password,
      confirmPassword,
      visitorKey,
    } = req.body as {
      fullName?: string;
      name?: string;
      phone?: string;
      email?: string;
      password?: string;
      confirmPassword?: string;
      visitorKey?: string;
    };

    const cleanName = String(fullName ?? name ?? '').trim();
    const norm = normalizePhoneNumber(String(phone || ''));
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPass = String(password || '');
    const rawConfirm = String(confirmPassword || '');

    if (!cleanName || cleanName.length < 2 || cleanName.length > 80) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!norm.valid) {
      res.status(400).json({ error: 'Please enter a valid mobile phone number.' });
      return;
    }
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!isStrongCustomerPassword(rawPass)) {
      res.status(400).json({
        error: 'Password must be at least 8 characters and include both letters and numbers.',
      });
      return;
    }
    if (rawPass !== rawConfirm) {
      res.status(400).json({ error: 'Password and Confirm Password do not match.' });
      return;
    }

    const passwordHash = hashPassword(rawPass);
    let userId = 0;

    db.exec('BEGIN IMMEDIATE');
    try {
      const existingEmail = db
        .prepare(`SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1`)
        .get(cleanEmail) as { id: number } | undefined;
      if (existingEmail) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'An account with this email address already exists. Please login.' });
        return;
      }

      if (findCustomerByNormalizedPhone(norm)) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'An account with this phone number already exists. Please login.' });
        return;
      }

      // Role is strictly hardcoded to 'customer'
      const info = db
        .prepare(
          `INSERT INTO users (email, name, phone, phone_normalized, password_hash, role, is_active, email_verified)
           VALUES (?, ?, ?, ?, ?, 'customer', 1, 1)`
        )
        .run(cleanEmail, cleanName, norm.e164, norm.e164, passwordHash);
      userId = Number(info.lastInsertRowid);

      db.prepare(
        `INSERT INTO customers (user_id, full_name, phone, whatsapp_number) VALUES (?, ?, ?, ?)`
      ).run(userId, cleanName, norm.e164, norm.e164);

      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }

    const incomingTaskKey = String(visitorKey || req.headers['x-zenze-task-session'] || '').trim();
    if (incomingTaskKey) {
      bindGuestMysterySessionToUser(incomingTaskKey, userId);
      bindGuestCartUnlockRecordsToUser(incomingTaskKey, userId);
    }

    const reqIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    const reqUa = String(req.headers['user-agent'] || '');
    const token = signAuthToken(
      { id: userId, email: cleanEmail, role: 'customer' },
      { ipHash: hashClientIp(reqIp), userAgent: reqUa }
    );
    recordCustomerLoginEvent({
      userId,
      customerName: cleanName,
      customerEmail: cleanEmail,
      loginMethod: 'registration',
      status: 'success',
      sessionJti: verifyAuthToken(token)?.jti || null,
      ip: reqIp,
      userAgent: reqUa,
    });
    setCustomerSessionCookie(req, res, token);
    res.status(201).json({
      token,
      user: {
        id: userId,
        email: cleanEmail,
        name: cleanName,
        phone: norm.e164,
        role: 'customer',
        preferredFashionSection: '',
      },
      preferences: {
        preferredLanguage: 'en',
        preferredPaymentMethod: 'cod',
        notifyOrderUpdates: true,
        notifyPromotions: true,
      },
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { identifier, email, phone, password, visitorKey } = req.body as {
      identifier?: string;
      email?: string;
      phone?: string;
      password?: string;
      visitorKey?: string;
    };
    const rawIdentifier = String(identifier ?? email ?? phone ?? '').trim();
    const rawPass = String(password || '');

    if (!rawIdentifier || !rawPass) {
      res.status(400).json({ error: 'Enter your registered phone number or email and password.' });
      return;
    }

    let userRow: Record<string, unknown> | undefined;
    if (rawIdentifier.includes('@')) {
      const cleanEmail = rawIdentifier.toLowerCase();
      if (EMAIL_REGEX.test(cleanEmail)) {
        userRow = db
          .prepare(`SELECT * FROM users WHERE LOWER(email) = ? AND role = 'customer' LIMIT 1`)
          .get(cleanEmail) as Record<string, unknown> | undefined;
      }
    } else {
      const norm = normalizePhoneNumber(rawIdentifier);
      if (norm.valid) {
        userRow = findCustomerByNormalizedPhone(norm);
      }
    }

    const reqIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    const reqUa = String(req.headers['user-agent'] || '');
    const loginMethod = rawIdentifier.includes('@') ? 'email_password' : 'phone_password';

    if (!userRow || !verifyPassword(rawPass, String(userRow.password_hash))) {
      recordCustomerLoginFailure(rawIdentifier, reqIp, reqUa);
      if (userRow) {
        try {
          recordCustomerAccountPasswordFailure({
            req,
            userId: Number(userRow.id),
            customerName: String(userRow.name || ''),
            customerEmail: String(userRow.email || ''),
            customerPhone: String(userRow.phone || ''),
            loginMethod,
          });
        } catch {
          // Non-blocking: never break login error response
        }
      }
      recordCustomerLoginEvent({
        userId: userRow ? Number(userRow.id) : null,
        customerName: userRow ? String(userRow.name || '') : '',
        identifier: rawIdentifier,
        loginMethod,
        status: 'failed',
        failureReason: userRow ? 'invalid_password' : 'account_not_found',
        ip: reqIp,
        userAgent: reqUa,
      });
      res.status(401).json({ error: 'Invalid phone number/email or password.' });
      return;
    }

    if (!userRow.is_active) {
      recordCustomerLoginEvent({
        userId: Number(userRow.id),
        customerName: String(userRow.name || ''),
        customerEmail: String(userRow.email || ''),
        loginMethod,
        status: 'failed',
        failureReason: 'account_inactive',
        ip: reqIp,
        userAgent: reqUa,
      });
      res.status(403).json({ error: 'Your customer account is inactive.' });
      return;
    }

    const userId = Number(userRow.id);
    const cleanEmail = String(userRow.email || '').trim().toLowerCase();
    db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(userId);
    resetCustomerAccountFailureCounter(userId);

    const incomingTaskKey = String(visitorKey || req.headers['x-zenze-task-session'] || '').trim();
    if (incomingTaskKey) {
      bindGuestMysterySessionToUser(incomingTaskKey, userId);
      bindGuestCartUnlockRecordsToUser(incomingTaskKey, userId);
    }
    const token = signAuthToken(
      { id: userId, email: cleanEmail, role: 'customer' },
      { ipHash: hashClientIp(reqIp), userAgent: reqUa }
    );
    recordCustomerLoginEvent({
      userId,
      customerName: String(userRow.name || ''),
      customerEmail: cleanEmail,
      loginMethod,
      status: 'success',
      sessionJti: verifyAuthToken(token)?.jti || null,
      ip: reqIp,
      userAgent: reqUa,
    });
    setCustomerSessionCookie(req, res, token);
    const prefSec =
      userRow.preferred_fashion_section === 'Mens' || userRow.preferred_fashion_section === 'Womens'
        ? userRow.preferred_fashion_section
        : '';
    res.json({
      token,
      user: {
        id: userId,
        email: cleanEmail,
        name: String(userRow.name),
        phone: String(userRow.phone || ''),
        role: 'customer',
        preferredFashionSection: prefSec,
      },
    });
  });

  app.get('/api/auth/session', (req: Request, res: Response) => {
    const session = getCustomerUserFromSessionCookie(req);
    if (!session) {
      if (req.headers.cookie && req.headers.cookie.includes('zenze_customer_session=')) {
        clearCustomerSessionCookie(req, res);
      }
      res.json({ authenticated: false, token: null, user: null });
      return;
    }
    res.json({
      authenticated: true,
      token: session.token,
      user: session.user,
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const cookieHeader = String(req.headers.cookie || '');
    const m = cookieHeader.match(new RegExp(`(?:^|;\\s*)${CUSTOMER_SESSION_COOKIE_NAME}=([^;]+)`));
    if (m?.[1]) {
      try {
        const decoded = decodeURIComponent(m[1]);
        markCustomerSessionEnded(verifyAuthToken(decoded)?.jti, 'revoked');
        revokeSessionFromToken(decoded, 'customer_logout');
      } catch {
        // ignore malformed cookie
      }
    }
    const authHeader = String(req.headers.authorization || '');
    if (authHeader.startsWith('Bearer ')) {
      const bearer = authHeader.slice(7).trim();
      markCustomerSessionEnded(verifyAuthToken(bearer)?.jti, 'revoked');
      revokeSessionFromToken(bearer, 'customer_logout');
    }
    clearCustomerSessionCookie(req, res);
    res.json({ ok: true });
  });

  const customerResetCooldownMap = new Map<string, number>();

  app.post('/api/auth/customer/forgot-password', async (req: Request, res: Response) => {
    const { email } = (req.body || {}) as { email?: string };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const ua = String(req.headers['user-agent'] || '');

    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const now = Date.now();
    const cooldownKey = hashClientIp(ip);
    const lastSent = customerResetCooldownMap.get(cooldownKey) || 0;
    if (now - lastSent < 30_000) {
      res.status(429).json({
        error: 'Please wait a moment before requesting another password reset link.',
      });
      return;
    }
    customerResetCooldownMap.set(cooldownKey, now);

    const configuredAppUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const appBaseUrl = configuredAppUrl || (host ? `${proto}://${host}` : '');

    const result = await requestCustomerSelfPasswordReset({
      email: cleanEmail,
      appBaseUrl,
      ip,
      userAgent: ua,
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(result);
  });

  app.get('/api/auth/customer/reset-password/verify', (req: Request, res: Response) => {
    const rawToken = String(req.query.token || '').trim();
    res.setHeader('Cache-Control', 'private, no-store');
    if (!rawToken || rawToken.length < 20) {
      res.status(400).json({ valid: false, error: 'This password reset link is invalid or incomplete.' });
      return;
    }
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const resetRow = db
      .prepare(
        `SELECT id, expires_at, used_at
         FROM customer_password_resets
         WHERE token_hash = ? LIMIT 1`
      )
      .get(tokenHash) as { id: number; expires_at: string; used_at: string | null } | undefined;

    if (!resetRow || resetRow.used_at || Date.parse(resetRow.expires_at) < Date.now()) {
      res.status(400).json({
        valid: false,
        error: 'This password reset link is invalid, has already been used, or has expired.',
      });
      return;
    }

    res.json({ valid: true });
  });

  app.post('/api/auth/customer/reset-password', (req: Request, res: Response) => {
    const { token, password, confirmPassword } = (req.body || {}) as {
      token?: string;
      password?: string;
      confirmPassword?: string;
    };
    const rawToken = String(token || '').trim();
    const rawPass = String(password || '');
    const rawConfirm = String(confirmPassword ?? rawPass);

    if (!rawToken || rawToken.length < 20) {
      res.status(400).json({ error: 'Invalid or missing password reset token.' });
      return;
    }
    if (!isStrongCustomerPassword(rawPass)) {
      res.status(400).json({
        error: 'Password must be at least 8 characters and include both letters and numbers.',
      });
      return;
    }
    if (rawPass !== rawConfirm) {
      res.status(400).json({ error: 'Password and Confirm Password do not match.' });
      return;
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const resetRow = db
      .prepare(
        `SELECT id, user_id, expires_at, used_at
         FROM customer_password_resets
         WHERE token_hash = ? LIMIT 1`
      )
      .get(tokenHash) as { id: number; user_id: number; expires_at: string; used_at: string | null } | undefined;

    if (!resetRow || resetRow.used_at || Date.parse(resetRow.expires_at) < Date.now()) {
      res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
      return;
    }

    const newHash = hashPassword(rawPass);
    let consumed = false;
    db.exec('BEGIN IMMEDIATE');
    try {
      const consumeRes = db
        .prepare(
          `UPDATE customer_password_resets SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL`
        )
        .run(resetRow.id);
      if (Number(consumeRes.changes || 0) !== 1) {
        db.exec('ROLLBACK');
      } else {
        db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ? AND role = 'customer'`).run(
          newHash,
          resetRow.user_id
        );
        db.prepare(
          `UPDATE user_sessions
           SET revoked_at = datetime('now'), revoked_reason = 'customer_password_reset'
           WHERE user_id = ? AND role = 'customer' AND revoked_at IS NULL`
        ).run(resetRow.user_id);
        db.exec('COMMIT');
        consumed = true;
      }
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }

    if (!consumed) {
      res.status(400).json({ error: 'This password reset link has already been used.' });
      return;
    }

    recordSecurityEvent({
      eventType: 'customer_password_reset_completed',
      severity: 'info',
      actorUserId: resetRow.user_id,
      ip: String(req.ip || req.socket.remoteAddress || 'unknown'),
      userAgent: String(req.headers['user-agent'] || ''),
      path: '/api/auth/customer/reset-password',
      detail: `Customer #${resetRow.user_id} completed password reset and prior sessions were revoked.`,
    });

    res.json({ ok: true, message: 'Your password has been updated. Please sign in with your new password.' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  // Admin auth status, session hydration, first-run claim, login, logout & password rotation
  app.get('/api/auth/admin/status', (_req: Request, res: Response) => {
    res.json(getAdminSetupState());
  });

  app.get('/api/auth/admin/session', (req: Request, res: Response) => {
    const session = getAdminUserFromSessionCookie(req);
    if (!session) {
      if (req.headers.cookie && req.headers.cookie.includes('zenze_admin_session=')) {
        clearAdminSessionCookie(req, res);
      }
      res.json({ authenticated: false, token: null, user: null });
      return;
    }
    res.json({
      authenticated: true,
      token: session.token,
      user: session.user,
    });
  });

  app.post('/api/auth/admin/logout', (req: Request, res: Response) => {
    const origin = String(req.headers.origin || '').trim();
    const host = String(req.headers.host || '').trim();
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost && originHost !== host && req.headers['x-requested-with'] !== 'fetch') {
          res.status(403).json({ error: 'Cross-origin logout request rejected.' });
          return;
        }
      } catch {
        if (req.headers['x-requested-with'] !== 'fetch') {
          res.status(403).json({ error: 'Invalid origin header.' });
          return;
        }
      }
    }
    const cookieHeader = String(req.headers.cookie || '');
    const m = cookieHeader.match(new RegExp(`(?:^|;\\s*)${ADMIN_SESSION_COOKIE_NAME}=([^;]+)`));
    if (m?.[1]) {
      try {
        revokeSessionFromToken(decodeURIComponent(m[1]), 'admin_logout');
      } catch {
        // ignore malformed cookie
      }
    }
    const authHeader = String(req.headers.authorization || '');
    if (authHeader.startsWith('Bearer ')) {
      revokeSessionFromToken(authHeader.slice(7).trim(), 'admin_logout');
    }
    clearAdminSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/admin/claim', (req: Request, res: Response) => {
    const state = getAdminSetupState();
    if (!state.requiresSetup) {
      res.status(403).json({ error: 'Admin account is already configured.' });
      return;
    }

    const { email, password, name } = req.body as {
      email?: string;
      password?: string;
      name?: string;
    };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPass = String(password || '');
    const cleanName = String(name || 'ZENZE Owner').trim();

    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      res.status(400).json({ error: 'Provide a valid administrator email address.' });
      return;
    }
    if (cleanEmail !== PRIMARY_ADMIN_EMAIL) {
      res.status(403).json({ error: 'Only the designated owner administrator email can claim this account.' });
      return;
    }
    const pwCheck = isStrongAdminPassword(rawPass);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.error || 'Use a stronger administrator password.' });
      return;
    }

    const hash = hashPassword(rawPass);
    const envPass = normalizeEnvSecret(process.env.ADMIN_PASSWORD);
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const ua = String(req.headers['user-agent'] || '');
    let adminId = 0;
    try {
      db.exec('BEGIN IMMEDIATE');
      const lockedState = getAdminSetupState();
      if (!lockedState.requiresSetup) {
        db.exec('ROLLBACK');
        res.status(403).json({ error: 'Admin account is already configured.' });
        return;
      }
      const existing = db.prepare(`SELECT id FROM users WHERE LOWER(email) = ?`).get(cleanEmail);
      if (existing) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'Email is already registered as a customer account.' });
        return;
      }
      const info = db
        .prepare(`INSERT INTO users (email, name, phone, password_hash, role, is_active) VALUES (?, ?, '', ?, 'admin', 1)`)
        .run(cleanEmail, cleanName, hash);
      adminId = Number(info.lastInsertRowid);
      if (envPass) {
        db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`).run(
          'admin_env_override_fingerprint',
          JSON.stringify({ fp: hashEnvSecretFingerprint(envPass), claimedAt: new Date().toISOString() })
        );
      }
      db.prepare(`DELETE FROM admin_mfa`).run();
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }

    clearAdminLoginFailures(cleanEmail, ip);
    const token = signAuthToken(
      { id: adminId, email: cleanEmail, role: 'admin' },
      { ipHash: hashClientIp(ip), userAgent: ua }
    );
    setAdminSessionCookie(req, res, token);
    recordSecurityEvent({
      eventType: 'admin_account_claimed',
      severity: 'info',
      actorUserId: adminId,
      actorEmail: cleanEmail,
      ip,
      userAgent: ua,
      path: req.path,
      detail: 'Primary administrator account was initialized via first-run setup.',
    });

    res.status(201).json({
      token,
      user: { id: adminId, email: cleanEmail, name: cleanName, phone: '', role: 'admin' },
    });
  });

  app.post('/api/auth/admin/login', (req: Request, res: Response) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPass = String(password || '');
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const ua = String(req.headers['user-agent'] || '');

    if (!cleanEmail || !cleanEmail.includes('@') || !rawPass) {
      res.status(400).json({ error: 'Administrator email and password are required.' });
      return;
    }

    const lockout = checkAdminLoginLockout(cleanEmail, ip);
    if (lockout.locked) {
      res.setHeader('Retry-After', String(lockout.retryAfterSec));
      res.status(429).json({
        error: `Admin sign-in is temporarily locked due to repeated failed attempts. Try again in ${Math.ceil(
          lockout.retryAfterSec / 60
        )} minute(s).`,
      });
      return;
    }

    if (!isAuthorizedAdminEmail(cleanEmail)) {
      const fail = recordAdminLoginFailure(cleanEmail, ip, ua, 'unauthorized_admin_email');
      res.status(fail.lockedOut ? 429 : 401).json({
        error: fail.lockedOut
          ? 'Too many failed attempts. Admin login is temporarily locked for 15 minutes.'
          : 'Invalid email or password.',
      });
      return;
    }

    const completeAdminLogin = (adminId: number, adminEmail: string, adminName: string, adminPhone: string) => {
      clearAdminLoginFailures(cleanEmail, ip);
      const mfaStatus = getAdminMfaStatus(adminId);
      if (mfaStatus.enabled) {
        recordSecurityEvent({
          eventType: 'admin_mfa_challenge_issued',
          severity: 'info',
          actorUserId: adminId,
          actorEmail: adminEmail,
          ip,
          userAgent: ua,
          path: req.path,
          detail: 'Password verified; awaiting administrator TOTP MFA verification.',
        });
        res.json({
          mfaRequired: true,
          mfaChallengeToken: signMfaChallengeToken(adminId, adminEmail),
          email: adminEmail,
        });
        return;
      }

      const token = signAuthToken(
        { id: adminId, email: adminEmail, role: 'admin' },
        { ipHash: hashClientIp(ip), userAgent: ua }
      );
      setAdminSessionCookie(req, res, token);
      recordSecurityEvent({
        eventType: 'admin_login_success',
        severity: 'info',
        actorUserId: adminId,
        actorEmail: adminEmail,
        ip,
        userAgent: ua,
        path: req.path,
        detail: 'Administrator signed in successfully.',
      });
      res.json({
        token,
        user: {
          id: adminId,
          email: adminEmail,
          name: adminName,
          phone: adminPhone,
          role: 'admin',
        },
      });
    };

    const envEmail = normalizeEnvEmail(process.env.ADMIN_EMAIL);
    const envPass = normalizeEnvSecret(process.env.ADMIN_PASSWORD);

    let envSecretOverridden = false;
    if (envPass) {
      const overrideRow = db
        .prepare(`SELECT value_json FROM admin_settings WHERE key = 'admin_env_override_fingerprint'`)
        .get() as { value_json: string } | undefined;
      if (overrideRow) {
        try {
          const parsed = JSON.parse(overrideRow.value_json) as { fp?: string };
          if (parsed.fp && parsed.fp === hashEnvSecretFingerprint(envPass)) {
            envSecretOverridden = true;
          }
        } catch {
          // ignore malformed metadata
        }
      }
    }

    let matchedEnvAdminEmail = false;
    if (envPass && envEmail === PRIMARY_ADMIN_EMAIL && isEnvAdminActive() && !envSecretOverridden) {
      const emailMatches = envEmail === cleanEmail;
      matchedEnvAdminEmail = emailMatches;
      const passBuf = Buffer.from(rawPass, 'utf8');
      const envBuf = Buffer.from(envPass, 'utf8');
      const passMatches = passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf);

      if (emailMatches && passMatches) {
        const targetEmail = envEmail;
        let adminRow = db
          .prepare(`SELECT * FROM users WHERE LOWER(email) = ? AND role = 'admin' LIMIT 1`)
          .get(targetEmail) as Record<string, unknown> | undefined;

        if (!adminRow) {
          const existingAdmin = db
            .prepare(`SELECT * FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1`)
            .get() as Record<string, unknown> | undefined;

          const nonAdminConflict = db
            .prepare(`SELECT id, role FROM users WHERE LOWER(email) = ? AND role != 'admin' LIMIT 1`)
            .get(targetEmail) as { id: number; role: string } | undefined;

          if (nonAdminConflict) {
            recordAdminLoginFailure(cleanEmail, ip, ua, 'non_admin_conflict');
            res.status(401).json({
              error: 'Invalid email or password.',
            });
            return;
          }

          if (existingAdmin) {
            db.prepare(
              `UPDATE users SET email = ?, password_hash = ?, last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
            ).run(targetEmail, hashPassword(envPass), Number(existingAdmin.id));
            adminRow = db
              .prepare(`SELECT * FROM users WHERE id = ?`)
              .get(Number(existingAdmin.id)) as Record<string, unknown>;
          } else {
            const info = db
              .prepare(
                `INSERT INTO users (email, name, phone, password_hash, role, last_login_at) VALUES (?, 'ZENZE Owner', '', ?, 'admin', datetime('now'))`
              )
              .run(targetEmail, hashPassword(envPass));
            adminRow = db
              .prepare(`SELECT * FROM users WHERE id = ?`)
              .get(Number(info.lastInsertRowid)) as Record<string, unknown>;
          }
        } else {
          if (!adminRow.is_active) {
            recordAdminLoginFailure(cleanEmail, ip, ua, 'account_deactivated');
            res.status(403).json({ error: 'Administrator account is deactivated.' });
            return;
          }
          db.prepare(`UPDATE users SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(
            Number(adminRow.id)
          );
        }

        completeAdminLogin(
          Number(adminRow.id),
          String(adminRow.email),
          String(adminRow.name),
          String(adminRow.phone || '')
        );
        return;
      }
    }

    const dbAdminRow = db
      .prepare(`SELECT * FROM users WHERE LOWER(email) = ? AND role = 'admin' LIMIT 1`)
      .get(cleanEmail) as Record<string, unknown> | undefined;

    if (!dbAdminRow) {
      const fail = recordAdminLoginFailure(
        cleanEmail,
        ip,
        ua,
        matchedEnvAdminEmail ? 'invalid_password' : 'invalid_account'
      );
      res.status(fail.lockedOut ? 429 : 401).json({
        error: fail.lockedOut
          ? 'Too many failed attempts. Admin login is temporarily locked for 15 minutes.'
          : 'Invalid email or password.',
      });
      return;
    }

    if (!dbAdminRow.is_active) {
      recordAdminLoginFailure(cleanEmail, ip, ua, 'account_deactivated');
      res.status(403).json({ error: 'Administrator account is deactivated.' });
      return;
    }

    if (!verifyPassword(rawPass, String(dbAdminRow.password_hash))) {
      const fail = recordAdminLoginFailure(cleanEmail, ip, ua, 'invalid_password');
      res.status(fail.lockedOut ? 429 : 401).json({
        error: fail.lockedOut
          ? 'Too many failed attempts. Admin login is temporarily locked for 15 minutes.'
          : 'Invalid email or password.',
      });
      return;
    }

    const adminId = Number(dbAdminRow.id);
    db.prepare(`UPDATE users SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(
      adminId
    );
    completeAdminLogin(
      adminId,
      String(dbAdminRow.email),
      String(dbAdminRow.name),
      String(dbAdminRow.phone || '')
    );
  });

  app.post('/api/auth/admin/mfa/verify', (req: Request, res: Response) => {
    const { mfaChallengeToken, code } = req.body as { mfaChallengeToken?: string; code?: string };
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const ua = String(req.headers['user-agent'] || '');

    const challenge = verifyMfaChallengeToken(String(mfaChallengeToken || ''));
    if (!challenge) {
      res.status(401).json({ error: 'MFA verification challenge expired or is invalid. Please sign in again.' });
      return;
    }

    const lockout = checkAdminLoginLockout(challenge.email, ip);
    if (lockout.locked) {
      res.setHeader('Retry-After', String(lockout.retryAfterSec));
      res.status(429).json({
        error: 'Too many failed verification attempts. Admin sign-in is temporarily locked.',
      });
      return;
    }

    const verify = verifyAdminMfaLoginCode(challenge.uid, String(code || ''));
    if (!verify.ok) {
      const fail = recordAdminLoginFailure(challenge.email, ip, ua, 'mfa_failed');
      recordSecurityEvent({
        eventType: 'admin_mfa_failed',
        severity: fail.lockedOut ? 'critical' : 'warn',
        actorUserId: challenge.uid,
        actorEmail: challenge.email,
        ip,
        userAgent: ua,
        path: req.path,
        detail: 'Invalid administrator MFA code submitted.',
      });
      res.status(fail.lockedOut ? 429 : 401).json({
        error: fail.lockedOut
          ? 'Too many failed attempts. Admin login is temporarily locked for 15 minutes.'
          : 'Invalid authenticator code or recovery code.',
      });
      return;
    }

    const adminRow = db
      .prepare(`SELECT id, email, name, phone, is_active FROM users WHERE id = ? AND role = 'admin' LIMIT 1`)
      .get(challenge.uid) as
      | { id: number; email: string; name: string; phone: string; is_active: number }
      | undefined;
    if (!adminRow || !adminRow.is_active) {
      res.status(403).json({ error: 'Administrator account is inactive.' });
      return;
    }

    clearAdminLoginFailures(challenge.email, ip);
    const token = signAuthToken(
      { id: adminRow.id, email: adminRow.email, role: 'admin' },
      { ipHash: hashClientIp(ip), userAgent: ua }
    );
    setAdminSessionCookie(req, res, token);
    recordSecurityEvent({
      eventType: 'admin_login_mfa_success',
      severity: verify.method === 'recovery' ? 'warn' : 'info',
      actorUserId: adminRow.id,
      actorEmail: adminRow.email,
      ip,
      userAgent: ua,
      path: req.path,
      detail:
        verify.method === 'recovery'
          ? `Administrator signed in using a recovery code (${verify.recoveryCodesRemaining ?? 0} remaining).`
          : 'Administrator signed in with TOTP MFA verification.',
      sendAlert: verify.method === 'recovery',
    });

    res.json({
      token,
      user: {
        id: adminRow.id,
        email: adminRow.email,
        name: adminRow.name,
        phone: adminRow.phone || '',
        role: 'admin',
      },
      ...(verify.method === 'recovery'
        ? { recoveryCodesRemaining: verify.recoveryCodesRemaining }
        : {}),
    });
  });

  app.post('/api/auth/admin/change-password', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    const rawCurrent = String(currentPassword || '');
    const rawNew = String(newPassword || '');

    if (!rawCurrent) {
      res.status(400).json({ error: 'Current password is required.' });
      return;
    }
    const pwCheck = isStrongAdminPassword(rawNew);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.error || 'Use a stronger administrator password.' });
      return;
    }

    const adminRow = db
      .prepare(`SELECT id, email, name, phone, password_hash, is_active FROM users WHERE id = ? AND role = 'admin'`)
      .get(req.user!.id) as
      | { id: number; email: string; name: string; phone: string; password_hash: string; is_active: number }
      | undefined;

    if (!adminRow || !adminRow.is_active) {
      res.status(403).json({ error: 'Active administrator account not found.' });
      return;
    }

    const envPass = normalizeEnvSecret(process.env.ADMIN_PASSWORD);
    const matchesDb = verifyPassword(rawCurrent, String(adminRow.password_hash));
    const curBuf = Buffer.from(rawCurrent, 'utf8');
    const envBuf = Buffer.from(envPass, 'utf8');
    const matchesEnv =
      isEnvAdminActive() &&
      envPass.length > 0 &&
      curBuf.length === envBuf.length &&
      crypto.timingSafeEqual(curBuf, envBuf);

    if (!matchesDb && !matchesEnv) {
      res.status(401).json({ error: 'Current administrator password is incorrect.' });
      return;
    }

    db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ? AND role = 'admin'`).run(
      hashPassword(rawNew),
      adminRow.id
    );

    if (envPass) {
      db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json) VALUES (?, ?)`).run(
        'admin_env_override_fingerprint',
        JSON.stringify({ fp: hashEnvSecretFingerprint(envPass), updatedAt: new Date().toISOString() })
      );
    }

    // Revoke all previous admin sessions and issue a fresh token
    const currentJti = extractBearerJti(req);
    revokeAllAdminSessions(null, 'admin_password_changed');
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const ua = String(req.headers['user-agent'] || '');
    const token = signAuthToken(
      { id: adminRow.id, email: adminRow.email, role: 'admin' },
      { ipHash: hashClientIp(ip), userAgent: ua }
    );
    setAdminSessionCookie(req, res, token);
    recordSecurityEvent({
      eventType: 'admin_password_changed',
      severity: 'warn',
      actorUserId: adminRow.id,
      actorEmail: adminRow.email,
      ip,
      userAgent: ua,
      path: req.path,
      detail: `Administrator password rotated${currentJti ? ' and prior active sessions revoked' : ''}.`,
      sendAlert: true,
    });
    res.json({
      updated: true,
      token,
      user: {
        id: adminRow.id,
        email: adminRow.email,
        name: adminRow.name,
        phone: adminRow.phone || '',
        role: 'admin',
      },
    });
  });

  // In-memory cooldown to prevent spamming admin password reset emails (per process)
  const adminResetCooldownMap = new Map<string, number>();

  app.post('/api/auth/admin/forgot-password', async (req: Request, res: Response) => {
    const { email } = req.body as { email?: string };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const ua = String(req.headers['user-agent'] || '');

    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      res.status(400).json({ error: 'Enter a valid administrator email address.' });
      return;
    }

    const now = Date.now();
    const lastSent = adminResetCooldownMap.get(ip) || 0;
    if (now - lastSent < 45_000) {
      res.status(429).json({ error: 'Please wait a moment before requesting another reset link.' });
      return;
    }
    adminResetCooldownMap.set(ip, now);

    const authorizedEmail = getAuthorizedAdminEmail();
    const emailMatches = cleanEmail === authorizedEmail;
    const resendStatus = getResendConfigStatus();
    const emailReady = resendStatus.hasApiKey && resendStatus.hasFromEmail;
    const neutralMessage =
      'If that email matches the authorized administrator account, a single-use password reset link has been sent.';

    if (!emailMatches) {
      recordSecurityEvent({
        eventType: 'admin_password_reset_requested',
        severity: 'warn',
        actorEmail: cleanEmail,
        ip,
        userAgent: ua,
        path: req.path,
        detail: 'Password reset requested for a non-authorized email address.',
      });
      res.json({ ok: true, emailConfigured: emailReady, message: neutralMessage });
      return;
    }

    if (!emailReady) {
      recordSecurityEvent({
        eventType: 'admin_password_reset_requested',
        severity: 'warn',
        actorEmail: cleanEmail,
        ip,
        userAgent: ua,
        path: req.path,
        detail: 'Password reset requested but outbound email delivery is not configured.',
      });
      res.json({
        ok: true,
        emailConfigured: false,
        message:
          'Password reset email is not configured on this server yet. Configure RESEND_API_KEY and RESEND_FROM_EMAIL in server secrets, or reset your password via Change Password (when signed in) or the server admin reset tool.',
      });
      return;
    }

    const { token } = createAdminPasswordResetToken(cleanEmail);
    const configuredAppUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const baseUrl = configuredAppUrl || (host ? `${proto}://${host}` : '');
    const resetUrl = `${baseUrl}/admin?reset_token=${encodeURIComponent(token)}`;

    const result = await sendAdminPasswordResetEmail(cleanEmail, resetUrl);
    recordSecurityEvent({
      eventType: 'admin_password_reset_requested',
      severity: 'info',
      actorEmail: cleanEmail,
      ip,
      userAgent: ua,
      path: req.path,
      detail: result.sent
        ? 'Single-use admin password reset link emailed successfully.'
        : 'Admin password reset email failed to send.',
    });

    if (!result.sent) {
      res.json({
        ok: true,
        emailConfigured: result.configured,
        message:
          'We could not deliver the reset email right now. Please check your email provider settings or try again shortly.',
      });
      return;
    }

    res.json({ ok: true, emailConfigured: true, message: neutralMessage });
  });

  app.post('/api/auth/admin/reset-password', (req: Request, res: Response) => {
    const { token, newPassword } = req.body as { token?: string; newPassword?: string };
    const rawToken = String(token || '').trim();
    const rawNew = String(newPassword || '');
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const ua = String(req.headers['user-agent'] || '');

    if (!rawToken) {
      res.status(400).json({ error: 'Password reset token is required.' });
      return;
    }

    const pwCheck = isStrongAdminPassword(rawNew);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.error || 'Use a stronger administrator password.' });
      return;
    }

    let targetAdminId = 0;
    let verifiedEmail = '';
    try {
      db.exec('BEGIN IMMEDIATE');
      const verified = consumeAdminPasswordResetToken(rawToken);
      if (!verified.ok) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: verified.error });
        return;
      }
      verifiedEmail = verified.email;

      if (verifiedEmail !== getAuthorizedAdminEmail()) {
        db.exec('ROLLBACK');
        res.status(403).json({ error: 'Reset link does not match the authorized administrator account.' });
        return;
      }

      const existingAdmin = db
        .prepare(`SELECT id FROM users WHERE LOWER(email) = ? AND role = 'admin' LIMIT 1`)
        .get(verifiedEmail) as { id: number } | undefined;

      const hashed = hashPassword(rawNew);
      if (existingAdmin) {
        db.prepare(`UPDATE users SET password_hash = ?, is_active = 1, updated_at = datetime('now') WHERE id = ? AND role = 'admin'`).run(
          hashed,
          existingAdmin.id
        );
        targetAdminId = Number(existingAdmin.id);
      } else {
        const nonAdminConflict = db
          .prepare(`SELECT id FROM users WHERE LOWER(email) = ? AND role != 'admin' LIMIT 1`)
          .get(verifiedEmail) as { id: number } | undefined;
        if (nonAdminConflict) {
          db.exec('ROLLBACK');
          res.status(409).json({ error: 'Email is registered as a non-admin account.' });
          return;
        }
        const info = db
          .prepare(`INSERT INTO users (email, name, phone, password_hash, role, is_active) VALUES (?, 'ZENZE Owner', '', ?, 'admin', 1)`)
          .run(verifiedEmail, hashed);
        targetAdminId = Number(info.lastInsertRowid);
      }

      const envPass = normalizeEnvSecret(process.env.ADMIN_PASSWORD);
      if (envPass) {
        db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`).run(
          'admin_env_override_fingerprint',
          JSON.stringify({ fp: hashEnvSecretFingerprint(envPass), resetAt: new Date().toISOString() })
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }

    revokeAllAdminSessions(null, 'admin_password_reset');
    clearAdminLoginFailures(verifiedEmail, ip);
    clearAdminSessionCookie(req, res);
    recordSecurityEvent({
      eventType: 'admin_password_reset_completed',
      severity: 'warn',
      actorUserId: targetAdminId,
      actorEmail: verifiedEmail,
      ip,
      userAgent: ua,
      path: req.path,
      detail: 'Administrator password was reset via single-use recovery link and all previous sessions revoked.',
      sendAlert: true,
    });

    res.json({
      reset: true,
      message: 'Your administrator password has been updated. Please sign in with your new password.',
    });
  });

  // Staff Portal Authentication (Staff ID ZKS-XXXX or Registered Email + Password)
  app.post('/api/auth/staff/login', (req: Request, res: Response) => {
    const { identifier, email, password } = req.body as {
      identifier?: string;
      email?: string;
      password?: string;
    };
    const rawIdentifier = String(identifier || email || '').trim();
    const rawPass = String(password || '');
    if (!rawIdentifier || !rawPass) {
      res.status(400).json({ error: 'Staff ID or Email and Password are required.' });
      return;
    }

    const upperCode = rawIdentifier.toUpperCase();
    const lowerEmail = rawIdentifier.toLowerCase();

    const row = db
      .prepare(
        `SELECT u.id AS uid, u.email, u.name, u.phone, u.password_hash, u.role, u.is_active AS user_is_active,
                s.id AS sid, s.staff_code, s.job_role, s.is_active AS staff_is_active
         FROM staff s
         JOIN users u ON u.id = s.user_id
         WHERE UPPER(s.staff_code) = ? OR LOWER(u.email) = ?
         LIMIT 1`
      )
      .get(upperCode, lowerEmail) as Record<string, unknown> | undefined;

    if (!row || row.role !== 'staff') {
      res.status(401).json({ error: 'Invalid staff credentials.' });
      return;
    }
    if (!row.user_is_active || !row.staff_is_active) {
      res.status(403).json({
        error: 'Your staff account is currently deactivated. Contact the Main Admin.',
      });
      return;
    }
    if (!verifyPassword(rawPass, String(row.password_hash))) {
      res.status(401).json({ error: 'Invalid staff credentials.' });
      return;
    }

    const userId = Number(row.uid);
    const staffId = Number(row.sid);
    const staffObj = getStaffById(staffId)!;
    const rolePerm = listRolePermissions().find((r) => r.roleKey === staffObj.jobRole);
    const permissions = Array.isArray(staffObj.customPermissions)
      ? staffObj.customPermissions
      : rolePerm && rolePerm.isActive
        ? rolePerm.permissions
        : [];

    db.prepare(`UPDATE users SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(
      userId
    );
    db.prepare(`UPDATE staff SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(
      staffId
    );
    logStaffActivity({
      staffId,
      userId,
      staffCode: staffObj.staffCode,
      roleKey: staffObj.jobRole,
      eventType: 'login',
      summary: `${staffObj.fullName} signed into the Staff Portal (${getRoleDisplayName(staffObj.jobRole)}).`,
    });

    const token = signAuthToken({ id: userId, email: String(row.email), role: 'staff' });
    res.json({
      token,
      user: {
        id: userId,
        email: String(row.email),
        name: staffObj.fullName,
        phone: staffObj.phone,
        role: 'staff',
        isActive: true,
        staffId: staffObj.id,
        staffCode: staffObj.staffCode,
        jobRole: staffObj.jobRole,
        permissions,
      },
      staff: staffObj,
      permissions,
    });
  });

  // Delivery Driver Portal Authentication (Driver Staff ID ZKS-XXXX or Registered Email + Password)
  app.post('/api/auth/driver/login', (req: Request, res: Response) => {
    const { identifier, email, password } = req.body as {
      identifier?: string;
      email?: string;
      password?: string;
    };
    const rawIdentifier = String(identifier || email || '').trim();
    const rawPass = String(password || '');
    if (!rawIdentifier || !rawPass) {
      res.status(400).json({ error: 'Driver ID or Email and Password are required.' });
      return;
    }

    const upperCode = rawIdentifier.toUpperCase();
    const lowerEmail = rawIdentifier.toLowerCase();

    const row = db
      .prepare(
        `SELECT u.id AS uid, u.email, u.name, u.phone, u.password_hash, u.role, u.is_active AS user_is_active,
                s.id AS sid, s.staff_code, s.job_role, s.is_active AS staff_is_active
         FROM staff s
         JOIN users u ON u.id = s.user_id
         WHERE UPPER(s.staff_code) = ? OR LOWER(u.email) = ?
         LIMIT 1`
      )
      .get(upperCode, lowerEmail) as Record<string, unknown> | undefined;

    const isDriverRow = row && (row.role === 'driver' || row.job_role === 'delivery_person');
    if (!row || !isDriverRow) {
      res.status(401).json({ error: 'Invalid delivery driver credentials.' });
      return;
    }
    if (!row.user_is_active || !row.staff_is_active) {
      res.status(403).json({
        error: 'Your driver account is currently deactivated. Contact ZENZE Dispatch Admin.',
      });
      return;
    }
    if (!verifyPassword(rawPass, String(row.password_hash))) {
      res.status(401).json({ error: 'Invalid delivery driver credentials.' });
      return;
    }

    const userId = Number(row.uid);
    const staffId = Number(row.sid);
    const staffObj = getStaffById(staffId)!;

    db.prepare(`UPDATE users SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(
      userId
    );
    db.prepare(`UPDATE staff SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(
      staffId
    );
    logStaffActivity({
      staffId,
      userId,
      staffCode: staffObj.staffCode,
      roleKey: staffObj.jobRole,
      eventType: 'login',
      summary: `Driver ${staffObj.fullName} signed into the Delivery Driver Portal.`,
    });

    const tokenRole = row.role === 'driver' ? 'driver' : 'staff';
    const token = signAuthToken({ id: userId, email: String(row.email), role: tokenRole });
    res.json({
      token,
      user: {
        id: userId,
        email: String(row.email),
        name: staffObj.fullName,
        phone: staffObj.phone,
        role: tokenRole,
        isActive: true,
        staffId: staffObj.id,
        staffCode: staffObj.staffCode,
        jobRole: staffObj.jobRole,
      },
      staff: staffObj,
    });
  });

  // ==================== CUSTOMER ACCOUNT & WISHLIST ====================
  app.get('/api/account/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const addresses = (
      db
        .prepare(`SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`)
        .all(user.id) as Array<Record<string, unknown>>
    ).map(mapAddressRow);
    const preferences = ensureCustomerPreferences(user.id, user.name, user.phone);
    res.json({ user, addresses, preferences });
  });

  app.put('/api/account/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const { name, phone, email } = req.body as { name?: string; phone?: string; email?: string };
    const cleanName = String(name ?? user.name).trim();
    const cleanPhone = String(phone ?? user.phone).trim();
    const cleanEmail = email !== undefined ? String(email).trim().toLowerCase() : user.email;

    if (!cleanName || cleanName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (cleanEmail !== user.email) {
      const duplicate = db
        .prepare(`SELECT id FROM users WHERE LOWER(email) = ? AND id != ?`)
        .get(cleanEmail, user.id);
      if (duplicate) {
        res.status(409).json({ error: 'This email address is already registered to another account.' });
        return;
      }
    }

    let nextPhone = cleanPhone;
    let nextPhoneNormalized = '';
    if (cleanPhone) {
      const phoneNorm = normalizePhoneNumber(cleanPhone);
      if (!phoneNorm.valid) {
        res.status(400).json({ error: 'Please provide a valid mobile phone number.' });
        return;
      }
      const duplicatePhone = db
        .prepare(`SELECT id FROM users WHERE role = 'customer' AND phone_normalized = ? AND id != ? LIMIT 1`)
        .get(phoneNorm.e164, user.id);
      if (duplicatePhone) {
        res.status(409).json({ error: 'This mobile phone number is already registered to another account.' });
        return;
      }
      nextPhone = phoneNorm.e164;
      nextPhoneNormalized = phoneNorm.e164;
    }

    db.prepare(
      `UPDATE users SET name = ?, phone = ?, phone_normalized = ?, email = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(cleanName, nextPhone, nextPhoneNormalized, cleanEmail, user.id);
    ensureCustomerPreferences(user.id, cleanName, nextPhone);
    db.prepare(
      `INSERT INTO customers (user_id, full_name, phone, whatsapp_number)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         full_name = excluded.full_name,
         phone = excluded.phone,
         whatsapp_number = CASE WHEN customers.whatsapp_number = '' THEN excluded.whatsapp_number ELSE customers.whatsapp_number END`
    ).run(user.id, cleanName, nextPhone, nextPhone);

    const updatedUser = {
      ...user,
      name: cleanName,
      phone: nextPhone,
      email: cleanEmail,
    };
    const nextToken =
      cleanEmail !== user.email
        ? signAuthToken({ id: user.id, email: cleanEmail, role: user.role })
        : undefined;

    res.json({ user: updatedUser, token: nextToken });
  });

  app.put('/api/account/preferences', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const current = ensureCustomerPreferences(user.id, user.name, user.phone);
    const body = req.body as Partial<CustomerPreferences>;

    const nextLang =
      body.preferredLanguage !== undefined
        ? String(body.preferredLanguage)
        : current.preferredLanguage;
    if (!['en', 'te', 'hi'].includes(nextLang)) {
      res.status(400).json({ error: 'Unsupported language selection. Choose English, Telugu, or Hindi.' });
      return;
    }

    const nextPayRaw =
      body.preferredPaymentMethod !== undefined
        ? String(body.preferredPaymentMethod).trim().toLowerCase()
        : 'cod';
    if (nextPayRaw !== 'cod') {
      res.status(400).json({ error: 'Only Cash on Delivery (COD) is supported.' });
      return;
    }
    const nextPay = 'cod';

    const nextNotifyOrder =
      body.notifyOrderUpdates !== undefined ? Boolean(body.notifyOrderUpdates) : current.notifyOrderUpdates;
    const nextNotifyPromo =
      body.notifyPromotions !== undefined ? Boolean(body.notifyPromotions) : current.notifyPromotions;

    db.prepare(
      `UPDATE customers
       SET preferred_language = ?, preferred_payment_method = ?, notify_order_updates = ?, notify_promotions = ?
       WHERE user_id = ?`
    ).run(nextLang, nextPay, nextNotifyOrder ? 1 : 0, nextNotifyPromo ? 1 : 0, user.id);

    res.json({
      preferences: {
        preferredLanguage: nextLang as LanguageCode,
        preferredPaymentMethod: nextPay as PreferredPaymentMethod,
        notifyOrderUpdates: nextNotifyOrder,
        notifyPromotions: nextNotifyPromo,
      },
    });
  });

  app.put('/api/account/fashion-preference', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rawSection = String((req.body as { preferredFashionSection?: string })?.preferredFashionSection || '').trim();
    if (!['Mens', 'Womens', ''].includes(rawSection)) {
      res.status(400).json({ error: 'Preferred fashion section must be Mens, Womens, or empty.' });
      return;
    }
    db.prepare(`UPDATE users SET preferred_fashion_section = ?, updated_at = datetime('now') WHERE id = ?`).run(
      rawSection,
      req.user!.id
    );
    res.json({ preferredFashionSection: rawSection as 'Mens' | 'Womens' | '' });
  });

  app.put('/api/account/password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    const rawCurr = String(currentPassword || '');
    const rawNew = String(newPassword || '');

    if (!rawCurr || rawNew.length < 6) {
      res.status(400).json({ error: 'Current password is required and new password must be at least 6 characters.' });
      return;
    }
    const userRow = db
      .prepare(`SELECT password_hash FROM users WHERE id = ?`)
      .get(user.id) as { password_hash: string } | undefined;
    if (!userRow || !verifyPassword(rawCurr, userRow.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
      hashPassword(rawNew),
      user.id
    );
    res.json({ updated: true });
  });

  app.get('/api/account/overview', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const preferences = ensureCustomerPreferences(user.id, user.name, user.phone);
    const addresses = (
      db
        .prepare(`SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`)
        .all(user.id) as Array<Record<string, unknown>>
    ).map(mapAddressRow);

    const orderRows = db
      .prepare(
        `SELECT id, order_number, amount_paid, discount_total, coupon_code, coupon_discount, payment_status, order_status, created_at
         FROM orders WHERE user_id = ? ORDER BY id DESC`
      )
      .all(user.id) as Array<Record<string, unknown>>;

    let completedOrdersCount = 0;
    let totalSpent = 0;
    let totalSavingsEarned = 0;
    const usedCoupons: CustomerUsedCoupon[] = [];

    for (const o of orderRows) {
      const status = String(o.order_status || '');
      const payStatus = String(o.payment_status || '');
      const paid = Number(o.amount_paid || 0);
      const disc = Number(o.discount_total || 0);
      const cDisc = Number(o.coupon_discount || 0);
      const couponCode = String(o.coupon_code || '').trim();

      if (status !== 'Cancelled' && (payStatus === 'paid' || payStatus === 'advance_paid')) {
        completedOrdersCount++;
        totalSpent += paid;
        totalSavingsEarned += disc + cDisc;
      }

      if (couponCode) {
        usedCoupons.push({
          orderNumber: String(o.order_number),
          couponCode,
          couponDiscount: cDisc,
          orderStatus: status,
          createdAt: String(o.created_at),
        });
      }
    }

    const totalOrdersCount = orderRows.length;
    const firstOrderEligible = totalOrdersCount === 0;
    const liveCoupons = getLiveCouponsForStorefront();
    const availableCoupons = liveCoupons.map((c) => ({
      ...c,
      isEligible: !c.firstOrderOnly || firstOrderEligible,
    }));

    const memberTier: CustomerRewardsSummary['memberTier'] =
      completedOrdersCount >= 3
        ? 'Patron'
        : completedOrdersCount >= 1
          ? 'Style Insider'
          : 'Member';

    const rewards: CustomerRewardsSummary = {
      completedOrdersCount,
      totalOrdersCount,
      totalSpent: Number(totalSpent.toFixed(2)),
      totalSavingsEarned: Number(totalSavingsEarned.toFixed(2)),
      firstOrderEligible,
      memberTier,
      unlockedCouponsCount: availableCoupons.filter((c) => c.isEligible).length,
    };

    const notifRows = db
      .prepare(
        `SELECT n.id, n.order_id, COALESCE(o.order_number, '') AS order_number,
                n.channel, n.template_name, n.message_body, n.measurement_link, n.api_status, n.created_at
         FROM notifications n
         LEFT JOIN orders o ON o.id = n.order_id
         WHERE n.user_id = ?
         ORDER BY n.id DESC LIMIT 50`
      )
      .all(user.id) as Array<Record<string, unknown>>;

    const notifications: CustomerNotificationItem[] = notifRows.map((n) => ({
      id: Number(n.id),
      orderId: n.order_id === null || n.order_id === undefined ? null : Number(n.order_id),
      orderNumber: String(n.order_number || ''),
      channel: String(n.channel) === 'system' ? 'system' : 'whatsapp',
      templateName: String(n.template_name || ''),
      messageBody: String(n.message_body || ''),
      measurementLink: String(n.measurement_link || ''),
      apiStatus: String(n.api_status || ''),
      createdAt: String(n.created_at || ''),
    }));

    res.json({
      user,
      preferences,
      addresses,
      rewards,
      availableCoupons,
      usedCoupons,
      notifications,
    });
  });

  app.post('/api/account/addresses', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const a = req.body as Record<string, unknown>;
    const fullName = String(a.fullName || req.user!.name).trim();
    const phone = String(a.phone || req.user!.phone).trim();
    const line1 = String(a.line1 || '').trim();
    const city = String(a.city || '').trim();
    const state = String(a.state || '').trim();
    const postalCode = String(a.postalCode || '').trim();

    if (!fullName || !phone || !line1 || !city || !state) {
      res.status(400).json({ error: 'Full name, phone, street address, city, and state are required.' });
      return;
    }

    const serviceArea = validateHyderabadDeliveryArea({ city, state, postalCode });
    if (!serviceArea.ok) {
      res.status(400).json({ error: serviceArea.error });
      return;
    }

    const coordsCheck = validateDeliveryCoordinates({
      latitude: a.deliveryLatitude ?? a.delivery_latitude,
      longitude: a.deliveryLongitude ?? a.delivery_longitude,
      accuracyM: a.deliveryLocationAccuracyM ?? a.delivery_location_accuracy_m,
      capturedAt: a.deliveryLocationCapturedAt ?? a.delivery_location_captured_at,
    });
    if (coordsCheck.error) {
      res.status(400).json({ error: coordsCheck.error });
      return;
    }

    const existingCount = db
      .prepare(`SELECT COUNT(*) AS cnt FROM addresses WHERE user_id = ?`)
      .get(req.user!.id) as { cnt: number };
    const makeDefault = Boolean(a.isDefault) || existingCount.cnt === 0;

    db.exec('BEGIN');
    try {
      if (makeDefault) {
        db.prepare(`UPDATE addresses SET is_default = 0 WHERE user_id = ?`).run(req.user!.id);
      }
      const info = db
        .prepare(
          `INSERT INTO addresses (
            user_id, label, full_name, phone, line1, line2, city, state, postal_code, country, distance_km, is_default,
            delivery_latitude, delivery_longitude, delivery_location_accuracy_m, delivery_location_captured_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.user!.id,
          String(a.label || 'Home').trim() || 'Home',
          fullName,
          phone,
          line1,
          String(a.line2 || '').trim(),
          serviceArea.city,
          serviceArea.state,
          serviceArea.postalCode,
          String(a.country || 'India').trim() || 'India',
          Number(a.distanceKm) || 12,
          makeDefault ? 1 : 0,
          coordsCheck.coords ? coordsCheck.coords.latitude : null,
          coordsCheck.coords ? coordsCheck.coords.longitude : null,
          coordsCheck.coords?.accuracyM ?? null,
          coordsCheck.coords?.capturedAt ?? null
        );
      db.exec('COMMIT');
      const created = db
        .prepare(`SELECT * FROM addresses WHERE id = ? AND user_id = ?`)
        .get(Number(info.lastInsertRowid), req.user!.id) as Record<string, unknown>;
      res.status(201).json({ address: mapAddressRow(created) });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to save address.' });
    }
  });

  app.put('/api/account/addresses/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const addrId = Number(req.params.id);
    const existing = db
      .prepare(`SELECT * FROM addresses WHERE id = ? AND user_id = ?`)
      .get(addrId, req.user!.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Delivery address not found.' });
      return;
    }

    const a = req.body as Record<string, unknown>;
    const fullName = String(a.fullName ?? existing.full_name).trim();
    const phone = String(a.phone ?? existing.phone).trim();
    const line1 = String(a.line1 ?? existing.line1).trim();
    const city = String(a.city ?? existing.city).trim();
    const state = String(a.state ?? existing.state).trim();
    const postalCode = String(a.postalCode ?? existing.postal_code).trim();

    if (!fullName || !phone || !line1 || !city || !state) {
      res.status(400).json({ error: 'Full name, phone, street address, city, and state are required.' });
      return;
    }

    const updatesAddressFields =
      a.fullName !== undefined ||
      a.phone !== undefined ||
      a.line1 !== undefined ||
      a.line2 !== undefined ||
      a.city !== undefined ||
      a.state !== undefined ||
      a.postalCode !== undefined ||
      a.country !== undefined;

    let finalCity = city;
    let finalState = state;
    let finalPostalCode = postalCode;

    if (updatesAddressFields) {
      const serviceArea = validateHyderabadDeliveryArea({ city, state, postalCode });
      if (!serviceArea.ok) {
        res.status(400).json({ error: serviceArea.error });
        return;
      }
      finalCity = serviceArea.city;
      finalState = serviceArea.state;
      finalPostalCode = serviceArea.postalCode;
    }

    const hasGpsUpdate =
      a.deliveryLatitude !== undefined ||
      a.delivery_latitude !== undefined ||
      a.deliveryLongitude !== undefined ||
      a.delivery_longitude !== undefined ||
      a.clearDeliveryLocation === true;

    let finalLat: number | null = parseFiniteCoord(existing.delivery_latitude);
    let finalLng: number | null = parseFiniteCoord(existing.delivery_longitude);
    let finalAcc: number | null = parseFiniteCoord(existing.delivery_location_accuracy_m);
    let finalCapturedAt: string | null = existing.delivery_location_captured_at
      ? String(existing.delivery_location_captured_at)
      : null;

    if (a.clearDeliveryLocation === true) {
      finalLat = null;
      finalLng = null;
      finalAcc = null;
      finalCapturedAt = null;
    } else if (hasGpsUpdate) {
      const coordsCheck = validateDeliveryCoordinates({
        latitude: a.deliveryLatitude ?? a.delivery_latitude,
        longitude: a.deliveryLongitude ?? a.delivery_longitude,
        accuracyM: a.deliveryLocationAccuracyM ?? a.delivery_location_accuracy_m,
        capturedAt: a.deliveryLocationCapturedAt ?? a.delivery_location_captured_at,
      });
      if (coordsCheck.error) {
        res.status(400).json({ error: coordsCheck.error });
        return;
      }
      if (coordsCheck.coords) {
        finalLat = coordsCheck.coords.latitude;
        finalLng = coordsCheck.coords.longitude;
        finalAcc = coordsCheck.coords.accuracyM ?? null;
        finalCapturedAt = coordsCheck.coords.capturedAt ?? null;
      } else {
        finalLat = null;
        finalLng = null;
        finalAcc = null;
        finalCapturedAt = null;
      }
    }

    const makeDefault = a.isDefault !== undefined ? Boolean(a.isDefault) : Boolean(existing.is_default);

    db.exec('BEGIN');
    try {
      if (makeDefault) {
        db.prepare(`UPDATE addresses SET is_default = 0 WHERE user_id = ?`).run(req.user!.id);
      }
      db.prepare(
        `UPDATE addresses
         SET label = ?, full_name = ?, phone = ?, line1 = ?, line2 = ?, city = ?, state = ?, postal_code = ?, country = ?, distance_km = ?, is_default = ?,
             delivery_latitude = ?, delivery_longitude = ?, delivery_location_accuracy_m = ?, delivery_location_captured_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(
        String(a.label ?? existing.label ?? 'Home').trim() || 'Home',
        fullName,
        phone,
        line1,
        String(a.line2 ?? existing.line2 ?? '').trim(),
        finalCity,
        finalState,
        finalPostalCode,
        String(a.country ?? existing.country ?? 'India').trim() || 'India',
        a.distanceKm !== undefined ? Number(a.distanceKm) || 12 : Number(existing.distance_km) || 12,
        makeDefault ? 1 : 0,
        finalLat,
        finalLng,
        finalAcc,
        finalCapturedAt,
        addrId,
        req.user!.id
      );
      db.exec('COMMIT');
      const updated = db
        .prepare(`SELECT * FROM addresses WHERE id = ? AND user_id = ?`)
        .get(addrId, req.user!.id) as Record<string, unknown>;
      res.json({ address: mapAddressRow(updated) });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update address.' });
    }
  });

  app.delete('/api/account/addresses/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const addrId = Number(req.params.id);
    const existing = db
      .prepare(`SELECT id, is_default FROM addresses WHERE id = ? AND user_id = ?`)
      .get(addrId, req.user!.id) as { id: number; is_default: number } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Delivery address not found.' });
      return;
    }
    db.prepare(`DELETE FROM addresses WHERE id = ? AND user_id = ?`).run(addrId, req.user!.id);
    if (existing.is_default) {
      const nextDefault = db
        .prepare(`SELECT id FROM addresses WHERE user_id = ? ORDER BY id DESC LIMIT 1`)
        .get(req.user!.id) as { id: number } | undefined;
      if (nextDefault) {
        db.prepare(`UPDATE addresses SET is_default = 1 WHERE id = ?`).run(nextDefault.id);
      }
    }
    res.json({ deleted: true });
  });

  app.get('/api/wishlist', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT p.* FROM wishlist w JOIN products p ON p.id = w.product_id WHERE w.user_id = ? AND p.is_published = 1 ORDER BY w.created_at DESC`
      )
      .all(req.user!.id);
    res.json({ products: rows.map((r) => hydrateProduct(r, false)) });
  });

  app.post('/api/wishlist', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const productId = Number((req.body as { productId?: number }).productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Valid productId is required.' });
      return;
    }
    const prod = db.prepare(`SELECT id FROM products WHERE id = ? AND is_published = 1`).get(productId);
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    db.prepare(`INSERT OR IGNORE INTO wishlist (user_id, product_id) VALUES (?, ?)`).run(req.user!.id, productId);
    res.status(201).json({ saved: true, productId });
  });

  app.delete('/api/wishlist/:productId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Valid productId is required.' });
      return;
    }
    db.prepare(`DELETE FROM wishlist WHERE user_id = ? AND product_id = ?`).run(req.user!.id, productId);
    res.json({ saved: false, productId });
  });

  app.post('/api/wishlist/toggle', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const productId = Number((req.body as { productId?: number }).productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Valid productId is required.' });
      return;
    }
    const prod = db.prepare(`SELECT id FROM products WHERE id = ? AND is_published = 1`).get(productId);
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const exists = db
      .prepare(`SELECT id FROM wishlist WHERE user_id = ? AND product_id = ?`)
      .get(req.user!.id, productId);
    if (exists) {
      db.prepare(`DELETE FROM wishlist WHERE user_id = ? AND product_id = ?`).run(req.user!.id, productId);
      res.json({ saved: false });
    } else {
      db.prepare(`INSERT OR IGNORE INTO wishlist (user_id, product_id) VALUES (?, ?)`).run(req.user!.id, productId);
      res.json({ saved: true });
    }
  });

  // ==================== PERSISTENT CUSTOMER CART ====================
  const loadHydratedUserCart = (userId: number) => {
    const rows = db
      .prepare(`SELECT * FROM cart_items WHERE user_id = ? ORDER BY updated_at DESC, id DESC`)
      .all(userId) as Array<Record<string, unknown>>;
    const items: Array<Record<string, unknown>> = [];
    for (const row of rows) {
      const productId = Number(row.product_id);
      const variantId = Number(row.variant_id);
      const prodRow = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as
        | Record<string, unknown>
        | undefined;
      if (!prodRow) continue;
      const product = hydrateProduct(prodRow, false);
      const matchedVariant = product.variants.find((v) => v.id === variantId) || product.variants[0];
      if (!matchedVariant) continue;
      const colorImage =
        matchedVariant.images[0] || product.primaryImages[0] || '';
      const urgentStitching = Boolean(Number(row.urgent_stitching || 0));
      const premiumPackaging = Boolean(Number(row.premium_packaging || 0));
      const taskSessionKey = String(row.task_session_key || '');
      const key = `${product.id}-${matchedVariant.id}-${String(row.size_code)}-${urgentStitching ? 1 : 0}-${premiumPackaging ? 1 : 0}-${taskSessionKey ? 1 : 0}`;
      items.push({
        id: Number(row.id),
        key,
        product,
        variantId: matchedVariant.id,
        colorName: matchedVariant.colorName,
        colorHex: matchedVariant.colorHex || '#141413',
        colorImage,
        sizeCode: String(row.size_code || 'M'),
        quantity: Math.max(1, Number(row.quantity || 1)),
        fabricSelected: String(row.fabric_selected || ''),
        urgentStitching,
        premiumPackaging,
        customizationNotes: String(row.customization_notes || ''),
        taskSessionKey: taskSessionKey || undefined,
        createdAt: String(row.created_at || ''),
        updatedAt: String(row.updated_at || ''),
      });
    }
    return items;
  };

  const clampCartItemStock = (productId: number, variantId: number, sizeCode: string, qty: number): number => {
    const prod = db.prepare(`SELECT product_type FROM products WHERE id = ?`).get(productId) as
      | { product_type?: string }
      | undefined;
    if (!prod) return 0;
    const desired = Math.max(1, Math.min(99, Math.floor(qty)));
    if (prod.product_type === 'ready_to_ship') {
      const inv = db
        .prepare(`SELECT stock_qty, COALESCE(is_enabled, 1) AS is_enabled FROM inventory WHERE product_id = ? AND variant_id = ? AND size_code = ?`)
        .get(productId, variantId, sizeCode) as { stock_qty?: number; is_enabled?: number } | undefined;
      if (!inv || Number(inv.is_enabled) === 0) return 0;
      const maxStock = Math.max(0, Number(inv.stock_qty ?? 0));
      if (maxStock <= 0) return 0;
      return Math.min(desired, maxStock);
    }
    return desired;
  };

  app.get('/api/cart', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ items: loadHydratedUserCart(req.user!.id) });
  });

  app.post('/api/cart/items', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const b = (req.body || {}) as Record<string, unknown>;
    const productId = Number(b.productId);
    const variantId = Number(b.variantId);
    const sizeCode = String(b.sizeCode || 'M').trim().slice(0, 24) || 'M';
    const quantity = Number(b.quantity ?? 1);
    const fabricSelected = String(b.fabricSelected || '').trim().slice(0, 120);
    const urgentStitching = b.urgentStitching ? 1 : 0;
    const premiumPackaging = b.premiumPackaging ? 1 : 0;
    const customizationNotes = String(b.customizationNotes || '').trim().slice(0, 1000);
    const taskSessionKey = String(b.taskSessionKey || '').trim().slice(0, 120);

    if (!Number.isInteger(productId) || productId <= 0 || !Number.isInteger(variantId) || variantId <= 0) {
      res.status(400).json({ error: 'Valid productId and variantId are required.' });
      return;
    }
    const existingVariant = db
      .prepare(`SELECT id, is_out_of_stock FROM product_variants WHERE id = ? AND product_id = ?`)
      .get(variantId, productId) as { id: number; is_out_of_stock?: number } | undefined;
    if (!existingVariant) {
      res.status(404).json({ error: 'Selected product colour variant was not found.' });
      return;
    }
    if (Number(existingVariant.is_out_of_stock || 0) === 1) {
      res.status(400).json({ error: 'Selected colour variant is currently out of stock.' });
      return;
    }

    const existing = db
      .prepare(
        `SELECT id, quantity FROM cart_items
         WHERE user_id = ? AND product_id = ? AND variant_id = ? AND size_code = ?
           AND urgent_stitching = ? AND premium_packaging = ? AND task_session_key = ?`
      )
      .get(req.user!.id, productId, variantId, sizeCode, urgentStitching, premiumPackaging, taskSessionKey) as
      | { id: number; quantity: number }
      | undefined;

    const targetQty = existing ? existing.quantity + Math.max(1, Math.floor(quantity || 1)) : Math.max(1, Math.floor(quantity || 1));
    const clampedQty = clampCartItemStock(productId, variantId, sizeCode, targetQty);
    if (clampedQty <= 0) {
      res.status(400).json({ error: `Size ${sizeCode} is currently out of stock.` });
      return;
    }

    if (existing) {
      db.prepare(
        `UPDATE cart_items
         SET quantity = ?, fabric_selected = ?, customization_notes = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`
      ).run(clampedQty, fabricSelected, customizationNotes, existing.id, req.user!.id);
    } else {
      db.prepare(
        `INSERT INTO cart_items (
          user_id, product_id, variant_id, size_code, quantity,
          fabric_selected, urgent_stitching, premium_packaging, customization_notes, task_session_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        req.user!.id,
        productId,
        variantId,
        sizeCode,
        clampedQty,
        fabricSelected,
        urgentStitching,
        premiumPackaging,
        customizationNotes,
        taskSessionKey
      );
    }
    res.json({ items: loadHydratedUserCart(req.user!.id) });
  });

  app.put('/api/cart/items/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const qty = Number((req.body as { quantity?: number })?.quantity ?? 0);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Valid cart item ID is required.' });
      return;
    }
    const existing = db
      .prepare(`SELECT * FROM cart_items WHERE id = ? AND user_id = ?`)
      .get(id, req.user!.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Cart item not found.' });
      return;
    }
    if (qty <= 0) {
      db.prepare(`DELETE FROM cart_items WHERE id = ? AND user_id = ?`).run(id, req.user!.id);
      res.json({ items: loadHydratedUserCart(req.user!.id) });
      return;
    }
    const clampedQty = clampCartItemStock(
      Number(existing.product_id),
      Number(existing.variant_id),
      String(existing.size_code || 'M'),
      qty
    );
    if (clampedQty <= 0) {
      db.prepare(`DELETE FROM cart_items WHERE id = ? AND user_id = ?`).run(id, req.user!.id);
    } else {
      db.prepare(`UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`).run(
        clampedQty,
        id,
        req.user!.id
      );
    }
    res.json({ items: loadHydratedUserCart(req.user!.id) });
  });

  app.delete('/api/cart/items/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (Number.isInteger(id) && id > 0) {
      db.prepare(`DELETE FROM cart_items WHERE id = ? AND user_id = ?`).run(id, req.user!.id);
    }
    res.json({ items: loadHydratedUserCart(req.user!.id) });
  });

  app.delete('/api/cart', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    db.prepare(`DELETE FROM cart_items WHERE user_id = ?`).run(req.user!.id);
    res.json({ items: [] });
  });

  app.post('/api/cart/sync', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const incoming = Array.isArray((req.body as { items?: unknown[] })?.items)
      ? ((req.body as { items: Array<Record<string, unknown>> }).items).slice(0, 50)
      : [];
    for (const raw of incoming) {
      const productId = Number(raw.productId);
      const variantId = Number(raw.variantId);
      if (!Number.isInteger(productId) || productId <= 0 || !Number.isInteger(variantId) || variantId <= 0) continue;
      const validVariant = db
        .prepare(`SELECT id, is_out_of_stock FROM product_variants WHERE id = ? AND product_id = ?`)
        .get(variantId, productId) as { id: number; is_out_of_stock?: number } | undefined;
      if (!validVariant || Number(validVariant.is_out_of_stock || 0) === 1) continue;
      const sizeCode = String(raw.sizeCode || 'M').trim().slice(0, 24) || 'M';
      const urgentStitching = raw.urgentStitching ? 1 : 0;
      const premiumPackaging = raw.premiumPackaging ? 1 : 0;
      const taskSessionKey = String(raw.taskSessionKey || '').trim().slice(0, 120);
      const fabricSelected = String(raw.fabricSelected || '').trim().slice(0, 120);
      const customizationNotes = String(raw.customizationNotes || '').trim().slice(0, 1000);
      const addQty = Math.max(1, Math.min(20, Math.floor(Number(raw.quantity || 1))));

      const existing = db
        .prepare(
          `SELECT id, quantity FROM cart_items
           WHERE user_id = ? AND product_id = ? AND variant_id = ? AND size_code = ?
             AND urgent_stitching = ? AND premium_packaging = ? AND task_session_key = ?`
        )
        .get(req.user!.id, productId, variantId, sizeCode, urgentStitching, premiumPackaging, taskSessionKey) as
        | { id: number; quantity: number }
        | undefined;
      const nextQty = clampCartItemStock(
        productId,
        variantId,
        sizeCode,
        existing ? Math.max(existing.quantity, addQty) : addQty
      );
      if (nextQty <= 0) continue;
      if (existing) {
        db.prepare(
          `UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
        ).run(nextQty, existing.id, req.user!.id);
      } else {
        db.prepare(
          `INSERT INTO cart_items (
            user_id, product_id, variant_id, size_code, quantity,
            fabric_selected, urgent_stitching, premium_packaging, customization_notes, task_session_key
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          req.user!.id,
          productId,
          variantId,
          sizeCode,
          nextQty,
          fabricSelected,
          urgentStitching,
          premiumPackaging,
          customizationNotes,
          taskSessionKey
        );
      }
    }
    res.json({ items: loadHydratedUserCart(req.user!.id) });
  });

  // ==================== CHECKOUT & PAYMENTS ====================
  const PICKUP_TUTORIAL_VIDEO_SETTING_KEY = 'pickup_tutorial_video';
  const MAX_PICKUP_TUTORIAL_VIDEO_BYTES = MAX_UPLOAD_FILE_BYTES; // 500 MB

  interface PickupTutorialVideoConfig {
    storedFilename: string;
    originalName: string;
    mimeType: string;
    fileSize: number;
    updatedAt: string;
    updatedBy: string;
  }

  const resolveSafeUploadFile = (storedFilename: string): string | null => {
    const base = path.basename(String(storedFilename || '').trim());
    if (!base || base === '.' || base === '..') return null;
    const resolved = path.resolve(UPLOAD_ROOT, base);
    if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) return null;
    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        return resolved;
      }
    } catch {
      return null;
    }
    return null;
  };

  const getPickupTutorialVideoConfig = (): {
    config: PickupTutorialVideoConfig;
    filePath: string;
  } | null => {
    const row = db
      .prepare(`SELECT value_json FROM admin_settings WHERE key = ?`)
      .get(PICKUP_TUTORIAL_VIDEO_SETTING_KEY) as { value_json?: string } | undefined;
    if (!row?.value_json) return null;
    try {
      const parsed = JSON.parse(row.value_json) as Partial<PickupTutorialVideoConfig>;
      if (!parsed.storedFilename || !parsed.mimeType) return null;
      const filePath = resolveSafeUploadFile(parsed.storedFilename);
      if (!filePath) return null;
      return {
        config: {
          storedFilename: path.basename(parsed.storedFilename),
          originalName: String(parsed.originalName || parsed.storedFilename),
          mimeType: String(parsed.mimeType),
          fileSize: Number(parsed.fileSize) || fs.statSync(filePath).size,
          updatedAt: String(parsed.updatedAt || new Date().toISOString()),
          updatedBy: String(parsed.updatedBy || ''),
        },
        filePath,
      };
    } catch {
      return null;
    }
  };

  const detectValidatedVideoUpload = (
    buffer: Buffer,
    rawFileName: string,
    rawContentType: string
  ): { ext: 'mp4' | 'webm' | 'mov'; mimeType: string; originalName: string } | { error: string } => {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      return { error: 'Please select a non-empty video file to upload.' };
    }
    if (buffer.length > MAX_PICKUP_TUTORIAL_VIDEO_BYTES) {
      return { error: MAX_UPLOAD_SIZE_ERROR };
    }

    let decodedName = 'pickup-tutorial.mp4';
    try {
      decodedName = decodeURIComponent(String(rawFileName || 'pickup-tutorial.mp4'));
    } catch {
      decodedName = String(rawFileName || 'pickup-tutorial.mp4');
    }
    const cleanOriginalName = path.basename(decodedName).replace(/[\r\n\0]/g, '').slice(0, 140) || 'pickup-tutorial.mp4';
    const extLower = path.extname(cleanOriginalName).toLowerCase().replace('.', '');
    const contentMime = String(rawContentType || '').split(';')[0].trim().toLowerCase();

    const allowedExts = ['mp4', 'webm', 'mov'] as const;
    let resolvedExt: 'mp4' | 'webm' | 'mov' | null = allowedExts.includes(extLower as 'mp4' | 'webm' | 'mov')
      ? (extLower as 'mp4' | 'webm' | 'mov')
      : null;
    if (!resolvedExt) {
      if (contentMime === 'video/mp4') resolvedExt = 'mp4';
      else if (contentMime === 'video/webm') resolvedExt = 'webm';
      else if (contentMime === 'video/quicktime') resolvedExt = 'mov';
    }
    if (!resolvedExt) {
      return { error: 'Only MP4, WebM, or MOV video files are supported.' };
    }

    const allowedMimes = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'application/octet-stream', '']);
    if (!allowedMimes.has(contentMime)) {
      return { error: 'Invalid video content type. Upload an MP4, WebM, or MOV file.' };
    }

    if (resolvedExt === 'webm') {
      const isWebmMagic =
        buffer.length >= 4 &&
        buffer[0] === 0x1a &&
        buffer[1] === 0x45 &&
        buffer[2] === 0xdf &&
        buffer[3] === 0xa3;
      if (!isWebmMagic) {
        return { error: 'Uploaded WebM file header is invalid or corrupted.' };
      }
      return { ext: 'webm', mimeType: 'video/webm', originalName: cleanOriginalName };
    }

    const boxType = buffer.length >= 12 ? buffer.subarray(4, 8).toString('ascii') : '';
    const validIsoBmffBoxes = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot']);
    if (!validIsoBmffBoxes.has(boxType)) {
      return { error: 'Uploaded video file does not have a valid MP4/MOV header.' };
    }
    return {
      ext: resolvedExt,
      mimeType: resolvedExt === 'mov' ? 'video/quicktime' : 'video/mp4',
      originalName: cleanOriginalName,
    };
  };

  const buildPublicVideoPayload = (
    resolved: { config: PickupTutorialVideoConfig; filePath: string } | null
  ) => {
    if (!resolved) {
      return {
        available: false,
        originalName: '',
        mimeType: '',
        fileSize: 0,
        updatedAt: null as string | null,
        updatedBy: '',
        videoUrl: null as string | null,
      };
    }
    return {
      available: true,
      originalName: resolved.config.originalName,
      mimeType: resolved.config.mimeType,
      fileSize: resolved.config.fileSize,
      updatedAt: resolved.config.updatedAt,
      updatedBy: resolved.config.updatedBy,
      videoUrl: `/api/checkout/pickup-tutorial-video?v=${encodeURIComponent(resolved.config.updatedAt)}`,
    };
  };

  app.get('/api/checkout/pickup-tutorial-video/status', (_req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const resolved = getPickupTutorialVideoConfig();
    res.json(buildPublicVideoPayload(resolved));
  });

  app.get('/api/checkout/pickup-tutorial-video', (req: Request, res: Response) => {
    const resolved = getPickupTutorialVideoConfig();
    if (!resolved) {
      res.status(404).json({ error: 'Pickup location tutorial video will be available soon.' });
      return;
    }
    const { config, filePath } = resolved;
    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = Math.max(0, parseInt(parts[0] || '0', 10) || 0);
      const end = parts[1] ? Math.min(fileSize - 1, parseInt(parts[1], 10)) : fileSize - 1;
      if (start >= fileSize || end < start) {
        res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': config.mimeType,
        'Cache-Control': 'no-store',
      });
      const stream = fs.createReadStream(filePath, { start, end });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
      });
      stream.pipe(res);
      return;
    }
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': config.mimeType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
    });
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    stream.pipe(res);
  });

  app.post('/api/orders/checkout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as {
        items: CartItemInput[];
        address: {
          fullName?: string;
          phone?: string;
          email?: string;
          houseFlatNumber?: string;
          street?: string;
          area?: string;
          landmark?: string;
          streetArea?: string;
          line1?: string;
          line2?: string;
          city?: string;
          state?: string;
          postalCode?: string;
          pickupLocationCoordinates?: string;
          deliveryLatitude?: number | string | null;
          deliveryLongitude?: number | string | null;
          deliveryLocationAccuracyM?: number | string | null;
          deliveryLocationCapturedAt?: string | null;
          ipAddress?: string;
          country?: string;
          distanceKm?: number;
        };
        deliveryMode?: 'standard' | 'express';
        paymentMethod?: string;
      };

      if (!Array.isArray(body.items) || body.items.length === 0) {
        res.status(400).json({ error: 'Your shopping cart is empty.' });
        return;
      }

      const idempotencyKey = normalizeIdempotencyKey(
        (body as { idempotencyKey?: unknown }).idempotencyKey ?? req.headers['x-idempotency-key']
      );
      if (idempotencyKey) {
        const dupOrder = findExistingOrderByIdempotencyKey(idempotencyKey, req.user!.id);
        if (dupOrder) {
          const dupItems = db
            .prepare(`SELECT id, product_id, variant_id, product_name, product_type, color_name, color_hex, color_image_url, size_code, quantity, unit_price FROM order_items WHERE order_id = ?`)
            .all(Number(dupOrder.id));
          res.status(200).json({
            orderId: Number(dupOrder.id),
            orderNumber: String(dupOrder.order_number),
            totalAmount: Number(dupOrder.total_amount),
            dueNow: Number(dupOrder.amount_paid || 0),
            remainingBalance: Number(dupOrder.remaining_balance || dupOrder.total_amount),
            paymentMethod: String(dupOrder.payment_method || 'COD'),
            paymentStatus: String(dupOrder.payment_status || 'pending'),
            amountPaid: Number(dupOrder.amount_paid || 0),
            codConfirmed: true,
            orderConfirmedAt: dupOrder.order_confirmed_at ?? null,
            promisedDeliveryDeadline: dupOrder.promised_delivery_deadline ?? null,
            fourDayGuaranteeEligible: Boolean(dupOrder.four_day_guarantee_eligible),
            deliveryGuarantee: buildDeliveryGuaranteeOrderSummary(dupOrder),
            items: dupItems,
            duplicatePrevented: true,
          });
          return;
        }
      }

      const addressValidation = validateCheckoutAddress(
        body.address as Record<string, unknown> | undefined
      );
      if (!addressValidation.address) {
        res.status(400).json({
          error: addressValidation.error || 'Complete delivery address and phone number are required.',
        });
        return;
      }
      const validatedAddress = addressValidation.address;
      const serviceAreaCheck = validateHyderabadDeliveryArea({
        city: validatedAddress.city,
        state: validatedAddress.state,
        postalCode: validatedAddress.postalCode,
      });
      if (!serviceAreaCheck.ok) {
        res.status(400).json({ error: serviceAreaCheck.error });
        return;
      }
      const deliveryIpAddress = '';
      const detectedPublicIp = extractPublicClientIp(req) || '';

      if (
        body.paymentMethod !== undefined &&
        String(body.paymentMethod).trim() !== '' &&
        String(body.paymentMethod).trim().toLowerCase() !== 'cod'
      ) {
        res.status(400).json({ error: 'Only Cash on Delivery (COD) is supported.' });
        return;
      }

      const deliveryMode = body.deliveryMode === 'express' ? 'express' : 'standard';
      const paymentMethod = 'cod';
      const orderPaymentMethod = 'COD';
      const isCodOrder = true;
      const distanceKm = Number(body.address?.distanceKm) || 12;

      let subtotal = 0;
      let discountTotal = 0;
      let taxTotal = 0;
      let deliveryCharge = 0;
      let packagingCharge = 0;
      let totalAmount = 0;
      let dueNow = 0;
      let remainingBalance = 0;
      let hasReady = false;
      let hasCustom = false;

      const preparedItems: Array<{
        product: Record<string, unknown>;
        variant: Record<string, unknown>;
        variantImage: string;
        input: CartItemInput;
        breakdown: ReturnType<typeof calculateCustomerPriceBreakdown>;
      }> = [];

      for (let idx = 0; idx < body.items.length; idx++) {
        const item = body.items[idx];
        const rawQty = Number(item.quantity);
        if (!Number.isFinite(rawQty) || !Number.isInteger(rawQty) || rawQty < 1 || rawQty > 99) {
          res.status(400).json({ error: 'Item quantity must be a whole number between 1 and 99.' });
          return;
        }
        const qty = rawQty;
        item.quantity = qty;
        const prod = db
          .prepare(`SELECT * FROM products WHERE id = ? AND is_published = 1`)
          .get(item.productId) as Record<string, unknown> | undefined;
        if (!prod) {
          res.status(400).json({ error: 'One or more products are no longer available.' });
          return;
        }
        const variantIdNum = Number(item.variantId);
        if (!Number.isInteger(variantIdNum) || variantIdNum <= 0) {
          res.status(400).json({ error: `Please select an available colour for ${String(prod.name)}.` });
          return;
        }
        const variant = db
          .prepare(`SELECT * FROM product_variants WHERE id = ? AND product_id = ? AND is_enabled = 1`)
          .get(variantIdNum, item.productId) as Record<string, unknown> | undefined;
        if (!variant) {
          res.status(400).json({ error: `Selected colour is unavailable for ${String(prod.name)}.` });
          return;
        }
        const variantLabel = String(variant.color_name || '').trim() || 'Default Style';
        if (Number(variant.is_out_of_stock) === 1) {
          res.status(400).json({
            error: `Selected style "${variantLabel}" is currently Out of Stock for ${String(prod.name)}. Please choose an available option.`,
          });
          return;
        }

        const selectedSizeCode = String(item.sizeCode || '').trim();
        if (!selectedSizeCode) {
          res.status(400).json({ error: `Please select a size for ${String(prod.name)}.` });
          return;
        }
        item.sizeCode = selectedSizeCode;

        if (prod.product_type === 'ready_to_ship') {
          hasReady = true;
          const inv = db
            .prepare(`SELECT stock_qty, COALESCE(is_enabled, 1) AS is_enabled FROM inventory WHERE variant_id = ? AND size_code = ?`)
            .get(variant.id, selectedSizeCode) as { stock_qty: number; is_enabled: number } | undefined;
          if (!inv || Number(inv.is_enabled) === 0) {
            res.status(400).json({
              error: `Size ${selectedSizeCode} (${variantLabel}) is not available for ${String(prod.name)}.`,
            });
            return;
          }
          if (inv.stock_qty <= 0) {
            res.status(400).json({
              error: `Size ${selectedSizeCode} (${variantLabel}) is currently out of stock for ${String(prod.name)}.`,
            });
            return;
          }
          if (inv.stock_qty < qty) {
            res.status(400).json({
              error: `Only ${inv.stock_qty} left in stock for ${String(prod.name)} (${variantLabel}, Size ${selectedSizeCode}).`,
            });
            return;
          }
        } else {
          hasCustom = true;
          if (selectedSizeCode !== 'Custom') {
            const inv = db
              .prepare(`SELECT stock_qty FROM inventory WHERE variant_id = ? AND size_code = ?`)
              .get(variant.id, selectedSizeCode) as { stock_qty: number } | undefined;
            if (!inv) {
              res.status(400).json({
                error: `Selected size ${selectedSizeCode} (${variantLabel}) is unavailable for ${String(prod.name)}.`,
              });
              return;
            }
          }
        }

        const vImg = db
          .prepare(`SELECT image_url FROM variant_images WHERE variant_id = ? ORDER BY is_primary DESC, sort_order ASC LIMIT 1`)
          .get(variant.id) as { image_url: string } | undefined;
        const pImg = db
          .prepare(`SELECT image_url FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, sort_order ASC LIMIT 1`)
          .get(prod.id) as { image_url: string } | undefined;

        const prodTasksEnabled = Boolean(prod.tasks_enabled);
        const requestedPricingMode = (item as { pricingMode?: string }).pricingMode;
        const requestedSpecial =
          requestedPricingMode === 'task_completion' || Boolean((item as { useSpecialPrice?: boolean }).useSpecialPrice);
        if (!prodTasksEnabled && requestedSpecial) {
          res.status(403).json({
            error: `ZENZE UNLOCK special pricing is disabled for ${String(prod.name)}.`,
          });
          return;
        }
        const taskKey = prodTasksEnabled
          ? String(item.taskSessionKey || req.headers['x-zenze-task-session'] || '').trim()
          : '';
        const taskUnlocked =
          prodTasksEnabled &&
          (isProductUnlockedForCustomerOrSession({
            productId: Number(prod.id),
            tasksEnabled: prodTasksEnabled,
            taskCompletionPrice: prod.task_completion_price,
            userId: req.user!.id,
            sessionKey: taskKey,
          }) ||
            (Boolean(taskKey) &&
              Boolean(
                buildCustomerMysterySessionResponse({
                  productRow: prod,
                  sessionKey: taskKey,
                  userId: req.user!.id,
                }).unlockedSpecialPrice
              )));
        if (prodTasksEnabled && requestedSpecial && !taskUnlocked) {
          res.status(403).json({
            error: `Complete all 5 ZENZE Mystery Game levels before ordering ${String(prod.name)} at the special price.`,
          });
          return;
        }

        const normalBreakdown = calculateCustomerPriceBreakdown({
          productId: Number(prod.id),
          productType: prod.product_type as ProductType,
          categoryId: Number(prod.category_id),
          advancePercentage: Number(prod.advance_percentage),
          variantPriceAdjustment: Number(variant.price_adjustment),
          quantity: qty,
          deliveryMode,
          distanceKm,
          urgentStitching: false,
          premiumPackaging: false,
          includeDelivery: false,
          userId: req.user!.id,
          taskUnlockedSpecialPrice: false,
        });

        const breakdown = taskUnlocked
          ? calculateCustomerPriceBreakdown({
              productId: Number(prod.id),
              productType: prod.product_type as ProductType,
              categoryId: Number(prod.category_id),
              advancePercentage: Number(prod.advance_percentage),
              variantPriceAdjustment: Number(variant.price_adjustment),
              quantity: qty,
              deliveryMode,
              distanceKm,
              urgentStitching: false,
              premiumPackaging: false,
              includeDelivery: false,
              userId: req.user!.id,
              taskUnlockedSpecialPrice: true,
            })
          : normalBreakdown;

        const unlockCalc =
          prodTasksEnabled && !taskUnlocked
            ? calculateCartUnlockDiscountForLine({
                productId: Number(prod.id),
                quantity: qty,
                unitNormalPrice: normalBreakdown.unitTotal,
                userId: req.user!.id,
                sessionKey: taskKey,
              })
            : { discountedUnits: 0, totalDiscount: 0, discountPerUnit: 0, reward: null };
        const lineUnlockDiscount = Math.min(breakdown.lineTotal, Math.max(0, Math.round(unlockCalc.totalDiscount)));
        const adjustedBreakdown =
          lineUnlockDiscount > 0
            ? {
                ...breakdown,
                lineTotal: Math.max(0, breakdown.lineTotal - lineUnlockDiscount),
                unitTotal: Math.max(0, Math.round(((breakdown.lineTotal - lineUnlockDiscount) / qty) * 100) / 100),
                discountAmount: breakdown.discountAmount + (qty > 0 ? lineUnlockDiscount / qty : 0),
                remainingBalance: Math.max(0, breakdown.remainingBalance - lineUnlockDiscount),
              }
            : breakdown;

        subtotal +=
          (breakdown.baseDressPrice +
            breakdown.fabricPrice +
            breakdown.stitchingFee +
            breakdown.embroideryFee +
            breakdown.customizationFee) *
          qty;
        discountTotal += breakdown.discountAmount * qty + lineUnlockDiscount;
        taxTotal += breakdown.taxAmount;
        deliveryCharge += breakdown.deliveryCharge;
        packagingCharge += breakdown.packagingCharge * qty;
        totalAmount += adjustedBreakdown.lineTotal;
        dueNow += adjustedBreakdown.advanceAmount;
        remainingBalance += adjustedBreakdown.remainingBalance;

        preparedItems.push({
          product: prod,
          variant,
          variantImage: vImg?.image_url || pImg?.image_url || '',
          input: { ...item, quantity: qty },
          breakdown: adjustedBreakdown,
          pricingMode: taskUnlocked || lineUnlockDiscount > 0 ? ('task_completion' as const) : ('normal' as const),
          tasksEnabledSnapshot: prodTasksEnabled ? 1 : 0,
          normalUnitPrice: normalBreakdown.unitTotal,
          specialUnitPrice: taskUnlocked || lineUnlockDiscount > 0 ? adjustedBreakdown.unitTotal : null,
          taskKey,
          redeemUnlockUnits: unlockCalc.discountedUnits,
        } as unknown as (typeof preparedItems)[number]);
      }

      const appliedCouponCode = '';
      const appliedCouponId: number | null = null;
      const couponDiscountAmount = 0;

      const summaryType =
        hasReady && hasCustom ? 'mixed' : hasCustom ? 'custom_stitching' : 'ready_to_ship';
      let orderNumber = '';
      const extendedPrepared = preparedItems as unknown as Array<{
        product: Record<string, unknown>;
        variant: Record<string, unknown>;
        variantImage: string;
        input: CartItemInput;
        breakdown: ReturnType<typeof calculateCustomerPriceBreakdown>;
        pricingMode: 'normal' | 'task_completion';
        tasksEnabledSnapshot: number;
        normalUnitPrice: number;
        specialUnitPrice: number | null;
        taskKey: string;
        redeemUnlockUnits?: number;
      }>;
      const anyTaskCompletedInitial = extendedPrepared.some((pi) => pi.pricingMode === 'task_completion');
      const firstTaskKey = extendedPrepared.find((pi) => pi.taskKey)?.taskKey || '';
      const checkoutSessionKey =
        String(req.headers['x-zenze-task-session'] || '').trim() || firstTaskKey;

      // Live authoritative cart-level Dino Runner discount (verified DB score + live DB settings + live cart quantities)
      const dinoCheckoutCalc = calculateDinoCartDiscountForCaller({
        userId: req.user!.id,
        sessionKey: checkoutSessionKey,
        items: extendedPrepared.map((pi) => ({
          productId: Number(pi.product.id),
          quantity: Math.max(1, Number(pi.input.quantity) || 1),
          unitNormalPrice: Number(pi.normalUnitPrice || 0),
        })),
      });
      const dinoCartDiscount = Math.min(totalAmount, Math.max(0, Math.round(dinoCheckoutCalc.discountAmount)));
      if (dinoCartDiscount > 0) {
        discountTotal += dinoCartDiscount;
        totalAmount = Math.max(0, totalAmount - dinoCartDiscount);
        remainingBalance = Math.max(0, remainingBalance - dinoCartDiscount);
      }
      const checkoutDinoSummary =
        dinoCheckoutCalc.summary && dinoCheckoutCalc.summary.eligibleDressCount > 0
          ? {
              ...dinoCheckoutCalc.summary,
              discountAmount: dinoCartDiscount,
              finalPayableAmount: Math.max(0, dinoCheckoutCalc.summary.eligiblePayableTotal - dinoCartDiscount),
            }
          : dinoCheckoutCalc.summary;
      const anyTaskCompleted = anyTaskCompletedInitial || dinoCartDiscount > 0;

      const initialOrderStatus = 'Order Received';
      const overallAdvPct = 0;
      const effectiveDueNow = 0;
      const effectiveRemainingBalance = totalAmount;
      const allItemsGuaranteeEligible = extendedPrepared.every(
        (pi) =>
          pi.product.four_day_guarantee_enabled === undefined ||
          pi.product.four_day_guarantee_enabled === null ||
          Number(pi.product.four_day_guarantee_enabled) === 1
      );
      const orderConfirmedAt = new Date().toISOString();
      const promisedDeliveryDeadline = allItemsGuaranteeEligible
        ? calculatePromisedDeliveryDeadline(orderConfirmedAt)
        : null;
      const initialDeliveryDelayStatus = allItemsGuaranteeEligible ? 'on_time' : 'not_guaranteed';

      let orderId = 0;
      let confirmedItems: Array<{
        id: number;
        product_id: number;
        variant_id: number;
        product_name: string;
        product_type: string;
        color_name: string;
        color_hex: string;
        color_image_url: string;
        size_code: string;
        quantity: number;
        unit_price: number;
      }> = [];

      db.exec('BEGIN IMMEDIATE;');
      try {
        if (idempotencyKey) {
          const raceDup = findExistingOrderByIdempotencyKey(idempotencyKey, req.user!.id);
          if (raceDup) {
            db.exec('COMMIT;');
            const dupItems = db
              .prepare(`SELECT id, product_id, variant_id, product_name, product_type, color_name, color_hex, color_image_url, size_code, quantity, unit_price FROM order_items WHERE order_id = ?`)
              .all(Number(raceDup.id));
            res.status(200).json({
              orderId: Number(raceDup.id),
              orderNumber: String(raceDup.order_number),
              totalAmount: Number(raceDup.total_amount),
              dueNow: Number(raceDup.amount_paid || 0),
              remainingBalance: Number(raceDup.remaining_balance || raceDup.total_amount),
              paymentMethod: String(raceDup.payment_method || 'COD'),
              paymentStatus: String(raceDup.payment_status || 'pending'),
              amountPaid: Number(raceDup.amount_paid || 0),
              codConfirmed: true,
              orderConfirmedAt: raceDup.order_confirmed_at ?? null,
              promisedDeliveryDeadline: raceDup.promised_delivery_deadline ?? null,
              fourDayGuaranteeEligible: Boolean(raceDup.four_day_guarantee_eligible),
              deliveryGuarantee: buildDeliveryGuaranteeOrderSummary(raceDup),
              items: dupItems,
              duplicatePrevented: true,
            });
            return;
          }
        }

        orderNumber = generateUnique7DigitOrderNumber();

        const orderRes = db
          .prepare(
            `INSERT INTO orders (
              order_number, user_id, customer_name, customer_email, customer_phone,
              delivery_address_json, customer_ip_address, delivery_ip_address, pickup_location_coordinates,
              delivery_latitude, delivery_longitude, delivery_location_accuracy_m, delivery_location_captured_at,
              product_type_summary, subtotal, charges_breakdown_json,
              discount_total, tax_total, delivery_charge, packaging_charge, total_amount,
              advance_percentage, amount_paid, remaining_balance, payment_method, payment_status,
              order_status, delivery_mode, whatsapp_dispatch_status, coupon_code, coupon_discount,
              order_pricing_type, task_session_key,
              order_confirmed_at, four_day_guarantee_eligible, promised_delivery_deadline, original_delivery_charge, delivery_delay_status,
              idempotency_key, stock_reserved, stock_restored
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
          )
          .run(
            orderNumber,
            req.user!.id,
            validatedAddress.fullName,
            validatedAddress.email,
            validatedAddress.phone,
            JSON.stringify(validatedAddress),
            detectedPublicIp,
            deliveryIpAddress,
            validatedAddress.pickupLocationCoordinates,
            validatedAddress.deliveryLatitude ?? null,
            validatedAddress.deliveryLongitude ?? null,
            validatedAddress.deliveryLocationAccuracyM ?? null,
            validatedAddress.deliveryLocationCapturedAt ?? null,
            summaryType,
            subtotal,
            JSON.stringify(preparedItems.map((i) => i.breakdown)),
            discountTotal,
            taxTotal,
            deliveryCharge,
            packagingCharge,
            totalAmount,
            overallAdvPct,
            effectiveRemainingBalance,
            orderPaymentMethod,
            initialOrderStatus,
            deliveryMode,
            hasCustom ? 'pending' : 'not_applicable',
            appliedCouponCode,
            couponDiscountAmount,
            anyTaskCompleted ? 'task_completion' : 'normal',
            firstTaskKey,
            orderConfirmedAt,
            allItemsGuaranteeEligible ? 1 : 0,
            promisedDeliveryDeadline,
            deliveryCharge,
            initialDeliveryDelayStatus,
            idempotencyKey,
            hasReady ? 1 : 0
          );

        if (appliedCouponId) {
          db.prepare(`UPDATE coupons SET used_count = used_count + 1, updated_at = datetime('now') WHERE id = ?`).run(
            appliedCouponId
          );
        }

        const createdOrderId = Number(orderRes.lastInsertRowid);
        recordOrderStatusHistory(
          createdOrderId,
          initialOrderStatus,
          'Cash on Delivery order received. Payment pending until cash collection.',
          req.user!.email
        );

        const insertItem = db.prepare(
          `INSERT INTO order_items (
            order_id, product_id, variant_id, product_name, product_type,
            color_name, color_hex, color_image_url, size_code, fabric_selected, quantity,
            unit_price, advance_percentage, advance_amount, remaining_amount,
            price_snapshot_json, customization_notes, pricing_mode, tasks_enabled_snapshot, normal_unit_price, special_unit_price
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        const persistedItems: Array<{
          id: number;
          product_id: number;
          variant_id: number;
          product_name: string;
          product_type: string;
          color_name: string;
          color_hex: string;
          color_image_url: string;
          size_code: string;
          quantity: number;
          unit_price: number;
        }> = [];

        for (const item of extendedPrepared) {
          const freshVariant = db
            .prepare(`SELECT id, color_name, color_hex, is_enabled, is_out_of_stock FROM product_variants WHERE id = ? AND product_id = ?`)
            .get(Number(item.variant.id), Number(item.product.id)) as Record<string, unknown> | undefined;
          const itemVariantLabel = String(item.variant.color_name || '').trim() || 'Default Style';
          if (!freshVariant || Number(freshVariant.is_enabled) !== 1 || Number(freshVariant.is_out_of_stock) === 1) {
            throw new CheckoutValidationError(
              `Selected option "${itemVariantLabel}" is no longer available for ${String(item.product.name)}.`
            );
          }

          if (item.product.product_type === 'ready_to_ship') {
            reserveReadyStockLine({
              productId: Number(item.product.id),
              variantId: Number(item.variant.id),
              sizeCode: String(item.input.sizeCode),
              quantity: Number(item.input.quantity),
              orderId: createdOrderId,
              orderNumber,
              productName: String(item.product.name),
              variantLabel: itemVariantLabel,
              actorEmail: req.user!.email,
              eventType: 'order_reserved',
            });
          }

          const colorHex = String(freshVariant.color_hex || item.variant.color_hex || '#141413');
          const itemRes = insertItem.run(
            createdOrderId,
            Number(item.product.id),
            Number(item.variant.id),
            String(item.product.name),
            String(item.product.product_type),
            String(freshVariant.color_name || item.variant.color_name),
            colorHex,
            item.variantImage,
            item.input.sizeCode,
            item.input.fabricSelected || String(item.product.fabric_name),
            item.input.quantity,
            item.breakdown.unitTotal,
            isCodOrder ? 0 : item.breakdown.advancePercentage,
            isCodOrder ? 0 : item.breakdown.advanceAmount,
            isCodOrder ? item.breakdown.lineTotal : item.breakdown.remainingBalance,
            JSON.stringify(item.breakdown),
            item.input.customizationNotes || '',
            item.pricingMode,
            item.tasksEnabledSnapshot,
            item.normalUnitPrice,
            item.specialUnitPrice
          );
          const orderItemId = Number(itemRes.lastInsertRowid);

          persistedItems.push({
            id: orderItemId,
            product_id: Number(item.product.id),
            variant_id: Number(item.variant.id),
            product_name: String(item.product.name),
            product_type: String(item.product.product_type),
            color_name: String(freshVariant.color_name || item.variant.color_name),
            color_hex: colorHex,
            color_image_url: item.variantImage,
            size_code: String(item.input.sizeCode),
            quantity: Number(item.input.quantity),
            unit_price: Number(item.breakdown.unitTotal),
          });

          if (item.redeemUnlockUnits && item.redeemUnlockUnits > 0) {
            redeemCartUnlockRewardForOrder({
              productId: Number(item.product.id),
              quantity: item.redeemUnlockUnits,
              orderId: createdOrderId,
              userId: req.user!.id,
              sessionKey: item.taskKey || null,
            });
          }

          if (item.product.product_type === 'custom_stitching') {
            db.prepare(
              `INSERT INTO measurements (order_id, order_item_id, user_id, size_mode, standard_size, status)
               VALUES (?, ?, ?, ?, ?, 'pending')`
            ).run(
              createdOrderId,
              orderItemId,
              req.user!.id,
              item.input.sizeCode === 'Custom' ? 'custom' : 'standard',
              item.input.sizeCode === 'Custom' ? '' : item.input.sizeCode
            );
            db.prepare(
              `INSERT INTO customization_requests (order_id, order_item_id, user_id, special_instructions, status)
               VALUES (?, ?, ?, ?, 'requested')`
            ).run(createdOrderId, orderItemId, req.user!.id, item.input.customizationNotes || '');
          }
        }

        // Atomically redeem the selected cart-level Dino Runner reward inside the order transaction
        if (dinoCheckoutCalc.runId && dinoCartDiscount > 0) {
          const redeemDino = redeemDinoCartRewardForOrderAtomic({
            runId: dinoCheckoutCalc.runId,
            orderId: createdOrderId,
            userId: req.user!.id,
            sessionKey: checkoutSessionKey || null,
          });
          if (!redeemDino.ok) {
            throw new CheckoutValidationError(
              'This Dino Runner reward has already been redeemed or expired. Please review your cart total and try again.',
              409
            );
          }
        }

        orderId = createdOrderId;
        confirmedItems = persistedItems;
        db.exec('COMMIT;');
      } catch (txErr) {
        try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
        throw txErr;
      }

      createOrSyncParcelForOrder(orderId, req.user!.email, 'Order Confirmed');

      let whatsappResult = null;
      if (isCodOrder && hasCustom) {
        const customItem = db
          .prepare(`SELECT * FROM order_items WHERE order_id = ? AND product_type = 'custom_stitching' LIMIT 1`)
          .get(orderId) as Record<string, unknown> | undefined;
        if (customItem) {
          whatsappResult = await dispatchCustomMeasurementWhatsApp({
            orderId,
            orderNumber,
            userId: req.user!.id,
            customerPhone: validatedAddress.phone,
            customerName: validatedAddress.fullName,
            designName: String(customItem.product_name),
            colorName: String(customItem.color_name),
            fabricSelected: String(customItem.fabric_selected),
            appBaseUrl: getAppBaseUrl(req),
          });
        }
      }

      const codReferenceId = `cod_${crypto.randomBytes(6).toString('hex')}`;
      const payRes = db
        .prepare(
          `INSERT INTO payments (
            order_id, user_id, gateway, gateway_order_id, method, payment_stage, amount, currency, status
          ) VALUES (?, ?, 'demo_verified', ?, 'cod', 'full', ?, 'INR', 'created')`
        )
        .run(orderId, req.user!.id, codReferenceId, totalAmount);

      // Clear customer's persisted backend cart once order is committed
      try {
        db.prepare(`DELETE FROM cart_items WHERE user_id = ?`).run(req.user!.id);
      } catch {
        // non-blocking cleanup
      }

      const emailNotification = await sendAdminOrderEmailNotification({
        orderId,
        eventType: 'new_order',
        eventContext: `New Cash on Delivery (COD) order placed · Payable on Delivery: INR ${totalAmount} (${deliveryMode} delivery).`,
      });

      const supabaseSync = await syncOrderToSupabaseById(orderId);
      if (!supabaseSync.synced && supabaseSync.reason && !/not configured/i.test(supabaseSync.reason)) {
        console.warn(`[supabase-orders] Order ${orderNumber} sync deferred: ${supabaseSync.reason}`);
      }

      const createdOrderRow = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as
        | Record<string, unknown>
        | undefined;
      res.status(201).json({
        orderId,
        orderNumber,
        totalAmount,
        dueNow: 0,
        remainingBalance: totalAmount,
        paymentMethod: orderPaymentMethod,
        paymentStatus: 'pending',
        amountPaid: 0,
        codConfirmed: true,
        orderConfirmedAt,
        promisedDeliveryDeadline,
        fourDayGuaranteeEligible: allItemsGuaranteeEligible,
        deliveryGuarantee: createdOrderRow ? buildDeliveryGuaranteeOrderSummary(createdOrderRow) : null,
        paymentId: Number(payRes.lastInsertRowid),
        whatsapp: whatsappResult,
        items: confirmedItems,
        dinoCartDiscount,
        dinoRewardSummary: checkoutDinoSummary,
        emailNotificationStatus: emailNotification?.deliveryStatus ?? 'failed',
        supabaseSynced: supabaseSync.synced,
      });
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      if (err instanceof CheckoutValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Checkout initialization failed.' });
    }
  });

  app.post('/api/orders/ready-made-direct', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const b = (req.body || {}) as Record<string, unknown>;
      const productId = Number(b.productId);
      const requestedVariantId = b.variantId !== undefined && b.variantId !== null ? Number(b.variantId) : 0;
      const sizeCode = String(b.sizeCode ?? b.size ?? '').trim();
      const qty = Number(b.quantity ?? 1);
      const idempotencyKey = normalizeIdempotencyKey(b.idempotencyKey ?? req.headers['x-idempotency-key']);
      if (idempotencyKey) {
        const dupOrder = findExistingOrderByIdempotencyKey(idempotencyKey, req.user?.id ?? null);
        if (dupOrder) {
          res.status(200).json({
            orderId: Number(dupOrder.id),
            orderNumber: String(dupOrder.order_number),
            totalAmount: Number(dupOrder.total_amount),
            paymentMethod: String(dupOrder.payment_method || 'COD'),
            paymentStatus: String(dupOrder.payment_status || 'pending'),
            duplicatePrevented: true,
            message: 'Your Order Has Been Received! Our ZENZE team will contact you to confirm your order.',
          });
          return;
        }
      }
      const fullName = String(b.fullName ?? '').trim();
      const rawPhone = String(b.phone ?? '').trim();
      const email = String(b.email ?? '').trim().toLowerCase();
      const fullDeliveryAddress = String(b.fullDeliveryAddress ?? b.address ?? '').trim();
      const houseFlatNumber = String(b.houseFlatNumber ?? b.line1 ?? '').trim();
      const street = String(b.street ?? '').trim();
      const area = String(b.area ?? '').trim();
      const landmark = String(b.landmark ?? '').trim();
      const cityRaw = String(b.city ?? '').trim();
      const stateRaw = String(b.state ?? '').trim();
      const postalCodeRaw = String(b.postalCode ?? b.pincode ?? '').trim();

      const deliveryIpAddress = '';

      const directCoordsCheck = validateDeliveryCoordinates({
        latitude: b.deliveryLatitude ?? b.delivery_latitude,
        longitude: b.deliveryLongitude ?? b.delivery_longitude,
        accuracyM: b.deliveryLocationAccuracyM ?? b.delivery_location_accuracy_m,
        capturedAt: b.deliveryLocationCapturedAt ?? b.delivery_location_captured_at,
      });
      if (directCoordsCheck.error) {
        res.status(400).json({ error: directCoordsCheck.error });
        return;
      }

      if (!Number.isInteger(productId) || productId <= 0) {
        res.status(400).json({ error: 'Valid dress selection is required.' });
        return;
      }
      if (fullName.length < 2 || fullName.length > 120) {
        res.status(400).json({ error: 'Please enter your Full Name (at least 2 characters).' });
        return;
      }
      const phoneNorm = normalizePhoneNumber(rawPhone);
      if (!phoneNorm.valid) {
        res.status(400).json({ error: 'Please enter a valid 10–15 digit phone number.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 160) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (cityRaw && stateRaw) {
        const areaCheckDirect = validateHyderabadDeliveryArea({
          city: cityRaw,
          state: stateRaw,
          postalCode: postalCodeRaw,
        });
        if (!areaCheckDirect.ok) {
          res.status(400).json({ error: areaCheckDirect.error });
          return;
        }
      } else {
        // Require explicit Hyderabad, Telangana & serviceable PIN code for all new direct orders
        res.status(400).json({ error: UNSUPPORTED_DELIVERY_AREA_MESSAGE });
        return;
      }
      const streetAreaCombined = [street, area, landmark ? `Landmark: ${landmark}` : '']
        .filter(Boolean)
        .join(', ');
      const effectiveHouseFlat = houseFlatNumber || fullDeliveryAddress;
      const effectiveFullAddress =
        fullDeliveryAddress ||
        [
          effectiveHouseFlat,
          streetAreaCombined,
          postalCodeRaw
            ? `${ALLOWED_DELIVERY_CITY}, ${ALLOWED_DELIVERY_STATE} - ${postalCodeRaw}`
            : `${ALLOWED_DELIVERY_CITY}, ${ALLOWED_DELIVERY_STATE}`,
        ]
          .filter(Boolean)
          .join(', ');
      if (!effectiveHouseFlat || effectiveFullAddress.length < 6 || effectiveFullAddress.length > 500) {
        res.status(400).json({ error: 'Please enter your complete Hyderabad delivery address.' });
        return;
      }
      if (street && street.length > 160) {
        res.status(400).json({ error: 'Street name is too long.' });
        return;
      }
      if (area && area.length > 160) {
        res.status(400).json({ error: 'Area name is too long.' });
        return;
      }
      if (landmark && landmark.length > 160) {
        res.status(400).json({ error: 'Landmark is too long.' });
        return;
      }
      if (!sizeCode) {
        res.status(400).json({ error: 'Please choose an available dress size.' });
        return;
      }
      if (!Number.isInteger(qty) || qty < 1 || qty > 10) {
        res.status(400).json({ error: 'Quantity must be between 1 and 10.' });
        return;
      }

      const prod = db
        .prepare(`SELECT * FROM products WHERE id = ? AND is_published = 1`)
        .get(productId) as Record<string, unknown> | undefined;
      if (!prod) {
        res.status(404).json({ error: 'Selected dress is no longer available.' });
        return;
      }
      if (prod.product_type !== 'ready_to_ship') {
        res.status(400).json({ error: 'Direct Ready-Made ordering is only available for ready-to-ship dresses.' });
        return;
      }

      const variant = (requestedVariantId > 0
        ? db
            .prepare(`SELECT * FROM product_variants WHERE id = ? AND product_id = ? AND is_enabled = 1 AND is_out_of_stock = 0`)
            .get(requestedVariantId, productId)
        : db
            .prepare(
              `SELECT * FROM product_variants WHERE product_id = ? AND is_enabled = 1 AND is_out_of_stock = 0 ORDER BY sort_order ASC, id ASC LIMIT 1`
            )
            .get(productId)) as Record<string, unknown> | undefined;

      if (!variant) {
        res.status(400).json({ error: 'Selected dress colour option is currently unavailable.' });
        return;
      }

      const invRow = db
        .prepare(`SELECT stock_qty, COALESCE(is_enabled, 1) AS is_enabled FROM inventory WHERE variant_id = ? AND size_code = ?`)
        .get(Number(variant.id), sizeCode) as { stock_qty: number; is_enabled: number } | undefined;
      if (!invRow || Number(invRow.is_enabled) === 0) {
        res.status(409).json({
          error: `Size ${sizeCode} is not available for ${String(prod.name)}.`,
        });
        return;
      }
      if (Number(invRow.stock_qty) < qty) {
        res.status(409).json({
          error: `Only ${Number(invRow.stock_qty)} left in size ${sizeCode} for ${String(prod.name)}.`,
        });
        return;
      }

      const vImg = db
        .prepare(`SELECT image_url FROM variant_images WHERE variant_id = ? ORDER BY is_primary DESC LIMIT 1`)
        .get(Number(variant.id)) as { image_url: string } | undefined;
      const pImg = db
        .prepare(`SELECT image_url FROM product_images WHERE product_id = ? ORDER BY is_primary DESC LIMIT 1`)
        .get(productId) as { image_url: string } | undefined;
      const variantImage = vImg?.image_url || pImg?.image_url || '';

      const orderUserId = resolveDirectOrderUserId(req.user);
      const breakdown = calculateCustomerPriceBreakdown({
        productId,
        productType: 'ready_to_ship',
        categoryId: Number(prod.category_id),
        advancePercentage: Number(prod.advance_percentage || 30),
        variantPriceAdjustment: Number(variant.price_adjustment || 0),
        quantity: qty,
        deliveryMode: 'standard',
        distanceKm: 10,
        urgentStitching: false,
        premiumPackaging: false,
        includeDelivery: false,
        userId: orderUserId,
        taskUnlockedSpecialPrice: false,
      });

      const subtotal =
        (breakdown.baseDressPrice +
          breakdown.fabricPrice +
          breakdown.stitchingFee +
          breakdown.embroideryFee +
          breakdown.customizationFee) *
        qty;
      const discountTotal = breakdown.discountAmount * qty;
      const taxTotal = breakdown.taxAmount;
      const deliveryCharge = breakdown.deliveryCharge;
      const packagingCharge = breakdown.packagingCharge * qty;
      const totalAmount = breakdown.lineTotal;

      let orderNumber = '';
      const detectedPublicIp = extractPublicClientIp(req) || '';
      const guaranteeEligible =
        prod.four_day_guarantee_enabled === undefined ||
        prod.four_day_guarantee_enabled === null ||
        Number(prod.four_day_guarantee_enabled) === 1;
      const orderConfirmedAt = new Date().toISOString();
      const promisedDeliveryDeadline = guaranteeEligible
        ? calculatePromisedDeliveryDeadline(orderConfirmedAt)
        : null;
      const deliveryAddressPayload = {
        fullName,
        phone: rawPhone,
        email,
        fullDeliveryAddress: effectiveFullAddress,
        houseFlatNumber: effectiveHouseFlat,
        ...(street ? { street } : {}),
        ...(area ? { area } : {}),
        ...(landmark ? { landmark } : {}),
        line1: effectiveHouseFlat,
        streetArea: streetAreaCombined,
        line2: streetAreaCombined,
        city: ALLOWED_DELIVERY_CITY,
        state: ALLOWED_DELIVERY_STATE,
        postalCode: postalCodeRaw,
        pickupLocationCoordinates: directCoordsCheck.coords ? directCoordsCheck.coords.formatted : '',
        ...(directCoordsCheck.coords
          ? {
              deliveryLatitude: directCoordsCheck.coords.latitude,
              deliveryLongitude: directCoordsCheck.coords.longitude,
              ...(directCoordsCheck.coords.accuracyM !== undefined
                ? { deliveryLocationAccuracyM: directCoordsCheck.coords.accuracyM }
                : {}),
              ...(directCoordsCheck.coords.capturedAt
                ? { deliveryLocationCapturedAt: directCoordsCheck.coords.capturedAt }
                : {}),
            }
          : {}),
        ...(deliveryIpAddress ? { ipAddress: deliveryIpAddress } : {}),
        country: 'India',
      };

      let orderId = 0;
      db.exec('BEGIN IMMEDIATE;');
      try {
        if (idempotencyKey) {
          const raceDup = findExistingOrderByIdempotencyKey(idempotencyKey, orderUserId);
          if (raceDup) {
            db.exec('COMMIT;');
            res.status(200).json({
              orderId: Number(raceDup.id),
              orderNumber: String(raceDup.order_number),
              totalAmount: Number(raceDup.total_amount),
              paymentMethod: String(raceDup.payment_method || 'COD'),
              paymentStatus: String(raceDup.payment_status || 'pending'),
              duplicatePrevented: true,
              message: 'Your Order Has Been Received! Our ZENZE team will contact you to confirm your order.',
            });
            return;
          }
        }

        orderNumber = generateUnique7DigitOrderNumber();

        const orderRes = db
          .prepare(
            `INSERT INTO orders (
              order_number, user_id, customer_name, customer_email, customer_phone,
              delivery_address_json, customer_ip_address, delivery_ip_address, pickup_location_coordinates,
              delivery_latitude, delivery_longitude, delivery_location_accuracy_m, delivery_location_captured_at,
              product_type_summary, subtotal, charges_breakdown_json,
              discount_total, tax_total, delivery_charge, packaging_charge, total_amount,
              advance_percentage, amount_paid, remaining_balance, payment_method, payment_status,
              order_status, delivery_mode, whatsapp_dispatch_status, coupon_code, coupon_discount,
              order_pricing_type, task_session_key,
              order_confirmed_at, four_day_guarantee_eligible, promised_delivery_deadline, original_delivery_charge, delivery_delay_status,
              idempotency_key, stock_reserved, stock_restored
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready_to_ship', ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'COD', 'pending', 'Order Received', 'standard', 'not_applicable', '', 0, 'normal', '', ?, ?, ?, ?, ?, ?, 1, 0)`
          )
          .run(
            orderNumber,
            orderUserId,
            fullName,
            email,
            rawPhone,
            JSON.stringify(deliveryAddressPayload),
            detectedPublicIp,
            deliveryIpAddress,
            directCoordsCheck.coords ? directCoordsCheck.coords.formatted : '',
            directCoordsCheck.coords ? directCoordsCheck.coords.latitude : null,
            directCoordsCheck.coords ? directCoordsCheck.coords.longitude : null,
            directCoordsCheck.coords?.accuracyM ?? null,
            directCoordsCheck.coords?.capturedAt ?? null,
            subtotal,
            JSON.stringify([breakdown]),
            discountTotal,
            taxTotal,
            deliveryCharge,
            packagingCharge,
            totalAmount,
            totalAmount,
            orderConfirmedAt,
            guaranteeEligible ? 1 : 0,
            promisedDeliveryDeadline,
            deliveryCharge,
            guaranteeEligible ? 'on_time' : 'not_guaranteed',
            idempotencyKey
          );

        orderId = Number(orderRes.lastInsertRowid);
        reserveReadyStockLine({
          productId,
          variantId: Number(variant.id),
          sizeCode,
          quantity: qty,
          orderId,
          orderNumber,
          productName: String(prod.name),
          variantLabel: String(variant.color_name || 'Standard'),
          actorEmail: email,
          eventType: 'order_reserved',
        });

        recordOrderStatusHistory(
          orderId,
          'Order Received',
          'Direct Ready-Made Cash on Delivery order placed.',
          email
        );

        db.prepare(
          `INSERT INTO order_items (
            order_id, product_id, variant_id, product_name, product_type,
            color_name, color_hex, color_image_url, size_code, fabric_selected, quantity,
            unit_price, advance_percentage, advance_amount, remaining_amount,
            price_snapshot_json, customization_notes, pricing_mode, tasks_enabled_snapshot, normal_unit_price, special_unit_price
          ) VALUES (?, ?, ?, ?, 'ready_to_ship', ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, '', 'normal', 0, ?, NULL)`
        ).run(
          orderId,
          productId,
          Number(variant.id),
          String(prod.name),
          String(variant.color_name || 'Standard'),
          String(variant.color_hex || '#141413'),
          variantImage,
          sizeCode,
          String(prod.fabric_name || 'Silk Blend'),
          qty,
          breakdown.unitTotal,
          breakdown.lineTotal,
          JSON.stringify(breakdown),
          breakdown.unitTotal
        );

        db.exec('COMMIT;');
      } catch (txErr) {
        try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
        throw txErr;
      }

      createOrSyncParcelForOrder(orderId, email, 'Order Confirmed');
      const codRef = `cod_${crypto.randomBytes(6).toString('hex')}`;
      db.prepare(
        `INSERT INTO payments (
          order_id, user_id, gateway, gateway_order_id, method, payment_stage, amount, currency, status
        ) VALUES (?, ?, 'demo_verified', ?, 'cod', 'full', ?, 'INR', 'created')`
      ).run(orderId, orderUserId, codRef, totalAmount);

      await sendAdminOrderEmailNotification({
        orderId,
        eventType: 'new_order',
        eventContext: `Direct Ready-Made COD order placed for ${String(prod.name)} (Size ${sizeCode}, Qty ${qty}) · Payable on Delivery: INR ${totalAmount}.`,
      });

      const supabaseSync = await syncOrderToSupabaseById(orderId);
      if (!supabaseSync.synced && supabaseSync.reason && !/not configured/i.test(supabaseSync.reason)) {
        console.warn(`[supabase-orders] Direct order ${orderNumber} sync deferred: ${supabaseSync.reason}`);
      }

      res.status(201).json({
        orderId,
        orderNumber,
        totalAmount,
        paymentMethod: 'COD',
        paymentStatus: 'pending',
        supabaseSynced: supabaseSync.synced,
        message: 'Your Order Has Been Received! Our ZENZE team will contact you to confirm your order.',
      });
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      if (err instanceof CheckoutValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to place ready-made dress order.' });
    }
  });

  app.post('/api/payments/verify', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.status(410).json({ error: 'Online payments are disabled. ZENZE supports Cash on Delivery (COD) only.' });
  });

  app.post('/api/orders/:orderNumber/pay-balance', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.status(410).json({ error: 'Online payments are disabled. ZENZE supports Cash on Delivery (COD) only.' });
  });

  // ==================== CUSTOMER ORDERS & MEASUREMENTS ====================
  app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    evaluateAndApplyDelayedDeliveryBenefits();
    const orders = db
      .prepare(`SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC`)
      .all(req.user!.id) as Array<Record<string, unknown>>;
    const hydrated = orders.map((o) => {
      const orderId = Number(o.id);
      const itemsRaw = db
        .prepare(
          `SELECT oi.*, p.slug AS product_slug
           FROM order_items oi
           LEFT JOIN products p ON p.id = oi.product_id
           WHERE oi.order_id = ?`
        )
        .all(orderId) as Array<Record<string, unknown>>;
      const reviewsByItemId = getCustomerReviewsByOrderItemIds(
        req.user!.id,
        itemsRaw.map((i) => Number(i.id))
      );
      const items: Array<Record<string, unknown>> = itemsRaw.map((i) => ({
        ...i,
        review: reviewsByItemId[Number(i.id)] || null,
      }));
      const measurements = db.prepare(`SELECT * FROM measurements WHERE order_id = ?`).all(orderId);
      const notifications = db.prepare(`SELECT * FROM notifications WHERE order_id = ? ORDER BY created_at DESC`).all(orderId);
      const payments = db.prepare(`SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC`).all(orderId);
      const returnRows = db
        .prepare(`SELECT * FROM return_requests WHERE order_id = ? AND user_id = ? ORDER BY created_at DESC, id DESC`)
        .all(orderId, req.user!.id) as Array<Record<string, unknown>>;
      const returnRequests = returnRows.map((rr) => hydrateReturnRequest(rr, false));
      const latestReturn = returnRequests[0] || null;
      const refundSummary = latestReturn
        ? {
            returnNumber: latestReturn.returnNumber,
            returnStatus: latestReturn.status,
            refundAmount:
              latestReturn.refund?.amount ??
              latestReturn.refundCalculation?.finalRefundAmount ??
              null,
            applicableDeduction:
              latestReturn.refundCalculation?.applicableDeductions ?? null,
            refundStatus:
              latestReturn.refund?.status === 'completed' ||
              latestReturn.status === 'Refunded' ||
              latestReturn.status === 'Refund Completed'
                ? 'Refunded'
                : latestReturn.refund?.status === 'rejected' ||
                    latestReturn.status === 'Rejected' ||
                    latestReturn.status === 'Return Rejected'
                  ? 'Rejected'
                  : latestReturn.refund?.status === 'processing' ||
                      latestReturn.status === 'Refund Processing'
                    ? 'Refund Processing'
                    : latestReturn.requestType === 'return'
                      ? 'Pending Review'
                      : null,
            itemCondition: latestReturn.itemCondition || '',
          }
        : null;
      const returnEligibilityByItemId: Record<number, ReturnType<typeof computeOrderItemEligibility>> = {};
      for (const item of items) {
        const itemId = Number(item.id);
        returnEligibilityByItemId[itemId] = computeOrderItemEligibility({
          orderStatus: String(o.order_status),
          deliveredAt: o.delivered_at ? String(o.delivered_at) : null,
          orderItemId: itemId,
          productType: item.product_type as ProductType,
        });
      }
      const parsedAddr = parseJsonObject(o.delivery_address_json);
      return {
        ...o,
        paymentMethod: String(o.payment_method || 'COD').toUpperCase(),
        deliveryAddress: parsedAddr,
        deliveryIpAddress: String(o.delivery_ip_address || ''),
        ...extractOrderGpsFields(o, parsedAddr),
        deliveryGuarantee: buildDeliveryGuaranteeOrderSummary(o),
        items,
        measurements,
        payments,
        statusHistory: listOrderStatusHistory(orderId),
        returnEligibilityByItemId,
        returnRequests,
        refundSummary,
        notifications: notifications.map((n) => ({
          ...n,
          manualWhatsAppUrl: buildManualWhatsAppUrl(String(n.recipient_phone), String(n.message_body)),
        })),
      };
    });
    res.json({ orders: hydrated });
  });

  app.get('/api/orders/by-id/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'Valid order ID is required.' });
      return;
    }
    const ownCheck = db
      .prepare(`SELECT id FROM orders WHERE id = ? AND user_id = ? LIMIT 1`)
      .get(orderId, req.user!.id) as { id: number } | undefined;
    if (!ownCheck) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    evaluateAndApplyDelayedDeliveryBenefits({ orderId });
    const order = db
      .prepare(`SELECT * FROM orders WHERE id = ? AND user_id = ? LIMIT 1`)
      .get(orderId, req.user!.id) as Record<string, unknown> | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const itemsRaw = db
      .prepare(
        `SELECT oi.*, p.slug AS product_slug
         FROM order_items oi
         LEFT JOIN products p ON p.id = oi.product_id
         WHERE oi.order_id = ?`
      )
      .all(orderId) as Array<Record<string, unknown>>;
    const reviewsByItemId = getCustomerReviewsByOrderItemIds(
      req.user!.id,
      itemsRaw.map((i) => Number(i.id))
    );
    const items: Array<Record<string, unknown>> = itemsRaw.map((i) => ({
      ...i,
      review: reviewsByItemId[Number(i.id)] || null,
    }));
    const measurements = db.prepare(`SELECT * FROM measurements WHERE order_id = ?`).all(orderId);
    const returnRows = db
      .prepare(`SELECT * FROM return_requests WHERE order_id = ? AND user_id = ? ORDER BY created_at DESC, id DESC`)
      .all(orderId, req.user!.id) as Array<Record<string, unknown>>;
    const returnRequests = returnRows.map((rr) => hydrateReturnRequest(rr, false));
    const statusHistory = listOrderStatusHistory(orderId);
    const returnEligibilityByItemId: Record<number, ReturnType<typeof computeOrderItemEligibility>> = {};
    for (const item of items) {
      const itemId = Number(item.id);
      returnEligibilityByItemId[itemId] = computeOrderItemEligibility({
        orderStatus: String(order.order_status),
        deliveredAt: order.delivered_at ? String(order.delivered_at) : null,
        orderItemId: itemId,
        productType: item.product_type as ProductType,
      });
    }
    const parsedOrderAddr = parseJsonObject(order.delivery_address_json);
    res.json({
      order: {
        ...order,
        paymentMethod: String(order.payment_method || 'COD').toUpperCase(),
        deliveryAddress: parsedOrderAddr,
        deliveryIpAddress: String(order.delivery_ip_address || ''),
        ...extractOrderGpsFields(order, parsedOrderAddr),
        deliveryGuarantee: buildDeliveryGuaranteeOrderSummary(order),
        items,
        measurements,
        returnEligibilityByItemId,
        returnRequests,
        statusHistory,
      },
    });
  });

  app.get('/api/orders/:orderNumber', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const initialOrder = db
      .prepare(`SELECT id FROM orders WHERE order_number = ? AND user_id = ?`)
      .get(String(req.params.orderNumber || ''), req.user!.id) as { id: number } | undefined;
    if (!initialOrder) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    evaluateAndApplyDelayedDeliveryBenefits({ orderId: Number(initialOrder.id) });
    const order = db
      .prepare(`SELECT * FROM orders WHERE id = ? AND user_id = ?`)
      .get(Number(initialOrder.id), req.user!.id) as Record<string, unknown> | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const itemsRaw = db
      .prepare(
        `SELECT oi.*, p.slug AS product_slug
         FROM order_items oi
         LEFT JOIN products p ON p.id = oi.product_id
         WHERE oi.order_id = ?`
      )
      .all(Number(order.id)) as Array<Record<string, unknown>>;
    const reviewsByItemId = getCustomerReviewsByOrderItemIds(
      req.user!.id,
      itemsRaw.map((i) => Number(i.id))
    );
    const items: Array<Record<string, unknown>> = itemsRaw.map((i) => ({
      ...i,
      review: reviewsByItemId[Number(i.id)] || null,
    }));
    const measurements = db.prepare(`SELECT * FROM measurements WHERE order_id = ?`).all(Number(order.id));
    const customizations = db.prepare(`SELECT * FROM customization_requests WHERE order_id = ?`).all(Number(order.id));
    const payments = db.prepare(`SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC`).all(Number(order.id));
    const refunds = db.prepare(`SELECT * FROM refunds WHERE order_id = ? ORDER BY created_at DESC`).all(Number(order.id));
    const returnRows = db
      .prepare(`SELECT * FROM return_requests WHERE order_id = ? AND user_id = ? ORDER BY created_at DESC, id DESC`)
      .all(Number(order.id), req.user!.id) as Array<Record<string, unknown>>;
    const returnRequests = returnRows.map((rr) => hydrateReturnRequest(rr, false));
    const statusHistory = listOrderStatusHistory(Number(order.id));
    const notifications = db
      .prepare(`SELECT * FROM notifications WHERE order_id = ? ORDER BY created_at DESC`)
      .all(Number(order.id))
      .map((n) => ({
        ...n,
        manualWhatsAppUrl: buildManualWhatsAppUrl(String(n.recipient_phone), String(n.message_body)),
      }));

    const returnEligibilityByItemId: Record<number, ReturnType<typeof computeOrderItemEligibility>> = {};
    for (const item of items) {
      const itemId = Number(item.id);
      returnEligibilityByItemId[itemId] = computeOrderItemEligibility({
        orderStatus: String(order.order_status),
        deliveredAt: order.delivered_at ? String(order.delivered_at) : null,
        orderItemId: itemId,
        productType: item.product_type as ProductType,
      });
    }

    const parsedOrderAddr = parseJsonObject(order.delivery_address_json);
    res.json({
      order: {
        ...order,
        paymentMethod: String(order.payment_method || 'COD').toUpperCase(),
        deliveryAddress: parsedOrderAddr,
        deliveryIpAddress: String(order.delivery_ip_address || ''),
        ...extractOrderGpsFields(order, parsedOrderAddr),
        deliveryGuarantee: buildDeliveryGuaranteeOrderSummary(order),
        items,
        measurements,
        customizations,
        payments,
        refunds,
        returnEligibilityByItemId,
        returnRequests,
        statusHistory,
        notifications,
      },
    });
  });

  app.post('/api/orders/:orderNumber/refund-request', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.status(403).json({
      error:
        'Direct refund requests are not available through your account. Please contact ZENZE Customer Care for cancellation or return assistance.',
    });
  });

  app.post('/api/orders/:orderNumber/cancel', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.status(403).json({
      error:
        'Once your order is placed, direct cancellation is not available through your account. Please contact ZENZE Customer Care for cancellation or return assistance.',
    });
  });

  // ==================== CUSTOMER SUPPORT TICKETS ====================
  app.get('/api/customer/support-tickets', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ tickets: listSupportTickets({ userId: req.user!.id }) });
  });

  app.post('/api/customer/support-tickets', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as {
      orderNumber?: string;
      category?: SupportTicketCategory;
      subject?: string;
      message?: string;
    };
    const subject = String(b.subject || '').trim();
    const message = String(b.message || '').trim();
    if (subject.length < 3 || message.length < 5) {
      res.status(400).json({ error: 'Please provide a clear subject and detailed message (min 5 characters).' });
      return;
    }

    let orderId: number | null = null;
    let resolvedOrderNumber = '';
    if (b.orderNumber && String(b.orderNumber).trim()) {
      const ord = db
        .prepare(`SELECT id, order_number FROM orders WHERE order_number = ? AND user_id = ?`)
        .get(String(b.orderNumber).trim(), req.user!.id) as { id: number; order_number: string } | undefined;
      if (!ord) {
        res.status(404).json({ error: 'Selected order number was not found under your account.' });
        return;
      }
      orderId = Number(ord.id);
      resolvedOrderNumber = ord.order_number;
    }

    const created = createSupportTicket({
      userId: req.user!.id,
      customerName: req.user!.name,
      customerEmail: req.user!.email,
      customerPhone: req.user!.phone,
      orderId,
      orderNumber: resolvedOrderNumber,
      category: b.category || 'query',
      subject,
      message,
    });
    res.status(201).json({ ticket: created });
  });

  // Public/Customer Support Enquiry Form (saves directly to customer_support_tickets with strict validation & rate limit)
  const supportEnquiryRateMap = new Map<string, number[]>();
  app.post('/api/support/enquiry', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
    const nowMs = Date.now();
    const recent = (supportEnquiryRateMap.get(clientIp) || []).filter((t) => nowMs - t < 60 * 60 * 1000);
    if (recent.length >= 10) {
      res.status(429).json({ error: 'Too many enquiries submitted recently. Please try again later.' });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const customerName = String(b.name || req.user?.name || '').trim().slice(0, 120);
    const customerEmail = String(b.email || req.user?.email || '').trim().toLowerCase().slice(0, 160);
    const customerPhone = String(b.phone || req.user?.phone || '').trim().slice(0, 32);
    const orderNumberInput = String(b.orderNumber || '').trim().slice(0, 40);
    const subject = String(b.subject || '').trim().slice(0, 180);
    const message = String(b.message || '').trim().slice(0, 2000);
    const allowedCategories = new Set<SupportTicketCategory>([
      'query',
      'complaint',
      'cancellation',
      'return_help',
      'refund_escalation',
    ]);
    const rawCategory = String(b.category || 'query') as SupportTicketCategory;
    const category: SupportTicketCategory = allowedCategories.has(rawCategory) ? rawCategory : 'query';

    if (customerName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (subject.length < 3) {
      res.status(400).json({ error: 'Please enter a clear subject (at least 3 characters).' });
      return;
    }
    if (message.length < 10) {
      res.status(400).json({ error: 'Please enter your message (at least 10 characters).' });
      return;
    }

    let orderId: number | null = null;
    let resolvedOrderNumber = '';
    if (orderNumberInput && req.user) {
      const ord = db
        .prepare(`SELECT id, order_number FROM orders WHERE order_number = ? AND user_id = ?`)
        .get(orderNumberInput, req.user.id) as { id: number; order_number: string } | undefined;
      if (ord) {
        orderId = Number(ord.id);
        resolvedOrderNumber = ord.order_number;
      }
    }

    const created = createSupportTicket({
      userId: req.user?.id ?? null,
      customerName,
      customerEmail,
      customerPhone,
      orderId,
      orderNumber: resolvedOrderNumber,
      category,
      subject,
      message,
    });
    void mirrorSupportEnquiryToSupabase({
      ticketNumber: created.ticketNumber,
      customerName,
      customerEmail,
      customerPhone,
      orderNumber: resolvedOrderNumber,
      category,
      subject,
      message,
    });
    recent.push(nowMs);
    supportEnquiryRateMap.set(clientIp, recent);
    res.status(201).json({
      ticketNumber: created.ticketNumber,
      status: created.status,
      createdAt: created.createdAt,
    });
  });

  // ==================== CUSTOMER 3-DAY RETURN & EXCHANGE SYSTEM ====================
  app.post('/api/returns/upload-image', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { dataUrl, fileName } = req.body as { dataUrl?: string; fileName?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Image data is required.' });
      return;
    }
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Only JPEG, PNG, and WebP proof photos are permitted.' });
      return;
    }
    const mime = match[1];
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Photo must be non-empty and under 5MB.' });
      return;
    }
    if (!matchesImageMagicBytesForMime(buffer, mime)) {
      recordSecurityEvent({
        eventType: 'invalid_upload_blocked',
        severity: 'warn',
        actorUserId: req.user?.id,
        actorEmail: req.user?.email,
        ip: req.ip || req.socket.remoteAddress,
        userAgent: String(req.headers['user-agent'] || ''),
        path: req.path,
        detail: `Blocked return photo upload with mismatched content type (${mime}).`,
      });
      res.status(400).json({ error: 'Uploaded file content does not match a valid JPEG, PNG, or WebP image.' });
      return;
    }
    const safePrefix =
      String(fileName || 'return')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 18) || 'return';
    const targetName = `ret-${safePrefix}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const resolvedPath = path.resolve(UPLOAD_ROOT, targetName);
    if (!resolvedPath.startsWith(UPLOAD_ROOT + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    fs.writeFileSync(resolvedPath, buffer, { mode: 0o640 });
    recordMediaAttachmentSafe({
      userId: req.user?.id ?? null,
      uploaderRole: req.user?.role ?? 'customer',
      category: 'return_evidence',
      storageBucket: 'return-evidence',
      storagePath: targetName,
      url: `/uploads/${targetName}`,
      originalName: String(fileName || 'return'),
      mimeType: mime,
      mediaType: 'image',
      fileSize: buffer.length,
    });
    res.status(201).json({ url: `/uploads/${targetName}` });
  });

  app.get('/api/returns/exchange-options/:orderItemId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const orderItemId = Number(req.params.orderItemId);
    if (!Number.isInteger(orderItemId) || orderItemId <= 0) {
      res.status(400).json({ error: 'Valid order item ID is required.' });
      return;
    }
    const row = db
      .prepare(
        `SELECT oi.id, oi.quantity, oi.product_type, o.user_id
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE oi.id = ? AND o.user_id = ?`
      )
      .get(orderItemId, req.user!.id) as
      | { id: number; quantity: number; product_type: string; user_id: number }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Order item not found for your account.' });
      return;
    }
    res.json({
      isCustomStitching: row.product_type === 'custom_stitching',
      options: getExchangeStockOptionsForOrderItem(orderItemId, Number(row.quantity)),
    });
  });

  app.get('/api/returns/refund-preview', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const orderNumber = String(req.query.orderNumber || '').trim();
    const orderItemId = Number(req.query.orderItemId);
    const reasonCode = typeof req.query.reasonCode === 'string' ? req.query.reasonCode.trim() : undefined;
    if (!orderNumber || !Number.isInteger(orderItemId) || orderItemId <= 0) {
      res.status(400).json({ error: 'Valid orderNumber and orderItemId are required.' });
      return;
    }
    const order = db
      .prepare(`SELECT id FROM orders WHERE order_number = ? AND user_id = ?`)
      .get(orderNumber, req.user!.id) as { id: number } | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found for your account.' });
      return;
    }
    const breakdown = calculateReturnRefundBreakdown({
      orderId: Number(order.id),
      orderItemId,
      reasonCode,
    });
    if (!breakdown) {
      res.status(404).json({ error: 'Order item not found inside this order.' });
      return;
    }
    res.json({ refundCalculation: breakdown });
  });

  app.get('/api/returns', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ requests: getCustomerReturnRequests(req.user!.id) });
  });

  app.post('/api/returns', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as {
      orderNumber?: string;
      orderItemId?: number;
      requestType?: ReturnRequestType;
      reasonCode?: ReturnReasonCode;
      customerExplanation?: string;
      imageUrls?: string[];
      hasOriginalPackaging?: boolean;
      replacementVariantId?: number;
      replacementSizeCode?: string;
    };

    const orderNumber = String(body.orderNumber || '').trim();
    const orderItemId = Number(body.orderItemId);
    const requestType: ReturnRequestType = body.requestType === 'exchange' ? 'exchange' : 'return';
    const reasonCode = String(body.reasonCode || '') as ReturnReasonCode;
    const customerExplanation = String(body.customerExplanation || '').trim();
    const hasOriginalPackaging = body.hasOriginalPackaging !== false;

    if (requestType === 'exchange') {
      res.status(400).json({
        error: 'ZENZE does not provide product exchanges. Please submit a return request instead.',
      });
      return;
    }

    if (!orderNumber || !Number.isInteger(orderItemId) || orderItemId <= 0) {
      res.status(400).json({ error: 'Valid order number and order item are required.' });
      return;
    }
    const reasonMeta = RETURN_REASON_CATALOG[reasonCode];
    if (!reasonMeta) {
      res.status(400).json({ error: 'Please select a valid return reason.' });
      return;
    }
    if (customerExplanation.length > 2000) {
      res.status(400).json({ error: 'Return description must be 2000 characters or fewer.' });
      return;
    }

    const rawImages = Array.isArray(body.imageUrls) ? body.imageUrls : [];
    const imageUrls = Array.from(
      new Set(rawImages.map((u) => String(u || '').trim()).filter(isSafeReturnImageUrl))
    ).slice(0, 5);
    if (rawImages.length > 0 && imageUrls.length === 0) {
      res.status(400).json({ error: 'Uploaded return photos must use valid server upload URLs.' });
      return;
    }

    const order = db
      .prepare(`SELECT * FROM orders WHERE order_number = ? AND user_id = ?`)
      .get(orderNumber, req.user!.id) as Record<string, unknown> | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found for your account.' });
      return;
    }

    const orderId = Number(order.id);
    const item = db
      .prepare(`SELECT * FROM order_items WHERE id = ? AND order_id = ?`)
      .get(orderItemId, orderId) as Record<string, unknown> | undefined;
    if (!item) {
      res.status(404).json({ error: 'Order item not found inside this order.' });
      return;
    }

    const productType = item.product_type as ProductType;
    const isCustomStitching = productType === 'custom_stitching';

    if (isCustomStitching && !reasonMeta.customStitchingAllowed) {
      res.status(400).json({
        error:
          'Ordinary change-of-mind returns are not permitted for custom-stitched garments. Please select another reason for Admin review.',
      });
      return;
    }
    if (!isCustomStitching && !reasonMeta.readyToShipAllowed) {
      res.status(400).json({ error: 'Selected reason is specific to custom-stitched items.' });
      return;
    }

    const eligibility = computeOrderItemEligibility({
      orderStatus: String(order.order_status),
      deliveredAt: order.delivered_at ? String(order.delivered_at) : null,
      orderItemId,
      productType,
    });

    if (!eligibility.isDelivered) {
      res.status(400).json({ error: 'Return requests are only permitted after the order has been delivered.' });
      return;
    }
    if (!eligibility.deliveredAt || !eligibility.returnDeadlineAt) {
      res.status(400).json({ error: 'Delivery timestamp is missing for this order. Please contact Customer Care.' });
      return;
    }
    if (!eligibility.withinStandardWindow) {
      res.status(400).json({
        error: 'Return period has expired. Returns are accepted only within 3 calendar days of delivery.',
      });
      return;
    }
    if (eligibility.hasActiveRequest) {
      res.status(409).json({
        error: `A return request (${eligibility.activeReturnNumber}) has already been submitted for this order item.`,
      });
      return;
    }

    const isStatutoryException = reasonMeta.isStatutory;
    const deliveredSnapshot = eligibility.deliveredAt;
    const deadlineSnapshot = eligibility.returnDeadlineAt;

    const returnNumber = generateReturnNumber();
    let createdReturnId = 0;
    const refundBreakdown = calculateReturnRefundBreakdown({
      orderId,
      orderItemId,
      reasonCode,
    });

    db.exec('BEGIN IMMEDIATE;');
    try {
      const duplicateCheck = db
        .prepare(
          `SELECT rr.return_number
           FROM return_request_items rri
           JOIN return_requests rr ON rr.id = rri.return_request_id
           WHERE rri.order_item_id = ? AND rr.allow_re_request = 0
           ORDER BY rr.id DESC
           LIMIT 1`
        )
        .get(orderItemId) as { return_number: string } | undefined;
      if (duplicateCheck) {
        throw new Error(`DUPLICATE:${duplicateCheck.return_number}`);
      }

      const qty = Number(item.quantity);
      const unitPrice = Number(item.unit_price);
      const lineTotal = unitPrice * qty;

      const reqInsert = db
        .prepare(
          `INSERT INTO return_requests (
            return_number, order_id, user_id, request_type, reason_code, reason_label,
            customer_explanation, is_statutory_exception, is_custom_stitching,
            delivered_at_snapshot, return_deadline_at, status, customer_comment,
            has_original_packaging, refund_approved, allow_re_request
          ) VALUES (?, ?, ?, 'return', ?, ?, ?, ?, ?, ?, ?, 'Return Requested', ?, ?, 0, 0)`
        )
        .run(
          returnNumber,
          orderId,
          req.user!.id,
          reasonCode,
          reasonMeta.label,
          customerExplanation,
          isStatutoryException ? 1 : 0,
          isCustomStitching ? 1 : 0,
          deliveredSnapshot,
          deadlineSnapshot,
          'Return request received and awaiting Admin review. Submission does not automatically approve a return or refund.',
          hasOriginalPackaging ? 1 : 0
        );
      createdReturnId = Number(reqInsert.lastInsertRowid);

      db.prepare(
        `INSERT INTO return_request_items (
          return_request_id, order_item_id, product_id, variant_id, product_name,
          product_type, color_name, color_image_url, size_code, quantity,
          purchase_unit_price, purchase_line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        createdReturnId,
        orderItemId,
        Number(item.product_id),
        Number(item.variant_id),
        String(item.product_name),
        productType,
        String(item.color_name),
        String(item.color_image_url),
        String(item.size_code),
        qty,
        unitPrice,
        lineTotal
      );

      if (refundBreakdown && requestType === 'return') {
        db.prepare(
          `INSERT INTO refund_calculations (
            return_request_id, order_id, order_item_id, product_id,
            customer_paid_amount, product_selling_price, return_pickup_charge,
            other_disclosed_deductions, applicable_deductions, deduction_disclosed,
            deduction_reason, final_refund_amount, calculation_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          createdReturnId,
          orderId,
          orderItemId,
          Number(item.product_id),
          refundBreakdown.customerPaidAmount,
          refundBreakdown.productSellingPrice,
          refundBreakdown.returnPickupCharge,
          refundBreakdown.otherDisclosedDeductions,
          refundBreakdown.applicableDeductions,
          refundBreakdown.deductionDisclosed ? 1 : 0,
          refundBreakdown.deductionReason,
          refundBreakdown.finalRefundAmount,
          JSON.stringify(refundBreakdown)
        );
      }

      const insertImgStmt = db.prepare(
        `INSERT INTO return_images (return_request_id, image_url, caption, uploaded_by_user_id) VALUES (?, ?, ?, ?)`
      );
      for (const imgUrl of imageUrls) {
        insertImgStmt.run(createdReturnId, imgUrl, 'Customer uploaded proof photo', req.user!.id);
      }

      db.prepare(`INSERT INTO return_pickups (return_request_id, pickup_status) VALUES (?, 'not_scheduled')`).run(
        createdReturnId
      );

      const historyNoteParts = [`Submitted return request for ${String(item.product_name)} (${reasonMeta.label}) within the 3 calendar day return window.`];
      if (isCustomStitching) {
        historyNoteParts.push('Custom-stitched item return routed for manual Admin review.');
      }
      db.prepare(
        `INSERT INTO return_status_history (
          return_request_id, status, note, internal_only, actor_role, actor_email
        ) VALUES (?, 'Return Requested', ?, 0, 'customer', ?)`
      ).run(createdReturnId, historyNoteParts.join(' '), req.user!.email);

      recordCustomerReturnNotification({
        orderId,
        userId: req.user!.id,
        customerPhone: String(order.customer_phone),
        returnNumber,
        status: 'Return Requested',
        message: `Your ${requestType} request for ${String(item.product_name)} has been received and will be reviewed shortly.`,
      });

      db.exec('COMMIT;');

      const linkedParcel = db.prepare(`SELECT id FROM parcels WHERE order_id = ?`).get(orderId) as
        | { id: number }
        | undefined;
      if (linkedParcel) {
        updateParcelStatus({
          parcelId: Number(linkedParcel.id),
          status: 'Return Requested',
          note: `Customer submitted ${requestType} request (${returnNumber}).`,
          actorEmail: req.user!.email,
        });
      }
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore rollback error
      }
      if (err instanceof Error && err.message.startsWith('DUPLICATE:')) {
        res.status(409).json({
          error: `An active return request (${err.message.slice('DUPLICATE:'.length)}) already exists for this order item.`,
        });
        return;
      }
      throw err;
    }

    await sendAdminOrderEmailNotification({
      orderId,
      eventType: 'payment_update',
      eventContext: `[Return & Exchange ${returnNumber}] Customer submitted a ${requestType} request (${reasonMeta.label})${isCustomStitching ? ' [Custom-Stitched Manual Review]' : ''}${isStatutoryException ? ' [Statutory Consumer Rights Review]' : ''}.`,
    });

    const createdRow = db
      .prepare(`SELECT * FROM return_requests WHERE id = ?`)
      .get(createdReturnId) as Record<string, unknown>;
    res.status(201).json({ request: hydrateReturnRequest(createdRow, false) });
  });

  // Measurement access via auth OR signed WhatsApp token
  app.get('/api/measurements/access/:orderNumber', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const orderNumber = String(req.params.orderNumber || '');
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const tokenPayload = token ? verifyMeasurementToken(token) : null;

    const order = db
      .prepare(`SELECT * FROM orders WHERE order_number = ?`)
      .get(orderNumber) as Record<string, unknown> | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const authorizedByUser = req.user && (req.user.id === Number(order.user_id) || req.user.role === 'admin');
    const authorizedByToken =
      tokenPayload && tokenPayload.orderNumber === orderNumber && tokenPayload.userId === Number(order.user_id);

    if (!authorizedByUser && !authorizedByToken) {
      res.status(401).json({ error: 'Valid account sign-in or secure measurement link required.' });
      return;
    }

    const items = db
      .prepare(`SELECT * FROM order_items WHERE order_id = ? AND product_type = 'custom_stitching'`)
      .all(Number(order.id));
    const measurements = db.prepare(`SELECT * FROM measurements WHERE order_id = ?`).all(Number(order.id));
    const customizations = db.prepare(`SELECT * FROM customization_requests WHERE order_id = ?`).all(Number(order.id));

    res.json({
      order: {
        id: Number(order.id),
        orderNumber: String(order.order_number),
        customerName: String(order.customer_name),
        orderStatus: String(order.order_status),
      },
      items,
      measurements,
      customizations,
    });
  });

  app.post('/api/measurements/:orderNumber', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const orderNumber = String(req.params.orderNumber || '');
    const body = req.body as Record<string, unknown>;
    const token = String(body.token || '');
    const tokenPayload = token ? verifyMeasurementToken(token) : null;

    const order = db
      .prepare(`SELECT * FROM orders WHERE order_number = ?`)
      .get(orderNumber) as Record<string, unknown> | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const authorizedByUser = req.user && (req.user.id === Number(order.user_id) || req.user.role === 'admin');
    const authorizedByToken =
      tokenPayload && tokenPayload.orderNumber === orderNumber && tokenPayload.userId === Number(order.user_id);

    if (!authorizedByUser && !authorizedByToken) {
      res.status(401).json({ error: 'Unauthorized measurement submission.' });
      return;
    }

    const orderItemId = Number(body.orderItemId);
    const sizeMode = body.sizeMode === 'standard' ? 'standard' : 'custom';

    db.prepare(
      `UPDATE measurements SET
        size_mode = ?, standard_size = ?, chest = ?, waist = ?, hips = ?,
        shoulder = ?, sleeve_length = ?, dress_length = ?, neck_depth = ?,
        armhole = ?, other_measurements = ?, custom_notes = ?, status = 'submitted',
        updated_at = datetime('now')
       WHERE order_id = ? AND order_item_id = ?`
    ).run(
      sizeMode,
      String(body.standardSize || ''),
      String(body.chest || ''),
      String(body.waist || ''),
      String(body.hips || ''),
      String(body.shoulder || ''),
      String(body.sleeveLength || ''),
      String(body.dressLength || ''),
      String(body.neckDepth || ''),
      String(body.armhole || ''),
      String(body.otherMeasurements || ''),
      String(body.customNotes || ''),
      Number(order.id),
      orderItemId
    );

    db.prepare(
      `UPDATE customization_requests SET
        neck_change = ?, sleeve_change = ?, length_change = ?,
        fabric_preference = ?, special_instructions = ?, status = 'under_review',
        updated_at = datetime('now')
       WHERE order_id = ? AND order_item_id = ?`
    ).run(
      String(body.neckChange || ''),
      String(body.sleeveChange || ''),
      String(body.lengthChange || ''),
      String(body.fabricPreference || ''),
      String(body.specialInstructions || ''),
      Number(order.id),
      orderItemId
    );

    res.json({ saved: true, orderStatus: String(order.order_status || 'Order Received') });
  });

  // ==================== ADMIN PROTECTED ROUTES ====================
  app.get('/api/admin/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const totalEmployees = (db.prepare(`SELECT COUNT(*) AS c FROM staff`).get() as { c: number }).c;
    const activeEmployees = (db.prepare(`SELECT COUNT(*) AS c FROM staff WHERE is_active = 1`).get() as { c: number }).c;
    const totalCustomers = (
      db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'customer'`).get() as { c: number }
    ).c;
    const totalProducts = (db.prepare(`SELECT COUNT(*) AS c FROM products`).get() as { c: number }).c;
    const pendingApprovalProducts = (
      db.prepare(`SELECT COUNT(*) AS c FROM products WHERE approval_status = 'pending_approval'`).get() as { c: number }
    ).c;
    const totalOrders = (db.prepare(`SELECT COUNT(*) AS c FROM orders`).get() as { c: number }).c;
    const readyOrders = (
      db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE product_type_summary = 'ready_to_ship'`).get() as { c: number }
    ).c;
    const customOrders = (
      db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE product_type_summary != 'ready_to_ship'`).get() as { c: number }
    ).c;
    const pendingOrders = (
      db
        .prepare(`SELECT COUNT(*) AS c FROM orders WHERE order_status NOT IN ('Delivered', 'Cancelled')`)
        .get() as { c: number }
    ).c;
    const completedOrders = (
      db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE order_status = 'Delivered'`).get() as { c: number }
    ).c;
    const taskCompletedOrders = (
      db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE order_pricing_type = 'task_completion'`).get() as { c: number }
    ).c;
    const deliveredParcels = (
      db.prepare(`SELECT COUNT(*) AS c FROM parcels WHERE parcel_status = 'Delivered'`).get() as { c: number }
    ).c;
    const returnRequests = (
      db.prepare(`SELECT COUNT(*) AS c FROM return_requests`).get() as { c: number }
    ).c;
    const pendingRefunds = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM return_requests
           WHERE request_type = 'return'
             AND status NOT IN ('Rejected', 'Return Rejected', 'Refund Completed')`
        )
        .get() as { c: number }
    ).c;
    const financials = db
      .prepare(
        `SELECT
          COALESCE(SUM(total_amount), 0) AS totalSales,
          COALESCE(SUM(amount_paid), 0) AS paymentReceived,
          COALESCE(SUM(remaining_balance), 0) AS remainingBalances
         FROM orders WHERE order_status != 'Cancelled'`
      )
      .get() as { totalSales: number; paymentReceived: number; remainingBalances: number };
    const companyFinSummary = getCompanyFinancialSummary();
    const advanceReceived = (
      db
        .prepare(`SELECT COALESCE(SUM(amount), 0) AS a FROM payments WHERE payment_stage = 'advance' AND status = 'verified'`)
        .get() as { a: number }
    ).a;
    const refundsTotal = (
      db
        .prepare(`SELECT COALESCE(SUM(amount), 0) AS r FROM refunds WHERE status IN ('completed', 'processing', 'requested')`)
        .get() as { r: number }
    ).r;

    const now = new Date();
    const salaryAgg = db
      .prepare(
        `SELECT
           COALESCE(SUM(final_salary), 0) AS totalPayable,
           COALESCE(SUM(total_paid), 0) AS totalPaid,
           COALESCE(SUM(remaining_salary), 0) AS totalRemaining
         FROM salary_records
         WHERE month = ? AND year = ?`
      )
      .get(now.getUTCMonth() + 1, now.getUTCFullYear()) as {
      totalPayable: number;
      totalPaid: number;
      totalRemaining: number;
    };

    const openStitchingProblems = (
      db.prepare(`SELECT COUNT(*) AS c FROM stitching_tasks WHERE stitching_status = 'Problem Reported'`).get() as {
        c: number;
      }
    ).c;
    const escalatedSupportTickets = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM customer_support_tickets WHERE escalated_to_admin = 1 AND status NOT IN ('Resolved', 'Closed')`
        )
        .get() as { c: number }
    ).c;

    const recentOrders = db.prepare(`SELECT * FROM orders ORDER BY created_at DESC LIMIT 8`).all();
    const whatsappStatus = getWhatsAppConfigStatus();
    const resendStatus = getResendConfigStatus();

    res.json({
      kpis: {
        totalEmployees,
        activeEmployees,
        totalCustomers,
        totalProducts,
        pendingApprovalProducts,
        totalOrders,
        readyOrders,
        customOrders,
        pendingOrders,
        completedOrders,
        taskCompletedOrders,
        deliveredParcels,
        returnRequests,
        pendingRefunds,
        companyRevenue: companyFinSummary.totalCompanyRevenue || financials.paymentReceived,
        companyExpenses: Number(
          (
            companyFinSummary.totalDressPurchaseCosts +
            companyFinSummary.totalTailorPayments +
            companyFinSummary.totalDeliveryExpenses +
            companyFinSummary.totalPackagingExpenses +
            companyFinSummary.totalOtherBusinessExpenses +
            companyFinSummary.totalStaffSalariesEarned
          ).toFixed(2)
        ),
        staffSalarySummary: {
          month: now.getUTCMonth() + 1,
          year: now.getUTCFullYear(),
          totalPayable: Number(salaryAgg.totalPayable || 0),
          totalPaid: Number(salaryAgg.totalPaid || 0),
          totalRemaining: Number(salaryAgg.totalRemaining || 0),
        },
        openStitchingProblems,
        escalatedSupportTickets,
        totalSales: financials.totalSales,
        paymentReceived: financials.paymentReceived,
        advancePaymentsReceived: advanceReceived,
        remainingBalances: financials.remainingBalances,
        refundsTotal,
      },
      recentOrders,
      integrations: {
        codOnly: true,
        whatsappConfigured: whatsappStatus.isConfigured,
        resendConfigured: resendStatus.isReady,
      },
    });
  });

  // Admin Media Upload Endpoint (supports images & videos up to 1 GB via streaming or legacy base64)
  const adminMediaUploadHandler = async (req: AuthenticatedRequest, res: Response) => {
    const rawProductId = String(req.headers['x-product-id'] || '').trim();
    const productEntityId = /^\d+$/.test(rawProductId) ? rawProductId : null;
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentType.includes('application/json')) {
      const saved = handleLegacyBase64ImageUpload(req, res, {
        defaultFileName: 'dress',
        allowedKind: 'image_or_video',
      });
      if (saved) {
        recordMediaAttachmentSafe({
          userId: req.user?.id ?? null,
          uploaderRole: req.user?.role ?? 'admin',
          category: 'product_media',
          entityType: 'product',
          entityId: productEntityId,
          storageBucket: 'product-media',
          storagePath: saved.storedFilename,
          url: saved.url,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          mediaType: saved.mediaType,
          fileSize: saved.fileSize,
        });
        res.status(201).json({
          url: saved.url,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          mediaType: saved.mediaType,
          fileSize: saved.fileSize,
        });
      }
      return;
    }
    const saved = await handleDirectBinaryUpload(req, res, {
      allowedKind: 'image_or_video',
      defaultFileName: 'dress',
    });
    if (saved) {
      recordMediaAttachmentSafe({
        userId: req.user?.id ?? null,
        uploaderRole: req.user?.role ?? 'admin',
        category: 'product_media',
        entityType: 'product',
        entityId: productEntityId,
        storageBucket: 'product-media',
        storagePath: saved.storedFilename,
        url: saved.url,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        mediaType: saved.mediaType,
        fileSize: saved.fileSize,
      });
      res.status(201).json({
        url: saved.url,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        mediaType: saved.mediaType,
        fileSize: saved.fileSize,
      });
    }
  };
  app.post(
    '/api/admin/upload-image',
    requirePermission(['products.create', 'products.edit']),
    adminMediaUploadHandler
  );
  app.post(
    '/api/admin/upload-media',
    requirePermission(['products.create', 'products.edit']),
    adminMediaUploadHandler
  );

  // Admin & Product Manager Products CRUD
  app.get(
    '/api/admin/products',
    requirePermission(['products.create', 'products.edit', 'products.submit_approval', 'payments.reports', 'parcels.view']),
    (req: AuthenticatedRequest, res: Response) => {
      const approvalStatus = typeof req.query.approvalStatus === 'string' ? req.query.approvalStatus : '';
      const rows = approvalStatus
        ? db
            .prepare(`SELECT * FROM products WHERE approval_status = ? ORDER BY created_at DESC, id DESC`)
            .all(approvalStatus)
        : db.prepare(`SELECT * FROM products ORDER BY created_at DESC, id DESC`).all();
      const salesMap = getProductSalesCountsMap();
      res.json({ products: rows.map((r) => hydrateProduct(r, true, salesMap)) });
    }
  );

  app.post(
    '/api/admin/products',
    requirePermission(['products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
    try {
      const b = req.body as Record<string, unknown>;
      const name = String(b.name || '').trim();
      if (!name) {
        res.status(400).json({ error: 'Dress name is required.' });
        return;
      }
      const rawProductType = b.productType === 'custom_stitching' ? 'custom_stitching' : 'ready_to_ship';
      if (b.uploadScope === 'ready_made' && rawProductType !== 'ready_to_ship') {
        res.status(400).json({
          error: 'Stitching designs cannot be uploaded under Ready-Made Dresses. Use the Stitching Designs section instead.',
        });
        return;
      }
      const requestedDept =
        b.department === 'boys' ? 'boys' : b.department === 'girls' ? 'girls' : null;
      let targetCategoryId = Number(b.categoryId) || 0;
      let targetCategoryRow = targetCategoryId
        ? (db
            .prepare(`SELECT id, slug, parent_section FROM categories WHERE id = ?`)
            .get(targetCategoryId) as { id: number; slug: string; parent_section: string } | undefined)
        : undefined;
      if (targetCategoryRow && String(targetCategoryRow.slug).toLowerCase() === 'stitching-dresses') {
        res.status(400).json({
          error: 'Stitching designs must be uploaded inside Stitching Designs, not Ready-Made Dresses.',
        });
        return;
      }
      if (requestedDept === 'boys' && (!targetCategoryRow || String(targetCategoryRow.parent_section) !== 'Mens')) {
        const boysCat = db
          .prepare(
            `SELECT id, slug, parent_section FROM categories WHERE parent_section = 'Mens' AND LOWER(slug) != 'stitching-dresses' ORDER BY display_order ASC, id ASC LIMIT 1`
          )
          .get() as { id: number; slug: string; parent_section: string } | undefined;
        if (boysCat) {
          targetCategoryRow = boysCat;
          targetCategoryId = boysCat.id;
        } else {
          const insCat = db
            .prepare(
              `INSERT INTO categories (name, slug, description, parent_section, image_url, display_order, is_active) VALUES (?, ?, ?, 'Mens', '', 10, 1)`
            )
            .run('Boys Ready-Made', 'boys-ready-made', 'Ready-made dresses and garments for boys.');
          targetCategoryId = Number(insCat.lastInsertRowid);
          targetCategoryRow = { id: targetCategoryId, slug: 'boys-ready-made', parent_section: 'Mens' };
        }
      } else if (
        requestedDept === 'girls' &&
        (!targetCategoryRow || !['Womens', 'Traditional', 'Special'].includes(String(targetCategoryRow.parent_section)))
      ) {
        const girlsCat = db
          .prepare(
            `SELECT id, slug, parent_section FROM categories WHERE parent_section IN ('Womens', 'Traditional', 'Special') AND LOWER(slug) != 'stitching-dresses' ORDER BY display_order ASC, id ASC LIMIT 1`
          )
          .get() as { id: number; slug: string; parent_section: string } | undefined;
        if (girlsCat) {
          targetCategoryRow = girlsCat;
          targetCategoryId = girlsCat.id;
        } else {
          const insCat = db
            .prepare(
              `INSERT INTO categories (name, slug, description, parent_section, image_url, display_order, is_active) VALUES (?, ?, ?, 'Womens', '', 1, 1)`
            )
            .run('Girls Ready-Made', 'girls-ready-made', 'Ready-made dresses and garments for girls.');
          targetCategoryId = Number(insCat.lastInsertRowid);
          targetCategoryRow = { id: targetCategoryId, slug: 'girls-ready-made', parent_section: 'Womens' };
        }
      }
      if (!targetCategoryId) targetCategoryId = 1;
      const productType = b.uploadScope === 'ready_made' ? 'ready_to_ship' : rawProductType;
      const priceDisplayMode: 'selling_price' | 'bill_breakdown' =
        b.priceDisplayMode === 'selling_price' ? 'selling_price' : 'bill_breakdown';
      const dressModel = String(b.dressModel || '').trim().slice(0, 160);
      const advancePct = Math.min(40, Math.max(20, Math.round(Number(b.advancePercentage) || 30)));
      const slug = `${slugify(name)}-${crypto.randomBytes(2).toString('hex')}`;
      const productCode = generateUniqueProductCode();
      const supplierInfo = resolveOrCreateSupplierForProduct({
        supplierId: b.supplierId ? Number(b.supplierId) : null,
        supplierName: String(b.supplierName || ''),
        supplierContact: String(b.supplierContact || ''),
      });

      const canDirectPublish =
        req.user!.role === 'admin' || Boolean(req.user!.permissions?.includes('products.publish'));
      const effectivePublished = canDirectPublish ? (b.isPublished === false ? 0 : 1) : 0;
      const approvalStatus = canDirectPublish
        ? effectivePublished
          ? 'approved'
          : 'draft'
        : b.submitForApproval === false
          ? 'draft'
          : 'pending_approval';
      const submittedByStaffId = req.user!.staffId ?? null;
      const submittedAt = approvalStatus === 'pending_approval' ? new Date().toISOString() : null;
      const approvedBy = approvalStatus === 'approved' ? req.user!.email : '';
      const approvedAt = approvalStatus === 'approved' ? new Date().toISOString() : null;

      const cleanStyleTags = Array.isArray(b.styleTags)
        ? b.styleTags.map((t) => String(t).trim()).filter(Boolean)
        : [];
      const estStitchingDays = Math.max(1, Math.min(60, Math.round(Number(b.estimatedStitchingDays) || (productType === 'custom_stitching' ? 10 : 5))));

      const pricing = (b.pricing || b.costing || {}) as Record<string, unknown>;
      const hasSimpleCreatePricing =
        pricing.customerDressPrice !== undefined &&
        pricing.customerDressPrice !== null &&
        pricing.customerDressPrice !== '';
      const plannedSellingPrice = hasSimpleCreatePricing
        ? Math.max(0, Number(pricing.customerDressPrice) || 0) +
          Math.max(0, Number(pricing.companyProfit ?? pricing.companyCommission ?? 0) || 0) +
          Math.max(0, Number(pricing.deliveryCharges ?? pricing.deliveryExpense ?? 0) || 0)
        : pricing.sellingPrice !== undefined && pricing.sellingPrice !== null && pricing.sellingPrice !== ''
          ? Number(pricing.sellingPrice)
          : DEFAULT_PRICING_STRUCTURE.normalPrice;

      // Never silently enable Dino Runner rewards for new products unless Admin explicitly enables it
      let parsedCreateDinoRewards: {
        enabled: boolean;
        discountAt700: number;
        discountAt1500: number;
        discountAt2500: number;
        maxDiscount: number | null;
      } | null = null;
      if (b.dinoRewards && typeof b.dinoRewards === 'object') {
        const dr = b.dinoRewards as Record<string, unknown>;
        const cleanAmt = (val: unknown, label: string, fallback: number): number => {
          if (val === undefined || val === null || val === '') return fallback;
          const n = Number(val);
          if (!Number.isFinite(n) || n < 0) throw new Error(`${label} must be ₹0 or greater.`);
          const r = Math.round(n);
          if (plannedSellingPrice > 0 && r > plannedSellingPrice) {
            throw new Error(`${label} (₹${r}) cannot exceed selling price (₹${Math.round(plannedSellingPrice)}).`);
          }
          return r;
        };
        try {
          const d700 = cleanAmt(dr.discountAt700, 'Score 700 discount', 70);
          const d1500 = cleanAmt(dr.discountAt1500, 'Score 1500 discount', 150);
          const d2500 = cleanAmt(dr.discountAt2500, 'Score 2500 discount', 250);
          let maxCap: number | null = null;
          if (dr.maxDiscount !== undefined && dr.maxDiscount !== null && dr.maxDiscount !== '') {
            const cap = cleanAmt(dr.maxDiscount, 'Max discount limit', 250);
            maxCap = cap > 0 ? cap : null;
          }
          parsedCreateDinoRewards = {
            enabled: canDirectPublish ? Boolean(dr.enabled) : false,
            discountAt700: d700,
            discountAt1500: d1500,
            discountAt2500: d2500,
            maxDiscount: maxCap,
          };
        } catch (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid Dino reward settings.' });
          return;
        }
      }

      const requestedTasksEnabled = canDirectPublish
        ? parsedCreateDinoRewards !== null
          ? parsedCreateDinoRewards.enabled
          : Boolean(b.tasksEnabled)
        : false;
      const rawCreateTaskPrice = !requestedTasksEnabled
        ? null
        : b.taskCompletionPrice !== undefined &&
            b.taskCompletionPrice !== null &&
            b.taskCompletionPrice !== '' &&
            Number(b.taskCompletionPrice) > 0
          ? Math.round(Number(b.taskCompletionPrice))
          : null;

      let parsedCreateUnlockDiscounts: {
        under2m: number;
        between2And5m: number;
        between5And6m: number;
        between6And7m: number;
        after7m: number;
        hasAnyPositive: boolean;
      } | null = null;
      if (b.unlockDiscounts && typeof b.unlockDiscounts === 'object') {
        const ud = b.unlockDiscounts as Record<string, unknown>;
        const cleanBand = (val: unknown, label: string): number => {
          if (val === undefined || val === null || val === '') return 0;
          const n = Number(val);
          if (!Number.isFinite(n) || n < 0) throw new Error(`${label} must be ₹0 or greater.`);
          const r = Math.round(n);
          if (plannedSellingPrice > 0 && r > plannedSellingPrice) {
            throw new Error(`${label} (₹${r}) cannot exceed selling price (₹${Math.round(plannedSellingPrice)}).`);
          }
          return r;
        };
        try {
          const under2m = cleanBand(ud.under2m, '0–2 min discount');
          const between2And5m = cleanBand(ud.between2And5m, '2–4 min discount');
          const hasCombined45 =
            (ud.between5And7m !== undefined && ud.between5And7m !== null && ud.between5And7m !== '') ||
            (ud.between4And5m !== undefined && ud.between4And5m !== null && ud.between4And5m !== '');
          const raw45 = ud.between4And5m !== undefined && ud.between4And5m !== null && ud.between4And5m !== ''
            ? ud.between4And5m
            : ud.between5And7m;
          const b56 = hasCombined45 ? cleanBand(raw45, '4–5 min discount') : cleanBand(ud.between5And6m, '4–5 min discount');
          const b67 = hasCombined45 ? b56 : cleanBand(ud.between6And7m, '4–5 min discount');
          const after7m = cleanBand(ud.after7m, 'After 5 min discount');
          parsedCreateUnlockDiscounts = {
            under2m,
            between2And5m,
            between5And6m: b56,
            between6And7m: b67,
            after7m,
            hasAnyPositive: under2m > 0 || between2And5m > 0 || b56 > 0 || b67 > 0 || after7m > 0,
          };
        } catch (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid discount settings.' });
          return;
        }
      }

      if (requestedTasksEnabled) {
        const hasValidLegacySpecial =
          rawCreateTaskPrice !== null && rawCreateTaskPrice > 0 && rawCreateTaskPrice < plannedSellingPrice;
        const hasValidBands = Boolean(parsedCreateUnlockDiscounts?.hasAnyPositive);
        const hasValidDino =
          parsedCreateDinoRewards !== null &&
          (parsedCreateDinoRewards.discountAt700 > 0 ||
            parsedCreateDinoRewards.discountAt1500 > 0 ||
            parsedCreateDinoRewards.discountAt2500 > 0);
        if (!hasValidLegacySpecial && !hasValidBands && !hasValidDino) {
          res.status(400).json({
            error: 'When Dino Runner rewards are enabled, set at least one milestone discount (700, 1500, or 2500) lower than the selling price.',
          });
          return;
        }
      }

      const rawVariants = Array.isArray(b.variants) ? (b.variants as Array<Record<string, unknown>>) : [];
      const sanitizedVariants: Array<ReturnType<typeof sanitizeVariantPayload>> = [];
      for (const rv of rawVariants) {
        const parsed = sanitizeVariantPayload(rv, true);
        if (parsed.error) {
          res.status(400).json({ error: parsed.error });
          return;
        }
        sanitizedVariants.push(parsed);
      }

      const requestedPrimary = Array.isArray(b.primaryImages)
        ? (b.primaryImages as unknown[]).map((u) => String(u || '').trim()).filter(Boolean)
        : [];
      for (const u of requestedPrimary) {
        if (!isSafeVariantImageUrl(u)) {
          res.status(400).json({ error: 'Product primary image must be a valid uploaded asset path or http(s) URL.' });
          return;
        }
      }

      const hasAnyUploadedPhoto =
        requestedPrimary.length > 0 ||
        sanitizedVariants.some((v) => (v.images?.length ?? 0) > 0);
      if (!hasAnyUploadedPhoto) {
        res.status(400).json({ error: 'Please upload at least one product photo before saving.' });
        return;
      }

      const info = db
        .prepare(
          `INSERT INTO products (
            slug, product_code, supplier_id, supplier_name, supplier_contact,
            name, product_type, category_id, collection_name, description,
            tasks_enabled, task_completion_price,
            is_published, is_trending, is_new_arrival, is_best_seller, four_day_guarantee_enabled, style_tags_json, estimated_stitching_days,
            approval_status, submitted_by_staff_id, submitted_at, approved_by, approved_at,
            fabric_name, brand, dress_model, price_display_mode, fabric_composition, fabric_quality, dress_material,
            dress_length, neck_design, sleeve_type, sleeve_length, fit_type, pattern,
            shoulder_details, waist_details, lining_details, embroidery_details,
            customization_options_json, washing_instructions, country_of_origin,
            preparation_or_stitching_time, return_policy, advance_percentage
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          slug,
          productCode,
          supplierInfo.supplierId,
          supplierInfo.supplierName,
          supplierInfo.supplierContact,
          name,
          productType,
          targetCategoryId,
          String(b.collectionName || 'ZENZE'),
          String(b.description || ''),
          requestedTasksEnabled ? 1 : 0,
          rawCreateTaskPrice,
          effectivePublished,
          b.isTrending ? 1 : 0,
          b.isNewArrival ? 1 : 0,
          b.isBestSeller ? 1 : 0,
          b.fourDayGuaranteeEnabled === false ? 0 : 1,
          JSON.stringify(cleanStyleTags),
          estStitchingDays,
          approvalStatus,
          submittedByStaffId,
          submittedAt,
          approvedBy,
          approvedAt,
          String(b.fabricName || '').trim().slice(0, 160),
          String(b.brand || '').trim().slice(0, 80),
          dressModel,
          priceDisplayMode,
          String(b.fabricComposition || ''),
          String(b.fabricQuality || ''),
          String(b.dressMaterial || ''),
          String(b.dressLength || ''),
          String(b.neckDesign || ''),
          String(b.sleeveType || ''),
          String(b.sleeveLength || ''),
          String(b.fitType || ''),
          String(b.pattern || ''),
          String(b.shoulderDetails || ''),
          String(b.waistDetails || ''),
          String(b.liningDetails || ''),
          String(b.embroideryDetails || ''),
          JSON.stringify(Array.isArray(b.customizationOptions) ? b.customizationOptions : []),
          String(b.washingInstructions || ''),
          String(b.countryOfOrigin || ''),
          String(b.preparationOrStitchingTime || (productType === 'custom_stitching' ? '10-12 business days' : '2-3 business days')),
          String(b.returnPolicy || 'Customers can request a return within 3 days from the date of delivery. Return requests submitted after 3 days will not be accepted.'),
          advancePct
        );

      const productId = Number(info.lastInsertRowid);
      if (parsedCreateUnlockDiscounts) {
        db.prepare(
          `UPDATE products
           SET unlock_discount_under_2m = ?,
               unlock_discount_2_to_5m = ?,
               unlock_discount_5_to_6m = ?,
               unlock_discount_6_to_7m = ?,
               unlock_discount_after_7m = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          parsedCreateUnlockDiscounts.under2m,
          parsedCreateUnlockDiscounts.between2And5m,
          parsedCreateUnlockDiscounts.between5And6m,
          parsedCreateUnlockDiscounts.between6And7m,
          parsedCreateUnlockDiscounts.after7m,
          productId
        );
      }
      if (parsedCreateDinoRewards) {
        const dinoGameRow = db
          .prepare(`SELECT id FROM zenze_game_library WHERE engine_key = 'dino_runner' AND COALESCE(is_archived, 0) = 0 ORDER BY id ASC LIMIT 1`)
          .get() as { id: number } | undefined;
        db.prepare(
          `UPDATE products
           SET dino_reward_enabled = ?,
               dino_discount_700 = ?,
               dino_discount_1500 = ?,
               dino_discount_2500 = ?,
               dino_max_discount = ?,
               assigned_game_id = CASE WHEN ? = 1 THEN COALESCE(assigned_game_id, ?) ELSE assigned_game_id END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          parsedCreateDinoRewards.enabled ? 1 : 0,
          parsedCreateDinoRewards.discountAt700,
          parsedCreateDinoRewards.discountAt1500,
          parsedCreateDinoRewards.discountAt2500,
          parsedCreateDinoRewards.maxDiscount,
          parsedCreateDinoRewards.enabled ? 1 : 0,
          dinoGameRow?.id ?? null,
          productId
        );
      } else {
        db.prepare(
          `UPDATE products SET dino_reward_enabled = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(requestedTasksEnabled ? 1 : 0, productId);
      }
      const taxCfg = getTaxRegistrationConfig();
      const defaultGstRate =
        taxCfg.isGstRegistered && taxCfg.enableTaxCalculation ? taxCfg.defaultGstRate : 0;
      const internalChargesSum = Array.isArray(b.customCharges)
        ? (b.customCharges as Array<Record<string, unknown>>)
            .filter((c) => c.isEnabled !== false && c.chargeScope === 'internal_cost')
            .reduce((sum, c) => sum + Math.max(0, Number(c.amount) || 0), 0)
        : 0;
      const computedCost = computeProductCostSummary({
        customerDressPrice: hasSimpleCreatePricing ? Number(pricing.customerDressPrice) : null,
        deliveryCharges: hasSimpleCreatePricing
          ? Number(pricing.deliveryCharges ?? pricing.deliveryExpense ?? 0)
          : null,
        companyProfit: hasSimpleCreatePricing
          ? Number(pricing.companyProfit ?? pricing.companyCommission ?? 0)
          : null,
        dressCost:
          pricing.dressCost !== undefined && pricing.dressCost !== null && pricing.dressCost !== ''
            ? Number(pricing.dressCost)
            : DEFAULT_PRICING_STRUCTURE.wholesalePrice,
        fabricCost: Number(pricing.fabricCost) || 0,
        stitchingCost: Number(pricing.stitchingCost) || 0,
        designCost: Number(pricing.designCost) || 0,
        embroideryCost: Number(pricing.embroideryCost) || 0,
        customizationCost: Number(pricing.customizationCost) || 0,
        additionalMaterialCost: Number(pricing.additionalMaterialCost) || 0,
        packagingExpense:
          pricing.packagingExpense !== undefined && pricing.packagingExpense !== null && pricing.packagingExpense !== ''
            ? Number(pricing.packagingExpense)
            : DEFAULT_PRICING_STRUCTURE.packagingCost,
        deliveryExpense:
          pricing.deliveryExpense !== undefined && pricing.deliveryExpense !== null && pricing.deliveryExpense !== ''
            ? Number(pricing.deliveryExpense)
            : DEFAULT_PRICING_STRUCTURE.deliveryCost,
        otherExpenses: Number(pricing.otherExpenses) || 0,
        internalExtraCost: internalChargesSum,
        companyCommission:
          pricing.companyCommission !== undefined && pricing.companyCommission !== null && pricing.companyCommission !== ''
            ? Number(pricing.companyCommission)
            : DEFAULT_PRICING_STRUCTURE.companyAllocation,
        gstRate:
          pricing.gstRate !== undefined && pricing.gstRate !== null && pricing.gstRate !== ''
            ? Number(pricing.gstRate)
            : defaultGstRate,
        gstMode: pricing.gstMode === 'inclusive' ? 'inclusive' : 'exclusive',
        sellingPrice:
          pricing.sellingPrice !== undefined && pricing.sellingPrice !== null && pricing.sellingPrice !== ''
            ? Number(pricing.sellingPrice)
            : DEFAULT_PRICING_STRUCTURE.normalPrice,
        taskCompletionPrice: rawCreateTaskPrice,
      });

      const resolvedTaxType =
        computedCost.gstRate === 0 && (!pricing.taxType || pricing.taxType === 'percent' || pricing.taxType === 'global')
          ? 'global'
          : pricing.taxType && ['global', 'flat', 'percent'].includes(String(pricing.taxType))
            ? String(pricing.taxType)
            : computedCost.gstRate > 0
              ? 'percent'
              : 'global';
      const resolvedTaxValue =
        resolvedTaxType === 'flat'
          ? Number(pricing.taxValue) || 0
          : resolvedTaxType === 'percent'
            ? computedCost.gstRate
            : 0;

      db.prepare(
        `INSERT INTO product_pricing (
          product_id, customer_dress_price, delivery_charges, company_profit,
          dress_cost, fabric_cost, stitching_cost, design_cost,
          embroidery_cost, customization_cost, additional_material_cost,
          packaging_expense, delivery_expense, other_expenses, company_commission,
          gst_rate, gst_mode, gst_amount,
          selling_price, discount_type, discount_value, tax_type, tax_value,
          override_packaging_charge, override_delivery_charge, override_convenience_charge, override_urgent_stitching_charge,
          return_pickup_charge, refund_amount_override, return_deduction_disclosed, return_deduction_policy
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        productId,
        computedCost.customerDressPrice,
        computedCost.deliveryCharges,
        computedCost.companyProfitInput,
        computedCost.dressCost,
        computedCost.fabricCost,
        computedCost.stitchingCost,
        computedCost.designCost,
        computedCost.embroideryCost,
        computedCost.customizationCost,
        computedCost.additionalMaterialCost,
        computedCost.packagingExpense,
        computedCost.deliveryExpense,
        computedCost.otherExpenses,
        computedCost.companyCommission,
        computedCost.gstRate,
        computedCost.gstMode,
        computedCost.gstAmount,
        computedCost.sellingPrice,
        ['none', 'flat', 'percent'].includes(String(pricing.discountType)) ? String(pricing.discountType) : 'none',
        Number(pricing.discountValue) || 0,
        resolvedTaxType,
        resolvedTaxValue,
        pricing.overridePackagingCharge !== null && pricing.overridePackagingCharge !== undefined && pricing.overridePackagingCharge !== '' ? Number(pricing.overridePackagingCharge) : 0,
        pricing.overrideDeliveryCharge !== null && pricing.overrideDeliveryCharge !== undefined && pricing.overrideDeliveryCharge !== '' ? Number(pricing.overrideDeliveryCharge) : 0,
        pricing.overrideConvenienceCharge !== null && pricing.overrideConvenienceCharge !== undefined && pricing.overrideConvenienceCharge !== '' ? Number(pricing.overrideConvenienceCharge) : 0,
        pricing.overrideUrgentStitchingCharge !== null && pricing.overrideUrgentStitchingCharge !== undefined && pricing.overrideUrgentStitchingCharge !== '' ? Number(pricing.overrideUrgentStitchingCharge) : 0,
        Math.max(0, Number(pricing.returnPickupCharge) || 0),
        pricing.refundAmountOverride !== null && pricing.refundAmountOverride !== undefined && pricing.refundAmountOverride !== '' ? Math.max(0, Number(pricing.refundAmountOverride)) : null,
        pricing.returnDeductionDisclosed ? 1 : 0,
        String(pricing.returnDeductionPolicy || '').trim()
      );

      // Custom charges on product
      if (Array.isArray(b.customCharges)) {
        const insCharge = db.prepare(
          `INSERT INTO product_charges (product_id, charge_name, amount, is_enabled, charge_scope) VALUES (?, ?, ?, ?, ?)`
        );
        for (const c of b.customCharges as Array<Record<string, unknown>>) {
          if (String(c.chargeName || '').trim()) {
            insCharge.run(
              productId,
              String(c.chargeName).trim(),
              Number(c.amount) || 0,
              c.isEnabled === false ? 0 : 1,
              c.chargeScope === 'internal_cost' ? 'internal_cost' : 'customer_visible'
            );
          }
        }
      }

      // Primary images (already validated; auto-seeded from default colour if not provided)
      const fallbackVariantPrimary =
        sanitizedVariants.find((v) => v.isEnabled !== 0 && v.isOutOfStock !== 1 && (v.images?.length ?? 0) > 0)?.images?.[0] ||
        sanitizedVariants.find((v) => (v.images?.length ?? 0) > 0)?.images?.[0] ||
        '';
      const primaryImages =
        requestedPrimary.length > 0
          ? requestedPrimary
          : fallbackVariantPrimary
            ? [fallbackVariantPrimary]
            : [];
      primaryImages.forEach((url, i) => {
        if (url) {
          db.prepare(`INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, ?, ?)`)
            .run(productId, url, name, i, i === 0 ? 1 : 0);
        }
      });

      // Colour Variants (colourName is optional — empty string means no colour label)
      sanitizedVariants.forEach((v, idx) => {
        const vRes = db
          .prepare(
            `INSERT INTO product_variants (product_id, color_name, color_hex, price_adjustment, is_enabled, is_out_of_stock, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            productId,
            v.colorName ?? '',
            v.colorHex || '#141413',
            v.priceAdjustment ?? 0,
            v.isEnabled ?? 1,
            v.isOutOfStock ?? 0,
            idx
          );
        const variantId = Number(vRes.lastInsertRowid);
        (v.images || []).forEach((url, i) => {
          db.prepare(`INSERT INTO variant_images (variant_id, image_url, sort_order, is_primary) VALUES (?, ?, ?, ?)`)
            .run(variantId, url, i, i === 0 ? 1 : 0);
        });
        for (const inv of v.inventory || []) {
          const initialQty = Math.max(0, Math.floor(Number(inv.stockQty) || 0));
          const isSizeEnabled = inv.isEnabled === false ? 0 : 1;
          db.prepare(
            `INSERT OR REPLACE INTO inventory (product_id, variant_id, size_code, stock_qty, is_enabled, sku) VALUES (?, ?, ?, ?, ?, ?)`
          ).run(
            productId,
            variantId,
            inv.sizeCode,
            initialQty,
            isSizeEnabled,
            inv.sku || `ZK-${productId}-${variantId}-${inv.sizeCode}`
          );
          logInventoryMovement({
            productId,
            variantId,
            sizeCode: inv.sizeCode,
            eventType: 'initial',
            deltaQty: initialQty,
            previousQty: 0,
            newQty: initialQty,
            note: `Initial stock entered when uploading ${name} (Size ${inv.sizeCode}${isSizeEnabled ? '' : ', Disabled'})`,
            actorEmail: req.user!.email,
          });
        }
        syncVariantOutOfStockFlag(variantId);
      });

      // Mystery Game assignments are generated & shuffled dynamically per customer/dress from active 50 Mystery Games.

      logBusinessAudit({
        entityType: 'product',
        entityId: productCode,
        action: 'create',
        summary: `Created product ${name} (${productCode}) with selling price ₹${computedCost.sellingPrice} and cost ₹${computedCost.internalTotalCost}.`,
        after: computedCost,
        actorEmail: req.user!.email,
      });

      if (req.user!.staffId) {
        logStaffActivity({
          staffId: req.user!.staffId,
          userId: req.user!.id,
          staffCode: req.user!.staffCode,
          roleKey: req.user!.jobRole,
          eventType: approvalStatus === 'pending_approval' ? 'task_completed' : 'action',
          summary: `Created dress ${name} (${productCode}) — ${approvalStatus === 'pending_approval' ? 'Submitted for Admin approval' : approvalStatus}.`,
          metadata: { productId, productCode, approvalStatus },
        });
      }

      const created = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId)!;
      res.status(201).json({ product: hydrateProduct(created, true) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create product.' });
    }
  });

  app.put(
    '/api/admin/products/:id',
    requirePermission(['products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
    const productId = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    if (b.categoryId !== undefined) {
      const nextCatRow = db
        .prepare(`SELECT id, slug FROM categories WHERE id = ?`)
        .get(Number(b.categoryId)) as { id: number; slug: string } | undefined;
      if (nextCatRow && String(nextCatRow.slug).toLowerCase() === 'stitching-dresses') {
        res.status(400).json({
          error: 'Ready-Made products cannot be moved into the Stitching Designs category.',
        });
        return;
      }
    }
    if (b.uploadScope === 'ready_made' && b.productType === 'custom_stitching') {
      res.status(400).json({
        error: 'Ready-Made dresses must stay in the Ready-Made category. Use Stitching Designs for custom stitching.',
      });
      return;
    }
    const productType =
      b.productType !== undefined
        ? b.productType === 'custom_stitching'
          ? 'custom_stitching'
          : 'ready_to_ship'
        : (existing.product_type as ProductType);
    const advancePct =
      b.advancePercentage !== undefined
        ? Math.min(40, Math.max(20, Math.round(Number(b.advancePercentage) || 30)))
        : Number(existing.advance_percentage || 30);

    const supplierInfo =
      b.supplierId !== undefined || b.supplierName !== undefined || b.supplierContact !== undefined
        ? resolveOrCreateSupplierForProduct({
            supplierId: b.supplierId !== undefined ? (b.supplierId ? Number(b.supplierId) : null) : existing.supplier_id ? Number(existing.supplier_id) : null,
            supplierName: String(b.supplierName ?? existing.supplier_name ?? ''),
            supplierContact: String(b.supplierContact ?? existing.supplier_contact ?? ''),
          })
        : {
            supplierId: existing.supplier_id ? Number(existing.supplier_id) : null,
            supplierName: String(existing.supplier_name || ''),
            supplierContact: String(existing.supplier_contact || ''),
          };

    const canDirectPublish =
      req.user!.role === 'admin' || Boolean(req.user!.permissions?.includes('products.publish'));
    const nextIsPublished = canDirectPublish
      ? b.isPublished === undefined
        ? Number(existing.is_published)
        : b.isPublished
          ? 1
          : 0
      : Number(existing.is_published) && String(existing.approval_status) === 'approved'
        ? 1
        : 0;

    let nextApprovalStatus = String(existing.approval_status || 'approved');
    if (!canDirectPublish && b.submitForApproval === true) {
      nextApprovalStatus = 'pending_approval';
    } else if (canDirectPublish && b.isPublished === true && nextApprovalStatus !== 'approved') {
      nextApprovalStatus = 'approved';
    }

    const nextIsBestSeller =
      b.isBestSeller === undefined ? Number(existing.is_best_seller || 0) : b.isBestSeller ? 1 : 0;
    const nextStyleTagsJson = Array.isArray(b.styleTags)
      ? JSON.stringify(b.styleTags.map((t) => String(t).trim()).filter(Boolean))
      : String(existing.style_tags_json || '[]');
    const nextEstStitchingDays =
      b.estimatedStitchingDays !== undefined
        ? Math.max(1, Math.min(60, Math.round(Number(b.estimatedStitchingDays) || 7)))
        : Number(existing.estimated_stitching_days || 7);

    const incomingDinoRaw = b.dinoRewards && typeof b.dinoRewards === 'object' ? (b.dinoRewards as Record<string, unknown>) : null;
    const nextTasksEnabled = canDirectPublish
      ? incomingDinoRaw && incomingDinoRaw.enabled !== undefined
        ? incomingDinoRaw.enabled
          ? 1
          : 0
        : b.tasksEnabled !== undefined
          ? b.tasksEnabled
            ? 1
            : 0
          : Number(existing.tasks_enabled || 0)
      : Number(existing.tasks_enabled || 0);

    const nextTaskCompletionPrice =
      b.taskCompletionPrice !== undefined
        ? b.taskCompletionPrice !== null && b.taskCompletionPrice !== '' && Number(b.taskCompletionPrice) > 0
          ? Math.round(Number(b.taskCompletionPrice))
          : null
        : existing.task_completion_price !== null && existing.task_completion_price !== undefined
          ? Number(existing.task_completion_price)
          : null;

    let parsedUpdateUnlockDiscounts: {
      under2m: number;
      between2And5m: number;
      between5And6m: number;
      between6And7m: number;
      after7m: number;
      hasAnyPositive: boolean;
    } | null = null;
    {
      const existingPricingRow = db.prepare(`SELECT selling_price, customer_dress_price, company_profit, delivery_charges FROM product_pricing WHERE product_id = ?`).get(productId) as
        | { selling_price: number; customer_dress_price?: number | null; company_profit?: number | null; delivery_charges?: number | null }
        | undefined;
      const incomingPricing = b.pricing && typeof b.pricing === 'object' ? (b.pricing as Record<string, unknown>) : null;
      const hasIncomingSimple =
        incomingPricing?.customerDressPrice !== undefined &&
        incomingPricing.customerDressPrice !== null &&
        incomingPricing.customerDressPrice !== '';
      const effectiveSelling = hasIncomingSimple
        ? Math.max(0, Number(incomingPricing!.customerDressPrice) || 0) +
          Math.max(0, Number(incomingPricing!.companyProfit ?? incomingPricing!.companyCommission ?? 0) || 0) +
          Math.max(0, Number(incomingPricing!.deliveryCharges ?? incomingPricing!.deliveryExpense ?? 0) || 0)
        : incomingPricing?.sellingPrice !== undefined && incomingPricing.sellingPrice !== ''
          ? Number(incomingPricing.sellingPrice)
          : Number(existingPricingRow?.selling_price ?? 499);

      if (b.unlockDiscounts && typeof b.unlockDiscounts === 'object') {
        const ud = b.unlockDiscounts as Record<string, unknown>;
        const cleanBand = (val: unknown, label: string, fallback: number): number => {
          if (val === undefined || val === null || val === '') return fallback;
          const n = Number(val);
          if (!Number.isFinite(n) || n < 0) throw new Error(`${label} must be ₹0 or greater.`);
          const r = Math.round(n);
          if (effectiveSelling > 0 && r > effectiveSelling) {
            throw new Error(`${label} (₹${r}) cannot exceed selling price (₹${Math.round(effectiveSelling)}).`);
          }
          return r;
        };
        try {
          const under2m = cleanBand(ud.under2m, '0–2 min discount', Number(existing.unlock_discount_under_2m || 0));
          const between2And5m = cleanBand(ud.between2And5m, '2–4 min discount', Number(existing.unlock_discount_2_to_5m || 0));
          const hasCombined45 =
            (ud.between5And7m !== undefined && ud.between5And7m !== null && ud.between5And7m !== '') ||
            (ud.between4And5m !== undefined && ud.between4And5m !== null && ud.between4And5m !== '');
          const raw45 = ud.between4And5m !== undefined && ud.between4And5m !== null && ud.between4And5m !== ''
            ? ud.between4And5m
            : ud.between5And7m;
          const b56 = hasCombined45
            ? cleanBand(raw45, '4–5 min discount', Number(existing.unlock_discount_5_to_6m || 0))
            : cleanBand(ud.between5And6m, '4–5 min discount', Number(existing.unlock_discount_5_to_6m || 0));
          const b67 = hasCombined45
            ? b56
            : cleanBand(ud.between6And7m, '4–5 min discount', Number(existing.unlock_discount_6_to_7m || 0));
          const after7m = cleanBand(ud.after7m, 'After 5 min discount', Number(existing.unlock_discount_after_7m || 0));
          parsedUpdateUnlockDiscounts = {
            under2m,
            between2And5m,
            between5And6m: b56,
            between6And7m: b67,
            after7m,
            hasAnyPositive: under2m > 0 || between2And5m > 0 || b56 > 0 || b67 > 0 || after7m > 0,
          };
        } catch (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid discount settings.' });
          return;
        }
      }

      let parsedUpdateDinoRewards: {
        enabled: boolean;
        discountAt700: number;
        discountAt1500: number;
        discountAt2500: number;
        maxDiscount: number | null;
      } | null = null;
      if (incomingDinoRaw) {
        const cleanAmt = (val: unknown, label: string, fallback: number): number => {
          if (val === undefined || val === null || val === '') return fallback;
          const n = Number(val);
          if (!Number.isFinite(n) || n < 0) throw new Error(`${label} must be ₹0 or greater.`);
          const r = Math.round(n);
          if (effectiveSelling > 0 && r > effectiveSelling) {
            throw new Error(`${label} (₹${r}) cannot exceed selling price (₹${Math.round(effectiveSelling)}).`);
          }
          return r;
        };
        try {
          const d700 = cleanAmt(incomingDinoRaw.discountAt700, 'Score 700 discount', Number(existing.dino_discount_700 ?? 70));
          const d1500 = cleanAmt(incomingDinoRaw.discountAt1500, 'Score 1500 discount', Number(existing.dino_discount_1500 ?? 150));
          const d2500 = cleanAmt(incomingDinoRaw.discountAt2500, 'Score 2500 discount', Number(existing.dino_discount_2500 ?? 250));
          let maxCap: number | null =
            existing.dino_max_discount !== null && existing.dino_max_discount !== undefined && Number(existing.dino_max_discount) > 0
              ? Math.round(Number(existing.dino_max_discount))
              : null;
          if (incomingDinoRaw.maxDiscount !== undefined) {
            if (incomingDinoRaw.maxDiscount === null || incomingDinoRaw.maxDiscount === '') {
              maxCap = null;
            } else {
              const cap = cleanAmt(incomingDinoRaw.maxDiscount, 'Max discount limit', 250);
              maxCap = cap > 0 ? cap : null;
            }
          }
          parsedUpdateDinoRewards = {
            enabled: nextTasksEnabled === 1,
            discountAt700: d700,
            discountAt1500: d1500,
            discountAt2500: d2500,
            maxDiscount: maxCap,
          };
        } catch (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid Dino reward settings.' });
          return;
        }
      }

      if (nextTasksEnabled === 1) {
        const hasValidLegacySpecial =
          nextTaskCompletionPrice !== null && nextTaskCompletionPrice > 0 && nextTaskCompletionPrice < effectiveSelling;
        const existingHasBands =
          Number(existing.unlock_discount_under_2m || 0) > 0 ||
          Number(existing.unlock_discount_2_to_5m || 0) > 0 ||
          Number(existing.unlock_discount_5_to_6m || 0) > 0 ||
          Number(existing.unlock_discount_6_to_7m || 0) > 0 ||
          Number(existing.unlock_discount_after_7m || 0) > 0;
        const hasValidBands = parsedUpdateUnlockDiscounts
          ? parsedUpdateUnlockDiscounts.hasAnyPositive
          : existingHasBands;
        const hasValidDino = parsedUpdateDinoRewards
          ? parsedUpdateDinoRewards.discountAt700 > 0 ||
            parsedUpdateDinoRewards.discountAt1500 > 0 ||
            parsedUpdateDinoRewards.discountAt2500 > 0
          : Number(existing.dino_discount_700 ?? 70) > 0 ||
            Number(existing.dino_discount_1500 ?? 150) > 0 ||
            Number(existing.dino_discount_2500 ?? 250) > 0;
        if (!hasValidLegacySpecial && !hasValidBands && !hasValidDino) {
          res.status(400).json({
            error: 'When Dino Runner rewards are enabled, set at least one milestone discount (700, 1500, or 2500) lower than the selling price.',
          });
          return;
        }
      }
      if (parsedUpdateDinoRewards) {
        const dinoGameRow = db
          .prepare(`SELECT id FROM zenze_game_library WHERE engine_key = 'dino_runner' AND COALESCE(is_archived, 0) = 0 ORDER BY id ASC LIMIT 1`)
          .get() as { id: number } | undefined;
        db.prepare(
          `UPDATE products
           SET dino_reward_enabled = ?,
               dino_discount_700 = ?,
               dino_discount_1500 = ?,
               dino_discount_2500 = ?,
               dino_max_discount = ?,
               assigned_game_id = CASE WHEN ? = 1 THEN COALESCE(assigned_game_id, ?) ELSE assigned_game_id END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          parsedUpdateDinoRewards.enabled ? 1 : 0,
          parsedUpdateDinoRewards.discountAt700,
          parsedUpdateDinoRewards.discountAt1500,
          parsedUpdateDinoRewards.discountAt2500,
          parsedUpdateDinoRewards.maxDiscount,
          parsedUpdateDinoRewards.enabled ? 1 : 0,
          dinoGameRow?.id ?? null,
          productId
        );
      } else if (b.tasksEnabled !== undefined) {
        db.prepare(
          `UPDATE products SET dino_reward_enabled = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(nextTasksEnabled, productId);
      }
    }

    const nextFourDayGuaranteeEnabled =
      b.fourDayGuaranteeEnabled === undefined
        ? Number(existing.four_day_guarantee_enabled ?? 1)
        : b.fourDayGuaranteeEnabled
          ? 1
          : 0;

    const nextPriceDisplayMode: 'selling_price' | 'bill_breakdown' =
      b.priceDisplayMode !== undefined
        ? b.priceDisplayMode === 'selling_price'
          ? 'selling_price'
          : 'bill_breakdown'
        : existing.price_display_mode === 'selling_price'
          ? 'selling_price'
          : 'bill_breakdown';
    const nextDressModel =
      b.dressModel !== undefined
        ? String(b.dressModel || '').trim().slice(0, 160)
        : String(existing.dress_model || '');

    db.prepare(
      `UPDATE products SET
        name = ?, product_type = ?, category_id = ?, collection_name = ?, description = ?,
        tasks_enabled = ?, task_completion_price = ?,
        supplier_id = ?, supplier_name = ?, supplier_contact = ?,
        is_published = ?, is_trending = ?, is_new_arrival = ?, is_best_seller = ?, four_day_guarantee_enabled = ?, style_tags_json = ?, estimated_stitching_days = ?,
        approval_status = ?,
        submitted_by_staff_id = COALESCE(submitted_by_staff_id, ?),
        submitted_at = CASE WHEN ? = 'pending_approval' THEN COALESCE(submitted_at, datetime('now')) ELSE submitted_at END,
        fabric_name = ?, brand = ?, dress_model = ?, price_display_mode = ?, fabric_composition = ?, fabric_quality = ?, dress_material = ?,
        dress_length = ?, neck_design = ?, sleeve_type = ?, sleeve_length = ?, fit_type = ?, pattern = ?,
        shoulder_details = ?, waist_details = ?, lining_details = ?, embroidery_details = ?,
        customization_options_json = ?, washing_instructions = ?, country_of_origin = ?,
        preparation_or_stitching_time = ?, return_policy = ?, advance_percentage = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      String(b.name ?? existing.name),
      productType,
      Number(b.categoryId ?? existing.category_id),
      String(b.collectionName ?? existing.collection_name),
      String(b.description ?? existing.description),
      nextTasksEnabled,
      nextTaskCompletionPrice,
      supplierInfo.supplierId,
      supplierInfo.supplierName,
      supplierInfo.supplierContact,
      nextIsPublished,
      b.isTrending === undefined ? Number(existing.is_trending) : b.isTrending ? 1 : 0,
      b.isNewArrival === undefined ? Number(existing.is_new_arrival) : b.isNewArrival ? 1 : 0,
      nextIsBestSeller,
      nextFourDayGuaranteeEnabled,
      nextStyleTagsJson,
      nextEstStitchingDays,
      nextApprovalStatus,
      req.user!.staffId ?? null,
      nextApprovalStatus,
      b.fabricName !== undefined ? String(b.fabricName).trim().slice(0, 160) : String(existing.fabric_name),
      b.brand !== undefined ? String(b.brand || '').trim().slice(0, 80) : String(existing.brand || ''),
      nextDressModel,
      nextPriceDisplayMode,
      String(b.fabricComposition ?? existing.fabric_composition),
      String(b.fabricQuality ?? existing.fabric_quality),
      String(b.dressMaterial ?? existing.dress_material),
      String(b.dressLength ?? existing.dress_length),
      String(b.neckDesign ?? existing.neck_design),
      String(b.sleeveType ?? existing.sleeve_type),
      String(b.sleeveLength ?? existing.sleeve_length),
      String(b.fitType ?? existing.fit_type),
      String(b.pattern ?? existing.pattern),
      String(b.shoulderDetails ?? existing.shoulder_details),
      String(b.waistDetails ?? existing.waist_details),
      String(b.liningDetails ?? existing.lining_details),
      String(b.embroideryDetails ?? existing.embroidery_details),
      Array.isArray(b.customizationOptions)
        ? JSON.stringify(b.customizationOptions)
        : String(existing.customization_options_json),
      String(b.washingInstructions ?? existing.washing_instructions),
      String(b.countryOfOrigin ?? existing.country_of_origin),
      String(b.preparationOrStitchingTime ?? existing.preparation_or_stitching_time),
      String(b.returnPolicy ?? existing.return_policy),
      advancePct,
      productId
    );

    if (parsedUpdateUnlockDiscounts) {
      db.prepare(
        `UPDATE products
         SET unlock_discount_under_2m = ?,
             unlock_discount_2_to_5m = ?,
             unlock_discount_5_to_6m = ?,
             unlock_discount_6_to_7m = ?,
             unlock_discount_after_7m = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        parsedUpdateUnlockDiscounts.under2m,
        parsedUpdateUnlockDiscounts.between2And5m,
        parsedUpdateUnlockDiscounts.between5And6m,
        parsedUpdateUnlockDiscounts.between6And7m,
        parsedUpdateUnlockDiscounts.after7m,
        productId
      );
    }

    if (b.pricing && typeof b.pricing === 'object') {
      const prevPricing = db.prepare(`SELECT * FROM product_pricing WHERE product_id = ?`).get(productId) as
        | Record<string, unknown>
        | undefined;
      const p = b.pricing as Record<string, unknown>;
      const internalChargesSum = Array.isArray(b.customCharges)
        ? (b.customCharges as Array<Record<string, unknown>>)
            .filter((c) => c.isEnabled !== false && c.chargeScope === 'internal_cost')
            .reduce((sum, c) => sum + Math.max(0, Number(c.amount) || 0), 0)
        : Number(
            (
              db
                .prepare(
                  `SELECT COALESCE(SUM(amount), 0) AS total FROM product_charges WHERE product_id = ? AND is_enabled = 1 AND charge_scope = 'internal_cost'`
                )
                .get(productId) as { total: number }
            ).total
          );

      const hasSimpleUpdatePricing =
        p.customerDressPrice !== undefined &&
        p.customerDressPrice !== null &&
        p.customerDressPrice !== '';
      const prevHasSimple =
        prevPricing?.customer_dress_price !== null &&
        prevPricing?.customer_dress_price !== undefined;

      const computedCost = computeProductCostSummary({
        customerDressPrice: hasSimpleUpdatePricing
          ? Number(p.customerDressPrice)
          : prevHasSimple
            ? Number(prevPricing!.customer_dress_price)
            : null,
        deliveryCharges: hasSimpleUpdatePricing
          ? Number(p.deliveryCharges ?? p.deliveryExpense ?? 0)
          : prevHasSimple
            ? Number(prevPricing!.delivery_charges ?? prevPricing!.delivery_expense ?? 0)
            : null,
        companyProfit: hasSimpleUpdatePricing
          ? Number(p.companyProfit ?? p.companyCommission ?? 0)
          : prevHasSimple
            ? Number(prevPricing!.company_profit ?? prevPricing!.company_commission ?? 0)
            : null,
        dressCost: p.dressCost !== undefined ? Number(p.dressCost) : Number(prevPricing?.dress_cost ?? 0),
        fabricCost: p.fabricCost !== undefined ? Number(p.fabricCost) : Number(prevPricing?.fabric_cost ?? 0),
        stitchingCost: p.stitchingCost !== undefined ? Number(p.stitchingCost) : Number(prevPricing?.stitching_cost ?? 0),
        designCost: p.designCost !== undefined ? Number(p.designCost) : Number(prevPricing?.design_cost ?? 0),
        embroideryCost: p.embroideryCost !== undefined ? Number(p.embroideryCost) : Number(prevPricing?.embroidery_cost ?? 0),
        customizationCost: p.customizationCost !== undefined ? Number(p.customizationCost) : Number(prevPricing?.customization_cost ?? 0),
        additionalMaterialCost: p.additionalMaterialCost !== undefined ? Number(p.additionalMaterialCost) : Number(prevPricing?.additional_material_cost ?? 0),
        packagingExpense: p.packagingExpense !== undefined ? Number(p.packagingExpense) : Number(prevPricing?.packaging_expense ?? 0),
        deliveryExpense: p.deliveryExpense !== undefined ? Number(p.deliveryExpense) : Number(prevPricing?.delivery_expense ?? 0),
        otherExpenses: p.otherExpenses !== undefined ? Number(p.otherExpenses) : Number(prevPricing?.other_expenses ?? 0),
        internalExtraCost: internalChargesSum,
        companyCommission:
          p.companyCommission !== undefined
            ? Number(p.companyCommission)
            : Number(prevPricing?.company_commission ?? 50),
        gstRate: p.gstRate !== undefined ? Number(p.gstRate) : Number(prevPricing?.gst_rate ?? 0),
        gstMode:
          p.gstMode !== undefined
            ? p.gstMode === 'inclusive'
              ? 'inclusive'
              : 'exclusive'
            : prevPricing?.gst_mode === 'inclusive'
              ? 'inclusive'
              : 'exclusive',
        sellingPrice:
          p.sellingPrice !== undefined ? Number(p.sellingPrice) : Number(prevPricing?.selling_price ?? 499),
        taskCompletionPrice: nextTaskCompletionPrice,
      });

      const resolvedTaxType =
        computedCost.gstRate === 0 && (!p.taxType || p.taxType === 'percent' || p.taxType === 'global')
          ? 'global'
          : p.taxType && ['global', 'flat', 'percent'].includes(String(p.taxType))
            ? String(p.taxType)
            : computedCost.gstRate > 0
              ? 'percent'
              : String(prevPricing?.tax_type ?? 'global');
      const resolvedTaxValue =
        resolvedTaxType === 'flat'
          ? Number(p.taxValue) || 0
          : resolvedTaxType === 'percent'
            ? computedCost.gstRate
            : 0;

      db.prepare(
        `UPDATE product_pricing SET
          customer_dress_price = ?, delivery_charges = ?, company_profit = ?,
          dress_cost = ?, fabric_cost = ?, stitching_cost = ?, design_cost = ?,
          embroidery_cost = ?, customization_cost = ?, additional_material_cost = ?,
          packaging_expense = ?, delivery_expense = ?, other_expenses = ?, company_commission = ?,
          gst_rate = ?, gst_mode = ?, gst_amount = ?,
          selling_price = ?, discount_type = ?, discount_value = ?, tax_type = ?, tax_value = ?,
          override_packaging_charge = ?, override_delivery_charge = ?,
          override_convenience_charge = ?, override_urgent_stitching_charge = ?,
          return_pickup_charge = ?, refund_amount_override = ?,
          return_deduction_disclosed = ?, return_deduction_policy = ?,
          updated_at = datetime('now')
         WHERE product_id = ?`
      ).run(
        computedCost.customerDressPrice,
        computedCost.deliveryCharges,
        computedCost.companyProfitInput,
        computedCost.dressCost,
        computedCost.fabricCost,
        computedCost.stitchingCost,
        computedCost.designCost,
        computedCost.embroideryCost,
        computedCost.customizationCost,
        computedCost.additionalMaterialCost,
        computedCost.packagingExpense,
        computedCost.deliveryExpense,
        computedCost.otherExpenses,
        computedCost.companyCommission,
        computedCost.gstRate,
        computedCost.gstMode,
        computedCost.gstAmount,
        computedCost.sellingPrice,
        ['none', 'flat', 'percent'].includes(String(p.discountType)) ? String(p.discountType) : String(prevPricing?.discount_type ?? 'none'),
        p.discountValue !== undefined ? Number(p.discountValue) || 0 : Number(prevPricing?.discount_value ?? 0),
        resolvedTaxType,
        resolvedTaxValue,
        p.overridePackagingCharge !== null && p.overridePackagingCharge !== undefined && p.overridePackagingCharge !== '' ? Number(p.overridePackagingCharge) : prevPricing?.override_packaging_charge ?? 0,
        p.overrideDeliveryCharge !== null && p.overrideDeliveryCharge !== undefined && p.overrideDeliveryCharge !== '' ? Number(p.overrideDeliveryCharge) : prevPricing?.override_delivery_charge ?? 0,
        p.overrideConvenienceCharge !== null && p.overrideConvenienceCharge !== undefined && p.overrideConvenienceCharge !== '' ? Number(p.overrideConvenienceCharge) : prevPricing?.override_convenience_charge ?? 0,
        p.overrideUrgentStitchingCharge !== null && p.overrideUrgentStitchingCharge !== undefined && p.overrideUrgentStitchingCharge !== '' ? Number(p.overrideUrgentStitchingCharge) : prevPricing?.override_urgent_stitching_charge ?? 0,
        p.returnPickupCharge !== undefined ? Math.max(0, Number(p.returnPickupCharge) || 0) : Number(prevPricing?.return_pickup_charge ?? 0),
        p.refundAmountOverride !== undefined
          ? p.refundAmountOverride !== null && p.refundAmountOverride !== ''
            ? Math.max(0, Number(p.refundAmountOverride))
            : null
          : prevPricing?.refund_amount_override !== undefined
            ? (prevPricing.refund_amount_override as number | null)
            : null,
        p.returnDeductionDisclosed !== undefined
          ? p.returnDeductionDisclosed
            ? 1
            : 0
          : Number(prevPricing?.return_deduction_disclosed ?? 0),
        p.returnDeductionPolicy !== undefined
          ? String(p.returnDeductionPolicy || '').trim()
          : String(prevPricing?.return_deduction_policy ?? ''),
        productId
      );

      logBusinessAudit({
        entityType: 'product_pricing',
        entityId: String(existing.product_code || productId),
        action: 'update',
        summary: `Updated costing/price for ${String(existing.name)} (${String(existing.product_code || productId)}): selling ₹${computedCost.sellingPrice}, GST ${computedCost.gstRate}% (${computedCost.gstMode}), profit ₹${computedCost.companyProfit}.`,
        before: prevPricing ? { sellingPrice: prevPricing.selling_price, dressCost: prevPricing.dress_cost } : {},
        after: { sellingPrice: computedCost.sellingPrice, dressCost: computedCost.dressCost, companyProfit: computedCost.companyProfit },
        actorEmail: req.user!.email,
      });
    }

    if (Array.isArray(b.customCharges)) {
      db.prepare(`DELETE FROM product_charges WHERE product_id = ?`).run(productId);
      const ins = db.prepare(
        `INSERT INTO product_charges (product_id, charge_name, amount, is_enabled, charge_scope) VALUES (?, ?, ?, ?, ?)`
      );
      for (const c of b.customCharges as Array<Record<string, unknown>>) {
        if (String(c.chargeName || '').trim()) {
          ins.run(
            productId,
            String(c.chargeName).trim(),
            Number(c.amount) || 0,
            c.isEnabled === false ? 0 : 1,
            c.chargeScope === 'internal_cost' ? 'internal_cost' : 'customer_visible'
          );
        }
      }
    }

    if (Array.isArray(b.primaryImages)) {
      const cleanPrimary = (b.primaryImages as unknown[])
        .map((u) => String(u || '').trim())
        .filter((u) => Boolean(u) && isSafeVariantImageUrl(u));
      if (cleanPrimary.length > 0) {
        db.prepare(`DELETE FROM product_images WHERE product_id = ?`).run(productId);
        const insImg = db.prepare(
          `INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, ?, ?)`
        );
        cleanPrimary.forEach((url, idx) => {
          insImg.run(productId, url, String(b.name ?? existing.name), idx, idx === 0 ? 1 : 0);
        });
      }
    }

    if (req.user!.staffId) {
      logStaffActivity({
        staffId: req.user!.staffId,
        userId: req.user!.id,
        staffCode: req.user!.staffCode,
        roleKey: req.user!.jobRole,
        eventType: nextApprovalStatus === 'pending_approval' ? 'task_completed' : 'action',
        summary: `Updated dress ${String(b.name ?? existing.name)} (${String(existing.product_code || productId)})`,
        metadata: { productId, approvalStatus: nextApprovalStatus },
      });
    }

    const updated = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId)!;
    res.json({ product: hydrateProduct(updated, true) });
  });

  app.put(
    '/api/admin/products/:id/costing',
    requirePermission(['products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
    const productId = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const prevPricing = db.prepare(`SELECT * FROM product_pricing WHERE product_id = ?`).get(productId) as
      | Record<string, unknown>
      | undefined;
    const b = req.body as Record<string, unknown>;

    if (b.supplierId !== undefined || b.supplierName !== undefined || b.supplierContact !== undefined) {
      const sup = resolveOrCreateSupplierForProduct({
        supplierId: b.supplierId ? Number(b.supplierId) : null,
        supplierName: String(b.supplierName ?? existing.supplier_name ?? ''),
        supplierContact: String(b.supplierContact ?? existing.supplier_contact ?? ''),
      });
      db.prepare(
        `UPDATE products SET supplier_id = ?, supplier_name = ?, supplier_contact = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(sup.supplierId, sup.supplierName, sup.supplierContact, productId);
    }

    const internalExtra = Number(
      (
        db
          .prepare(
            `SELECT COALESCE(SUM(amount), 0) AS total FROM product_charges WHERE product_id = ? AND is_enabled = 1 AND charge_scope = 'internal_cost'`
          )
          .get(productId) as { total: number }
      ).total
    );

    const canControlTasks =
      req.user!.role === 'admin' || Boolean(req.user!.permissions?.includes('products.publish'));
    const nextTasksEnabled = canControlTasks
      ? b.tasksEnabled !== undefined
        ? b.tasksEnabled
          ? 1
          : 0
        : Number(existing.tasks_enabled || 0)
      : Number(existing.tasks_enabled || 0);

    const costingTaskPrice =
      b.taskCompletionPrice !== undefined
        ? b.taskCompletionPrice !== null && b.taskCompletionPrice !== '' && Number(b.taskCompletionPrice) > 0
          ? Math.round(Number(b.taskCompletionPrice))
          : null
        : existing.task_completion_price !== null && existing.task_completion_price !== undefined
          ? Number(existing.task_completion_price)
          : null;

    const hasSimpleCosting =
      b.customerDressPrice !== undefined &&
      b.customerDressPrice !== null &&
      b.customerDressPrice !== '';
    const effectiveCostingSelling = hasSimpleCosting
      ? Math.max(0, Number(b.customerDressPrice) || 0) +
        Math.max(0, Number(b.companyProfit ?? b.companyCommission ?? 0) || 0) +
        Math.max(0, Number(b.deliveryCharges ?? b.deliveryExpense ?? 0) || 0)
      : b.sellingPrice !== undefined
        ? Number(b.sellingPrice)
        : Number(prevPricing?.selling_price ?? 499);
    if (nextTasksEnabled === 1 && (costingTaskPrice === null || costingTaskPrice <= 0 || costingTaskPrice >= effectiveCostingSelling)) {
      res.status(400).json({
        error: 'When Tasks & Games is enabled, enter a Special Price greater than ₹0 and lower than the normal selling price.',
      });
      return;
    }

    if (b.taskCompletionPrice !== undefined || (canControlTasks && b.tasksEnabled !== undefined)) {
      db.prepare(`UPDATE products SET tasks_enabled = ?, task_completion_price = ?, updated_at = datetime('now') WHERE id = ?`).run(
        nextTasksEnabled,
        costingTaskPrice,
        productId
      );
    }

    const computed = computeProductCostSummary({
      customerDressPrice: hasSimpleCosting ? Number(b.customerDressPrice) : null,
      deliveryCharges: hasSimpleCosting ? Number(b.deliveryCharges ?? b.deliveryExpense ?? 0) : null,
      companyProfit: hasSimpleCosting ? Number(b.companyProfit ?? b.companyCommission ?? 0) : null,
      dressCost: b.dressCost !== undefined ? Number(b.dressCost) : Number(prevPricing?.dress_cost ?? 0),
      fabricCost: b.fabricCost !== undefined ? Number(b.fabricCost) : Number(prevPricing?.fabric_cost ?? 0),
      stitchingCost: b.stitchingCost !== undefined ? Number(b.stitchingCost) : Number(prevPricing?.stitching_cost ?? 0),
      designCost: b.designCost !== undefined ? Number(b.designCost) : Number(prevPricing?.design_cost ?? 0),
      embroideryCost: b.embroideryCost !== undefined ? Number(b.embroideryCost) : Number(prevPricing?.embroidery_cost ?? 0),
      customizationCost: b.customizationCost !== undefined ? Number(b.customizationCost) : Number(prevPricing?.customization_cost ?? 0),
      additionalMaterialCost: b.additionalMaterialCost !== undefined ? Number(b.additionalMaterialCost) : Number(prevPricing?.additional_material_cost ?? 0),
      packagingExpense: b.packagingExpense !== undefined ? Number(b.packagingExpense) : Number(prevPricing?.packaging_expense ?? 0),
      deliveryExpense: b.deliveryExpense !== undefined ? Number(b.deliveryExpense) : Number(prevPricing?.delivery_expense ?? 0),
      otherExpenses: b.otherExpenses !== undefined ? Number(b.otherExpenses) : Number(prevPricing?.other_expenses ?? 0),
      internalExtraCost: internalExtra,
      companyCommission:
        b.companyCommission !== undefined
          ? Number(b.companyCommission)
          : Number(prevPricing?.company_commission ?? 50),
      gstRate: b.gstRate !== undefined ? Number(b.gstRate) : Number(prevPricing?.gst_rate ?? 0),
      gstMode: b.gstMode === 'inclusive' ? 'inclusive' : 'exclusive',
      sellingPrice:
        b.sellingPrice !== undefined ? Number(b.sellingPrice) : Number(prevPricing?.selling_price ?? 499),
      taskCompletionPrice: costingTaskPrice,
    });

    db.prepare(
      `UPDATE product_pricing SET
        customer_dress_price = ?, delivery_charges = ?, company_profit = ?,
        dress_cost = ?, fabric_cost = ?, stitching_cost = ?, design_cost = ?,
        embroidery_cost = ?, customization_cost = ?, additional_material_cost = ?,
        packaging_expense = ?, delivery_expense = ?, other_expenses = ?,
        company_commission = ?, gst_rate = ?, gst_mode = ?, gst_amount = ?,
        selling_price = ?, tax_type = ?, tax_value = ?,
        return_pickup_charge = ?, refund_amount_override = ?,
        return_deduction_disclosed = ?, return_deduction_policy = ?,
        updated_at = datetime('now')
       WHERE product_id = ?`
    ).run(
      computed.customerDressPrice,
      computed.deliveryCharges,
      computed.companyProfitInput,
      computed.dressCost,
      computed.fabricCost,
      computed.stitchingCost,
      computed.designCost,
      computed.embroideryCost,
      computed.customizationCost,
      computed.additionalMaterialCost,
      computed.packagingExpense,
      computed.deliveryExpense,
      computed.otherExpenses,
      computed.companyCommission,
      computed.gstRate,
      computed.gstMode,
      computed.gstAmount,
      computed.sellingPrice,
      computed.gstRate > 0 ? 'percent' : 'global',
      computed.gstRate,
      b.returnPickupCharge !== undefined ? Math.max(0, Number(b.returnPickupCharge) || 0) : Number(prevPricing?.return_pickup_charge ?? 0),
      b.refundAmountOverride !== undefined
        ? b.refundAmountOverride !== null && b.refundAmountOverride !== ''
          ? Math.max(0, Number(b.refundAmountOverride))
          : null
        : prevPricing?.refund_amount_override !== undefined
          ? (prevPricing.refund_amount_override as number | null)
          : null,
      b.returnDeductionDisclosed !== undefined
        ? b.returnDeductionDisclosed
          ? 1
          : 0
        : Number(prevPricing?.return_deduction_disclosed ?? 0),
      b.returnDeductionPolicy !== undefined
        ? String(b.returnDeductionPolicy || '').trim()
        : String(prevPricing?.return_deduction_policy ?? ''),
      productId
    );

    logBusinessAudit({
      entityType: 'product_pricing',
      entityId: String(existing.product_code || productId),
      action: 'costing_update',
      summary: `Cost sheet updated for ${String(existing.name)} (${String(existing.product_code)}): Cost ₹${computed.internalTotalCost}, Profit ₹${computed.companyProfit}, Final ₹${computed.finalSellingPrice}.`,
      before: prevPricing,
      after: computed,
      actorEmail: req.user!.email,
    });

    if (req.user!.staffId) {
      logStaffActivity({
        staffId: req.user!.staffId,
        userId: req.user!.id,
        staffCode: req.user!.staffCode,
        roleKey: req.user!.jobRole,
        eventType: 'action',
        summary: `Updated costing & return pricing for ${String(existing.name)} (${String(existing.product_code)}).`,
        metadata: { productId },
      });
    }

    const updated = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId)!;
    res.json({ product: hydrateProduct(updated, true) });
  });

  // Submit Product for Admin Approval (Product Manager)
  app.post(
    '/api/admin/products/:id/submit-approval',
    requirePermission(['products.submit_approval', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
      const productId = Number(req.params.id);
      const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      db.prepare(
        `UPDATE products
         SET approval_status = 'pending_approval',
             is_published = CASE WHEN ? = 'admin' THEN is_published ELSE 0 END,
             submitted_by_staff_id = COALESCE(?, submitted_by_staff_id),
             submitted_at = datetime('now'),
             approval_notes = CASE WHEN ? != '' THEN ? ELSE approval_notes END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        req.user!.role,
        req.user!.staffId ?? null,
        String((req.body as { notes?: string }).notes || '').trim(),
        String((req.body as { notes?: string }).notes || '').trim(),
        productId
      );

      if (req.user!.staffId) {
        logStaffActivity({
          staffId: req.user!.staffId,
          userId: req.user!.id,
          staffCode: req.user!.staffCode,
          roleKey: req.user!.jobRole,
          eventType: 'task_completed',
          summary: `Submitted dress ${String(existing.name)} (${String(existing.product_code || productId)}) for Admin approval.`,
          metadata: { productId },
        });
      }

      logBusinessAudit({
        entityType: 'product_approval',
        entityId: String(existing.product_code || productId),
        action: 'submit_approval',
        summary: `Submitted ${String(existing.name)} for Main Admin approval.`,
        actorEmail: req.user!.email,
      });

      const updated = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId)!;
      res.json({ product: hydrateProduct(updated, true) });
    }
  );

  // Approve or Reject Product Submission (Main Admin ONLY)
  app.post('/api/admin/products/:id/approval', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const productId = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const b = req.body as {
      decision?: 'approve' | 'reject';
      publish?: boolean;
      notes?: string;
      tasksEnabled?: boolean;
      taskCompletionPrice?: number | null;
    };
    const decision = b.decision === 'reject' ? 'reject' : 'approve';
    const notes = String(b.notes || '').trim();
    if (decision === 'reject' && notes.length < 3) {
      res.status(400).json({ error: 'Please provide rejection feedback notes (min 3 characters).' });
      return;
    }

    const nextTasksEnabled =
      b.tasksEnabled !== undefined ? (b.tasksEnabled ? 1 : 0) : Number(existing.tasks_enabled || 0);
    const nextTaskPrice =
      b.taskCompletionPrice !== undefined
        ? b.taskCompletionPrice !== null && Number(b.taskCompletionPrice) > 0
          ? Math.round(Number(b.taskCompletionPrice))
          : null
        : existing.task_completion_price !== null && existing.task_completion_price !== undefined
          ? Number(existing.task_completion_price)
          : null;

    if (decision === 'approve' && nextTasksEnabled === 1) {
      const priceRow = db.prepare(`SELECT selling_price FROM product_pricing WHERE product_id = ?`).get(productId) as
        | { selling_price: number }
        | undefined;
      const sellingPrice = Number(priceRow?.selling_price ?? 499);
      if (nextTaskPrice === null || nextTaskPrice <= 0 || nextTaskPrice >= sellingPrice) {
        res.status(400).json({
          error: 'When approving with Tasks & Games enabled, Special Price must be greater than ₹0 and lower than normal selling price.',
        });
        return;
      }
    }

    const nextApprovalStatus = decision === 'approve' ? 'approved' : 'rejected';
    const nextPublished = decision === 'approve' ? (b.publish !== false ? 1 : 0) : 0;

    db.prepare(
      `UPDATE products
       SET approval_status = ?,
           is_published = ?,
           tasks_enabled = ?,
           task_completion_price = ?,
           approval_notes = ?,
           approved_by = ?,
           approved_at = datetime('now'),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextApprovalStatus, nextPublished, nextTasksEnabled, nextTaskPrice, notes, req.user!.email, productId);

    logBusinessAudit({
      entityType: 'product_approval',
      entityId: String(existing.product_code || productId),
      action: decision,
      summary: `Main Admin ${decision}d product ${String(existing.name)} (${nextPublished ? 'published live' : 'unpublished'}).`,
      after: {
        approvalStatus: nextApprovalStatus,
        isPublished: Boolean(nextPublished),
        tasksEnabled: Boolean(nextTasksEnabled),
        taskCompletionPrice: nextTaskPrice,
        notes,
      },
      actorEmail: req.user!.email,
    });

    const updated = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId)!;
    res.json({ product: hydrateProduct(updated, true) });
  });

  app.delete('/api/admin/products/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const productId = Number(req.params.id);
    const used =
      db.prepare(`SELECT id FROM order_items WHERE product_id = ? LIMIT 1`).get(productId) ||
      db.prepare(`SELECT id FROM return_request_items WHERE product_id = ? LIMIT 1`).get(productId) ||
      db.prepare(`SELECT id FROM exchange_records WHERE replacement_product_id = ? LIMIT 1`).get(productId);
    if (used) {
      // Preserve order history integrity by unpublishing rather than breaking FK
      db.prepare(`UPDATE products SET is_published = 0, updated_at = datetime('now') WHERE id = ?`).run(productId);
      res.json({ unpublished: true, message: 'Product has historical orders so it was unpublished.' });
      return;
    }
    db.prepare(`DELETE FROM products WHERE id = ?`).run(productId);
    res.json({ deleted: true });
  });

  app.post('/api/admin/demo-products/visibility', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as { isPublished?: boolean };
    const nextPublished = body.isPublished ? 1 : 0;
    const result = db
      .prepare(`UPDATE products SET is_published = ?, updated_at = datetime('now') WHERE is_demo = 1`)
      .run(nextPublished);
    logBusinessAudit({
      entityType: 'demo_products',
      entityId: 'bulk',
      action: nextPublished ? 'publish_all' : 'hide_all',
      summary: `Admin ${nextPublished ? 'published' : 'hidden'} all ${Number(result.changes || 0)} DEMO / TEST products.`,
      actorEmail: req.user!.email,
    });
    res.json({ updatedCount: Number(result.changes || 0), isPublished: Boolean(nextPublished) });
  });

  // Admin & Product Manager Colour Variants
  app.post(
    '/api/admin/products/:id/variants',
    requirePermission(['products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
    const productId = Number(req.params.id);
    const parentProd = db.prepare(`SELECT id FROM products WHERE id = ?`).get(productId);
    if (!parentProd) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const parsed = sanitizeVariantPayload(req.body as Record<string, unknown>, true);
    if (parsed.error) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const maxSort = db
      .prepare(`SELECT COALESCE(MAX(sort_order), -1) AS max_sort FROM product_variants WHERE product_id = ?`)
      .get(productId) as { max_sort: number };
    const nextSort = parsed.sortOrder && parsed.sortOrder > 0 ? parsed.sortOrder : Number(maxSort.max_sort) + 1;
    const vRes = db
      .prepare(
        `INSERT INTO product_variants (product_id, color_name, color_hex, price_adjustment, is_enabled, is_out_of_stock, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        productId,
        parsed.colorName!,
        parsed.colorHex!,
        parsed.priceAdjustment ?? 0,
        parsed.isEnabled ?? 1,
        parsed.isOutOfStock ?? 0,
        nextSort
      );
    const variantId = Number(vRes.lastInsertRowid);
    (parsed.images || []).forEach((url, i) => {
      db.prepare(`INSERT INTO variant_images (variant_id, image_url, sort_order, is_primary) VALUES (?, ?, ?, ?)`)
        .run(variantId, url, i, i === 0 ? 1 : 0);
    });
    for (const item of parsed.inventory || []) {
      const initialQty = Math.max(0, Math.floor(Number(item.stockQty) || 0));
      const isSizeEnabled = item.isEnabled === false ? 0 : 1;
      db.prepare(
        `INSERT OR REPLACE INTO inventory (product_id, variant_id, size_code, stock_qty, is_enabled, sku) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        productId,
        variantId,
        item.sizeCode,
        initialQty,
        isSizeEnabled,
        item.sku || `ZK-${productId}-${variantId}-${item.sizeCode}`
      );
      logInventoryMovement({
        productId,
        variantId,
        sizeCode: item.sizeCode,
        eventType: 'initial',
        deltaQty: initialQty,
        previousQty: 0,
        newQty: initialQty,
        note: `Initial stock entered for new variant (Size ${item.sizeCode}${isSizeEnabled ? '' : ', Disabled'})`,
        actorEmail: req.user!.email,
      });
    }
    syncVariantOutOfStockFlag(variantId);
    const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId)!;
    res.status(201).json({ product: hydrateProduct(prod, true) });
  });

  app.put(
    '/api/admin/variants/:variantId',
    requirePermission(['products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
    const variantId = Number(req.params.variantId);
    const existing = db.prepare(`SELECT * FROM product_variants WHERE id = ?`).get(variantId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Variant not found.' });
      return;
    }
    const parsed = sanitizeVariantPayload(req.body as Record<string, unknown>, false);
    if (parsed.error) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    db.prepare(
      `UPDATE product_variants SET color_name = ?, color_hex = ?, price_adjustment = ?, is_enabled = ?, is_out_of_stock = ?, sort_order = ? WHERE id = ?`
    ).run(
      parsed.colorName ?? String(existing.color_name),
      parsed.colorHex ?? String(existing.color_hex),
      parsed.priceAdjustment !== undefined ? parsed.priceAdjustment : Number(existing.price_adjustment),
      parsed.isEnabled !== undefined ? parsed.isEnabled : Number(existing.is_enabled),
      parsed.isOutOfStock !== undefined ? parsed.isOutOfStock : Number(existing.is_out_of_stock ?? 0),
      parsed.sortOrder !== undefined ? parsed.sortOrder : Number(existing.sort_order ?? 0),
      variantId
    );
    if (parsed.images !== undefined) {
      db.prepare(`DELETE FROM variant_images WHERE variant_id = ?`).run(variantId);
      parsed.images.forEach((url, i) => {
        db.prepare(`INSERT INTO variant_images (variant_id, image_url, sort_order, is_primary) VALUES (?, ?, ?, ?)`)
          .run(variantId, url, i, i === 0 ? 1 : 0);
      });
    }
    if (parsed.inventory !== undefined) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        const existingInvRows = db
          .prepare(`SELECT size_code, stock_qty, COALESCE(is_enabled, 1) AS is_enabled FROM inventory WHERE variant_id = ?`)
          .all(variantId) as Array<{ size_code: string; stock_qty: number; is_enabled: number }>;
        const prevMap = new Map(
          existingInvRows.map((r) => [r.size_code, { qty: Number(r.stock_qty), isEnabled: Number(r.is_enabled) !== 0 }])
        );
        const keptSizes = new Set<string>();

        for (const item of parsed.inventory) {
          keptSizes.add(item.sizeCode);
          const nextQty = Math.max(0, Math.floor(Number(item.stockQty) || 0));
          const nextEnabled = item.isEnabled === false ? 0 : 1;
          const prev = prevMap.get(item.sizeCode);
          const resolvedSku = item.sku || `ZK-${existing.product_id}-${variantId}-${item.sizeCode}`;

          if (prev === undefined) {
            db.prepare(
              `INSERT INTO inventory (product_id, variant_id, size_code, stock_qty, is_enabled, sku, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`
            ).run(Number(existing.product_id), variantId, item.sizeCode, nextQty, nextEnabled, resolvedSku);
            logInventoryMovement({
              productId: Number(existing.product_id),
              variantId,
              sizeCode: item.sizeCode,
              eventType: 'initial',
              deltaQty: nextQty,
              previousQty: 0,
              newQty: nextQty,
              note: `Added size ${item.sizeCode} with initial stock ${nextQty}${nextEnabled ? '' : ' (Disabled)'}`,
              actorEmail: req.user!.email,
            });
          } else {
            db.prepare(
              `UPDATE inventory SET stock_qty = ?, is_enabled = ?, sku = ?, updated_at = datetime('now') WHERE variant_id = ? AND size_code = ?`
            ).run(nextQty, nextEnabled, resolvedSku, variantId, item.sizeCode);
            if (nextQty !== prev.qty || Boolean(nextEnabled) !== prev.isEnabled) {
              const notes: string[] = [];
              if (nextQty !== prev.qty) notes.push(`Stock ${prev.qty} → ${nextQty}`);
              if (Boolean(nextEnabled) !== prev.isEnabled) notes.push(nextEnabled ? 'Enabled' : 'Disabled');
              logInventoryMovement({
                productId: Number(existing.product_id),
                variantId,
                sizeCode: item.sizeCode,
                eventType: 'admin_set',
                deltaQty: nextQty - prev.qty,
                previousQty: prev.qty,
                newQty: nextQty,
                note: `Updated in product editor (${notes.join(', ')})`,
                actorEmail: req.user!.email,
              });
            }
          }
        }

        // Preserve historical rows that weren't submitted by marking them disabled instead of deleting
        for (const old of existingInvRows) {
          if (!keptSizes.has(old.size_code) && Number(old.is_enabled) !== 0) {
            db.prepare(`UPDATE inventory SET is_enabled = 0, updated_at = datetime('now') WHERE variant_id = ? AND size_code = ?`).run(
              variantId,
              old.size_code
            );
          }
        }

        syncVariantOutOfStockFlag(variantId);
        db.exec('COMMIT;');
      } catch (err) {
        try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
        throw err;
      }
    }
    const prod = db.prepare(`SELECT * FROM products WHERE id = ?`).get(Number(existing.product_id))!;
    res.json({ product: hydrateProduct(prod, true) });
  });

  // Admin Automatic Inventory Overview & Additive Restock Arrivals
  app.get(
    '/api/admin/inventory',
    requirePermission(['products.edit', 'products.create']),
    (req: AuthenticatedRequest, res: Response) => {
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      res.json(getAdminInventoryOverview({ status, search }));
    }
  );

  app.post(
    '/api/admin/inventory/restock',
    requirePermission(['products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body || {}) as {
          variantId?: number;
          sizeCode?: string;
          addQty?: number;
          note?: string;
        };
        const result = addStockArrival({
          variantId: Number(body.variantId),
          sizeCode: String(body.sizeCode || ''),
          addQty: Number(body.addQty),
          actorEmail: req.user!.email,
          note: body.note ? String(body.note) : undefined,
        });
        logBusinessAudit({
          entityType: 'inventory',
          entityId: `${result.productId}:${result.variantId}:${result.sizeCode}`,
          action: 'restock_arrival',
          summary: `Added +${result.addedQty} stock for ${result.productName} (${result.colorName}, Size ${result.sizeCode}): ${result.previousQty} → ${result.newQty}`,
          after: result,
          actorEmail: req.user!.email,
        });
        res.status(200).json({ restocked: true, result });
      } catch (err) {
        if (err instanceof InsufficientStockError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to add new stock.' });
      }
    }
  );

  app.put(
    '/api/admin/inventory/size',
    requirePermission(['products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body || {}) as {
          variantId?: number;
          sizeCode?: string;
          stockQty?: number;
          isEnabled?: boolean;
          note?: string;
        };
        const result = setSizeInventory({
          variantId: Number(body.variantId),
          sizeCode: String(body.sizeCode || ''),
          stockQty: body.stockQty !== undefined ? Number(body.stockQty) : undefined,
          isEnabled: body.isEnabled !== undefined ? Boolean(body.isEnabled) : undefined,
          actorEmail: req.user!.email,
          note: body.note ? String(body.note) : undefined,
        });
        logBusinessAudit({
          entityType: 'inventory',
          entityId: `${result.productId}:${result.variantId}:${result.sizeCode}`,
          action: 'admin_set_size_inventory',
          summary: `Updated ${result.productName} (${result.colorName}, Size ${result.sizeCode}): stock ${result.previousQty} → ${result.newQty}, enabled=${result.isEnabled}`,
          after: result,
          actorEmail: req.user!.email,
        });
        res.status(200).json({ updated: true, result });
      } catch (err) {
        if (err instanceof InsufficientStockError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update size stock.' });
      }
    }
  );

  app.delete(
    '/api/admin/variants/:variantId',
    requirePermission(['products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
    const variantId = Number(req.params.variantId);
    const existing = db.prepare(`SELECT product_id FROM product_variants WHERE id = ?`).get(variantId) as
      | { product_id: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Variant not found.' });
      return;
    }
    const usedInHistory =
      db.prepare(`SELECT id FROM order_items WHERE variant_id = ? LIMIT 1`).get(variantId) ||
      db.prepare(`SELECT id FROM return_request_items WHERE variant_id = ? LIMIT 1`).get(variantId) ||
      db.prepare(`SELECT id FROM exchange_records WHERE replacement_variant_id = ? LIMIT 1`).get(variantId);
    if (usedInHistory) {
      db.prepare(`UPDATE product_variants SET is_enabled = 0, is_out_of_stock = 1 WHERE id = ?`).run(variantId);
      res.json({ deleted: false, archived: true });
      return;
    }
    db.prepare(`DELETE FROM product_variants WHERE id = ?`).run(variantId);
    res.json({ deleted: true, archived: false });
  });

  // Categories
  app.get(
    '/api/admin/categories',
    requirePermission(['categories.view', 'products.create', 'products.edit']),
    (_req: AuthenticatedRequest, res: Response) => {
      const rows = db.prepare(`SELECT * FROM categories ORDER BY display_order ASC, id ASC`).all();
      res.json({ categories: rows });
    }
  );

  app.post(
    '/api/admin/categories',
    requirePermission(['products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const name = String(b.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const imageUrl = String(b.imageUrl || '').trim();
    if (imageUrl && !isSafeBannerUrl(imageUrl)) {
      res.status(400).json({ error: 'Category image must be an uploaded asset path or http(s) URL.' });
      return;
    }
    const slug = slugify(name);
    const info = db
      .prepare(
        `INSERT INTO categories (name, slug, description, parent_section, image_url, display_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        name,
        slug,
        String(b.description || ''),
        ['Womens', 'Mens', 'Kids', 'Traditional', 'Special'].includes(String(b.parentSection))
          ? String(b.parentSection)
          : 'Womens',
        imageUrl,
        Number(b.displayOrder) || 0
      );
    const created = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(Number(info.lastInsertRowid));
    res.status(201).json({ category: created });
  });

  app.put(
    '/api/admin/categories/:id',
    requirePermission(['products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const name = b.name !== undefined ? String(b.name).trim() : String(existing.name);
    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const imageUrl =
      b.imageUrl !== undefined ? String(b.imageUrl || '').trim() : String(existing.image_url || '');
    if (imageUrl && !isSafeBannerUrl(imageUrl)) {
      res.status(400).json({ error: 'Category image must be an uploaded asset path or http(s) URL.' });
      return;
    }
    const parentSection =
      b.parentSection !== undefined &&
      ['Womens', 'Mens', 'Kids', 'Traditional', 'Special'].includes(String(b.parentSection))
        ? String(b.parentSection)
        : String(existing.parent_section);
    const description =
      b.description !== undefined ? String(b.description || '') : String(existing.description || '');
    const displayOrder =
      b.displayOrder !== undefined ? Number(b.displayOrder) || 0 : Number(existing.display_order || 0);
    const isActive = b.isActive !== undefined ? (b.isActive ? 1 : 0) : Number(existing.is_active);

    db.prepare(
      `UPDATE categories SET name = ?, description = ?, parent_section = ?, image_url = ?, display_order = ?, is_active = ? WHERE id = ?`
    ).run(name, description, parentSection, imageUrl, displayOrder, isActive, id);

    const updated = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(id);
    res.json({ category: updated });
  });

  app.delete('/api/admin/categories/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const hasProd = db.prepare(`SELECT id FROM products WHERE category_id = ? LIMIT 1`).get(id);
    if (hasProd) {
      res.status(400).json({ error: 'Cannot delete a category that contains active dresses.' });
      return;
    }
    db.prepare(`DELETE FROM categories WHERE id = ?`).run(id);
    res.json({ deleted: true });
  });

  // Customers Directory & Full Customer Dossier (Admin-only)
  const buildFilteredCustomerSummaries = (query: Record<string, unknown>) => {
    const search = String(query.search || '').trim().toLowerCase();
    const filter = String(query.filter || 'all').trim().toLowerCase();
    const loginCountsMap = getTrackedLoginCountsMap();
    const activeSessionsMap = getActiveCustomerSessionCountsMap();

    const rows = db
      .prepare(
        `SELECT
          u.id,
          u.email,
          u.name,
          u.phone,
          u.is_active,
          u.email_verified,
          u.last_login_at,
          u.created_at,
          u.updated_at,
          COALESCE(c.whatsapp_number, '') AS whatsapp_number,
          COALESCE(c.default_city, '') AS default_city,
          COALESCE(c.notes, '') AS notes,
          (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS orders_count,
          (SELECT COALESCE(SUM(o.amount_paid), 0) FROM orders o WHERE o.user_id = u.id) AS total_spent,
          (SELECT COALESCE(SUM(o.total_amount), 0) FROM orders o WHERE o.user_id = u.id) AS total_order_value,
          (SELECT o.delivery_ip_address FROM orders o WHERE o.user_id = u.id AND o.delivery_ip_address != '' ORDER BY o.created_at DESC LIMIT 1) AS latest_delivery_ip,
          (SELECT o.customer_ip_address FROM orders o WHERE o.user_id = u.id AND o.customer_ip_address != '' ORDER BY o.created_at DESC LIMIT 1) AS latest_customer_ip,
          (SELECT COUNT(*) FROM addresses a WHERE a.user_id = u.id) AS addresses_count,
          (SELECT GROUP_CONCAT(DISTINCT a.postal_code) FROM addresses a WHERE a.user_id = u.id) AS postal_codes,
          (SELECT (a.line1 || CASE WHEN a.line2 != '' THEN ', ' || a.line2 ELSE '' END || ', ' || a.city || ', ' || a.state || ' ' || a.postal_code) FROM addresses a WHERE a.user_id = u.id ORDER BY a.is_default DESC, a.id DESC LIMIT 1) AS primary_address,
          (SELECT COUNT(*) FROM wishlist w WHERE w.user_id = u.id) AS wishlist_count,
          (SELECT COALESCE(SUM(ci.quantity), 0) FROM cart_items ci WHERE ci.user_id = u.id) AS cart_count,
          (SELECT COUNT(*) FROM measurements m WHERE m.user_id = u.id) AS measurements_count,
          (SELECT COUNT(*) FROM customization_requests cr WHERE cr.user_id = u.id) AS customizations_count,
          (SELECT COUNT(*) FROM custom_design_requests cdr WHERE cdr.user_id = u.id) AS custom_designs_count,
          (SELECT COUNT(*) FROM tailor_design_bookings tdb WHERE tdb.user_id = u.id) AS tailor_bookings_count,
          (SELECT COUNT(*) FROM pre_request_submissions prs WHERE prs.user_id = u.id) AS pre_requests_count,
          (SELECT COUNT(*) FROM product_reviews pr WHERE pr.user_id = u.id) AS reviews_count,
          (SELECT COUNT(*) FROM return_requests rr WHERE rr.user_id = u.id) AS returns_count,
          (SELECT COUNT(*) FROM customer_support_tickets st WHERE st.user_id = u.id OR (u.email != '' AND LOWER(st.customer_email) = LOWER(u.email))) AS support_tickets_count,
          (SELECT COUNT(*) FROM media_attachments ma WHERE ma.user_id = u.id) AS attachments_count
         FROM users u
         LEFT JOIN customers c ON c.user_id = u.id
         WHERE u.role = 'customer'
         ORDER BY u.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    let customers = rows.map((r) => {
      const uid = Number(r.id);
      return {
        id: uid,
        email: String(r.email || ''),
        name: String(r.name || ''),
        phone: String(r.phone || ''),
        whatsappNumber: String(r.whatsapp_number || ''),
        defaultCity: String(r.default_city || ''),
        notes: String(r.notes || ''),
        isActive: Boolean(Number(r.is_active ?? 1)),
        emailVerified: Boolean(Number(r.email_verified ?? 0)),
        lastLoginAt: r.last_login_at ? String(r.last_login_at) : null,
        trackedLoginCount: loginCountsMap.has(uid) ? loginCountsMap.get(uid)! : null,
        activeSessionsCount: activeSessionsMap.get(uid) || 0,
        createdAt: String(r.created_at || ''),
        updatedAt: String(r.updated_at || ''),
        latestIpAddress: String(r.latest_delivery_ip || r.latest_customer_ip || ''),
        postalCodes: String(r.postal_codes || ''),
        primaryAddress: String(r.primary_address || ''),
        ordersCount: Number(r.orders_count || 0),
        totalSpent: Number(r.total_spent || 0),
        totalOrderValue: Number(r.total_order_value || 0),
        addressesCount: Number(r.addresses_count || 0),
        wishlistCount: Number(r.wishlist_count || 0),
        cartCount: Number(r.cart_count || 0),
        measurementsCount: Number(r.measurements_count || 0),
        customizationsCount: Number(r.customizations_count || 0),
        customDesignsCount: Number(r.custom_designs_count || 0),
        tailorBookingsCount: Number(r.tailor_bookings_count || 0),
        preRequestsCount: Number(r.pre_requests_count || 0),
        reviewsCount: Number(r.reviews_count || 0),
        returnsCount: Number(r.returns_count || 0),
        supportTicketsCount: Number(r.support_tickets_count || 0),
        attachmentsCount: Number(r.attachments_count || 0),
      };
    });

    if (search) {
      customers = customers.filter((c) => {
        const haystack = [
          c.name,
          c.email,
          c.phone,
          c.whatsappNumber,
          c.defaultCity,
          c.postalCodes,
          c.primaryAddress,
          c.latestIpAddress,
          String(c.id),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(search);
      });
    }

    switch (filter) {
      case 'with_orders':
        customers = customers.filter((c) => c.ordersCount > 0);
        break;
      case 'with_measurements':
        customers = customers.filter(
          (c) => c.measurementsCount > 0 || c.customDesignsCount > 0 || c.tailorBookingsCount > 0
        );
        break;
      case 'with_returns':
        customers = customers.filter((c) => c.returnsCount > 0);
        break;
      case 'with_tickets':
        customers = customers.filter((c) => c.supportTicketsCount > 0);
        break;
      case 'with_cart':
        customers = customers.filter((c) => c.cartCount > 0);
        break;
      case 'with_wishlist':
        customers = customers.filter((c) => c.wishlistCount > 0);
        break;
      case 'inactive':
        customers = customers.filter((c) => !c.isActive);
        break;
      case 'active':
        customers = customers.filter((c) => c.isActive);
        break;
      default:
        break;
    }

    customers = applyCustomerDateFilters(customers, {
      registeredFrom: String(query.registeredFrom || '').trim() || undefined,
      registeredTo: String(query.registeredTo || '').trim() || undefined,
      lastLogin: String(query.lastLogin || 'all').trim() || undefined,
      lastLoginFrom: String(query.lastLoginFrom || '').trim() || undefined,
      lastLoginTo: String(query.lastLoginTo || '').trim() || undefined,
    });

    return customers;
  };

  app.get('/api/admin/customers/stats', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    const stats = await getCustomerDashboardStats();
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(stats);
  });

  app.get('/api/admin/customers/analytics-overview', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    const overview = await getAdminHomeUserAnalyticsOverview();
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(overview);
  });

  app.get('/api/admin/customers/login-history', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const userIdRaw = req.query.userId ? Number(req.query.userId) : undefined;
    const result = await listCustomerLoginHistory({
      search: String(req.query.search || '').trim(),
      status: String(req.query.status || 'all').trim(),
      method: String(req.query.method || 'all').trim(),
      userId: userIdRaw && Number.isInteger(userIdRaw) && userIdRaw > 0 ? userIdRaw : undefined,
      dateFrom: String(req.query.dateFrom || '').trim() || undefined,
      dateTo: String(req.query.dateTo || '').trim() || undefined,
      limit: req.query.limit ? Number(req.query.limit) : 120,
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(result);
  });

  // Admin-only Login Security Alerts (3+ consecutive failed password attempts)
  app.get('/api/admin/security-alerts', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const result = listCustomerSecurityAlerts({
      status: String(req.query.status || 'all').trim(),
      dateFrom: String(req.query.dateFrom || '').trim() || undefined,
      dateTo: String(req.query.dateTo || '').trim() || undefined,
      search: String(req.query.search || '').trim() || undefined,
      limit: req.query.limit ? Number(req.query.limit) : 100,
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(result);
  });

  app.get('/api/admin/security-alerts/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const alertId = Number(req.params.id);
    if (!Number.isInteger(alertId) || alertId <= 0) {
      res.status(400).json({ error: 'Valid security alert ID is required.' });
      return;
    }
    const alert = getCustomerSecurityAlertById(alertId);
    if (!alert) {
      res.status(404).json({ error: 'Security alert not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ alert });
  });

  app.patch('/api/admin/security-alerts/:id/status', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const alertId = Number(req.params.id);
    if (!Number.isInteger(alertId) || alertId <= 0) {
      res.status(400).json({ error: 'Valid security alert ID is required.' });
      return;
    }
    const { status, adminNote } = (req.body || {}) as {
      status?: string;
      adminNote?: string;
    };
    const nextStatus = String(status || '').trim().toLowerCase() as SecurityAlertStatus;
    if (nextStatus !== 'new' && nextStatus !== 'reviewed' && nextStatus !== 'resolved') {
      res.status(400).json({ error: 'Alert status must be "new", "reviewed", or "resolved".' });
      return;
    }
    const updated = updateCustomerSecurityAlertStatus({
      id: alertId,
      status: nextStatus,
      adminUserId: req.user!.id,
      adminEmail: req.user!.email,
      adminNote: typeof adminNote === 'string' ? adminNote : undefined,
      ip: String(req.ip || req.socket.remoteAddress || 'unknown'),
      userAgent: String(req.headers['user-agent'] || ''),
    });
    if (!updated) {
      res.status(404).json({ error: 'Security alert not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ alert: updated });
  });

  app.get('/api/admin/customers/export', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const customers = buildFilteredCustomerSummaries(req.query as Record<string, unknown>);
    const csv = buildCustomersCsv(customers);
    const dateStamp = new Date().toISOString().slice(0, 10);

    recordSecurityEvent({
      eventType: 'admin_customers_csv_exported',
      severity: 'info',
      actorUserId: req.user?.id ?? null,
      actorEmail: req.user?.email || '',
      ip: String(req.ip || req.socket.remoteAddress || 'unknown'),
      userAgent: String(req.headers['user-agent'] || ''),
      path: '/api/admin/customers/export',
      detail: `Admin exported ${customers.length} customer profile row(s) as CSV (no passwords/hashes/tokens).`,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="zenze-customers-${dateStamp}.csv"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(csv);
  });

  app.post('/api/admin/customers/:id/reset-password', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const customerId = Number(req.params.id);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      res.status(400).json({ error: 'Valid customer ID is required.' });
      return;
    }
    const configuredAppUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const appBaseUrl = configuredAppUrl || (host ? `${proto}://${host}` : '');
    const result = await initiateCustomerPasswordReset({
      customerId,
      adminUserId: req.user!.id,
      adminEmail: req.user!.email,
      appBaseUrl,
      ip: String(req.ip || req.socket.remoteAddress || 'unknown'),
      userAgent: String(req.headers['user-agent'] || ''),
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(result.status).json({
      ok: result.ok,
      deliveryStatus: result.deliveryStatus,
      message: result.message,
    });
  });

  app.get('/api/admin/customers', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const customers = buildFilteredCustomerSummaries(req.query as Record<string, unknown>);

    // Also include guest support enquiries (tickets with user_id IS NULL) count for visibility
    const guestTicketsCountRow = db
      .prepare(`SELECT COUNT(*) AS c FROM customer_support_tickets WHERE user_id IS NULL`)
      .get() as { c: number } | undefined;

    res.setHeader('Cache-Control', 'private, no-store');
    res.json({
      customers,
      guestSupportTicketsCount: Number(guestTicketsCountRow?.c || 0),
    });
  });

  app.get('/api/admin/customers/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const customerId = Number(req.params.id);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      res.status(400).json({ error: 'Valid customer ID is required.' });
      return;
    }
    const userRow = db
      .prepare(
        `SELECT u.id, u.email, u.name, u.phone, u.role, u.is_active, u.email_verified,
                u.last_login_at, u.created_at, u.updated_at,
                COALESCE(c.whatsapp_number, '') AS whatsapp_number,
                COALESCE(c.default_city, '') AS default_city,
                COALESCE(c.notes, '') AS notes
         FROM users u
         LEFT JOIN customers c ON c.user_id = u.id
         WHERE u.id = ? AND u.role = 'customer'`
      )
      .get(customerId) as Record<string, unknown> | undefined;
    if (!userRow) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }

    const addresses = (
      db.prepare(`SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC`).all(customerId) as Array<
        Record<string, unknown>
      >
    ).map(mapAddressRow);

    const ordersRaw = db
      .prepare(`SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC`)
      .all(customerId) as Array<Record<string, unknown>>;

    const ipMap = new Map<string, { ipAddress: string; source: string; orderNumber: string; recordedAt: string }>();
    const orders = ordersRaw.map((o) => {
      const parsedAddr = parseJsonObject(o.delivery_address_json);
      const deliveryIp = String(o.delivery_ip_address || parsedAddr.ipAddress || '').trim();
      const customerIp = normalizePublicIp(o.customer_ip_address) || '';
      const ordNum = String(o.order_number || '');
      const createdAt = String(o.created_at || '');
      if (deliveryIp && !ipMap.has(`d:${deliveryIp}:${ordNum}`)) {
        ipMap.set(`d:${deliveryIp}:${ordNum}`, {
          ipAddress: deliveryIp,
          source: 'Customer Submitted Delivery IP',
          orderNumber: ordNum,
          recordedAt: createdAt,
        });
      }
      if (customerIp && !ipMap.has(`c:${customerIp}:${ordNum}`)) {
        ipMap.set(`c:${customerIp}:${ordNum}`, {
          ipAddress: customerIp,
          source: 'Captured Network IP',
          orderNumber: ordNum,
          recordedAt: createdAt,
        });
      }
      return {
        id: Number(o.id),
        orderNumber: ordNum,
        orderStatus: String(o.order_status || ''),
        paymentMethod: String(o.payment_method || 'COD').toUpperCase(),
        paymentStatus: String(o.payment_status || ''),
        subtotal: Number(o.subtotal || 0),
        discountAmount: Number(o.discount_amount || 0),
        deliveryCharge: Number(o.delivery_charge || 0),
        packagingCharge: Number(o.packaging_charge || 0),
        totalAmount: Number(o.total_amount || 0),
        amountPaid: Number(o.amount_paid || 0),
        remainingBalance: Number(o.remaining_balance || 0),
        deliveryMode: String(o.delivery_mode || 'standard'),
        deliveryAddress: parsedAddr,
        deliveryIpAddress: deliveryIp,
        customerIpAddress: customerIp,
        deliveredAt: o.delivered_at ? String(o.delivered_at) : null,
        createdAt,
        updatedAt: String(o.updated_at || ''),
        items: db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(Number(o.id)),
        payments: db.prepare(`SELECT * FROM payments WHERE order_id = ?`).all(Number(o.id)),
        statusHistory: listOrderStatusHistory(Number(o.id)),
      };
    });

    const cart = (
      db
        .prepare(
          `SELECT ci.*, p.name AS product_name, p.product_code, p.product_type, p.slug AS product_slug,
                  pv.color_name, pv.color_hex,
                  (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.id ASC LIMIT 1) AS image_url
           FROM cart_items ci
           JOIN products p ON p.id = ci.product_id
           LEFT JOIN product_variants pv ON pv.id = ci.variant_id
           WHERE ci.user_id = ?
           ORDER BY ci.updated_at DESC`
        )
        .all(customerId) as Array<Record<string, unknown>>
    ).map((ci) => ({
      id: Number(ci.id),
      productId: Number(ci.product_id),
      productName: String(ci.product_name || ''),
      productCode: String(ci.product_code || ''),
      productType: String(ci.product_type || ''),
      variantId: Number(ci.variant_id),
      colorName: String(ci.color_name || ''),
      colorHex: String(ci.color_hex || ''),
      imageUrl: String(ci.image_url || ''),
      sizeCode: String(ci.size_code || ''),
      quantity: Number(ci.quantity || 1),
      fabricSelected: String(ci.fabric_selected || ''),
      urgentStitching: Boolean(Number(ci.urgent_stitching || 0)),
      premiumPackaging: Boolean(Number(ci.premium_packaging || 0)),
      customizationNotes: String(ci.customization_notes || ''),
      createdAt: String(ci.created_at || ''),
      updatedAt: String(ci.updated_at || ''),
    }));

    const wishlist = (
      db
        .prepare(
          `SELECT w.id AS wishlist_id, w.created_at AS saved_at,
                  p.id AS product_id, p.name, p.product_code, p.product_type, p.slug,
                  (SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.id ASC LIMIT 1) AS image_url
           FROM wishlist w
           JOIN products p ON p.id = w.product_id
           WHERE w.user_id = ?
           ORDER BY w.created_at DESC`
        )
        .all(customerId) as Array<Record<string, unknown>>
    ).map((w) => ({
      id: Number(w.wishlist_id),
      productId: Number(w.product_id),
      name: String(w.name || ''),
      productCode: String(w.product_code || ''),
      productType: String(w.product_type || ''),
      slug: String(w.slug || ''),
      imageUrl: String(w.image_url || ''),
      savedAt: String(w.saved_at || ''),
    }));

    const measurements = (
      db
        .prepare(
          `SELECT m.*, o.order_number, oi.product_name
           FROM measurements m
           LEFT JOIN orders o ON o.id = m.order_id
           LEFT JOIN order_items oi ON oi.id = m.order_item_id
           WHERE m.user_id = ?
           ORDER BY m.created_at DESC`
        )
        .all(customerId) as Array<Record<string, unknown>>
    ).map((m) => ({
      id: Number(m.id),
      orderId: Number(m.order_id),
      orderNumber: String(m.order_number || ''),
      productName: String(m.product_name || ''),
      sizeMode: String(m.size_mode || ''),
      standardSize: String(m.standard_size || ''),
      chest: String(m.chest || ''),
      waist: String(m.waist || ''),
      hips: String(m.hips || ''),
      shoulder: String(m.shoulder || ''),
      sleeveLength: String(m.sleeve_length || ''),
      dressLength: String(m.dress_length || ''),
      neckDepth: String(m.neck_depth || ''),
      armhole: String(m.armhole || ''),
      otherMeasurements: String(m.other_measurements || ''),
      customNotes: String(m.custom_notes || ''),
      status: String(m.status || ''),
      createdAt: String(m.created_at || ''),
      updatedAt: String(m.updated_at || ''),
    }));

    const customizations = (
      db
        .prepare(
          `SELECT cr.*, o.order_number, oi.product_name
           FROM customization_requests cr
           LEFT JOIN orders o ON o.id = cr.order_id
           LEFT JOIN order_items oi ON oi.id = cr.order_item_id
           WHERE cr.user_id = ?
           ORDER BY cr.updated_at DESC`
        )
        .all(customerId) as Array<Record<string, unknown>>
    ).map((cr) => ({
      id: Number(cr.id),
      orderId: Number(cr.order_id),
      orderNumber: String(cr.order_number || ''),
      productName: String(cr.product_name || ''),
      neckChange: String(cr.neck_change || ''),
      sleeveChange: String(cr.sleeve_change || ''),
      lengthChange: String(cr.length_change || ''),
      fabricPreference: String(cr.fabric_preference || ''),
      specialInstructions: String(cr.special_instructions || ''),
      extraCharge: Number(cr.extra_charge || 0),
      status: String(cr.status || ''),
      adminNotes: String(cr.admin_notes || ''),
      updatedAt: String(cr.updated_at || ''),
    }));

    const customDesignRequests = (
      db
        .prepare(`SELECT * FROM custom_design_requests WHERE user_id = ? ORDER BY created_at DESC`)
        .all(customerId) as Array<Record<string, unknown>>
    ).map((cd) => ({
      id: Number(cd.id),
      requestNumber: String(cd.request_number || ''),
      dressType: String(cd.dress_type || ''),
      fabricPreference: String(cd.fabric_preference || ''),
      colorPreference: String(cd.color_preference || ''),
      description: String(cd.description || ''),
      referenceImages: (() => {
        try {
          const parsed = JSON.parse(String(cd.reference_images_json || '[]'));
          return Array.isArray(parsed) ? parsed.map(String) : [];
        } catch {
          return [];
        }
      })(),
      measurements: parseJsonObject(cd.measurements_json),
      specialInstructions: String(cd.special_instructions || ''),
      quotedPrice: cd.quoted_price != null ? Number(cd.quoted_price) : null,
      status: String(cd.status || ''),
      adminNotes: String(cd.admin_notes || ''),
      createdAt: String(cd.created_at || ''),
      updatedAt: String(cd.updated_at || ''),
    }));

    const tailorDesignBookings = (
      db
        .prepare(`SELECT * FROM tailor_design_bookings WHERE user_id = ? ORDER BY created_at DESC`)
        .all(customerId) as Array<Record<string, unknown>>
    ).map((tb) => ({
      id: Number(tb.id),
      bookingNumber: String(tb.booking_number || ''),
      designTitle: String(tb.design_title_snapshot || ''),
      tailorName: String(tb.tailor_name_snapshot || ''),
      selectedSize: String(tb.selected_size || ''),
      colorPreference: String(tb.color_preference || ''),
      fabricPreference: String(tb.fabric_preference || ''),
      measurements: parseJsonObject(tb.measurements_json),
      deliveryAddress: parseJsonObject(tb.delivery_address_json),
      specialInstructions: String(tb.special_instructions || ''),
      requiredDate: String(tb.required_date || ''),
      totalPrice: Number(tb.total_price || 0),
      agreedPrice: tb.agreed_price != null ? Number(tb.agreed_price) : null,
      status: String(tb.status || ''),
      adminNotes: String(tb.admin_notes || ''),
      createdAt: String(tb.created_at || ''),
      updatedAt: String(tb.updated_at || ''),
    }));

    const customerPhoneDigits = String(userRow.phone || '').replace(/\D/g, '');
    const matchDigits = customerPhoneDigits.length >= 10 ? customerPhoneDigits.slice(-10) : '';
    const preRequestsRaw = matchDigits
      ? (db
          .prepare(
            `SELECT * FROM pre_request_submissions
             WHERE user_id = ? OR (customer_phone_match != '' AND customer_phone_match = ?)
             ORDER BY created_at DESC`
          )
          .all(customerId, matchDigits) as Array<Record<string, unknown>>)
      : (db
          .prepare(`SELECT * FROM pre_request_submissions WHERE user_id = ? ORDER BY created_at DESC`)
          .all(customerId) as Array<Record<string, unknown>>);
    const preRequests = preRequestsRaw.map((pr) => ({
      id: Number(pr.id),
      requestCode: String(pr.request_code || ''),
      gender: String(pr.gender || ''),
      requestType: String(pr.request_type || ''),
      dressName: String(pr.dress_name || ''),
      message: String(pr.message || ''),
      referenceImages: (() => {
        try {
          const parsed = JSON.parse(String(pr.reference_images_json || '[]'));
          return Array.isArray(parsed) ? parsed.map(String) : [];
        } catch {
          return [];
        }
      })(),
      status: String(pr.status || ''),
      adminNotes: String(pr.admin_notes || ''),
      createdAt: String(pr.created_at || ''),
      updatedAt: String(pr.updated_at || ''),
    }));

    const reviews = (
      db
        .prepare(
          `SELECT pr.*, p.name AS product_name, o.order_number
           FROM product_reviews pr
           LEFT JOIN products p ON p.id = pr.product_id
           LEFT JOIN orders o ON o.id = pr.order_id
           WHERE pr.user_id = ?
           ORDER BY pr.created_at DESC`
        )
        .all(customerId) as Array<Record<string, unknown>>
    ).map((r) => ({
      id: Number(r.id),
      productId: Number(r.product_id),
      productName: String(r.product_name || ''),
      orderNumber: String(r.order_number || ''),
      rating: Number(r.rating || 0),
      title: String(r.title || ''),
      comment: String(r.comment || ''),
      photos: (() => {
        try {
          const parsed = JSON.parse(String(r.photo_urls_json || '[]'));
          return Array.isArray(parsed) ? parsed.map(String) : [];
        } catch {
          return [];
        }
      })(),
      moderationStatus: String(r.moderation_status || ''),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    }));

    const returnsRaw = db
      .prepare(
        `SELECT rr.*, o.order_number
         FROM return_requests rr
         LEFT JOIN orders o ON o.id = rr.order_id
         WHERE rr.user_id = ?
         ORDER BY rr.created_at DESC`
      )
      .all(customerId) as Array<Record<string, unknown>>;
    const returns = returnsRaw.map((rr) => ({
      id: Number(rr.id),
      returnNumber: String(rr.return_number || ''),
      orderNumber: String(rr.order_number || ''),
      requestType: String(rr.request_type || ''),
      reasonCode: String(rr.reason_code || ''),
      reasonLabel: String(rr.reason_label || ''),
      customerExplanation: String(rr.customer_explanation || ''),
      customerComment: String(rr.customer_comment || ''),
      status: String(rr.status || ''),
      adminNotes: String(rr.admin_notes || ''),
      rejectionReason: String(rr.rejection_reason || ''),
      createdAt: String(rr.created_at || ''),
      updatedAt: String(rr.updated_at || ''),
      items: db.prepare(`SELECT * FROM return_request_items WHERE return_request_id = ?`).all(Number(rr.id)),
      images: (
        db
          .prepare(`SELECT id, image_url, caption, created_at FROM return_images WHERE return_request_id = ? ORDER BY id ASC`)
          .all(Number(rr.id)) as Array<Record<string, unknown>>
      ).map((img) => ({
        id: Number(img.id),
        imageUrl: String(img.image_url || ''),
        caption: String(img.caption || ''),
        createdAt: String(img.created_at || ''),
      })),
    }));

    const customerEmail = String(userRow.email || '').trim().toLowerCase();
    const supportTickets = (
      db
        .prepare(
          `SELECT * FROM customer_support_tickets
           WHERE user_id = ? OR (? != '' AND LOWER(customer_email) = ?)
           ORDER BY created_at DESC`
        )
        .all(customerId, customerEmail, customerEmail) as Array<Record<string, unknown>>
    ).map((st) => ({
      id: Number(st.id),
      ticketNumber: String(st.ticket_number || ''),
      orderNumber: String(st.order_number || ''),
      category: String(st.category || ''),
      subject: String(st.subject || ''),
      message: String(st.message || ''),
      status: String(st.status || ''),
      staffReply: String(st.staff_reply || ''),
      escalatedToAdmin: Boolean(Number(st.escalated_to_admin || 0)),
      resolvedAt: st.resolved_at ? String(st.resolved_at) : null,
      createdAt: String(st.created_at || ''),
      updatedAt: String(st.updated_at || ''),
    }));

    // Collect uploaded attachments from media_attachments + legacy referenced photos on customer entities
    const attachmentMap = new Map<
      string,
      {
        id: string;
        url: string;
        category: string;
        storageBucket: string;
        originalName: string;
        mimeType: string;
        mediaType: string;
        fileSize: number;
        createdAt: string;
      }
    >();
    const dbAttachments = db
      .prepare(`SELECT * FROM media_attachments WHERE user_id = ? ORDER BY created_at DESC`)
      .all(customerId) as Array<Record<string, unknown>>;
    for (const a of dbAttachments) {
      const url = String(a.url || '');
      if (!url) continue;
      attachmentMap.set(url, {
        id: `ma-${Number(a.id)}`,
        url,
        category: String(a.category || 'general'),
        storageBucket: String(a.storage_bucket || ''),
        originalName: String(a.original_name || ''),
        mimeType: String(a.mime_type || ''),
        mediaType: String(a.media_type || 'image'),
        fileSize: Number(a.file_size || 0),
        createdAt: String(a.created_at || ''),
      });
    }
    for (const rr of returns) {
      for (const img of rr.images) {
        if (img.imageUrl && !attachmentMap.has(img.imageUrl)) {
          attachmentMap.set(img.imageUrl, {
            id: `ret-${img.id}`,
            url: img.imageUrl,
            category: 'return_evidence',
            storageBucket: 'return-evidence',
            originalName: img.caption || `Return ${rr.returnNumber}`,
            mimeType: '',
            mediaType: 'image',
            fileSize: 0,
            createdAt: img.createdAt || rr.createdAt,
          });
        }
      }
    }
    for (const rev of reviews) {
      rev.photos.forEach((url, idx) => {
        if (url && !attachmentMap.has(url)) {
          attachmentMap.set(url, {
            id: `rev-${rev.id}-${idx}`,
            url,
            category: 'review_photo',
            storageBucket: 'review-photos',
            originalName: `Review for ${rev.productName || 'product'}`,
            mimeType: '',
            mediaType: 'image',
            fileSize: 0,
            createdAt: rev.createdAt,
          });
        }
      });
    }
    for (const cd of customDesignRequests) {
      cd.referenceImages.forEach((url, idx) => {
        if (url && !attachmentMap.has(url)) {
          attachmentMap.set(url, {
            id: `cd-${cd.id}-${idx}`,
            url,
            category: 'custom_design_reference',
            storageBucket: 'customer-attachments',
            originalName: `Custom Design ${cd.requestNumber}`,
            mimeType: '',
            mediaType: 'image',
            fileSize: 0,
            createdAt: cd.createdAt,
          });
        }
      });
    }
    for (const pr of preRequests) {
      pr.referenceImages.forEach((url, idx) => {
        if (url && !attachmentMap.has(url)) {
          attachmentMap.set(url, {
            id: `pr-${pr.id}-${idx}`,
            url,
            category: 'pre_request_reference',
            storageBucket: 'customer-attachments',
            originalName: `Pre-Request ${pr.requestCode}`,
            mimeType: '',
            mediaType: 'image',
            fileSize: 0,
            createdAt: pr.createdAt,
          });
        }
      });
    }

    const loginCountsMap = getTrackedLoginCountsMap();
    const activeSessionsMap = getActiveCustomerSessionCountsMap();
    const loginHistoryResult = await listCustomerLoginHistory({ userId: customerId, limit: 30 });

    res.setHeader('Cache-Control', 'private, no-store');
    res.json({
      customer: {
        id: Number(userRow.id),
        email: String(userRow.email || ''),
        name: String(userRow.name || ''),
        phone: String(userRow.phone || ''),
        whatsappNumber: String(userRow.whatsapp_number || ''),
        defaultCity: String(userRow.default_city || ''),
        notes: String(userRow.notes || ''),
        isActive: Boolean(Number(userRow.is_active ?? 1)),
        emailVerified: Boolean(Number(userRow.email_verified ?? 0)),
        lastLoginAt: userRow.last_login_at ? String(userRow.last_login_at) : null,
        trackedLoginCount: loginCountsMap.has(customerId) ? loginCountsMap.get(customerId)! : null,
        activeSessionsCount: activeSessionsMap.get(customerId) || 0,
        createdAt: String(userRow.created_at || ''),
        updatedAt: String(userRow.updated_at || ''),
      },
      loginHistory: loginHistoryResult.events,
      addresses,
      ipAddresses: Array.from(ipMap.values()),
      orders,
      cart,
      wishlist,
      measurements,
      customizations,
      customDesignRequests,
      tailorDesignBookings,
      preRequests,
      reviews,
      returns,
      supportTickets,
      attachments: Array.from(attachmentMap.values()),
    });
  });

  app.put('/api/admin/customers/:id/notes', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const customerId = Number(req.params.id);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      res.status(400).json({ error: 'Valid customer ID is required.' });
      return;
    }
    const notes = String((req.body as { notes?: string })?.notes || '').trim().slice(0, 4000);
    const user = db
      .prepare(`SELECT id, name, phone FROM users WHERE id = ? AND role = 'customer'`)
      .get(customerId) as { id: number; name: string; phone: string } | undefined;
    if (!user) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    db.prepare(
      `INSERT INTO customers (user_id, full_name, phone, whatsapp_number, notes)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET notes = excluded.notes`
    ).run(user.id, user.name, user.phone, user.phone, notes);
    res.json({ ok: true, notes });
  });

  app.get('/api/admin/attachments', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const category = String(req.query.category || '').trim();
    const mediaType = String(req.query.mediaType || '').trim();
    const search = String(req.query.search || '').trim().toLowerCase();
    const userIdFilter = req.query.userId ? Number(req.query.userId) : null;

    const clauses: string[] = [];
    const params: Array<string | number> = [];
    if (category && category !== 'all') {
      clauses.push('ma.category = ?');
      params.push(category);
    }
    if (mediaType && mediaType !== 'all') {
      clauses.push('ma.media_type = ?');
      params.push(mediaType);
    }
    if (userIdFilter && Number.isInteger(userIdFilter) && userIdFilter > 0) {
      clauses.push('ma.user_id = ?');
      params.push(userIdFilter);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT ma.*, u.name AS uploader_name, u.email AS uploader_email
         FROM media_attachments ma
         LEFT JOIN users u ON u.id = ma.user_id
         ${whereSql}
         ORDER BY ma.created_at DESC, ma.id DESC
         LIMIT 500`
      )
      .all(...params) as Array<Record<string, unknown>>;

    let attachments = rows.map((a) => ({
      id: Number(a.id),
      userId: a.user_id != null ? Number(a.user_id) : null,
      uploaderName: String(a.uploader_name || ''),
      uploaderEmail: String(a.uploader_email || ''),
      uploaderRole: String(a.uploader_role || ''),
      category: String(a.category || ''),
      storageProvider: String(a.storage_provider || 'local'),
      storageBucket: String(a.storage_bucket || ''),
      storagePath: String(a.storage_path || ''),
      url: String(a.url || ''),
      originalName: String(a.original_name || ''),
      mimeType: String(a.mime_type || ''),
      mediaType: String(a.media_type || 'image'),
      fileSize: Number(a.file_size || 0),
      createdAt: String(a.created_at || ''),
    }));

    if (search) {
      attachments = attachments.filter((a) =>
        [a.originalName, a.uploaderName, a.uploaderEmail, a.category, a.storageBucket, a.url]
          .join(' ')
          .toLowerCase()
          .includes(search)
      );
    }

    res.json({ attachments });
  });

  // Orders & Status Management
  app.get(
    '/api/admin/orders',
    requirePermission([
      'stitching.view',
      'parcels.view',
      'payments.view',
      'payments.reports',
      'support.view_queries',
      'support.cancellations',
    ]),
    async (_req: AuthenticatedRequest, res: Response) => {
      evaluateAndApplyDelayedDeliveryBenefits();
      const sbResult = await fetchOrdersFromSupabase();
      const orders =
        sbResult.source === 'supabase'
          ? sbResult.orders
          : (db.prepare(`SELECT * FROM orders ORDER BY created_at DESC`).all() as Array<Record<string, unknown>>);
      const hydrated = orders.map((o) => {
        const localId = Number(o.id);
        const sbItems = Array.isArray(o._supabaseItems) ? (o._supabaseItems as Array<Record<string, unknown>>) : [];
        const sbPayments = Array.isArray(o._supabasePayments)
          ? (o._supabasePayments as Array<Record<string, unknown>>)
          : [];
        const { _supabaseItems: _si, _supabasePayments: _sp, ...cleanOrder } = o;
        const parsedAddr = parseJsonObject(cleanOrder.delivery_address_json);
        const localHasOrder = Boolean(
          db.prepare(`SELECT 1 FROM orders WHERE order_number = ?`).get(String(cleanOrder.order_number || ''))
        );
        const items =
          sbResult.source === 'supabase' && sbItems.length > 0
            ? sbItems
            : localHasOrder
              ? db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(localId)
              : sbItems;
        const payments =
          sbResult.source === 'supabase' && sbPayments.length > 0
            ? sbPayments
            : localHasOrder
              ? db.prepare(`SELECT * FROM payments WHERE order_id = ?`).all(localId)
              : sbPayments;
        return {
          ...cleanOrder,
          paymentMethod: String(cleanOrder.payment_method || 'COD').toUpperCase(),
          deliveryAddress: parsedAddr,
          pickupLocationCoordinates: String(
            cleanOrder.pickup_location_coordinates || parsedAddr.pickupLocationCoordinates || ''
          ),
          customerIpAddress: normalizePublicIp(cleanOrder.customer_ip_address) || '',
          deliveryIpAddress: String(cleanOrder.delivery_ip_address || parsedAddr.ipAddress || ''),
          ...extractOrderGpsFields(cleanOrder, parsedAddr),
          deliveryGuarantee: buildDeliveryGuaranteeOrderSummary(cleanOrder),
          items,
          measurements: localHasOrder ? db.prepare(`SELECT * FROM measurements WHERE order_id = ?`).all(localId) : [],
          customizations: localHasOrder
            ? db.prepare(`SELECT * FROM customization_requests WHERE order_id = ?`).all(localId)
            : [],
          payments,
          statusHistory: localHasOrder ? listOrderStatusHistory(localId) : [],
        };
      });
      res.json({ orders: hydrated, orderSource: sbResult.source });
    }
  );

  app.put(
    '/api/admin/orders/:id/status',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
    const orderId = Number(req.params.id);
    const existingOrder = db.prepare(`SELECT id, order_number, order_status, delivered_at FROM orders WHERE id = ?`).get(orderId) as
      | { id: number; order_number: string; order_status: string; delivered_at: string | null }
      | undefined;
    if (!existingOrder) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const rawBody = (req.body || {}) as Record<string, unknown>;
    if (rawBody.orderNumber !== undefined || rawBody.order_number !== undefined) {
      res.status(400).json({
        error: 'Order number is permanent and cannot be modified.',
      });
      return;
    }
    if (
      rawBody.promisedDeliveryDeadline !== undefined ||
      rawBody.promised_delivery_deadline !== undefined ||
      rawBody.orderConfirmedAt !== undefined ||
      rawBody.order_confirmed_at !== undefined
    ) {
      res.status(400).json({
        error: 'Original order confirmation date and 7-day promised delivery deadline cannot be modified.',
      });
      return;
    }
    const { orderStatus, paymentStatus, statusNote } = rawBody as {
      orderStatus?: string;
      paymentStatus?: string;
      statusNote?: string;
    };
    const cleanStatus = String(orderStatus || existingOrder.order_status || '').trim();
    if (!cleanStatus) {
      res.status(400).json({ error: 'Order status is required.' });
      return;
    }

    const result = setManualOrderStatus({
      orderId,
      nextOrderStatus: cleanStatus,
      nextPaymentStatus: paymentStatus ? String(paymentStatus).trim() : undefined,
      note: statusNote,
      updatedBy: req.user!.email,
    });
    if (result.error) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }

    const linkedParcel = db.prepare(`SELECT id FROM parcels WHERE order_id = ?`).get(orderId) as
      | { id: number }
      | undefined;
    if (linkedParcel) {
      const mappedParcel =
        cleanStatus === 'Order Confirmed'
          ? 'Order Confirmed'
          : cleanStatus === 'Preparing'
            ? 'Preparing'
            : cleanStatus === 'Packing' || cleanStatus === 'Ready for Dispatch'
              ? 'Packed'
              : cleanStatus === 'Shipped'
                ? 'Dispatched'
                : cleanStatus === 'Delivered'
                  ? 'Delivered'
                  : null;
      if (mappedParcel) {
        updateParcelStatus({
          parcelId: Number(linkedParcel.id),
          status: mappedParcel,
          note: String(statusNote || '').trim() || `Manual Admin order update (${cleanStatus}).`,
          actorEmail: req.user!.email,
        });
      } else if (cleanStatus === 'Cancelled') {
        db.prepare(`DELETE FROM salary_parcel_allocations WHERE parcel_id = ?`).run(Number(linkedParcel.id));
      }
    }

    let emailNotificationStatus: string | undefined;
    if (cleanStatus === 'Cancelled' && existingOrder.order_status !== 'Cancelled') {
      const emailResult = await sendAdminOrderEmailNotification({
        orderId,
        eventType: 'order_cancellation',
        eventContext: `Order marked as Cancelled manually by ${req.user!.name} (${req.user!.email}).`,
      });
      emailNotificationStatus = emailResult?.deliveryStatus ?? 'failed';
    }

    const refreshedOrder = db
      .prepare(`SELECT order_number, order_status, payment_status, amount_paid, remaining_balance, delivered_at FROM orders WHERE id = ?`)
      .get(orderId) as
      | {
          order_number: string;
          order_status: string;
          payment_status: string;
          amount_paid: number;
          remaining_balance: number;
          delivered_at: string | null;
        }
      | undefined;
    if (refreshedOrder) {
      void mirrorOrderStatusToSupabase(refreshedOrder.order_number, {
        orderStatus: refreshedOrder.order_status,
        paymentStatus: refreshedOrder.payment_status,
        amountPaid: Number(refreshedOrder.amount_paid || 0),
        remainingBalance: Number(refreshedOrder.remaining_balance || 0),
        deliveredAt: refreshedOrder.delivered_at,
      });
    }

    res.json({
      updated: true,
      orderStatus: cleanStatus,
      statusHistory: listOrderStatusHistory(orderId),
      emailNotificationStatus,
    });
  });

  // Measurements & Customizations
  app.get(
    '/api/admin/measurements',
    requirePermission(['stitching.view_measurements', 'stitching.view']),
    (_req: AuthenticatedRequest, res: Response) => {
      const rows = db
        .prepare(
          `SELECT m.*, o.order_number, o.customer_name, o.customer_phone, oi.product_name, oi.color_name
           FROM measurements m
           JOIN orders o ON o.id = m.order_id
           JOIN order_items oi ON oi.id = m.order_item_id
           ORDER BY m.updated_at DESC`
        )
        .all();
      res.json({ measurements: rows });
    }
  );

  app.put(
    '/api/admin/measurements/:id/status',
    requirePermission(['stitching.view_measurements', 'stitching.update_progress']),
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const { status } = req.body as { status?: string };
      db.prepare(`UPDATE measurements SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
        String(status || 'reviewed'),
        id
      );
      res.json({ updated: true });
    }
  );

  app.get(
    '/api/admin/customizations',
    requirePermission(['stitching.view']),
    (_req: AuthenticatedRequest, res: Response) => {
      const rows = db
        .prepare(
          `SELECT cr.*, o.order_number, o.customer_name, oi.product_name, oi.color_name
           FROM customization_requests cr
           JOIN orders o ON o.id = cr.order_id
           JOIN order_items oi ON oi.id = cr.order_item_id
           ORDER BY cr.updated_at DESC`
        )
        .all();
      res.json({ customizations: rows });
    }
  );

  app.put(
    '/api/admin/customizations/:id',
    requirePermission(['stitching.update_progress', 'stitching.update_charges']),
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const { status, adminNotes, extraCharge } = req.body as {
        status?: string;
        adminNotes?: string;
        extraCharge?: number;
      };
      db.prepare(
        `UPDATE customization_requests SET status = ?, admin_notes = ?, extra_charge = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(String(status || 'under_review'), String(adminNotes || ''), Number(extraCharge) || 0, id);
      res.json({ updated: true });
    }
  );

  // Stitching Manager Tasks & Tailor Assignments
  app.get(
    '/api/admin/stitching-tasks',
    requirePermission(['stitching.view']),
    (req: AuthenticatedRequest, res: Response) => {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const tailorStaffId = req.query.tailorStaffId ? Number(req.query.tailorStaffId) : undefined;
      const search = typeof req.query.q === 'string' ? req.query.q : undefined;
      res.json({ tasks: listStitchingTasks({ status, tailorStaffId, search }) });
    }
  );

  app.put(
    '/api/admin/stitching-tasks/:id',
    requirePermission([
      'stitching.assign_tailor',
      'stitching.update_charges',
      'stitching.update_progress',
      'stitching.report_problem',
    ]),
    (req: AuthenticatedRequest, res: Response) => {
      const taskId = Number(req.params.id);
      const b = req.body as {
        assignedTailorStaffId?: number | null;
        stitchingCharges?: number;
        stitchingStatus?: StitchingTaskStatus;
        problemReport?: string;
        notes?: string;
      };
      const result = updateStitchingTask(
        taskId,
        {
          assignedTailorStaffId: b.assignedTailorStaffId,
          stitchingCharges: b.stitchingCharges,
          stitchingStatus: b.stitchingStatus,
          problemReport: b.problemReport,
          notes: b.notes,
        },
        {
          email: req.user!.email,
          staffId: req.user!.staffId,
          staffCode: req.user!.staffCode,
          roleKey: req.user!.jobRole,
        }
      );
      if ('error' in result) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }
      res.json({ task: result });
    }
  );

  // Customer Support Tickets & Escalations
  app.get(
    '/api/admin/support-tickets',
    requirePermission(['support.view_queries', 'support.respond_queries', 'support.cancellations', 'support.escalate_refunds']),
    (req: AuthenticatedRequest, res: Response) => {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const search = typeof req.query.q === 'string' ? req.query.q : undefined;
      res.json({ tickets: listSupportTickets({ status, category, search }) });
    }
  );

  app.put(
    '/api/admin/support-tickets/:id',
    requirePermission(['support.respond_queries', 'support.cancellations', 'support.escalate_refunds']),
    (req: AuthenticatedRequest, res: Response) => {
      const ticketId = Number(req.params.id);
      const b = req.body as {
        status?: SupportTicketStatus;
        staffReply?: string;
        escalateToAdmin?: boolean;
        escalationReason?: string;
        approveCancellation?: boolean;
      };
      const result = updateSupportTicket(ticketId, b, {
        email: req.user!.email,
        name: req.user!.name,
        staffId: req.user!.staffId,
        staffCode: req.user!.staffCode,
        roleKey: req.user!.jobRole,
      });
      if ('error' in result) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }
      res.json({ ticket: result });
    }
  );

  // WhatsApp Notifications
  app.get('/api/admin/notifications', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT n.*, o.order_number, o.customer_name
         FROM notifications n LEFT JOIN orders o ON o.id = n.order_id
         ORDER BY n.created_at DESC`
      )
      .all()
      .map((n) => ({
        ...n,
        manualWhatsAppUrl: buildManualWhatsAppUrl(String(n.recipient_phone), String(n.message_body)),
      }));
    res.json({ notifications: rows, config: getWhatsAppConfigStatus() });
  });

  app.post('/api/admin/notifications/resend/:orderId', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const orderId = Number(req.params.orderId);
    const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
    const item = db
      .prepare(`SELECT * FROM order_items WHERE order_id = ? AND product_type = 'custom_stitching' LIMIT 1`)
      .get(orderId) as Record<string, unknown> | undefined;
    if (!order || !item) {
      res.status(404).json({ error: 'Custom-stitching order not found.' });
      return;
    }
    const result = await dispatchCustomMeasurementWhatsApp({
      orderId,
      orderNumber: String(order.order_number),
      userId: Number(order.user_id),
      customerPhone: String(order.customer_phone),
      customerName: String(order.customer_name),
      designName: String(item.product_name),
      colorName: String(item.color_name),
      fabricSelected: String(item.fabric_selected),
      appBaseUrl: getAppBaseUrl(req),
    });
    res.json(result);
  });

  // Admin Email Notifications (Resend)
  app.get('/api/admin/email-notifications', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, order_id, order_number, event_type, recipient_email, from_email, subject,
                payload_summary_json, delivery_status, provider_message_id, http_status,
                error_detail, sent_at, created_at
         FROM email_notifications
         ORDER BY created_at DESC, id DESC
         LIMIT 200`
      )
      .all();
    res.json({
      notifications: rows,
      config: getResendConfigStatus(),
    });
  });

  app.post('/api/admin/email-notifications/resend/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const logId = Number(req.params.id);
    const row = db
      .prepare(`SELECT id, order_id, event_type FROM email_notifications WHERE id = ?`)
      .get(logId) as { id: number; order_id: number | null; event_type: string } | undefined;
    if (!row || !row.order_id) {
      res.status(404).json({ error: 'Email notification log or linked order not found.' });
      return;
    }
    const allowedEvents: AdminEmailEventType[] = ['new_order', 'payment_update', 'order_cancellation'];
    const eventType = allowedEvents.includes(row.event_type as AdminEmailEventType)
      ? (row.event_type as AdminEmailEventType)
      : 'new_order';

    const result = await sendAdminOrderEmailNotification({
      orderId: Number(row.order_id),
      eventType,
      eventContext: 'Manual retry triggered from admin email notification log.',
    });
    if (!result) {
      res.status(500).json({ error: 'Failed to dispatch email notification.' });
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/orders/:id/email-notify', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const orderId = Number(req.params.id);
    const order = db.prepare(`SELECT id FROM orders WHERE id = ?`).get(orderId) as { id: number } | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const { eventType, context } = req.body as { eventType?: string; context?: string };
    const allowedEvents: AdminEmailEventType[] = ['new_order', 'payment_update', 'order_cancellation'];
    if (!eventType || !allowedEvents.includes(eventType as AdminEmailEventType)) {
      res.status(400).json({ error: 'Valid eventType (new_order, payment_update, order_cancellation) is required.' });
      return;
    }
    const result = await sendAdminOrderEmailNotification({
      orderId,
      eventType: eventType as AdminEmailEventType,
      eventContext: typeof context === 'string' && context.trim() ? context.trim() : undefined,
    });
    if (!result) {
      res.status(500).json({ error: 'Failed to dispatch email notification.' });
      return;
    }
    res.json(result);
  });

  // Payments & Refunds (Strict RBAC: refund authorization requires Admin or explicit grant)
  app.get(
    '/api/admin/payments',
    requirePermission(['payments.view', 'payments.reports']),
    (_req: AuthenticatedRequest, res: Response) => {
      const payments = db
        .prepare(
          `SELECT p.*, o.order_number, o.customer_name, o.total_amount, o.remaining_balance, o.payment_status AS order_payment_status
           FROM payments p JOIN orders o ON o.id = p.order_id ORDER BY p.created_at DESC`
        )
        .all();
      res.json({ payments });
    }
  );

  app.get(
    '/api/admin/payment-reports',
    requirePermission(['payments.reports', 'payments.view']),
    (_req: AuthenticatedRequest, res: Response) => {
      const paymentTotals = db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END), 0) AS verifiedCount,
             COALESCE(SUM(CASE WHEN status = 'verified' THEN amount ELSE 0 END), 0) AS verifiedTotal,
             COALESCE(SUM(CASE WHEN status = 'verified' AND payment_stage = 'advance' THEN amount ELSE 0 END), 0) AS advanceTotal,
             COALESCE(SUM(CASE WHEN status = 'verified' AND payment_stage != 'advance' THEN amount ELSE 0 END), 0) AS balanceTotal,
             COALESCE(SUM(CASE WHEN status = 'failed' THEN amount ELSE 0 END), 0) AS failedTotal,
             COUNT(*) AS totalTransactions
           FROM payments`
        )
        .get() as Record<string, number>;

      const pendingBal = db
        .prepare(
          `SELECT COALESCE(SUM(remaining_balance), 0) AS pendingOrderBalances
           FROM orders WHERE order_status != 'Cancelled'`
        )
        .get() as { pendingOrderBalances: number };

      const supplierBills = db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN paid_amount ELSE 0 END), 0) AS paid,
             COALESCE(SUM(CASE WHEN payment_status = 'pending' THEN MAX(0, amount - paid_amount) ELSE 0 END), 0) AS pending
           FROM business_expenses WHERE expense_category = 'supplier'`
        )
        .get() as { paid: number; pending: number };

      const tailorBills = db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN paid_amount ELSE 0 END), 0) AS paid,
             COALESCE(SUM(CASE WHEN payment_status = 'pending' THEN MAX(0, amount - paid_amount) ELSE 0 END), 0) AS pending
           FROM business_expenses WHERE expense_category = 'tailor'`
        )
        .get() as { paid: number; pending: number };

      const refundSummary = db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN status = 'completed' THEN amount ELSE 0 END), 0) AS completedTotal,
             COALESCE(SUM(CASE WHEN status IN ('pending', 'processing') THEN amount ELSE 0 END), 0) AS pendingTotal,
             COUNT(*) AS totalCount
           FROM refund_records`
        )
        .get() as { completedTotal: number; pendingTotal: number; totalCount: number };

      const byMethod = db
        .prepare(
          `SELECT method AS payment_method, COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS total_amt
           FROM payments WHERE status = 'verified' GROUP BY method ORDER BY total_amt DESC`
        )
        .all() as Array<{ payment_method: string; cnt: number; total_amt: number }>;

      const recentPayments = db
        .prepare(
          `SELECT p.*, o.order_number, o.customer_name
           FROM payments p LEFT JOIN orders o ON o.id = p.order_id
           ORDER BY p.id DESC LIMIT 25`
        )
        .all() as Array<Record<string, unknown>>;

      const summary = {
        verifiedCount: Number(paymentTotals.verifiedCount || 0),
        verifiedTotal: Number(paymentTotals.verifiedTotal || 0),
        advanceTotal: Number(paymentTotals.advanceTotal || 0),
        balanceTotal: Number(paymentTotals.balanceTotal || 0),
        pendingOrderBalances: Number(pendingBal.pendingOrderBalances || 0),
        refundCompletedTotal: Number(refundSummary.completedTotal || 0),
        refundPendingTotal: Number(refundSummary.pendingTotal || 0),
      };

      res.json({
        summary,
        byMethod,
        recentPayments,
        report: {
          ...paymentTotals,
          balanceOrFullTotal: summary.balanceTotal,
          supplierPaid: Number(supplierBills.paid || 0),
          supplierPending: Number(supplierBills.pending || 0),
          tailorPaid: Number(tailorBills.paid || 0),
          tailorPending: Number(tailorBills.pending || 0),
          refundsCompleted: summary.refundCompletedTotal,
          refundsPending: summary.refundPendingTotal,
          refundCount: Number(refundSummary.totalCount || 0),
        },
      });
    }
  );

  app.get(
    '/api/admin/refunds',
    requirePermission(['payments.view_refunds', 'support.review_returns', 'support.escalate_refunds']),
    (_req: AuthenticatedRequest, res: Response) => {
      const refunds = db
        .prepare(
          `SELECT r.*, o.order_number, o.customer_name, o.customer_email
           FROM refunds r JOIN orders o ON o.id = r.order_id ORDER BY r.created_at DESC`
        )
        .all();
      res.json({ refunds });
    }
  );

  app.put(
    '/api/admin/refunds/:id',
    requirePermission('payments.authorize_refund'),
    async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const { status } = req.body as { status?: string };
    const cleanStatus = ['requested', 'processing', 'completed', 'rejected'].includes(String(status))
      ? String(status)
      : 'processing';
    db.prepare(
      `UPDATE refunds SET status = ?, processed_by_admin = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(cleanStatus, req.user!.email, id);

    const ref = db.prepare(`SELECT order_id, amount FROM refunds WHERE id = ?`).get(id) as
      | { order_id: number; amount: number }
      | undefined;

    if (cleanStatus === 'completed' && ref) {
      db.prepare(`UPDATE orders SET payment_status = 'refunded', updated_at = datetime('now') WHERE id = ?`).run(
        ref.order_id
      );
      await sendAdminOrderEmailNotification({
        orderId: Number(ref.order_id),
        eventType: 'order_cancellation',
        eventContext: `Refund of INR ${Number(ref.amount)} completed; payment marked as refunded.`,
      });
    } else if (cleanStatus === 'processing' && ref) {
      await sendAdminOrderEmailNotification({
        orderId: Number(ref.order_id),
        eventType: 'payment_update',
        eventContext: `Refund of INR ${Number(ref.amount)} moved to processing.`,
      });
    }
    res.json({ updated: true });
  });

  // ==================== ADMIN RETURN, REVERSE PICKUP & REFUND MANAGEMENT ====================
  app.get(
    '/api/admin/returns',
    requirePermission(['support.review_returns', 'support.escalate_refunds', 'payments.view_refunds', 'parcels.return_pickups']),
    (req: AuthenticatedRequest, res: Response) => {
      const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const refundStatus = typeof req.query.refundStatus === 'string' ? req.query.refundStatus : undefined;
      const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined;
      const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined;
      res.json(getAdminReturnsDashboard({ filter, q, refundStatus, dateFrom, dateTo }));
    }
  );

  // Customer Care / Admin Order Lookup for recording return requests against actual orders
  app.get(
    '/api/admin/returns/order-lookup',
    requirePermission(['support.review_returns', 'support.cancellations', 'support.respond_queries']),
    (req: AuthenticatedRequest, res: Response) => {
      const q = String(req.query.q || '').trim().toLowerCase();
      const rows = db
        .prepare(
          `SELECT * FROM orders
           WHERE order_status != 'Cancelled'
           ORDER BY id DESC
           LIMIT 50`
        )
        .all() as Array<Record<string, unknown>>;

      const filtered = q
        ? rows.filter((o) =>
            [
              String(o.order_number || ''),
              String(o.customer_name || ''),
              String(o.customer_phone || ''),
              String(o.customer_email || ''),
            ].some((val) => val.toLowerCase().includes(q))
          )
        : rows.slice(0, 15);

      const results = filtered.slice(0, 20).map((o) => {
        const orderId = Number(o.id);
        const items = db
          .prepare(`SELECT * FROM order_items WHERE order_id = ?`)
          .all(orderId) as Array<Record<string, unknown>>;

        const enrichedItems = items.map((it) => {
          const existingRet = db
            .prepare(
              `SELECT rr.return_number, rr.status
               FROM return_request_items rri
               JOIN return_requests rr ON rr.id = rri.return_request_id
               WHERE rri.order_item_id = ? AND rr.status NOT IN ('Rejected', 'Return Rejected')
               ORDER BY rr.id DESC LIMIT 1`
            )
            .get(Number(it.id)) as { return_number: string; status: string } | undefined;
          return {
            id: Number(it.id),
            productId: Number(it.product_id),
            productName: String(it.product_name),
            productType: String(it.product_type),
            colorName: String(it.color_name),
            colorImageUrl: String(it.color_image_url),
            sizeCode: String(it.size_code),
            quantity: Number(it.quantity),
            unitPrice: Number(it.unit_price),
            activeReturnNumber: existingRet ? existingRet.return_number : null,
            activeReturnStatus: existingRet ? existingRet.status : null,
          };
        });

        return {
          id: orderId,
          orderNumber: String(o.order_number),
          customerName: String(o.customer_name),
          customerEmail: String(o.customer_email),
          customerPhone: String(o.customer_phone),
          totalAmount: Number(o.total_amount),
          amountPaid: Number(o.amount_paid),
          paymentStatus: String(o.payment_status),
          orderStatus: String(o.order_status),
          createdAt: String(o.created_at),
          deliveredAt: o.delivered_at ? String(o.delivered_at) : null,
          items: enrichedItems,
        };
      });

      res.json({ orders: results });
    }
  );

  // Customer Care / Admin creates a return request against an actual customer order
  app.post(
    '/api/admin/returns',
    requirePermission(['support.review_returns', 'support.cancellations']),
    async (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as {
        orderNumber?: string;
        orderId?: number;
        orderItemId?: number;
        reasonCode?: ReturnReasonCode;
        returnCategory?: 'voluntary' | 'statutory';
        customerExplanation?: string;
        registeredPhoneNote?: string;
      };

      const orderNumber = String(body.orderNumber || '').trim();
      const orderIdParam = Number(body.orderId || 0);
      const order = (
        orderIdParam > 0
          ? db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderIdParam)
          : orderNumber
            ? db.prepare(`SELECT * FROM orders WHERE order_number = ?`).get(orderNumber)
            : undefined
      ) as Record<string, unknown> | undefined;

      if (!order) {
        res.status(404).json({ error: 'Order not found. Please select a valid order ID.' });
        return;
      }
      if (String(order.order_status) === 'Cancelled') {
        res.status(400).json({ error: 'Cannot record a return request for an already cancelled order.' });
        return;
      }

      const orderId = Number(order.id);
      const orderItems = db
        .prepare(`SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC`)
        .all(orderId) as Array<Record<string, unknown>>;
      if (orderItems.length === 0) {
        res.status(400).json({ error: 'No items found inside this order.' });
        return;
      }

      const targetItem =
        body.orderItemId && Number(body.orderItemId) > 0
          ? orderItems.find((i) => Number(i.id) === Number(body.orderItemId))
          : orderItems[0];
      if (!targetItem) {
        res.status(404).json({ error: 'Selected order item was not found inside this order.' });
        return;
      }

      const orderItemId = Number(targetItem.id);
      const reasonCode = (String(body.reasonCode || 'changed_mind') as ReturnReasonCode);
      const reasonMeta = RETURN_REASON_CATALOG[reasonCode] || RETURN_REASON_CATALOG.other;
      const customerExplanation = String(body.customerExplanation || '').trim();
      if (customerExplanation.length < 5) {
        res.status(400).json({ error: 'Please record the customer return reason / Customer Care notes (min 5 characters).' });
        return;
      }

      const duplicate = db
        .prepare(
          `SELECT rr.return_number
           FROM return_request_items rri
           JOIN return_requests rr ON rr.id = rri.return_request_id
           WHERE rri.order_item_id = ? AND rr.status NOT IN ('Rejected', 'Return Rejected')
           LIMIT 1`
        )
        .get(orderItemId) as { return_number: string } | undefined;
      if (duplicate) {
        res.status(409).json({
          error: `An active return request (${duplicate.return_number}) already exists for this order item.`,
        });
        return;
      }

      const isStatutory =
        body.returnCategory === 'statutory' ||
        (body.returnCategory !== 'voluntary' && reasonMeta.isStatutory);

      const deliveredSnapshot = String(order.delivered_at || order.created_at);
      const deliveredMs = Date.parse(
        /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(deliveredSnapshot)
          ? deliveredSnapshot.replace(' ', 'T') + 'Z'
          : deliveredSnapshot
      );
      const returnDeadlineIso = new Date(
        computeThreeCalendarDayDeadline(Number.isFinite(deliveredMs) ? deliveredMs : Date.now())
      ).toISOString();

      const productType = targetItem.product_type as ProductType;
      const isCustomStitching = productType === 'custom_stitching';
      const returnNumber = generateReturnNumber();

      // Calculate initial refund & voluntary vs statutory deduction (₹50 voluntary only, ₹0 statutory)
      const refundBreakdown = calculateReturnRefundBreakdown({
        orderId,
        orderItemId,
        reasonCode,
        isStatutoryOverride: isStatutory,
      });

      const createdByRole = req.user!.role === 'admin' ? 'admin' : 'support';
      let createdReturnId = 0;

      db.exec('BEGIN IMMEDIATE;');
      try {
        const reqInsert = db
          .prepare(
            `INSERT INTO return_requests (
              return_number, order_id, user_id, request_type, reason_code, reason_label,
              customer_explanation, is_statutory_exception, is_custom_stitching,
              delivered_at_snapshot, return_deadline_at, status, customer_comment,
              created_by_role, created_by_email
            ) VALUES (?, ?, ?, 'return', ?, ?, ?, ?, ?, ?, ?, 'Return Requested', ?, ?, ?)`
          )
          .run(
            returnNumber,
            orderId,
            Number(order.user_id),
            reasonCode,
            reasonMeta.label,
            customerExplanation,
            isStatutory ? 1 : 0,
            isCustomStitching ? 1 : 0,
            deliveredSnapshot,
            returnDeadlineIso,
            'Return request logged by ZENZE Customer Care and queued for Admin review.',
            createdByRole,
            req.user!.email
          );
        createdReturnId = Number(reqInsert.lastInsertRowid);

        const qty = Number(targetItem.quantity);
        const unitPrice = Number(targetItem.unit_price);
        db.prepare(
          `INSERT INTO return_request_items (
            return_request_id, order_item_id, product_id, variant_id, product_name,
            product_type, color_name, color_image_url, size_code, quantity,
            purchase_unit_price, purchase_line_total
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          createdReturnId,
          orderItemId,
          Number(targetItem.product_id),
          Number(targetItem.variant_id),
          String(targetItem.product_name),
          productType,
          String(targetItem.color_name),
          String(targetItem.color_image_url),
          String(targetItem.size_code),
          qty,
          unitPrice,
          unitPrice * qty
        );

        if (refundBreakdown) {
          db.prepare(
            `INSERT INTO refund_calculations (
              return_request_id, order_id, order_item_id, product_id,
              customer_paid_amount, product_selling_price, return_pickup_charge,
              other_disclosed_deductions, applicable_deductions, deduction_disclosed,
              deduction_reason, final_refund_amount, calculation_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            createdReturnId,
            orderId,
            orderItemId,
            Number(targetItem.product_id),
            refundBreakdown.customerPaidAmount,
            refundBreakdown.productSellingPrice,
            refundBreakdown.returnPickupCharge,
            refundBreakdown.otherDisclosedDeductions,
            refundBreakdown.applicableDeductions,
            refundBreakdown.deductionDisclosed ? 1 : 0,
            refundBreakdown.deductionReason,
            refundBreakdown.finalRefundAmount,
            JSON.stringify(refundBreakdown)
          );
        }

        db.prepare(`INSERT INTO return_pickups (return_request_id, pickup_status) VALUES (?, 'not_scheduled')`).run(
          createdReturnId
        );

        const phoneNote = body.registeredPhoneNote
          ? ` Verified registered phone: ${String(body.registeredPhoneNote).trim()}.`
          : ` Registered customer phone: ${String(order.customer_phone || '')}.`;
        const histNote = `Return request recorded via Customer Care for Order ${String(order.order_number)} (${reasonMeta.label} · ${isStatutory ? 'Statutory/Defective Review — ₹0 deduction' : 'Voluntary Return Review'}).${phoneNote}`;
        db.prepare(
          `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
           VALUES (?, 'Return Requested', ?, 0, 'admin', ?)`
        ).run(createdReturnId, histNote, req.user!.email);

        recordCustomerReturnNotification({
          orderId,
          userId: Number(order.user_id),
          customerPhone: String(order.customer_phone || ''),
          returnNumber,
          status: 'Return Requested',
          message: `Customer Care recorded your return request (${returnNumber}) for ${String(targetItem.product_name)}.`,
        });

        logBusinessAudit({
          entityType: 'return_request',
          entityId: returnNumber,
          action: 'customer_care_create',
          summary: histNote,
          after: { orderNumber: String(order.order_number), reasonCode, isStatutory },
          actorEmail: req.user!.email,
        });

        db.exec('COMMIT;');
      } catch (err) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        throw err;
      }

      const createdRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(createdReturnId) as Record<string, unknown>;
      res.status(201).json({ request: hydrateReturnRequest(createdRow, true) });
    }
  );

  app.get(
    '/api/admin/returns/:id/exchange-options',
    requirePermission(['support.review_returns', 'parcels.return_pickups']),
    (req: AuthenticatedRequest, res: Response) => {
      const returnId = Number(req.params.id);
      if (!Number.isInteger(returnId) || returnId <= 0) {
        res.status(400).json({ error: 'Valid return request ID is required.' });
        return;
      }
      const item = db
        .prepare(`SELECT order_item_id, quantity, product_type FROM return_request_items WHERE return_request_id = ? LIMIT 1`)
        .get(returnId) as { order_item_id: number; quantity: number; product_type: string } | undefined;
      if (!item) {
        res.status(404).json({ error: 'Return request item not found.' });
        return;
      }
      res.json({
        isCustomStitching: item.product_type === 'custom_stitching',
        options: getExchangeStockOptionsForOrderItem(Number(item.order_item_id), Number(item.quantity)),
      });
    }
  );

  app.post('/api/admin/returns/:id/review', requirePermission('support.review_returns'), async (req: AuthenticatedRequest, res: Response) => {
    const returnId = Number(req.params.id);
    const body = req.body as {
      decision?: 'pending_review' | 'under_review' | 'approve' | 'reject' | 'complete';
      customerComment?: string;
      rejectionReason?: string;
      internalNote?: string;
      allowReRequest?: boolean;
    };
    const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;
    if (!rr) {
      res.status(404).json({ error: 'Return request not found.' });
      return;
    }

    const decision = body.decision;
    if (!decision || !['pending_review', 'under_review', 'approve', 'reject', 'complete'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be pending_review, under_review, approve, reject, or complete.' });
      return;
    }

    const customerComment = String(body.customerComment || '').trim();
    const rejectionReason = String(body.rejectionReason || '').trim();
    const internalNote = String(body.internalNote || '').trim();

    if (decision === 'reject' && rejectionReason.length < 5) {
      res.status(400).json({ error: 'A clear rejection explanation (minimum 5 characters) is mandatory when rejecting a request.' });
      return;
    }

    if (decision === 'approve') {
      const submittedMs = Date.parse(String(rr.created_at || '').includes('T') ? String(rr.created_at) : String(rr.created_at || '').replace(' ', 'T') + 'Z');
      const deadlineMs = Date.parse(String(rr.return_deadline_at || '').includes('T') ? String(rr.return_deadline_at) : String(rr.return_deadline_at || '').replace(' ', 'T') + 'Z');
      if (Number.isFinite(submittedMs) && Number.isFinite(deadlineMs) && submittedMs > deadlineMs) {
        res.status(400).json({
          error: 'Return period has expired. Requests submitted after 3 days of delivery cannot be approved.',
        });
        return;
      }
    }

    const orderId = Number(rr.order_id);
    const order = db.prepare(`SELECT customer_phone FROM orders WHERE id = ?`).get(orderId) as
      | { customer_phone: string }
      | undefined;

    if (decision === 'approve' && String(rr.request_type) === 'exchange') {
      const ex = db.prepare(`SELECT * FROM exchange_records WHERE return_request_id = ?`).get(returnId) as
        | Record<string, unknown>
        | undefined;
      const item = db
        .prepare(`SELECT quantity FROM return_request_items WHERE return_request_id = ? LIMIT 1`)
        .get(returnId) as { quantity: number } | undefined;
      if (ex && item) {
        const inv = db
          .prepare(`SELECT stock_qty, COALESCE(is_enabled, 1) AS is_enabled FROM inventory WHERE variant_id = ? AND size_code = ?`)
          .get(Number(ex.replacement_variant_id), String(ex.replacement_size_code)) as { stock_qty: number; is_enabled: number } | undefined;
        const available = inv && Number(inv.is_enabled) !== 0 ? Number(inv.stock_qty) : 0;
        if (available < Number(item.quantity)) {
          res.status(400).json({
            error: `Replacement stock unavailable (${String(ex.replacement_color_name)} Size ${String(ex.replacement_size_code)}: ${available} in stock, need ${Number(item.quantity)}). Reject or select an in-stock size.`,
          });
          return;
        }
      }
    }

    const nextStatus =
      decision === 'pending_review'
        ? 'Return Requested'
        : decision === 'under_review'
          ? 'Under Review'
          : decision === 'approve'
            ? 'Approved'
            : decision === 'complete'
              ? 'Refund Completed'
              : 'Rejected';

    const displayStatusLabel =
      decision === 'pending_review'
        ? 'Pending Review'
        : decision === 'under_review'
          ? 'Under Review'
          : decision === 'approve'
            ? 'Approved'
            : decision === 'complete'
              ? 'Return Completed'
              : 'Rejected';

    const allowReRequestVal =
      typeof body.allowReRequest === 'boolean' ? (body.allowReRequest ? 1 : 0) : Number(rr.allow_re_request || 0);

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `UPDATE return_requests
         SET status = ?,
             customer_comment = CASE WHEN ? != '' THEN ? ELSE customer_comment END,
             rejection_reason = CASE WHEN ? = 'Rejected' THEN ? ELSE rejection_reason END,
             refund_approved = CASE WHEN ? = 'Rejected' THEN 0 ELSE refund_approved END,
             allow_re_request = ?,
             approved_at = CASE WHEN ? = 'Approved' THEN COALESCE(approved_at, datetime('now')) ELSE approved_at END,
             rejected_at = CASE WHEN ? = 'Rejected' THEN COALESCE(rejected_at, datetime('now')) ELSE rejected_at END,
             pickup_deadline_at = CASE WHEN ? = 'Approved' THEN COALESCE(pickup_deadline_at, datetime('now', '+2 days')) ELSE pickup_deadline_at END,
             admin_notes = CASE WHEN ? != '' THEN trim(admin_notes || char(10) || '[Admin] ' || ?) ELSE admin_notes END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        nextStatus,
        customerComment,
        customerComment,
        nextStatus,
        rejectionReason,
        nextStatus,
        allowReRequestVal,
        nextStatus,
        nextStatus,
        nextStatus,
        internalNote,
        internalNote,
        returnId
      );

      if (decision === 'reject' && String(rr.request_type) === 'exchange') {
        db.prepare(
          `UPDATE exchange_records SET status = 'rejected', notes = ?, updated_at = datetime('now') WHERE return_request_id = ?`
        ).run(rejectionReason, returnId);
      } else if (decision === 'approve' && String(rr.request_type) === 'exchange') {
        db.prepare(
          `UPDATE exchange_records SET status = CASE WHEN status = 'requested' THEN 'stock_verified' ELSE status END, stock_verified = 1, updated_at = datetime('now') WHERE return_request_id = ?`
        ).run(returnId);
      }

      const publicNote =
        decision === 'reject'
          ? `Request rejected: ${rejectionReason}`
          : decision === 'approve'
            ? customerComment || 'Return approved by Admin. Please keep the original ZENZE packaging box ready for return.'
            : decision === 'complete'
              ? customerComment || 'Return marked as completed by Admin.'
              : customerComment || `Status updated to ${displayStatusLabel} by Admin.`;

      db.prepare(
        `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
         VALUES (?, ?, ?, 0, 'admin', ?)`
      ).run(returnId, nextStatus, publicNote, req.user!.email);

      if (internalNote) {
        db.prepare(
          `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
           VALUES (?, ?, ?, 1, 'admin', ?)`
        ).run(returnId, nextStatus, internalNote, req.user!.email);
      }

      recordCustomerReturnNotification({
        orderId,
        userId: Number(rr.user_id),
        customerPhone: order ? String(order.customer_phone) : '',
        returnNumber: String(rr.return_number),
        status: displayStatusLabel,
        message: publicNote,
      });

      logBusinessAudit({
        entityType: 'return_request',
        entityId: String(rr.return_number),
        action: `review_${decision}`,
        summary: `Admin ${decision} on ${String(rr.return_number)} -> ${displayStatusLabel}.`,
        after: { status: nextStatus, displayStatusLabel, rejectionReason, allowReRequest: Boolean(allowReRequestVal) },
        actorEmail: req.user!.email,
      });

      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    }

    if (decision === 'approve' || decision === 'reject' || decision === 'complete') {
      await sendAdminOrderEmailNotification({
        orderId,
        eventType: 'payment_update',
        eventContext: `[Return Request ${String(rr.return_number)}] Admin decision: ${displayStatusLabel}.${decision === 'reject' ? ` Reason: ${rejectionReason}` : ''}`,
      });
    }

    if (req.user?.staffId) {
      logStaffActivity({
        staffId: req.user.staffId,
        userId: req.user.id,
        staffCode: req.user.staffCode,
        roleKey: req.user.jobRole,
        eventType: 'action',
        summary: `Reviewed return ${String(rr.return_number)} -> ${displayStatusLabel}`,
        metadata: { module: 'support', returnNumber: String(rr.return_number), nextStatus },
      });
    }

    const updatedRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown>;
    res.json({ request: hydrateReturnRequest(updatedRow, true) });
  });

  app.post('/api/admin/returns/:id/allow-re-request', requirePermission('support.review_returns'), (req: AuthenticatedRequest, res: Response) => {
    const returnId = Number(req.params.id);
    const body = req.body as { allowReRequest?: boolean };
    const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown> | undefined;
    if (!rr) {
      res.status(404).json({ error: 'Return request not found.' });
      return;
    }
    const nextVal = body.allowReRequest ? 1 : 0;
    db.prepare(`UPDATE return_requests SET allow_re_request = ?, updated_at = datetime('now') WHERE id = ?`).run(nextVal, returnId);
    db.prepare(
      `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
       VALUES (?, ?, ?, 1, 'admin', ?)`
    ).run(
      returnId,
      String(rr.status),
      nextVal ? 'Admin allowed customer to submit another return request for this order item.' : 'Admin closed re-request permission for this order item.',
      req.user!.email
    );
    const updatedRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown>;
    res.json({ request: hydrateReturnRequest(updatedRow, true) });
  });

  app.post('/api/admin/returns/:id/assign-driver', requirePermission('parcels.return_pickups'), (req: AuthenticatedRequest, res: Response) => {
    const returnId = Number(req.params.id);
    const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;
    if (!rr) {
      res.status(404).json({ error: 'Return request not found.' });
      return;
    }
    if (['Rejected', 'Return Rejected', 'Refund Completed'].includes(String(rr.status))) {
      res.status(400).json({ error: `Cannot assign pickup driver while return status is ${String(rr.status)}.` });
      return;
    }

    const body = req.body as {
      staffId?: number;
      staffCode?: string;
      pickupDate?: string;
      pickupSlot?: string;
      notes?: string;
    };

    const staff =
      body.staffId && Number.isInteger(Number(body.staffId))
        ? getStaffById(Number(body.staffId))
        : body.staffCode
          ? listStaff({ query: String(body.staffCode).trim() }).find(
              (s) => s.staffCode.toLowerCase() === String(body.staffCode).trim().toLowerCase()
            ) || null
          : null;

    if (!staff) {
      res.status(404).json({ error: 'Selected delivery staff member not found.' });
      return;
    }
    if (!staff.isActive) {
      res.status(400).json({ error: `Staff ${staff.fullName} (${staff.staffCode}) is currently inactive.` });
      return;
    }

    const pickupDate = String(body.pickupDate || '').trim();
    const pickupSlot = String(body.pickupSlot || '').trim();
    const notes = String(body.notes || '').trim();
    const nextPickupStatus = pickupDate ? 'scheduled' : 'assigned';
    const nextReturnStatus = pickupDate ? 'Pickup Scheduled' : 'Pickup Assigned';

    const order = db.prepare(`SELECT customer_phone FROM orders WHERE id = ?`).get(Number(rr.order_id)) as
      | { customer_phone: string }
      | undefined;

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `INSERT INTO return_pickups (
          return_request_id, pickup_date, pickup_slot, courier_partner, pickup_status,
          assigned_staff_id, assigned_staff_code, assigned_staff_name, assigned_at,
          scheduled_at, pickup_incentive_amount, notes, updated_by, updated_at
        ) VALUES (
          ?, ?, ?, 'ZENZE In-House Fleet', ?,
          ?, ?, ?, datetime('now'),
          CASE WHEN ? != '' THEN datetime('now') ELSE NULL END,
          ?, ?, ?, datetime('now')
        )
        ON CONFLICT(return_request_id) DO UPDATE SET
          pickup_date = CASE WHEN excluded.pickup_date != '' THEN excluded.pickup_date ELSE return_pickups.pickup_date END,
          pickup_slot = CASE WHEN excluded.pickup_slot != '' THEN excluded.pickup_slot ELSE return_pickups.pickup_slot END,
          courier_partner = 'ZENZE In-House Fleet',
          pickup_status = CASE WHEN return_pickups.pickup_confirmed_at IS NOT NULL THEN return_pickups.pickup_status ELSE excluded.pickup_status END,
          assigned_staff_id = excluded.assigned_staff_id,
          assigned_staff_code = excluded.assigned_staff_code,
          assigned_staff_name = excluded.assigned_staff_name,
          assigned_at = datetime('now'),
          scheduled_at = COALESCE(return_pickups.scheduled_at, excluded.scheduled_at),
          pickup_incentive_amount = excluded.pickup_incentive_amount,
          notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE return_pickups.notes END,
          updated_by = excluded.updated_by,
          updated_at = datetime('now')`
      ).run(
        returnId,
        pickupDate,
        pickupSlot,
        nextPickupStatus,
        staff.id,
        staff.staffCode,
        staff.fullName,
        pickupDate,
        staff.returnPickupIncentive,
        notes,
        req.user!.email
      );

      db.prepare(
        `UPDATE return_requests
         SET status = CASE WHEN pickup_confirmed_at IS NOT NULL THEN status ELSE ? END,
             assigned_staff_id = ?,
             assigned_staff_code = ?,
             assigned_staff_name = ?,
             pickup_deadline_at = COALESCE(pickup_deadline_at, datetime('now', '+2 days')),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextReturnStatus, staff.id, staff.staffCode, staff.fullName, returnId);

      const historyMsg = `Assigned reverse pickup driver ${staff.fullName} (${staff.staffCode})${pickupDate ? ` for ${pickupDate}${pickupSlot ? ` (${pickupSlot})` : ''}` : ''}.`;
      db.prepare(
        `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
         VALUES (?, ?, ?, 0, 'admin', ?)`
      ).run(returnId, nextReturnStatus, historyMsg, req.user!.email);

      recordCustomerReturnNotification({
        orderId: Number(rr.order_id),
        userId: Number(rr.user_id),
        customerPhone: order ? String(order.customer_phone) : '',
        returnNumber: String(rr.return_number),
        status: nextReturnStatus,
        message: historyMsg,
      });

      logBusinessAudit({
        entityType: 'return_pickup',
        entityId: String(rr.return_number),
        action: 'assign_driver',
        summary: historyMsg,
        after: { staffId: staff.id, staffCode: staff.staffCode, pickupDate, pickupSlot },
        actorEmail: req.user!.email,
      });

      db.exec('COMMIT;');
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    }

    if (req.user?.staffId) {
      logStaffActivity({
        staffId: req.user.staffId,
        userId: req.user.id,
        staffCode: req.user.staffCode,
        roleKey: req.user.jobRole,
        eventType: 'action',
        summary: `Assigned reverse pickup driver ${staff.fullName} (${staff.staffCode})`,
        metadata: { module: 'parcels', returnNumber: String(rr.return_number), driverCode: staff.staffCode },
      });
    }

    const updatedRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown>;
    res.json({ request: hydrateReturnRequest(updatedRow, true) });
  });

  app.post('/api/admin/returns/:id/pickup', requirePermission('parcels.return_pickups'), (req: AuthenticatedRequest, res: Response) => {
    const returnId = Number(req.params.id);
    const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;
    if (!rr) {
      res.status(404).json({ error: 'Return request not found.' });
      return;
    }
    if (['Rejected', 'Return Rejected'].includes(String(rr.status))) {
      res.status(400).json({ error: 'Cannot schedule or update pickup for a rejected return request.' });
      return;
    }

    const existingPickup = db.prepare(`SELECT * FROM return_pickups WHERE return_request_id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;

    const body = req.body as {
      pickupDate?: string;
      pickupSlot?: string;
      courierPartner?: string;
      trackingNumber?: string;
      pickupStatus?:
        | 'not_scheduled'
        | 'assigned'
        | 'scheduled'
        | 'on_the_way'
        | 'collected'
        | 'picked_up'
        | 'in_transit'
        | 'received'
        | 'failed';
      confirmationPhotoUrl?: string;
      collectedDate?: string;
      collectedTime?: string;
      receivedAt?: string;
      notes?: string;
    };

    const allowedPickup = [
      'not_scheduled',
      'assigned',
      'scheduled',
      'on_the_way',
      'collected',
      'picked_up',
      'in_transit',
      'received',
      'failed',
    ];
    const pickupStatus = body.pickupStatus && allowedPickup.includes(body.pickupStatus) ? body.pickupStatus : 'scheduled';
    const pickupDate = String(body.pickupDate || '').trim();
    const pickupSlot = String(body.pickupSlot || '').trim();
    const courierPartner = String(body.courierPartner || '').trim();
    const trackingNumber = String(body.trackingNumber || '').trim();
    const notes = String(body.notes || '').trim();
    const confirmationPhotoUrl = String(body.confirmationPhotoUrl || '').trim();
    const collectedDate = String(body.collectedDate || '').trim();
    const collectedTime = String(body.collectedTime || '').trim();

    if (pickupStatus === 'scheduled' && !pickupDate) {
      res.status(400).json({ error: 'Pickup date is required when scheduling return pickup.' });
      return;
    }

    // Strict guard: Dress Collected / Received at Inspection requires pickup confirmation photo & timestamp
    const existingHasPhoto = Boolean(existingPickup?.confirmation_photo_url && String(existingPickup.confirmation_photo_url).startsWith('/uploads/'));
    const hasNewSafePhoto = Boolean(confirmationPhotoUrl && isSafeReturnImageUrl(confirmationPhotoUrl));
    const hasConfirmedPickup = Boolean(existingPickup?.pickup_confirmed_at) || existingHasPhoto;

    if (['collected', 'picked_up'].includes(pickupStatus) && !existingHasPhoto && !hasNewSafePhoto) {
      res.status(400).json({
        error: 'Pickup confirmation photo (/uploads/...) is mandatory before marking Dress Collected.',
      });
      return;
    }
    if (pickupStatus === 'received' && !hasConfirmedPickup && !hasNewSafePhoto) {
      res.status(400).json({
        error: 'Cannot mark Received at Inspection Location before driver/pickup confirmation photo is recorded.',
      });
      return;
    }

    const statusMap: Record<string, string | null> = {
      not_scheduled: null,
      assigned: 'Pickup Assigned',
      scheduled: 'Pickup Scheduled',
      on_the_way: 'Driver On The Way',
      collected: 'Dress Collected',
      picked_up: 'Dress Collected',
      in_transit: 'Dress Collected',
      received: 'Received at Inspection Location',
      failed: null,
    };
    const nextReturnStatus = statusMap[pickupStatus] || String(rr.status);
    const order = db.prepare(`SELECT customer_phone FROM orders WHERE id = ?`).get(Number(rr.order_id)) as
      | { customer_phone: string }
      | undefined;

    const isCollectionEvent = ['collected', 'picked_up'].includes(pickupStatus) || hasNewSafePhoto;

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `INSERT INTO return_pickups (
          return_request_id, pickup_date, pickup_slot, courier_partner, tracking_number,
          pickup_status, scheduled_at, driver_on_the_way_at, picked_up_at, received_at,
          pickup_confirmed_at, confirmation_photo_url, collected_date, collected_time,
          notes, updated_by, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?,
          CASE WHEN ? = 'scheduled' THEN datetime('now') ELSE NULL END,
          CASE WHEN ? = 'on_the_way' THEN datetime('now') ELSE NULL END,
          CASE WHEN ? IN ('collected', 'picked_up', 'in_transit') THEN datetime('now') ELSE NULL END,
          CASE WHEN ? = 'received' THEN COALESCE(NULLIF(?, ''), datetime('now')) ELSE NULL END,
          CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END,
          ?, ?, ?, ?, ?, datetime('now')
        )
        ON CONFLICT(return_request_id) DO UPDATE SET
          pickup_date = CASE WHEN excluded.pickup_date != '' THEN excluded.pickup_date ELSE return_pickups.pickup_date END,
          pickup_slot = CASE WHEN excluded.pickup_slot != '' THEN excluded.pickup_slot ELSE return_pickups.pickup_slot END,
          courier_partner = CASE WHEN excluded.courier_partner != '' THEN excluded.courier_partner ELSE return_pickups.courier_partner END,
          tracking_number = CASE WHEN excluded.tracking_number != '' THEN excluded.tracking_number ELSE return_pickups.tracking_number END,
          pickup_status = excluded.pickup_status,
          scheduled_at = COALESCE(return_pickups.scheduled_at, excluded.scheduled_at),
          driver_on_the_way_at = COALESCE(return_pickups.driver_on_the_way_at, excluded.driver_on_the_way_at),
          picked_up_at = COALESCE(return_pickups.picked_up_at, excluded.picked_up_at),
          received_at = CASE WHEN excluded.pickup_status = 'received' THEN COALESCE(NULLIF(?, ''), datetime('now')) ELSE return_pickups.received_at END,
          pickup_confirmed_at = COALESCE(return_pickups.pickup_confirmed_at, excluded.pickup_confirmed_at),
          confirmation_photo_url = CASE WHEN excluded.confirmation_photo_url != '' THEN excluded.confirmation_photo_url ELSE return_pickups.confirmation_photo_url END,
          collected_date = CASE WHEN excluded.collected_date != '' THEN excluded.collected_date ELSE return_pickups.collected_date END,
          collected_time = CASE WHEN excluded.collected_time != '' THEN excluded.collected_time ELSE return_pickups.collected_time END,
          notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE return_pickups.notes END,
          updated_by = excluded.updated_by,
          updated_at = datetime('now')`
      ).run(
        returnId,
        pickupDate,
        pickupSlot,
        courierPartner,
        trackingNumber,
        pickupStatus,
        pickupStatus,
        pickupStatus,
        pickupStatus,
        pickupStatus,
        String(body.receivedAt || '').trim(),
        isCollectionEvent ? 1 : 0,
        hasNewSafePhoto ? confirmationPhotoUrl : '',
        collectedDate,
        collectedTime,
        notes,
        req.user!.email,
        String(body.receivedAt || '').trim()
      );

      db.prepare(
        `UPDATE return_requests
         SET status = ?,
             pickup_deadline_at = COALESCE(pickup_deadline_at, datetime('now', '+2 days')),
             pickup_confirmed_at = CASE WHEN ? = 1 THEN COALESCE(pickup_confirmed_at, datetime('now')) ELSE pickup_confirmed_at END,
             refund_deadline_at = CASE WHEN ? = 1 THEN COALESCE(refund_deadline_at, datetime('now', '+12 hours')) ELSE refund_deadline_at END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextReturnStatus, isCollectionEvent ? 1 : 0, isCollectionEvent ? 1 : 0, returnId);

      const historyMsg =
        pickupStatus === 'scheduled'
          ? `Pickup scheduled for ${pickupDate}${pickupSlot ? ` (${pickupSlot})` : ''}${courierPartner ? ` via ${courierPartner}` : ''}${trackingNumber ? ` · Tracking: ${trackingNumber}` : ''}.`
          : pickupStatus === 'on_the_way'
            ? 'Driver is on the way to collect your return dress.'
            : pickupStatus === 'collected' || pickupStatus === 'picked_up'
              ? `Dress collected${courierPartner ? ` by ${courierPartner}` : ''}. 12-hour refund processing window started.`
              : pickupStatus === 'in_transit'
                ? `Return shipment is in transit${trackingNumber ? ` (Tracking: ${trackingNumber})` : ''}.`
                : pickupStatus === 'received'
                  ? 'Returned dress received at ZENZE inspection location.'
                  : pickupStatus === 'failed'
                    ? `Return pickup attempt failed.${notes ? ` ${notes}` : ''}`
                    : `Pickup status updated to ${pickupStatus}.`;

      db.prepare(
        `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
         VALUES (?, ?, ?, 0, 'admin', ?)`
      ).run(returnId, nextReturnStatus, historyMsg, req.user!.email);

      recordCustomerReturnNotification({
        orderId: Number(rr.order_id),
        userId: Number(rr.user_id),
        customerPhone: order ? String(order.customer_phone) : '',
        returnNumber: String(rr.return_number),
        status: nextReturnStatus,
        message: historyMsg,
      });

      db.exec('COMMIT;');

      if (pickupStatus === 'received') {
        const linkedParcel = db.prepare(`SELECT id FROM parcels WHERE order_id = ?`).get(Number(rr.order_id)) as
          | { id: number }
          | undefined;
        if (linkedParcel) {
          updateParcelStatus({
            parcelId: Number(linkedParcel.id),
            status: 'Returned',
            note: `Return pickup received at inspection facility (${String(rr.return_number)}).`,
            actorEmail: req.user!.email,
          });
        }
      }
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    }

    if (req.user?.staffId) {
      logStaffActivity({
        staffId: req.user.staffId,
        userId: req.user.id,
        staffCode: req.user.staffCode,
        roleKey: req.user.jobRole,
        eventType: pickupStatus === 'collected' || pickupStatus === 'received' ? 'task_completed' : 'action',
        summary: `Updated return pickup ${String(rr.return_number)} status to ${pickupStatus}`,
        metadata: { module: 'parcels', returnNumber: String(rr.return_number), pickupStatus },
      });
    }

    const updatedRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown>;
    res.json({ request: hydrateReturnRequest(updatedRow, true) });
  });

  app.post('/api/admin/returns/:id/inspect', requirePermission(['parcels.return_pickups', 'support.review_returns']), (req: AuthenticatedRequest, res: Response) => {
    const returnId = Number(req.params.id);
    const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;
    if (!rr) {
      res.status(404).json({ error: 'Return request not found.' });
      return;
    }

    const pickupRow = db.prepare(`SELECT * FROM return_pickups WHERE return_request_id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;

    const collectedOrReceivedStatuses = new Set([
      'Dress Collected',
      'Received at Inspection Location',
      'Quality Inspection',
      'Product Picked Up',
      'Product Received',
      'Quality Check',
    ]);
    const hasConfirmedPickup =
      Boolean(rr.pickup_confirmed_at) ||
      Boolean(pickupRow?.pickup_confirmed_at) ||
      collectedOrReceivedStatuses.has(String(rr.status));

    if (!hasConfirmedPickup) {
      res.status(400).json({
        error:
          'Return cannot move to Quality Inspection before reverse pickup collection is confirmed with photo & timestamp.',
      });
      return;
    }

    const body = req.body as {
      inspectionStatus?: 'pending' | 'passed' | 'failed';
      inspectionNotes?: string;
      rejectOnFail?: boolean;
    };
    const inspectionStatus =
      body.inspectionStatus && ['pending', 'passed', 'failed'].includes(body.inspectionStatus)
        ? body.inspectionStatus
        : 'passed';
    const inspectionNotes = String(body.inspectionNotes || '').trim();

    if (inspectionStatus === 'failed' && inspectionNotes.length < 5) {
      res.status(400).json({ error: 'Inspection notes explaining the failure are required.' });
      return;
    }

    const nextStatus =
      inspectionStatus === 'failed' && body.rejectOnFail
        ? 'Return Rejected'
        : 'Quality Inspection';

    const order = db.prepare(`SELECT customer_phone FROM orders WHERE id = ?`).get(Number(rr.order_id)) as
      | { customer_phone: string }
      | undefined;

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `UPDATE return_requests
         SET inspection_status = ?,
             inspection_notes = ?,
             status = ?,
             rejection_reason = CASE WHEN ? = 'Return Rejected' THEN ? ELSE rejection_reason END,
             refund_rejection_reason = CASE WHEN ? = 'Return Rejected' THEN ? ELSE refund_rejection_reason END,
             refund_approved = CASE WHEN ? = 'passed' AND request_type = 'return' THEN 1 WHEN ? = 'Return Rejected' THEN 0 ELSE refund_approved END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        inspectionStatus,
        inspectionNotes,
        nextStatus,
        nextStatus,
        inspectionNotes,
        nextStatus,
        inspectionNotes,
        inspectionStatus,
        nextStatus,
        returnId
      );

      const msg =
        inspectionStatus === 'passed'
          ? `Quality inspection passed. Approved for refund processing.${inspectionNotes ? ` Notes: ${inspectionNotes}` : ''}`
          : inspectionStatus === 'failed'
            ? `Quality inspection failed: ${inspectionNotes}`
            : `Quality inspection in progress.${inspectionNotes ? ` ${inspectionNotes}` : ''}`;

      db.prepare(
        `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
         VALUES (?, ?, ?, 0, 'admin', ?)`
      ).run(returnId, nextStatus, msg, req.user!.email);

      recordCustomerReturnNotification({
        orderId: Number(rr.order_id),
        userId: Number(rr.user_id),
        customerPhone: order ? String(order.customer_phone) : '',
        returnNumber: String(rr.return_number),
        status: nextStatus,
        message: msg,
      });

      logBusinessAudit({
        entityType: 'return_inspection',
        entityId: String(rr.return_number),
        action: `inspect_${inspectionStatus}`,
        summary: msg,
        after: { inspectionStatus, nextStatus, inspectionNotes },
        actorEmail: req.user!.email,
      });

      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    }

    if (req.user?.staffId) {
      logStaffActivity({
        staffId: req.user.staffId,
        userId: req.user.id,
        staffCode: req.user.staffCode,
        roleKey: req.user.jobRole,
        eventType: 'task_completed',
        summary: `Quality inspection ${inspectionStatus} on ${String(rr.return_number)}`,
        metadata: { module: 'returns', returnNumber: String(rr.return_number), inspectionStatus },
      });
    }

    const updatedRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown>;
    res.json({ request: hydrateReturnRequest(updatedRow, true) });
  });

  app.post('/api/admin/returns/:id/refund', requirePermission('payments.authorize_refund'), async (req: AuthenticatedRequest, res: Response) => {
    const returnId = Number(req.params.id);
    const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;
    if (!rr) {
      res.status(404).json({ error: 'Return request not found.' });
      return;
    }
    if (['Rejected', 'Return Rejected'].includes(String(rr.status))) {
      res.status(400).json({ error: 'Cannot process a refund for a rejected return request.' });
      return;
    }

    const body = req.body as {
      action?: 'initiate' | 'complete' | 'reject';
      amount?: number;
      refundMode?:
        | 'original_payment_method'
        | 'manual_confirmation'
        | 'razorpay_manual'
        | 'bank_transfer'
        | 'upi_refund';
      transactionReference?: string;
      paymentConfirmed?: boolean;
      rejectionReason?: string;
      initiatedAt?: string;
      notes?: string;
    };

    const action = body.action === 'complete' ? 'complete' : body.action === 'reject' ? 'reject' : 'initiate';
    const orderId = Number(rr.order_id);
    const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
    if (!order) {
      res.status(404).json({ error: 'Linked order not found.' });
      return;
    }

    const existingRefund = db.prepare(`SELECT * FROM refund_records WHERE return_request_id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;

    if (
      existingRefund?.status === 'completed' ||
      String(rr.status) === 'Refund Completed' ||
      String(rr.status) === 'Refunded'
    ) {
      res.status(400).json({
        error: 'Refund is already marked Refunded / Completed for this return request. Duplicate refunds are blocked.',
      });
      return;
    }

    if (action === 'reject') {
      const rejectReason = String(body.rejectionReason || body.notes || '').trim();
      if (rejectReason.length < 10) {
        res.status(400).json({
          error: 'A valid disclosed legal/inspection rejection reason (minimum 10 characters) is required to reject a refund.',
        });
        return;
      }
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.prepare(
          `INSERT INTO refund_records (
            return_request_id, order_id, amount, refund_mode, status,
            processed_by_admin, notes, updated_at
          ) VALUES (?, ?, 0, 'original_payment_method', 'rejected', ?, ?, datetime('now'))
          ON CONFLICT(return_request_id) DO UPDATE SET
            status = 'rejected',
            processed_by_admin = excluded.processed_by_admin,
            notes = excluded.notes,
            updated_at = datetime('now')`
        ).run(returnId, orderId, req.user!.email, rejectReason);

        db.prepare(
          `UPDATE return_requests
           SET status = 'Return Rejected',
               refund_approved = 0,
               rejection_reason = ?,
               refund_rejection_reason = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(rejectReason, rejectReason, returnId);

        const histMsg = `Refund rejected after inspection: ${rejectReason}`;
        db.prepare(
          `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
           VALUES (?, 'Return Rejected', ?, 0, 'admin', ?)`
        ).run(returnId, histMsg, req.user!.email);

        recordCustomerReturnNotification({
          orderId,
          userId: Number(rr.user_id),
          customerPhone: String(order.customer_phone),
          returnNumber: String(rr.return_number),
          status: 'Return Rejected',
          message: histMsg,
        });

        logBusinessAudit({
          entityType: 'refund',
          entityId: String(rr.return_number),
          action: 'refund_rejected',
          summary: histMsg,
          after: { status: 'Return Rejected', rejectReason },
          actorEmail: req.user!.email,
        });

        db.exec('COMMIT;');
      } catch (err) {
        try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
        throw err;
      }
      const updatedRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown>;
      res.json({ request: hydrateReturnRequest(updatedRow, true) });
      return;
    }

    if (String(rr.inspection_status) !== 'passed' && !Boolean(rr.refund_approved)) {
      res.status(400).json({
        error: 'Quality inspection must pass before initiating or completing customer refund.',
      });
      return;
    }

    const item = db
      .prepare(`SELECT purchase_line_total, product_name FROM return_request_items WHERE return_request_id = ? LIMIT 1`)
      .get(returnId) as { purchase_line_total: number; product_name: string } | undefined;

    const calcRow = db
      .prepare(`SELECT * FROM refund_calculations WHERE return_request_id = ?`)
      .get(returnId) as Record<string, unknown> | undefined;

    const amountPaid = Number(order.amount_paid || 0);
    if (amountPaid <= 0) {
      res.status(400).json({ error: 'Order has no verified paid amount available to refund.' });
      return;
    }

    const defaultCalculatedRefund = calcRow
      ? Number(calcRow.final_refund_amount)
      : Math.min(amountPaid, Number(item?.purchase_line_total || amountPaid));

    const requestedAmount =
      body.amount !== undefined && body.amount !== null && Number(body.amount) > 0
        ? Number(body.amount)
        : existingRefund && Number(existingRefund.amount) > 0
          ? Number(existingRefund.amount)
          : defaultCalculatedRefund;

    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > amountPaid) {
      res.status(400).json({
        error: `Refund amount must be greater than ₹0 and cannot exceed paid amount (₹${amountPaid}).`,
      });
      return;
    }

    const allowedModes = [
      'original_payment_method',
      'manual_confirmation',
      'razorpay_manual',
      'bank_transfer',
      'upi_refund',
    ];
    const refundMode =
      body.refundMode && allowedModes.includes(body.refundMode)
        ? body.refundMode
        : existingRefund
          ? String(existingRefund.refund_mode)
          : 'original_payment_method';

    const txRef = String(
      body.transactionReference !== undefined ? body.transactionReference : existingRefund?.transaction_reference || ''
    ).trim();

    if (action === 'complete') {
      if (body.paymentConfirmed === false) {
        res.status(400).json({ error: 'Payment confirmation is required before marking Refund Completed.' });
        return;
      }
      if (txRef.length < 4) {
        res.status(400).json({
          error:
            'A valid Refund Transaction Reference ID (minimum 4 characters) is required before completing the refund.',
        });
        return;
      }
    }

    const latestPayment = db
      .prepare(`SELECT id FROM payments WHERE order_id = ? AND status = 'verified' ORDER BY id DESC LIMIT 1`)
      .get(orderId) as { id: number } | undefined;

    const nextReturnStatus = action === 'complete' ? 'Refund Completed' : 'Refund Processing';
    const nextRecordStatus = action === 'complete' ? 'completed' : 'processing';
    const notes = String(body.notes || existingRefund?.notes || '').trim();
    const initiatedDate = String(body.initiatedAt || '').trim();

    db.exec('BEGIN IMMEDIATE;');
    try {
      let legacyRefundId = existingRefund?.refund_id ? Number(existingRefund.refund_id) : null;
      if (!legacyRefundId) {
        const legacyIns = db
          .prepare(
            `INSERT INTO refunds (order_id, payment_id, amount, reason, status, processed_by_admin)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(
            orderId,
            latestPayment ? Number(latestPayment.id) : null,
            requestedAmount,
            `${String(rr.return_number)}: ${String(rr.reason_label)}`,
            nextRecordStatus,
            req.user!.email
          );
        legacyRefundId = Number(legacyIns.lastInsertRowid);
      } else {
        db.prepare(
          `UPDATE refunds SET amount = ?, status = ?, processed_by_admin = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(requestedAmount, nextRecordStatus, req.user!.email, legacyRefundId);
      }

      db.prepare(
        `INSERT INTO refund_records (
          return_request_id, order_id, payment_id, refund_id, amount, refund_mode, status,
          transaction_reference, initiated_at, completed_at, processed_by_admin, notes, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?,
          COALESCE(NULLIF(?, ''), datetime('now')),
          CASE WHEN ? = 'completed' THEN datetime('now') ELSE NULL END,
          ?, ?, datetime('now')
        )
        ON CONFLICT(return_request_id) DO UPDATE SET
          payment_id = COALESCE(excluded.payment_id, refund_records.payment_id),
          refund_id = COALESCE(excluded.refund_id, refund_records.refund_id),
          amount = excluded.amount,
          refund_mode = excluded.refund_mode,
          status = excluded.status,
          transaction_reference = CASE WHEN excluded.transaction_reference != '' THEN excluded.transaction_reference ELSE refund_records.transaction_reference END,
          initiated_at = COALESCE(refund_records.initiated_at, excluded.initiated_at),
          completed_at = CASE WHEN excluded.status = 'completed' THEN COALESCE(refund_records.completed_at, datetime('now')) ELSE refund_records.completed_at END,
          processed_by_admin = excluded.processed_by_admin,
          notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE refund_records.notes END,
          updated_at = datetime('now')`
      ).run(
        returnId,
        orderId,
        latestPayment ? Number(latestPayment.id) : null,
        legacyRefundId,
        requestedAmount,
        refundMode,
        nextRecordStatus,
        txRef,
        initiatedDate,
        nextRecordStatus,
        req.user!.email,
        notes
      );

      db.prepare(
        `UPDATE return_requests SET status = ?, refund_approved = 1, updated_at = datetime('now') WHERE id = ?`
      ).run(nextReturnStatus, returnId);

      if (action === 'complete') {
        const sumRow = db
          .prepare(`SELECT COALESCE(SUM(amount), 0) AS total_refunded FROM refund_records WHERE order_id = ? AND status = 'completed'`)
          .get(orderId) as { total_refunded: number };
        const nextOrderPaymentStatus = Number(sumRow.total_refunded) >= amountPaid ? 'refunded' : 'partially_refunded';
        db.prepare(`UPDATE orders SET payment_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
          nextOrderPaymentStatus,
          orderId
        );
      }

      const historyMsg =
        action === 'complete'
          ? `Refund of ₹${requestedAmount} completed via ${refundMode.replace(/_/g, ' ')} (Ref: ${txRef}).`
          : `Refund of ₹${requestedAmount} initiated via ${refundMode.replace(/_/g, ' ')} and moved to Refund Processing.`;

      db.prepare(
        `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
         VALUES (?, ?, ?, 0, 'admin', ?)`
      ).run(returnId, nextReturnStatus, historyMsg, req.user!.email);

      recordCustomerReturnNotification({
        orderId,
        userId: Number(rr.user_id),
        customerPhone: String(order.customer_phone),
        returnNumber: String(rr.return_number),
        status: nextReturnStatus,
        message: historyMsg,
      });

      logBusinessAudit({
        entityType: 'refund',
        entityId: String(rr.return_number),
        action: action === 'complete' ? 'refund_completed' : 'refund_initiated',
        summary: historyMsg,
        after: { amount: requestedAmount, refundMode, transactionReference: txRef, status: nextReturnStatus },
        actorEmail: req.user!.email,
      });

      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    }

    await sendAdminOrderEmailNotification({
      orderId,
      eventType: 'payment_update',
      eventContext: `[Return & Exchange ${String(rr.return_number)}] ${nextReturnStatus} for ₹${requestedAmount}${txRef ? ` (Ref: ${txRef})` : ''}.`,
    });

    if (req.user?.staffId) {
      logStaffActivity({
        staffId: req.user.staffId,
        userId: req.user.id,
        staffCode: req.user.staffCode,
        roleKey: req.user.jobRole,
        eventType: action === 'complete' ? 'task_completed' : 'action',
        summary: `Refund ${action} (₹${requestedAmount}) on ${String(rr.return_number)}`,
        metadata: { module: 'payments', returnNumber: String(rr.return_number), action, requestedAmount },
      });
    }

    const updatedRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown>;
    res.json({ request: hydrateReturnRequest(updatedRow, true) });
  });

  // Streamlined Return Workflow, Item Condition, Deduction & Refund Status Endpoint
  app.post(
    '/api/admin/returns/:id/workflow',
    requirePermission(['support.review_returns', 'parcels.return_pickups', 'payments.authorize_refund']),
    async (req: AuthenticatedRequest, res: Response) => {
      const returnId = Number(req.params.id);
      const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
        | Record<string, unknown>
        | undefined;
      if (!rr) {
        res.status(404).json({ error: 'Return request not found.' });
        return;
      }

      const body = req.body as {
        nextStatus?: string;
        itemCondition?: string;
        conditionNotes?: string;
        returnClassification?: 'voluntary' | 'statutory';
        applicableDeduction?: number;
        deductionReason?: string;
        rejectionReason?: string;
        customerComment?: string;
        refundMode?: 'original_payment_method' | 'manual_confirmation' | 'razorpay_manual' | 'bank_transfer' | 'upi_refund';
        transactionReference?: string;
        notes?: string;
      };

      const allowedWorkflowStatuses = new Set([
        'Return Requested',
        'Approved',
        'Return In Transit',
        'Received',
        'Verified',
        'Refund Processing',
        'Refunded',
        'Rejected',
      ]);

      const nextStatus =
        body.nextStatus && allowedWorkflowStatuses.has(String(body.nextStatus).trim())
          ? String(body.nextStatus).trim()
          : String(rr.status);

      const isAlreadyRefunded =
        String(rr.status) === 'Refunded' || String(rr.status) === 'Refund Completed';
      const existingRefund = db
        .prepare(`SELECT * FROM refund_records WHERE return_request_id = ?`)
        .get(returnId) as Record<string, unknown> | undefined;
      if ((nextStatus === 'Refunded' || nextStatus === 'Refund Processing') && (isAlreadyRefunded || existingRefund?.status === 'completed')) {
        res.status(400).json({ error: 'Refund has already been completed for this return request.' });
        return;
      }

      // Check refund authorization permission when transitioning to Refund Processing / Refunded
      if (['Refund Processing', 'Refunded'].includes(nextStatus)) {
        const canAuthRefund =
          req.user!.role === 'admin' || Boolean(req.user!.permissions?.includes('payments.authorize_refund'));
        if (!canAuthRefund) {
          res.status(403).json({ error: 'Refund authorization requires Admin or Payment Authorization permission.' });
          return;
        }
      }

      const rejectionReason = String(body.rejectionReason ?? rr.rejection_reason ?? '').trim();
      if (nextStatus === 'Rejected' && rejectionReason.length < 5) {
        res.status(400).json({ error: 'A clear rejection reason (minimum 5 characters) is mandatory when rejecting a return.' });
        return;
      }

      const orderId = Number(rr.order_id);
      const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
      if (!order) {
        res.status(404).json({ error: 'Linked order not found.' });
        return;
      }

      const item = db
        .prepare(`SELECT * FROM return_request_items WHERE return_request_id = ? LIMIT 1`)
        .get(returnId) as Record<string, unknown> | undefined;
      if (!item) {
        res.status(404).json({ error: 'Return request item not found.' });
        return;
      }

      const itemCondition = String(body.itemCondition ?? rr.item_condition ?? '').trim();
      const conditionNotes = String(body.conditionNotes ?? rr.condition_notes ?? '').trim();
      const customerComment = String(body.customerComment ?? '').trim();
      const isStatutory =
        body.returnClassification === 'statutory'
          ? true
          : body.returnClassification === 'voluntary'
            ? false
            : Boolean(rr.is_statutory_exception);

      // Verify item condition is recorded before marking Verified / Refunded if provided or previously stored
      if (['Verified', 'Refunded'].includes(nextStatus) && !itemCondition && !String(rr.item_condition || '').trim()) {
        res.status(400).json({
          error: 'Please record the returned item condition before marking Verified or Refunded.',
        });
        return;
      }

      // Statutory/legal refund cases NEVER deduct ₹50 handling fee
      const rawDeduction = body.applicableDeduction;
      const effectiveDeductionOverride = isStatutory
        ? 0
        : rawDeduction !== undefined && rawDeduction !== null && Number.isFinite(Number(rawDeduction))
          ? Math.max(0, Number(rawDeduction))
          : undefined;

      const updatedBreakdown = calculateReturnRefundBreakdown({
        orderId,
        orderItemId: Number(item.order_item_id),
        reasonCode: String(rr.reason_code || ''),
        isStatutoryOverride: isStatutory,
        deductionOverride: effectiveDeductionOverride,
        deductionReasonOverride: body.deductionReason,
      });

      const finalRefundAmount = updatedBreakdown ? updatedBreakdown.finalRefundAmount : 0;
      const amountPaid = Number(order.amount_paid || 0);

      if (['Refund Processing', 'Refunded'].includes(nextStatus) && (amountPaid <= 0 || finalRefundAmount <= 0)) {
        res.status(400).json({ error: 'Final refund amount must be greater than ₹0 for an order with verified payment.' });
        return;
      }

      const txRef = String(
        body.transactionReference !== undefined ? body.transactionReference : existingRefund?.transaction_reference || ''
      ).trim();
      if (nextStatus === 'Refunded' && txRef.length < 4) {
        res.status(400).json({ error: 'Please provide a valid Refund / UTR Reference ID (min 4 characters) before marking Refunded.' });
        return;
      }

      const allowedModes = [
        'original_payment_method',
        'manual_confirmation',
        'razorpay_manual',
        'bank_transfer',
        'upi_refund',
      ];
      const refundMode =
        body.refundMode && allowedModes.includes(body.refundMode)
          ? body.refundMode
          : existingRefund
            ? String(existingRefund.refund_mode)
            : 'original_payment_method';

      const notes = String(body.notes || '').trim();
      const conditionUpdatedNow = body.itemCondition !== undefined || body.conditionNotes !== undefined;
      const markInspectionPassed =
        nextStatus === 'Verified' ||
        nextStatus === 'Refund Processing' ||
        nextStatus === 'Refunded' ||
        (Boolean(itemCondition) && String(rr.inspection_status) === 'pending' && nextStatus !== 'Rejected');

      db.exec('BEGIN IMMEDIATE;');
      try {
        db.prepare(
          `UPDATE return_requests
           SET status = ?,
               is_statutory_exception = ?,
               item_condition = ?,
               condition_notes = ?,
               condition_recorded_at = CASE WHEN ? = 1 AND ? != '' THEN COALESCE(condition_recorded_at, datetime('now')) ELSE condition_recorded_at END,
               inspection_status = CASE WHEN ? = 'Rejected' THEN 'failed' WHEN ? = 1 THEN 'passed' ELSE inspection_status END,
               inspection_notes = CASE WHEN ? != '' THEN ? ELSE inspection_notes END,
               refund_approved = CASE WHEN ? IN ('Verified', 'Refund Processing', 'Refunded') THEN 1 WHEN ? = 'Rejected' THEN 0 ELSE refund_approved END,
               rejection_reason = CASE WHEN ? = 'Rejected' THEN ? ELSE rejection_reason END,
               refund_rejection_reason = CASE WHEN ? = 'Rejected' THEN ? ELSE refund_rejection_reason END,
               customer_comment = CASE WHEN ? != '' THEN ? ELSE customer_comment END,
               approved_at = CASE WHEN ? = 'Approved' THEN COALESCE(approved_at, datetime('now')) ELSE approved_at END,
               in_transit_at = CASE WHEN ? = 'Return In Transit' THEN COALESCE(in_transit_at, datetime('now')) ELSE in_transit_at END,
               received_at = CASE WHEN ? = 'Received' THEN COALESCE(received_at, datetime('now')) ELSE received_at END,
               verified_at = CASE WHEN ? = 'Verified' THEN COALESCE(verified_at, datetime('now')) ELSE verified_at END,
               refunded_at = CASE WHEN ? = 'Refunded' THEN COALESCE(refunded_at, datetime('now')) ELSE refunded_at END,
               rejected_at = CASE WHEN ? = 'Rejected' THEN COALESCE(rejected_at, datetime('now')) ELSE rejected_at END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          nextStatus,
          isStatutory ? 1 : 0,
          itemCondition,
          conditionNotes,
          conditionUpdatedNow ? 1 : 0,
          itemCondition,
          nextStatus,
          markInspectionPassed ? 1 : 0,
          conditionNotes || itemCondition,
          itemCondition ? `${itemCondition}${conditionNotes ? ` — ${conditionNotes}` : ''}` : conditionNotes,
          nextStatus,
          nextStatus,
          nextStatus,
          rejectionReason,
          nextStatus,
          rejectionReason,
          customerComment,
          customerComment,
          nextStatus,
          nextStatus,
          nextStatus,
          nextStatus,
          nextStatus,
          nextStatus,
          returnId
        );

        if (updatedBreakdown) {
          db.prepare(
            `INSERT INTO refund_calculations (
              return_request_id, order_id, order_item_id, product_id,
              customer_paid_amount, product_selling_price, return_pickup_charge,
              other_disclosed_deductions, applicable_deductions, deduction_disclosed,
              deduction_reason, final_refund_amount, calculation_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(return_request_id) DO UPDATE SET
              customer_paid_amount = excluded.customer_paid_amount,
              return_pickup_charge = excluded.return_pickup_charge,
              other_disclosed_deductions = excluded.other_disclosed_deductions,
              applicable_deductions = excluded.applicable_deductions,
              deduction_disclosed = excluded.deduction_disclosed,
              deduction_reason = excluded.deduction_reason,
              final_refund_amount = excluded.final_refund_amount,
              calculation_json = excluded.calculation_json,
              updated_at = datetime('now')`
          ).run(
            returnId,
            orderId,
            Number(item.order_item_id),
            Number(item.product_id),
            updatedBreakdown.customerPaidAmount,
            updatedBreakdown.productSellingPrice,
            updatedBreakdown.returnPickupCharge,
            updatedBreakdown.otherDisclosedDeductions,
            updatedBreakdown.applicableDeductions,
            updatedBreakdown.deductionDisclosed ? 1 : 0,
            updatedBreakdown.deductionReason,
            updatedBreakdown.finalRefundAmount,
            JSON.stringify(updatedBreakdown)
          );
        }

        if (['Return In Transit', 'Received'].includes(nextStatus)) {
          const pStatus = nextStatus === 'Received' ? 'received' : 'in_transit';
          db.prepare(
            `INSERT INTO return_pickups (
              return_request_id, pickup_status, received_at, updated_by, updated_at
            ) VALUES (?, ?, CASE WHEN ? = 'received' THEN datetime('now') ELSE NULL END, ?, datetime('now'))
            ON CONFLICT(return_request_id) DO UPDATE SET
              pickup_status = excluded.pickup_status,
              received_at = CASE WHEN excluded.pickup_status = 'received' THEN COALESCE(return_pickups.received_at, datetime('now')) ELSE return_pickups.received_at END,
              updated_by = excluded.updated_by,
              updated_at = datetime('now')`
          ).run(returnId, pStatus, pStatus, req.user!.email);
        }

        if (['Refund Processing', 'Refunded', 'Rejected'].includes(nextStatus) || existingRefund) {
          const nextRecStatus =
            nextStatus === 'Refunded'
              ? 'completed'
              : nextStatus === 'Refund Processing'
                ? 'processing'
                : nextStatus === 'Rejected'
                  ? 'rejected'
                  : String(existingRefund?.status || 'pending');

          const latestPayment = db
            .prepare(`SELECT id FROM payments WHERE order_id = ? AND status = 'verified' ORDER BY id DESC LIMIT 1`)
            .get(orderId) as { id: number } | undefined;

          let legacyRefundId = existingRefund?.refund_id ? Number(existingRefund.refund_id) : null;
          if (!legacyRefundId && ['Refund Processing', 'Refunded'].includes(nextStatus)) {
            const legacyIns = db
              .prepare(
                `INSERT INTO refunds (order_id, payment_id, amount, reason, status, processed_by_admin)
                 VALUES (?, ?, ?, ?, ?, ?)`
              )
              .run(
                orderId,
                latestPayment ? Number(latestPayment.id) : null,
                finalRefundAmount,
                `${String(rr.return_number)}: ${String(rr.reason_label)}`,
                nextRecStatus,
                req.user!.email
              );
            legacyRefundId = Number(legacyIns.lastInsertRowid);
          } else if (legacyRefundId) {
            db.prepare(
              `UPDATE refunds SET amount = ?, status = ?, processed_by_admin = ?, updated_at = datetime('now') WHERE id = ?`
            ).run(finalRefundAmount, nextRecStatus, req.user!.email, legacyRefundId);
          }

          if (['Refund Processing', 'Refunded', 'Rejected'].includes(nextStatus) || existingRefund) {
            db.prepare(
              `INSERT INTO refund_records (
                return_request_id, order_id, payment_id, refund_id, amount, refund_mode, status,
                transaction_reference, initiated_at, completed_at, processed_by_admin, notes, updated_at
              ) VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?,
                CASE WHEN ? IN ('processing', 'completed') THEN datetime('now') ELSE NULL END,
                CASE WHEN ? = 'completed' THEN datetime('now') ELSE NULL END,
                ?, ?, datetime('now')
              )
              ON CONFLICT(return_request_id) DO UPDATE SET
                amount = CASE WHEN excluded.status = 'rejected' THEN 0 ELSE excluded.amount END,
                refund_mode = excluded.refund_mode,
                status = excluded.status,
                transaction_reference = CASE WHEN excluded.transaction_reference != '' THEN excluded.transaction_reference ELSE refund_records.transaction_reference END,
                initiated_at = CASE WHEN excluded.status IN ('processing', 'completed') THEN COALESCE(refund_records.initiated_at, datetime('now')) ELSE refund_records.initiated_at END,
                completed_at = CASE WHEN excluded.status = 'completed' THEN COALESCE(refund_records.completed_at, datetime('now')) ELSE refund_records.completed_at END,
                processed_by_admin = excluded.processed_by_admin,
                notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE refund_records.notes END,
                updated_at = datetime('now')`
            ).run(
              returnId,
              orderId,
              latestPayment ? Number(latestPayment.id) : null,
              legacyRefundId,
              nextRecStatus === 'rejected' ? 0 : finalRefundAmount,
              refundMode,
              nextRecStatus,
              txRef,
              nextRecStatus,
              nextRecStatus,
              req.user!.email,
              notes
            );
          }

          if (nextStatus === 'Refunded' && amountPaid > 0) {
            const sumRow = db
              .prepare(`SELECT COALESCE(SUM(amount), 0) AS total_refunded FROM refund_records WHERE order_id = ? AND status = 'completed'`)
              .get(orderId) as { total_refunded: number };
            const nextOrderPaymentStatus = Number(sumRow.total_refunded) >= amountPaid ? 'refunded' : 'partially_refunded';
            db.prepare(`UPDATE orders SET payment_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
              nextOrderPaymentStatus,
              orderId
            );
          }
        }

        const noteParts: string[] = [];
        if (nextStatus !== String(rr.status)) {
          noteParts.push(`Status updated to ${nextStatus}.`);
        }
        if (itemCondition) {
          noteParts.push(`Item condition: ${itemCondition}${conditionNotes ? ` (${conditionNotes})` : ''}.`);
        }
        if (updatedBreakdown && nextStatus !== 'Rejected') {
          noteParts.push(
            `Refund calculation: Paid ₹${updatedBreakdown.customerPaidAmount} − Deduction ₹${updatedBreakdown.applicableDeductions} = Final Refund ₹${updatedBreakdown.finalRefundAmount}.`
          );
        }
        if (nextStatus === 'Rejected') {
          noteParts.push(`Rejection reason: ${rejectionReason}.`);
        }
        if (txRef && ['Refund Processing', 'Refunded'].includes(nextStatus)) {
          noteParts.push(`Ref/UTR: ${txRef}.`);
        }
        if (notes) {
          noteParts.push(notes);
        }
        const historyMsg = noteParts.join(' ') || `Return record updated by Admin.`;

        db.prepare(
          `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
           VALUES (?, ?, ?, 0, 'admin', ?)`
        ).run(returnId, nextStatus, historyMsg, req.user!.email);

        recordCustomerReturnNotification({
          orderId,
          userId: Number(rr.user_id),
          customerPhone: String(order.customer_phone || ''),
          returnNumber: String(rr.return_number),
          status: nextStatus,
          message: historyMsg,
        });

        logBusinessAudit({
          entityType: 'return_request',
          entityId: String(rr.return_number),
          action: `workflow_${nextStatus.toLowerCase().replace(/\s+/g, '_')}`,
          summary: historyMsg,
          after: {
            status: nextStatus,
            itemCondition,
            isStatutory,
            applicableDeductions: updatedBreakdown?.applicableDeductions ?? 0,
            finalRefundAmount,
          },
          actorEmail: req.user!.email,
        });

        db.exec('COMMIT;');
      } catch (err) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        throw err;
      }

      const updatedRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown>;
      res.json({ request: hydrateReturnRequest(updatedRow, true) });
    }
  );

  app.post('/api/admin/returns/:id/exchange', requirePermission(['support.review_returns', 'parcels.return_pickups']), async (req: AuthenticatedRequest, res: Response) => {
    const returnId = Number(req.params.id);
    const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;
    if (!rr) {
      res.status(404).json({ error: 'Return request not found.' });
      return;
    }
    if (String(rr.request_type) !== 'exchange') {
      res.status(400).json({ error: 'This request is not an exchange request.' });
      return;
    }

    const body = req.body as {
      action?: 'approve' | 'reject' | 'ship' | 'deliver';
      replacementVariantId?: number;
      replacementSizeCode?: string;
      courierName?: string;
      trackingNumber?: string;
      notes?: string;
    };
    const action = body.action;
    if (!action || !['approve', 'reject', 'ship', 'deliver'].includes(action)) {
      res.status(400).json({ error: 'Exchange action must be approve, reject, ship, or deliver.' });
      return;
    }

    const ex = db.prepare(`SELECT * FROM exchange_records WHERE return_request_id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;
    const item = db
      .prepare(`SELECT * FROM return_request_items WHERE return_request_id = ? LIMIT 1`)
      .get(returnId) as Record<string, unknown> | undefined;
    if (!ex || !item) {
      res.status(404).json({ error: 'Exchange item record not found.' });
      return;
    }

    const orderId = Number(rr.order_id);
    const order = db.prepare(`SELECT customer_phone FROM orders WHERE id = ?`).get(orderId) as
      | { customer_phone: string }
      | undefined;

    const notes = String(body.notes || '').trim();
    if (action === 'reject' && notes.length < 5) {
      res.status(400).json({ error: 'A clear reason (minimum 5 characters) is required when rejecting an exchange.' });
      return;
    }
    if (action === 'ship' && (!String(body.courierName || '').trim() || !String(body.trackingNumber || '').trim())) {
      res.status(400).json({ error: 'Courier name and tracking number are required when marking exchange shipped.' });
      return;
    }

    const targetVariantId =
      body.replacementVariantId && Number.isInteger(Number(body.replacementVariantId))
        ? Number(body.replacementVariantId)
        : Number(ex.replacement_variant_id);
    const targetSizeCode = String(body.replacementSizeCode || ex.replacement_size_code).trim();
    const qty = Number(item.quantity);

    let nextReturnStatus = String(rr.status);
    let historyMsg = '';

    db.exec('BEGIN IMMEDIATE;');
    try {
      if (action === 'approve') {
        const variantRow = db
          .prepare(`SELECT id, color_name FROM product_variants WHERE id = ? AND product_id = ? AND is_enabled = 1`)
          .get(targetVariantId, Number(item.product_id)) as { id: number; color_name: string } | undefined;
        if (!variantRow) {
          throw new Error('BAD_REQUEST:Selected replacement variant is unavailable.');
        }

        const alreadyReserved = ['approved', 'processing', 'shipped', 'delivered'].includes(String(ex.status));
        const inv = db
          .prepare(`SELECT stock_qty, COALESCE(is_enabled, 1) AS is_enabled FROM inventory WHERE variant_id = ? AND size_code = ?`)
          .get(targetVariantId, targetSizeCode) as { stock_qty: number; is_enabled: number } | undefined;
        const available = inv && Number(inv.is_enabled) !== 0 ? Number(inv.stock_qty) : 0;

        if (!alreadyReserved) {
          const deduct = db
            .prepare(
              `UPDATE inventory
               SET stock_qty = stock_qty - ?, updated_at = datetime('now')
               WHERE variant_id = ? AND size_code = ? AND COALESCE(is_enabled, 1) = 1 AND stock_qty >= ?`
            )
            .run(qty, targetVariantId, targetSizeCode, qty);
          if (deduct.changes !== 1) {
            throw new Error(
              `OUT_OF_STOCK:Selected replacement (${variantRow.color_name}, Size ${targetSizeCode}) has only ${available} in stock (need ${qty}).`
            );
          }
          logInventoryMovement({
            productId: Number(item.product_id),
            variantId: targetVariantId,
            sizeCode: targetSizeCode,
            orderId: Number(item.order_id),
            eventType: 'exchange_deducted',
            deltaQty: -qty,
            previousQty: available,
            newQty: Math.max(0, available - qty),
            note: `Reserved ${qty} unit(s) for approved exchange return #${returnId}`,
            actorEmail: req.user!.email,
          });
          syncVariantOutOfStockFlag(targetVariantId);
        }

        nextReturnStatus = 'Exchange Processing';
        historyMsg = `Exchange approved for ${variantRow.color_name} (Size ${targetSizeCode}) and moved to Exchange Processing.${notes ? ` ${notes}` : ''}`;

        db.prepare(
          `UPDATE exchange_records
           SET replacement_variant_id = ?,
               replacement_color_name = ?,
               replacement_size_code = ?,
               stock_verified = 1,
               stock_qty_snapshot = ?,
               status = 'processing',
               notes = CASE WHEN ? != '' THEN ? ELSE notes END,
               updated_at = datetime('now')
           WHERE return_request_id = ?`
        ).run(
          targetVariantId,
          variantRow.color_name,
          targetSizeCode,
          alreadyReserved ? available : available - qty,
          notes,
          notes,
          returnId
        );
      } else if (action === 'reject') {
        nextReturnStatus = 'Rejected';
        historyMsg = `Exchange rejected: ${notes}`;
        db.prepare(
          `UPDATE exchange_records SET status = 'rejected', notes = ?, updated_at = datetime('now') WHERE return_request_id = ?`
        ).run(notes, returnId);
        db.prepare(`UPDATE return_requests SET rejection_reason = ? WHERE id = ?`).run(notes, returnId);
      } else if (action === 'ship') {
        const courierName = String(body.courierName || '').trim();
        const trackingNumber = String(body.trackingNumber || '').trim();
        nextReturnStatus = 'Exchange Shipped';
        historyMsg = `Replacement shipped via ${courierName} (Tracking: ${trackingNumber}).${notes ? ` ${notes}` : ''}`;
        db.prepare(
          `UPDATE exchange_records
           SET status = 'shipped',
               courier_name = ?,
               tracking_number = ?,
               shipped_at = datetime('now'),
               notes = CASE WHEN ? != '' THEN ? ELSE notes END,
               updated_at = datetime('now')
           WHERE return_request_id = ?`
        ).run(courierName, trackingNumber, notes, notes, returnId);
      } else if (action === 'deliver') {
        nextReturnStatus = 'Exchange Delivered';
        historyMsg = `Replacement item delivered.${notes ? ` ${notes}` : ''}`;
        db.prepare(
          `UPDATE exchange_records
           SET status = 'delivered',
               delivered_at = datetime('now'),
               notes = CASE WHEN ? != '' THEN ? ELSE notes END,
               updated_at = datetime('now')
           WHERE return_request_id = ?`
        ).run(notes, notes, returnId);
      }

      db.prepare(`UPDATE return_requests SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
        nextReturnStatus,
        returnId
      );

      db.prepare(
        `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
         VALUES (?, ?, ?, 0, 'admin', ?)`
      ).run(returnId, nextReturnStatus, historyMsg, req.user!.email);

      recordCustomerReturnNotification({
        orderId,
        userId: Number(rr.user_id),
        customerPhone: order ? String(order.customer_phone) : '',
        returnNumber: String(rr.return_number),
        status: nextReturnStatus,
        message: historyMsg,
      });

      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore
      }
      if (err instanceof Error && (err.message.startsWith('OUT_OF_STOCK:') || err.message.startsWith('BAD_REQUEST:'))) {
        res.status(400).json({ error: err.message.split(':').slice(1).join(':') });
        return;
      }
      throw err;
    }

    await sendAdminOrderEmailNotification({
      orderId,
      eventType: 'payment_update',
      eventContext: `[Return & Exchange ${String(rr.return_number)}] ${historyMsg}`,
    });

    const updatedRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown>;
    res.json({ request: hydrateReturnRequest(updatedRow, true) });
  });

  app.post(
    '/api/admin/returns/:id/notes',
    requirePermission(['support.review_returns', 'support.respond_queries', 'support.escalate_refunds']),
    (req: AuthenticatedRequest, res: Response) => {
      const returnId = Number(req.params.id);
      const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
        | Record<string, unknown>
        | undefined;
      if (!rr) {
        res.status(404).json({ error: 'Return request not found.' });
        return;
      }
      const body = req.body as { note?: string; internalOnly?: boolean };
      const note = String(body.note || '').trim();
      const internalOnly = Boolean(body.internalOnly);
      if (note.length < 2) {
        res.status(400).json({ error: 'Note text is required.' });
        return;
      }

      const order = db.prepare(`SELECT customer_phone FROM orders WHERE id = ?`).get(Number(rr.order_id)) as
        | { customer_phone: string }
        | undefined;

      const actorRoleLabel = req.user!.role === 'admin' ? 'admin' : 'staff';
      db.prepare(
        `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(returnId, String(rr.status), note, internalOnly ? 1 : 0, actorRoleLabel, req.user!.email);

      if (internalOnly) {
        db.prepare(
          `UPDATE return_requests
           SET admin_notes = trim(admin_notes || char(10) || ?), updated_at = datetime('now')
           WHERE id = ?`
        ).run(`[${req.user!.email}] ${note}`, returnId);
      } else {
        db.prepare(
          `UPDATE return_requests SET customer_comment = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(note, returnId);
        recordCustomerReturnNotification({
          orderId: Number(rr.order_id),
          userId: Number(rr.user_id),
          customerPhone: order ? String(order.customer_phone) : '',
          returnNumber: String(rr.return_number),
          status: String(rr.status),
          message: note,
        });
      }

      if (req.user?.staffId) {
        logStaffActivity({
          staffId: req.user.staffId,
          userId: req.user.id,
          staffCode: req.user.staffCode,
          roleKey: req.user.jobRole,
          eventType: 'action',
          summary: `Added ${internalOnly ? 'internal' : 'customer'} note on ${String(rr.return_number)}`,
          metadata: { module: 'support', returnNumber: String(rr.return_number) },
        });
      }

      const updatedRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown>;
      res.json({ request: hydrateReturnRequest(updatedRow, true) });
    }
  );

  app.post(
    '/api/admin/returns/:id/escalate',
    requirePermission(['support.escalate_refunds', 'payments.view_refunds']),
    (req: AuthenticatedRequest, res: Response) => {
      const returnId = Number(req.params.id);
      const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
        | Record<string, unknown>
        | undefined;
      if (!rr) {
        res.status(404).json({ error: 'Return request not found.' });
        return;
      }
      const body = req.body as { reason?: string; note?: string };
      const reason = String(body.reason || body.note || '').trim();
      if (reason.length < 5) {
        res.status(400).json({ error: 'Escalation reason (minimum 5 characters) is required.' });
        return;
      }

      db.exec('BEGIN IMMEDIATE;');
      try {
        db.prepare(
          `UPDATE return_requests
           SET escalated_to_admin = 1,
               escalation_note = ?,
               escalated_by = ?,
               escalated_at = datetime('now'),
               admin_notes = trim(admin_notes || char(10) || ?),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(reason, req.user!.email, `[ESCALATED by ${req.user!.email}] ${reason}`, returnId);

        db.prepare(
          `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
           VALUES (?, ?, ?, 1, 'staff', ?)`
        ).run(returnId, String(rr.status), `Escalated to Main Admin: ${reason}`, req.user!.email);

        logBusinessAudit({
          entityType: 'return_request',
          entityId: String(rr.return_number),
          action: 'escalated_to_admin',
          summary: `Refund/return escalated to Main Admin by ${req.user!.email}: ${reason}`,
          after: { escalatedToAdmin: true, reason },
          actorEmail: req.user!.email,
        });

        db.exec('COMMIT;');
      } catch (err) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        throw err;
      }

      if (req.user?.staffId) {
        logStaffActivity({
          staffId: req.user.staffId,
          userId: req.user.id,
          staffCode: req.user.staffCode,
          roleKey: req.user.jobRole,
          eventType: 'action',
          summary: `Escalated ${String(rr.return_number)} to Main Admin: ${reason}`,
          metadata: { module: 'support', returnNumber: String(rr.return_number), reason },
        });
      }

      const updatedRow = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as Record<string, unknown>;
      res.json({ request: hydrateReturnRequest(updatedRow, true) });
    }
  );

  // Optional Tax / GST Registration Configuration (Disabled by default unless Admin opts in)
  app.get('/api/tax-config', (_req: Request, res: Response) => {
    res.json({ taxConfig: getTaxRegistrationConfig() });
  });

  app.get('/api/admin/tax-config', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ taxConfig: getTaxRegistrationConfig() });
  });

  app.put('/api/admin/tax-config', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const updated = saveTaxRegistrationConfig((req.body || {}) as Record<string, unknown>);
    logBusinessAudit({
      entityType: 'tax_config',
      entityId: 'zenze_tax_config',
      action: 'update',
      summary: `Updated optional Tax/GST settings (registered=${updated.isGstRegistered}, enabled=${updated.enableTaxCalculation}, rate=${updated.defaultGstRate}%).`,
      after: updated,
      actorEmail: req.user!.email,
    });
    res.json({ taxConfig: updated });
  });

  // Central Pricing & Charges Management
  app.get('/api/admin/pricing-rules', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ rules: getAllPricingRules() });
  });

  app.post('/api/admin/pricing-rules', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const info = db
      .prepare(
        `INSERT INTO pricing_rules (rule_name, rule_type, charge_name, calc_mode, amount, is_enabled, applies_to, product_id, category_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(b.ruleName || 'Custom Charge Rule'),
        String(b.ruleType || 'custom'),
        String(b.chargeName || b.ruleName || 'Additional Charge'),
        b.calcMode === 'percent' ? 'percent' : 'flat',
        Number(b.amount) || 0,
        b.isEnabled === false ? 0 : 1,
        ['all', 'ready_to_ship', 'custom_stitching'].includes(String(b.appliesTo)) ? String(b.appliesTo) : 'all',
        b.productId ? Number(b.productId) : null,
        b.categoryId ? Number(b.categoryId) : null
      );
    const created = db.prepare(`SELECT * FROM pricing_rules WHERE id = ?`).get(Number(info.lastInsertRowid));
    res.status(201).json({ rule: created });
  });

  app.put('/api/admin/pricing-rules/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM pricing_rules WHERE id = ?`).get(id);
    if (!existing) {
      res.status(404).json({ error: 'Rule not found.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    db.prepare(
      `UPDATE pricing_rules SET rule_name = ?, charge_name = ?, calc_mode = ?, amount = ?, is_enabled = ?, applies_to = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(
      String(b.ruleName ?? existing.rule_name),
      String(b.chargeName ?? existing.charge_name),
      b.calcMode === 'percent' || b.calcMode === 'flat' ? String(b.calcMode) : String(existing.calc_mode),
      b.amount !== undefined ? Number(b.amount) : Number(existing.amount),
      b.isEnabled !== undefined ? (b.isEnabled ? 1 : 0) : Number(existing.is_enabled),
      b.appliesTo ? String(b.appliesTo) : String(existing.applies_to),
      id
    );
    res.json({ updated: true });
  });

  app.delete('/api/admin/pricing-rules/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    db.prepare(`DELETE FROM pricing_rules WHERE id = ?`).run(Number(req.params.id));
    res.json({ deleted: true });
  });

  // Delivery Settings
  app.get('/api/admin/delivery-settings', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT d.*, c.name AS category_name FROM delivery_settings d LEFT JOIN categories c ON c.id = d.category_id ORDER BY d.category_id IS NOT NULL, d.id ASC`
      )
      .all();
    res.json({
      settings: rows.map((r) => ({
        id: Number(r.id),
        categoryId: r.category_id === null ? null : Number(r.category_id),
        categoryName: r.category_name ? String(r.category_name) : 'Global Default',
        baseCharge: Number(r.base_charge),
        distanceRatePerKm: Number(r.distance_rate_per_km),
        distanceEnabled: Boolean(r.distance_enabled),
        expressCharge: Number(r.express_charge),
        specialHandlingCharge: Number(r.special_handling_charge),
        freeDeliveryThreshold: Number(r.free_delivery_threshold),
        isActive: Boolean(r.is_active),
      })),
    });
  });

  app.post('/api/admin/delivery-settings', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const categoryId = b.categoryId ? Number(b.categoryId) : null;
    db.prepare(
      `INSERT OR REPLACE INTO delivery_settings (category_id, base_charge, distance_rate_per_km, distance_enabled, express_charge, special_handling_charge, free_delivery_threshold, is_active, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
    ).run(
      categoryId,
      Number(b.baseCharge) || 0,
      Number(b.distanceRatePerKm) || 0,
      b.distanceEnabled ? 1 : 0,
      Number(b.expressCharge) || 0,
      Number(b.specialHandlingCharge) || 0,
      Number(b.freeDeliveryThreshold) || 0,
      b.isActive === false ? 0 : 1
    );
    res.status(201).json({ saved: true });
  });

  app.put('/api/admin/delivery-settings/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    db.prepare(
      `UPDATE delivery_settings SET base_charge = ?, distance_rate_per_km = ?, distance_enabled = ?, express_charge = ?, special_handling_charge = ?, free_delivery_threshold = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(
      Number(b.baseCharge) || 0,
      Number(b.distanceRatePerKm) || 0,
      b.distanceEnabled ? 1 : 0,
      Number(b.expressCharge) || 0,
      Number(b.specialHandlingCharge) || 0,
      Number(b.freeDeliveryThreshold) || 0,
      b.isActive === false ? 0 : 1,
      id
    );
    res.json({ updated: true });
  });

  // Website Settings & Brand Identity
  app.get('/api/admin/settings', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ settings: getWebsiteSettings() });
  });

  app.put('/api/admin/settings', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const current = getWebsiteSettings();
    const body = (req.body || {}) as Record<string, unknown>;
    const supportCfg = getSupportCenterSettings();
    const merged = {
      ...current,
      ...body,
      supportPhone: supportCfg.isCallable ? supportCfg.supportPhone : '',
    };
    db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES ('website_settings', ?, datetime('now'))`).run(
      JSON.stringify(merged)
    );
    const brandPatch: Partial<BrandIdentityConfig> = {};
    if (typeof body.brandName === 'string' && body.brandName.trim()) {
      brandPatch.brandName = body.brandName.trim();
    }
    if (typeof body.tagline === 'string' && body.tagline.trim()) {
      brandPatch.tagline = body.tagline.trim();
    }
    if (typeof body.supportEmail === 'string' && body.supportEmail.trim()) {
      brandPatch.supportEmail = body.supportEmail.trim();
    }
    const brandIdentity =
      Object.keys(brandPatch).length > 0 ? saveBrandIdentityConfig(brandPatch) : getBrandIdentityConfig();
    res.json({ settings: getWebsiteSettings(), brandIdentity });
  });

  app.get('/api/admin/brand-identity', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ brandIdentity: getBrandIdentityConfig() });
  });

  app.put('/api/admin/brand-identity', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Partial<BrandIdentityConfig>;
    const updated = saveBrandIdentityConfig(body);
    res.json({ brandIdentity: updated, settings: getWebsiteSettings() });
  });

  // ==================== ADMIN OFFERS & PROMOTIONS ====================
  app.get('/api/admin/offers', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ offers: getAllOffersForAdmin() });
  });

  app.post('/api/admin/offers/preview-price', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const productId = Number(b.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Valid productId is required.' });
      return;
    }
    const discountType = ['none', 'percent', 'flat'].includes(String(b.discountType))
      ? (String(b.discountType) as 'none' | 'percent' | 'flat')
      : 'none';
    const preview = previewOfferProductPrice({
      productId,
      discountType,
      discountValue: Number(b.discountValue) || 0,
      minOrderValue: Number(b.minOrderValue) || 0,
      maxDiscount: Number(b.maxDiscount) || 0,
      promoPrice: b.promoPrice !== null && b.promoPrice !== undefined && b.promoPrice !== '' ? Number(b.promoPrice) : null,
      discountPercent:
        b.discountPercent !== null && b.discountPercent !== undefined && b.discountPercent !== ''
          ? Number(b.discountPercent)
          : null,
    });
    if (!preview) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json(preview);
  });

  app.post('/api/admin/offers', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const validation = validateOfferInput(req.body as Record<string, unknown>);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const d = validation.data;

    try {
      db.exec('BEGIN');
      const info = db
        .prepare(
          `INSERT INTO offers (
            title, subtitle, offer_category, offer_type, discount_type, discount_value,
            min_order_value, max_discount, start_date, end_date, banner_image,
            display_priority, target_section, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          d.title,
          d.subtitle,
          d.offerCategory,
          d.offerType,
          d.discountType,
          d.discountValue,
          d.minOrderValue,
          d.maxDiscount,
          d.startDate,
          d.endDate,
          d.bannerImage,
          d.displayPriority,
          d.targetSection,
          d.isActive ? 1 : 0
        );
      const offerId = Number(info.lastInsertRowid);

      const insProd = db.prepare(
        `INSERT INTO offer_products (offer_id, product_id, promo_price, discount_percent, sort_order)
         VALUES (?, ?, ?, ?, ?)`
      );
      for (const p of d.products) {
        insProd.run(offerId, p.productId, p.promoPrice, p.discountPercent, p.sortOrder);
      }
      db.exec('COMMIT');

      res.status(201).json({ offer: getOfferById(offerId) });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback failure
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create offer.' });
    }
  });

  app.put('/api/admin/offers/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const offerId = Number(req.params.id);
    const existing = getOfferById(offerId);
    if (!existing) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }

    const validation = validateOfferInput(req.body as Record<string, unknown>, existing.products);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const d = validation.data;

    try {
      db.exec('BEGIN');
      db.prepare(
        `UPDATE offers SET
          title = ?, subtitle = ?, offer_category = ?, offer_type = ?, discount_type = ?,
          discount_value = ?, min_order_value = ?, max_discount = ?, start_date = ?, end_date = ?,
          banner_image = ?, display_priority = ?, target_section = ?, is_active = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        d.title,
        d.subtitle,
        d.offerCategory,
        d.offerType,
        d.discountType,
        d.discountValue,
        d.minOrderValue,
        d.maxDiscount,
        d.startDate,
        d.endDate,
        d.bannerImage,
        d.displayPriority,
        d.targetSection,
        d.isActive ? 1 : 0,
        offerId
      );

      if (Array.isArray((req.body as Record<string, unknown>).products)) {
        db.prepare(`DELETE FROM offer_products WHERE offer_id = ?`).run(offerId);
        const insProd = db.prepare(
          `INSERT INTO offer_products (offer_id, product_id, promo_price, discount_percent, sort_order)
           VALUES (?, ?, ?, ?, ?)`
        );
        for (const p of d.products) {
          insProd.run(offerId, p.productId, p.promoPrice, p.discountPercent, p.sortOrder);
        }
      }
      db.exec('COMMIT');

      res.json({ offer: getOfferById(offerId) });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback failure
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update offer.' });
    }
  });

  app.patch('/api/admin/offers/:id/status', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const offerId = Number(req.params.id);
    const existing = getOfferById(offerId);
    if (!existing) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }
    const nextActive = Boolean((req.body as { isActive?: boolean }).isActive);
    if (nextActive) {
      const endMs = parseOfferDateMs(existing.endDate);
      if (Number.isFinite(endMs) && endMs < Date.now()) {
        res.status(400).json({ error: 'Cannot activate an expired offer. Extend its end date first.' });
        return;
      }
      const cap = getPriceCapForOffer(existing.offerType, existing.targetSection);
      for (const p of existing.products) {
        if (!p.isPublished) {
          res.status(400).json({
            error: `Cannot activate offer: product "${p.productName}" is hidden/unapproved.`,
          });
          return;
        }
        if (cap !== null && (p.computedUnitPrice ?? 0) >= cap) {
          res.status(400).json({
            error: `Cannot activate offer: "${p.productName}" has final price ₹${p.computedUnitPrice} (must be below ₹${cap}).`,
          });
          return;
        }
      }
    }

    db.prepare(`UPDATE offers SET is_active = ?, updated_at = datetime('now') WHERE id = ?`).run(
      nextActive ? 1 : 0,
      offerId
    );
    res.json({ offer: getOfferById(offerId) });
  });

  app.put('/api/admin/offers/:id/products', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const offerId = Number(req.params.id);
    const existing = getOfferById(offerId);
    if (!existing) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }
    const productsPayload = Array.isArray((req.body as { products?: unknown[] }).products)
      ? (req.body as { products: unknown[] }).products
      : [];

    const validation = validateOfferInput(
      {
        title: existing.title,
        subtitle: existing.subtitle,
        offerCategory: existing.offerCategory,
        offerType: existing.offerType,
        discountType: existing.discountType,
        discountValue: existing.discountValue,
        minOrderValue: existing.minOrderValue,
        maxDiscount: existing.maxDiscount,
        startDate: existing.startDate,
        endDate: existing.endDate,
        bannerImage: existing.bannerImage,
        displayPriority: existing.displayPriority,
        targetSection: existing.targetSection,
        isActive: existing.isActive,
        products: productsPayload,
      },
      existing.products
    );
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      db.exec('BEGIN');
      db.prepare(`DELETE FROM offer_products WHERE offer_id = ?`).run(offerId);
      const insProd = db.prepare(
        `INSERT INTO offer_products (offer_id, product_id, promo_price, discount_percent, sort_order)
         VALUES (?, ?, ?, ?, ?)`
      );
      for (const p of validation.data.products) {
        insProd.run(offerId, p.productId, p.promoPrice, p.discountPercent, p.sortOrder);
      }
      db.prepare(`UPDATE offers SET updated_at = datetime('now') WHERE id = ?`).run(offerId);
      db.exec('COMMIT');
      res.json({ offer: getOfferById(offerId) });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback failure
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update offer products.' });
    }
  });

  app.delete('/api/admin/offers/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const offerId = Number(req.params.id);
    const existing = db.prepare(`SELECT id FROM offers WHERE id = ?`).get(offerId);
    if (!existing) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }
    db.prepare(`DELETE FROM offers WHERE id = ?`).run(offerId);
    res.json({ deleted: true });
  });

  // ==================== ADMIN HOMEPAGE BANNER MANAGEMENT ====================
  app.get('/api/admin/banners', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ banners: getAllBannersForAdmin() });
  });

  app.post('/api/admin/banners', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const validation = validateBannerInput(req.body as Record<string, unknown>);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const d = validation.data;
    const info = db
      .prepare(
        `INSERT INTO homepage_banners (
          title, subtitle, description, button_text, offer_text, discount_type, discount_value,
          banner_image, destination_type, destination_value, placement,
          display_order, start_date, end_date, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.title,
        d.subtitle,
        d.description,
        d.buttonText,
        d.offerText,
        d.discountType,
        d.discountValue,
        d.bannerImage,
        d.destinationType,
        d.destinationValue,
        d.placement,
        d.displayOrder,
        d.startDate,
        d.endDate,
        d.isActive ? 1 : 0
      );
    res.status(201).json({ banner: getBannerById(Number(info.lastInsertRowid)) });
  });

  app.put('/api/admin/banners/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const bannerId = Number(req.params.id);
    const existing = getBannerById(bannerId);
    if (!existing) {
      res.status(404).json({ error: 'Banner not found.' });
      return;
    }
    const validation = validateBannerInput(req.body as Record<string, unknown>);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const d = validation.data;
    db.prepare(
      `UPDATE homepage_banners SET
        title = ?, subtitle = ?, description = ?, button_text = ?, offer_text = ?, discount_type = ?, discount_value = ?,
        banner_image = ?, destination_type = ?, destination_value = ?, placement = ?,
        display_order = ?, start_date = ?, end_date = ?, is_active = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.title,
      d.subtitle,
      d.description,
      d.buttonText,
      d.offerText,
      d.discountType,
      d.discountValue,
      d.bannerImage,
      d.destinationType,
      d.destinationValue,
      d.placement,
      d.displayOrder,
      d.startDate,
      d.endDate,
      d.isActive ? 1 : 0,
      bannerId
    );
    res.json({ banner: getBannerById(bannerId) });
  });

  app.patch('/api/admin/banners/:id/status', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const bannerId = Number(req.params.id);
    const existing = getBannerById(bannerId);
    if (!existing) {
      res.status(404).json({ error: 'Banner not found.' });
      return;
    }
    const nextActive = Boolean((req.body as { isActive?: boolean }).isActive);
    if (nextActive) {
      const endMs = parseOfferDateMs(existing.endDate);
      if (Number.isFinite(endMs) && endMs < Date.now()) {
        res.status(400).json({ error: 'Cannot activate an expired banner. Extend its expiry date first.' });
        return;
      }
    }
    db.prepare(`UPDATE homepage_banners SET is_active = ?, updated_at = datetime('now') WHERE id = ?`).run(
      nextActive ? 1 : 0,
      bannerId
    );
    res.json({ banner: getBannerById(bannerId) });
  });

  app.patch('/api/admin/banners/reorder', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const orderedIds = Array.isArray((req.body as { orderedIds?: unknown[] }).orderedIds)
      ? (req.body as { orderedIds: unknown[] }).orderedIds.map((x) => Number(x)).filter(Number.isInteger)
      : [];
    const stmt = db.prepare(`UPDATE homepage_banners SET display_order = ?, updated_at = datetime('now') WHERE id = ?`);
    orderedIds.forEach((id, idx) => stmt.run(idx + 1, id));
    res.json({ banners: getAllBannersForAdmin() });
  });

  app.delete('/api/admin/banners/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const bannerId = Number(req.params.id);
    const existing = db.prepare(`SELECT id FROM homepage_banners WHERE id = ?`).get(bannerId);
    if (!existing) {
      res.status(404).json({ error: 'Banner not found.' });
      return;
    }
    db.prepare(`DELETE FROM homepage_banners WHERE id = ?`).run(bannerId);
    res.json({ deleted: true });
  });

  // ==================== ADMIN COUPON MANAGEMENT ====================
  app.get('/api/admin/coupons', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ coupons: getAllCouponsForAdmin() });
  });

  app.post('/api/admin/coupons', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const validation = validateCouponInput(req.body as Record<string, unknown>);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const d = validation.data;
    const dup = db.prepare(`SELECT id FROM coupons WHERE UPPER(code) = ?`).get(d.code);
    if (dup) {
      res.status(400).json({ error: `Coupon code "${d.code}" already exists.` });
      return;
    }
    const info = db
      .prepare(
        `INSERT INTO coupons (
          code, title, description, offer_category, discount_type, discount_value,
          min_order_value, max_discount, first_order_only, usage_limit,
          applicable_product_ids_json, start_date, end_date, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.code,
        d.title,
        d.description,
        d.offerCategory,
        d.discountType,
        d.discountValue,
        d.minOrderValue,
        d.maxDiscount,
        d.firstOrderOnly ? 1 : 0,
        d.usageLimit,
        JSON.stringify(d.applicableProductIds),
        d.startDate,
        d.endDate,
        d.isActive ? 1 : 0
      );
    res.status(201).json({ coupon: getCouponById(Number(info.lastInsertRowid)) });
  });

  app.put('/api/admin/coupons/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const couponId = Number(req.params.id);
    const existing = getCouponById(couponId);
    if (!existing) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    const validation = validateCouponInput(req.body as Record<string, unknown>);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const d = validation.data;
    const dup = db.prepare(`SELECT id FROM coupons WHERE UPPER(code) = ? AND id != ?`).get(d.code, couponId);
    if (dup) {
      res.status(400).json({ error: `Another coupon with code "${d.code}" already exists.` });
      return;
    }
    db.prepare(
      `UPDATE coupons SET
        code = ?, title = ?, description = ?, offer_category = ?, discount_type = ?,
        discount_value = ?, min_order_value = ?, max_discount = ?, first_order_only = ?,
        usage_limit = ?, applicable_product_ids_json = ?, start_date = ?, end_date = ?,
        is_active = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.code,
      d.title,
      d.description,
      d.offerCategory,
      d.discountType,
      d.discountValue,
      d.minOrderValue,
      d.maxDiscount,
      d.firstOrderOnly ? 1 : 0,
      d.usageLimit,
      JSON.stringify(d.applicableProductIds),
      d.startDate,
      d.endDate,
      d.isActive ? 1 : 0,
      couponId
    );
    res.json({ coupon: getCouponById(couponId) });
  });

  app.patch('/api/admin/coupons/:id/status', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const couponId = Number(req.params.id);
    const existing = getCouponById(couponId);
    if (!existing) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    const nextActive = Boolean((req.body as { isActive?: boolean }).isActive);
    if (nextActive) {
      const endMs = parseOfferDateMs(existing.endDate);
      if (Number.isFinite(endMs) && endMs < Date.now()) {
        res.status(400).json({ error: 'Cannot activate an expired coupon. Extend its expiry date first.' });
        return;
      }
    }
    db.prepare(`UPDATE coupons SET is_active = ?, updated_at = datetime('now') WHERE id = ?`).run(
      nextActive ? 1 : 0,
      couponId
    );
    res.json({ coupon: getCouponById(couponId) });
  });

  app.delete('/api/admin/coupons/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const couponId = Number(req.params.id);
    const existing = db.prepare(`SELECT id FROM coupons WHERE id = ?`).get(couponId);
    if (!existing) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    db.prepare(`DELETE FROM coupons WHERE id = ?`).run(couponId);
    res.json({ deleted: true });
  });

  // ==================== SUPPLIERS, STAFF, PARCELS, SALARIES, REPORTS & FINANCIALS ====================

  // Suppliers
  app.get(
    '/api/admin/suppliers',
    requirePermission(['suppliers.manage', 'products.create', 'products.edit', 'payments.supplier_records']),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ suppliers: listSuppliers() });
    }
  );

  app.post(
    '/api/admin/suppliers',
    requirePermission(['suppliers.manage', 'products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
      const b = req.body as Record<string, unknown>;
      const name = String(b.name || '').trim();
      if (!name) {
        res.status(400).json({ error: 'Supplier or shop name is required.' });
        return;
      }
      const created = createSupplier({
        name,
        contactPerson: String(b.contactPerson || ''),
        phone: String(b.phone || ''),
        email: String(b.email || ''),
        address: String(b.address || ''),
        notes: String(b.notes || ''),
      });
      if (req.user?.staffId) {
        logStaffActivity({
          staffId: req.user.staffId,
          userId: req.user.id,
          staffCode: req.user.staffCode,
          roleKey: req.user.jobRole,
          eventType: 'action',
          summary: `Added supplier ${created.name}`,
          metadata: { module: 'suppliers', supplierId: created.id },
        });
      }
      res.status(201).json({ supplier: created });
    }
  );

  app.put(
    '/api/admin/suppliers/:id',
    requirePermission(['suppliers.manage', 'products.create', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const b = req.body as Record<string, unknown>;
      const updated = updateSupplier(id, {
        name: b.name !== undefined ? String(b.name) : undefined,
        contactPerson: b.contactPerson !== undefined ? String(b.contactPerson) : undefined,
        phone: b.phone !== undefined ? String(b.phone) : undefined,
        email: b.email !== undefined ? String(b.email) : undefined,
        address: b.address !== undefined ? String(b.address) : undefined,
        notes: b.notes !== undefined ? String(b.notes) : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Supplier not found.' });
        return;
      }
      if (req.user?.staffId) {
        logStaffActivity({
          staffId: req.user.staffId,
          userId: req.user.id,
          staffCode: req.user.staffCode,
          roleKey: req.user.jobRole,
          eventType: 'action',
          summary: `Updated supplier ${updated.name}`,
          metadata: { module: 'suppliers', supplierId: updated.id },
        });
      }
      res.json({ supplier: updated });
    }
  );

  // Staff Management, Credentials, Role Permissions & Employee Monitoring
  app.get(
    '/api/admin/staff',
    requirePermission(['parcels.assign_driver', 'parcels.return_pickups', 'stitching.assign_tailor']),
    (req: AuthenticatedRequest, res: Response) => {
      const query = typeof req.query.q === 'string' ? req.query.q : undefined;
      const role = typeof req.query.role === 'string' ? req.query.role : undefined;
      const activeOnly = req.query.activeOnly === 'true' || req.query.activeOnly === '1';
      res.json({ staff: listStaff({ query, role, activeOnly }) });
    }
  );

  app.post('/api/admin/staff', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const fullName = String(b.fullName || '').trim();
    if (fullName.length < 2) {
      res.status(400).json({ error: 'Staff full name is required.' });
      return;
    }
    const jobRole = ALLOWED_JOB_ROLES.includes(b.jobRole as StaffJobRole)
      ? (b.jobRole as StaffJobRole)
      : 'delivery_person';
    const paymentType: StaffPaymentType = b.paymentType === 'fixed_monthly' ? 'fixed_monthly' : 'per_parcel';
    const customPermissions = Array.isArray(b.customPermissions)
      ? b.customPermissions.filter((p): p is PermissionKey => ALL_PERMISSION_KEYS.includes(p as PermissionKey))
      : b.customPermissions === null
        ? null
        : undefined;
    try {
      const created = createStaff(
        {
          fullName,
          phone: String(b.phone || ''),
          email: typeof b.email === 'string' ? b.email : undefined,
          password: typeof b.password === 'string' ? b.password : undefined,
          address: String(b.address || ''),
          joiningDate: String(b.joiningDate || ''),
          jobRole,
          paymentType,
          perParcelAmount: Number(b.perParcelAmount) || 0,
          monthlySalary: Number(b.monthlySalary) || 0,
          returnPickupIncentive: b.returnPickupIncentive !== undefined ? Number(b.returnPickupIncentive) || 0 : 50,
          isActive: b.isActive !== false,
          userId: b.userId ? Number(b.userId) : null,
          userEmail: typeof b.userEmail === 'string' ? b.userEmail : undefined,
          customPermissions,
        },
        req.user!.email
      );
      res.status(201).json({ staff: created });
    } catch (err) {
      if (err instanceof StaffValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  app.put('/api/admin/staff/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    if (b.fullName !== undefined && String(b.fullName).trim().length < 2) {
      res.status(400).json({ error: 'Staff full name must be at least 2 characters.' });
      return;
    }
    const customPermissions = Array.isArray(b.customPermissions)
      ? b.customPermissions.filter((p): p is PermissionKey => ALL_PERMISSION_KEYS.includes(p as PermissionKey))
      : b.customPermissions === null
        ? null
        : undefined;
    try {
      const updated = updateStaff(
        id,
        {
          fullName: b.fullName !== undefined ? String(b.fullName) : undefined,
          phone: b.phone !== undefined ? String(b.phone) : undefined,
          email: b.email !== undefined ? String(b.email) : undefined,
          address: b.address !== undefined ? String(b.address) : undefined,
          joiningDate: b.joiningDate !== undefined ? String(b.joiningDate) : undefined,
          jobRole: b.jobRole !== undefined && ALLOWED_JOB_ROLES.includes(b.jobRole as StaffJobRole)
            ? (b.jobRole as StaffJobRole)
            : undefined,
          paymentType: b.paymentType !== undefined ? (b.paymentType as StaffPaymentType) : undefined,
          perParcelAmount: b.perParcelAmount !== undefined ? Number(b.perParcelAmount) : undefined,
          monthlySalary: b.monthlySalary !== undefined ? Number(b.monthlySalary) : undefined,
          returnPickupIncentive: b.returnPickupIncentive !== undefined ? Number(b.returnPickupIncentive) : undefined,
          isActive: b.isActive !== undefined ? Boolean(b.isActive) : undefined,
          userId: b.userId !== undefined ? (b.userId ? Number(b.userId) : null) : undefined,
          userEmail: b.userEmail !== undefined ? String(b.userEmail) : undefined,
          customPermissions,
        },
        req.user!.email
      );
      if (!updated) {
        res.status(404).json({ error: 'Staff member not found.' });
        return;
      }
      res.json({ staff: updated });
    } catch (err) {
      if (err instanceof StaffValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  app.patch('/api/admin/staff/:id/status', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const isActive = Boolean((req.body as { isActive?: boolean }).isActive);
    try {
      const updated = updateStaff(id, { isActive }, req.user!.email);
      if (!updated) {
        res.status(404).json({ error: 'Staff member not found.' });
        return;
      }
      res.json({ staff: updated });
    } catch (err) {
      if (err instanceof StaffValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  app.post('/api/admin/staff/:id/reset-password', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const b = req.body as { newPassword?: string; email?: string };
    try {
      const result = resetStaffPassword(
        id,
        {
          newPassword: String(b.newPassword || ''),
          email: b.email !== undefined ? String(b.email) : undefined,
        },
        req.user!.email
      );
      if ('error' in result) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }
      res.json({
        staff: result.staff,
        message: `Credentials updated for ${result.staff.fullName} (${result.staff.staffCode}).`,
      });
    } catch (err) {
      if (err instanceof StaffValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  app.get('/api/admin/role-permissions', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const permissionMetadata = ALL_PERMISSION_KEYS.map((key) => {
      const meta = PERMISSION_METADATA[key];
      return {
        key,
        label: meta?.label || key,
        group: meta?.group || 'General',
        description: `${meta?.group || 'Staff'} permission: ${meta?.label || key}`,
        sensitive: Boolean(meta?.sensitive),
      };
    });
    res.json({
      roles: listRolePermissions(),
      availablePermissions: ALL_PERMISSION_KEYS,
      permissionMetadata,
    });
  });

  app.put('/api/admin/role-permissions/:roleKey', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const roleKey = String(req.params.roleKey || '').trim();
    if (!STAFF_PORTAL_ROLE_KEYS.includes(roleKey as typeof STAFF_PORTAL_ROLE_KEYS[number])) {
      res.status(400).json({ error: `Unsupported configurable role key: ${roleKey}` });
      return;
    }
    const b = req.body as {
      displayName?: string;
      description?: string;
      permissions?: PermissionKey[];
      isActive?: boolean;
    };
    const updated = updateRolePermissions(
      roleKey as typeof STAFF_PORTAL_ROLE_KEYS[number],
      {
        displayName: b.displayName,
        description: b.description,
        permissions: Array.isArray(b.permissions) ? b.permissions : undefined,
        isActive: b.isActive,
      },
      req.user!.email
    );
    res.json({ role: updated });
  });

  app.get('/api/admin/staff/monitoring', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    const role = typeof req.query.role === 'string' ? req.query.role : undefined;
    const month = req.query.month ? Number(req.query.month) : undefined;
    const year = req.query.year ? Number(req.query.year) : undefined;
    res.json({
      summaries: getEmployeeMonitoringSummaries({ query, role, month, year }),
      roleDisplayNames: Object.fromEntries(STAFF_PORTAL_ROLE_KEYS.map((rk) => [rk, getRoleDisplayName(rk)])),
    });
  });

  app.get('/api/admin/staff/activity-logs', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const staffId = req.query.staffId ? Number(req.query.staffId) : undefined;
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 120;
    res.json({ logs: listStaffActivityLogs({ staffId, query, limit }) });
  });

  // Employee self-scoped salary check (strictly isolated to own staff record)
  app.get('/api/staff/my-salary', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const myStaff = getStaffByUserId(req.user!.id);
    if (!myStaff) {
      res.status(404).json({ error: 'No staff profile is linked to your account.' });
      return;
    }
    if (req.query.staffId && Number(req.query.staffId) !== myStaff.id) {
      res.status(403).json({ error: 'Forbidden: you can only view your own salary records.' });
      return;
    }
    const now = new Date();
    const month = Math.min(12, Math.max(1, Number(req.query.month) || now.getUTCMonth() + 1));
    const year = Math.min(2100, Math.max(2000, Number(req.query.year) || now.getUTCFullYear()));
    const reports = getMonthlyEmployeeReports({ staffId: myStaff.id, month, year });
    res.json({ staff: myStaff, report: reports[0] || null });
  });

  // ==================== DRIVER DELIVERY & REVERSE PICKUP PORTAL (STRICT STAFF ISOLATION) ====================
  app.get('/api/driver/pickups', requireDriver, (req: AuthenticatedRequest, res: Response) => {
    const myStaff = getStaffById(req.driverStaffId!);
    if (!myStaff || !myStaff.isActive) {
      res.status(403).json({
        error: 'Access restricted: your account is not linked to an active ZENZE delivery driver profile.',
      });
      return;
    }
    if (req.query.staffId && Number(req.query.staffId) !== myStaff.id) {
      res.status(403).json({ error: 'Forbidden: drivers can only access tasks assigned to them.' });
      return;
    }
    const now = new Date();
    const month = Math.min(12, Math.max(1, Number(req.query.month) || now.getUTCMonth() + 1));
    const year = Math.min(2100, Math.max(2000, Number(req.query.year) || now.getUTCFullYear()));
    res.json(getDriverPickupDashboard(myStaff.id, month, year));
  });

  app.get('/api/driver/dashboard', requireDriver, (req: AuthenticatedRequest, res: Response) => {
    const myStaff = getStaffById(req.driverStaffId!);
    if (!myStaff || !myStaff.isActive) {
      res.status(403).json({ error: 'Active driver staff profile required.' });
      return;
    }
    if (req.query.staffId && Number(req.query.staffId) !== myStaff.id) {
      res.status(403).json({ error: 'Forbidden: drivers can only access tasks assigned to them.' });
      return;
    }
    const now = new Date();
    const month = Math.min(12, Math.max(1, Number(req.query.month) || now.getUTCMonth() + 1));
    const year = Math.min(2100, Math.max(2000, Number(req.query.year) || now.getUTCFullYear()));
    res.json(getDriverPickupDashboard(myStaff.id, month, year));
  });

  app.post('/api/driver/deliveries/:parcelId/status', requireDriver, (req: AuthenticatedRequest, res: Response) => {
    const myStaff = getStaffById(req.driverStaffId!);
    if (!myStaff || !myStaff.isActive) {
      res.status(403).json({ error: 'Active driver staff profile required.' });
      return;
    }
    const parcelId = Number(req.params.parcelId);
    const parcel = getParcelDetail(parcelId);
    if (!parcel) {
      res.status(404).json({ error: 'Assigned parcel not found.' });
      return;
    }
    if (Number(parcel.assignedStaffId) !== myStaff.id) {
      res.status(403).json({ error: 'Forbidden: this parcel is not assigned to you.' });
      return;
    }

    const b = req.body as { status?: ParcelStatus; note?: string };
    const driverAllowed: ParcelStatus[] = ['Out for Delivery', 'Delivered', 'Delivery Failed'];
    if (!b.status || !driverAllowed.includes(b.status)) {
      res.status(400).json({ error: 'Driver can only update delivery status to Out for Delivery, Delivered, or Delivery Failed.' });
      return;
    }
    if (b.status === 'Delivery Failed' && String(b.note || '').trim().length < 3) {
      res.status(400).json({ error: 'Please include a short note explaining why the delivery failed.' });
      return;
    }

    const result = updateParcelStatus({
      parcelId,
      status: b.status,
      note: String(b.note || '').trim() || `Updated by driver ${myStaff.fullName} (${myStaff.staffCode})`,
      actorEmail: `${myStaff.staffCode} (${req.user!.email})`,
    });
    if ('error' in result) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    logStaffActivity({
      staffId: myStaff.id,
      userId: req.user!.id,
      staffCode: myStaff.staffCode,
      roleKey: myStaff.jobRole,
      eventType: b.status === 'Delivered' ? 'task_completed' : 'action',
      summary: `Driver ${myStaff.staffCode} marked ${parcel.parcelCode} as ${b.status}`,
      metadata: { module: 'driver', parcelCode: parcel.parcelCode, status: b.status },
    });

    const now = new Date();
    res.json({
      updated: true,
      parcel: result.parcel,
      dashboard: getDriverPickupDashboard(myStaff.id, now.getUTCMonth() + 1, now.getUTCFullYear()),
    });
  });

  app.post('/api/driver/pickups/:returnId/accept', requireDriver, (req: AuthenticatedRequest, res: Response) => {
    const myStaff = getStaffById(req.driverStaffId!);
    if (!myStaff || !myStaff.isActive) {
      res.status(403).json({ error: 'Active driver staff profile required.' });
      return;
    }
    const returnId = Number(req.params.returnId);
    const pickup = db.prepare(`SELECT * FROM return_pickups WHERE return_request_id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;
    const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;
    if (!pickup || !rr) {
      res.status(404).json({ error: 'Return pickup task not found.' });
      return;
    }
    if (Number(pickup.assigned_staff_id) !== myStaff.id) {
      res.status(403).json({ error: 'Forbidden: this return pickup is not assigned to you.' });
      return;
    }
    if (['Rejected', 'Return Rejected', 'Refund Completed'].includes(String(rr.status))) {
      res.status(400).json({ error: 'Cannot accept a closed or rejected return pickup.' });
      return;
    }

    const order = db.prepare(`SELECT customer_phone FROM orders WHERE id = ?`).get(Number(rr.order_id)) as
      | { customer_phone: string }
      | undefined;

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `UPDATE return_pickups
         SET accepted_at = COALESCE(accepted_at, datetime('now')),
             pickup_status = CASE WHEN pickup_status IN ('not_scheduled', 'assigned') THEN 'accepted' ELSE pickup_status END,
             updated_by = ?,
             updated_at = datetime('now')
         WHERE return_request_id = ?`
      ).run(myStaff.staffCode, returnId);

      const nextStatus =
        rr.status === 'Pickup Scheduled' || pickup.pickup_date ? 'Pickup Scheduled' : 'Pickup Assigned';
      db.prepare(`UPDATE return_requests SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
        nextStatus,
        returnId
      );

      const msg = `Driver ${myStaff.fullName} (${myStaff.staffCode}) accepted the reverse pickup assignment.`;
      db.prepare(
        `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
         VALUES (?, ?, ?, 0, 'driver', ?)`
      ).run(returnId, nextStatus, msg, req.user!.email);

      recordCustomerReturnNotification({
        orderId: Number(rr.order_id),
        userId: Number(rr.user_id),
        customerPhone: order ? String(order.customer_phone) : '',
        returnNumber: String(rr.return_number),
        status: nextStatus,
        message: msg,
      });
      db.exec('COMMIT;');
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    }

    logStaffActivity({
      staffId: myStaff.id,
      userId: req.user!.id,
      staffCode: myStaff.staffCode,
      roleKey: myStaff.jobRole,
      eventType: 'action',
      summary: `Accepted return pickup ${String(rr.return_number)}`,
      metadata: { module: 'driver', returnNumber: String(rr.return_number) },
    });

    res.json({ accepted: true, dashboard: getDriverPickupDashboard(myStaff.id) });
  });

  app.post('/api/driver/pickups/:returnId/status', requireDriver, (req: AuthenticatedRequest, res: Response) => {
    const myStaff = getStaffById(req.driverStaffId!);
    if (!myStaff || !myStaff.isActive) {
      res.status(403).json({ error: 'Active driver staff profile required.' });
      return;
    }
    const returnId = Number(req.params.returnId);
    const pickup = db.prepare(`SELECT * FROM return_pickups WHERE return_request_id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;
    const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
      | Record<string, unknown>
      | undefined;
    if (!pickup || !rr) {
      res.status(404).json({ error: 'Return pickup task not found.' });
      return;
    }
    if (Number(pickup.assigned_staff_id) !== myStaff.id) {
      res.status(403).json({ error: 'Forbidden: this return pickup is not assigned to you.' });
      return;
    }
    if (pickup.pickup_confirmed_at) {
      res.status(400).json({ error: 'Dress collection has already been confirmed.' });
      return;
    }

    const body = req.body as {
      status?: 'scheduled' | 'on_the_way';
      pickupDate?: string;
      pickupSlot?: string;
      note?: string;
    };
    const nextAction = body.status === 'scheduled' ? 'scheduled' : 'on_the_way';
    if (nextAction === 'scheduled' && !String(body.pickupDate || '').trim()) {
      res.status(400).json({ error: 'Pickup date is required when scheduling pickup.' });
      return;
    }

    const nextReturnStatus = nextAction === 'scheduled' ? 'Pickup Scheduled' : 'Driver On The Way';
    const order = db.prepare(`SELECT customer_phone FROM orders WHERE id = ?`).get(Number(rr.order_id)) as
      | { customer_phone: string }
      | undefined;

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `UPDATE return_pickups
         SET pickup_status = ?,
             accepted_at = COALESCE(accepted_at, datetime('now')),
             pickup_date = CASE WHEN ? != '' THEN ? ELSE pickup_date END,
             pickup_slot = CASE WHEN ? != '' THEN ? ELSE pickup_slot END,
             scheduled_at = CASE WHEN ? = 'scheduled' THEN COALESCE(scheduled_at, datetime('now')) ELSE scheduled_at END,
             driver_on_the_way_at = CASE WHEN ? = 'on_the_way' THEN datetime('now') ELSE driver_on_the_way_at END,
             updated_by = ?,
             updated_at = datetime('now')
         WHERE return_request_id = ?`
      ).run(
        nextAction,
        String(body.pickupDate || '').trim(),
        String(body.pickupDate || '').trim(),
        String(body.pickupSlot || '').trim(),
        String(body.pickupSlot || '').trim(),
        nextAction,
        nextAction,
        myStaff.staffCode,
        returnId
      );

      db.prepare(`UPDATE return_requests SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
        nextReturnStatus,
        returnId
      );

      const msg =
        nextAction === 'scheduled'
          ? `Driver ${myStaff.fullName} scheduled pickup for ${String(body.pickupDate).trim()}${body.pickupSlot ? ` (${String(body.pickupSlot).trim()})` : ''}.`
          : `Driver ${myStaff.fullName} (${myStaff.staffCode}) is on the way to pick up your return dress.`;

      db.prepare(
        `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
         VALUES (?, ?, ?, 0, 'driver', ?)`
      ).run(returnId, nextReturnStatus, msg, req.user!.email);

      recordCustomerReturnNotification({
        orderId: Number(rr.order_id),
        userId: Number(rr.user_id),
        customerPhone: order ? String(order.customer_phone) : '',
        returnNumber: String(rr.return_number),
        status: nextReturnStatus,
        message: msg,
      });

      db.exec('COMMIT;');
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    }

    logStaffActivity({
      staffId: myStaff.id,
      userId: req.user!.id,
      staffCode: myStaff.staffCode,
      roleKey: myStaff.jobRole,
      eventType: 'action',
      summary: `Updated return pickup ${String(rr.return_number)} to ${nextReturnStatus}`,
      metadata: { module: 'driver', returnNumber: String(rr.return_number), nextReturnStatus },
    });

    res.json({ updated: true, dashboard: getDriverPickupDashboard(myStaff.id) });
  });

  app.post('/api/driver/pickups/:returnId/upload-photo', requireDriver, (req: AuthenticatedRequest, res: Response) => {
    const myStaff = getStaffById(req.driverStaffId!);
    if (!myStaff || !myStaff.isActive) {
      res.status(403).json({ error: 'Active driver staff profile required.' });
      return;
    }
    const returnId = Number(req.params.returnId);
    const pickup = db.prepare(`SELECT assigned_staff_id FROM return_pickups WHERE return_request_id = ?`).get(returnId) as
      | { assigned_staff_id: number | null }
      | undefined;
    if (!pickup || Number(pickup.assigned_staff_id) !== myStaff.id) {
      res.status(403).json({ error: 'Forbidden: you can only upload confirmation photos for pickups assigned to you.' });
      return;
    }

    const { dataUrl, fileName } = req.body as { dataUrl?: string; fileName?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Pickup confirmation photo data is required.' });
      return;
    }
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Only JPEG, PNG, and WebP photos are permitted.' });
      return;
    }
    const mime = match[1];
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Photo must be non-empty and under 5MB.' });
      return;
    }
    if (!matchesImageMagicBytesForMime(buffer, mime)) {
      res.status(400).json({ error: 'Uploaded file content does not match a valid JPEG, PNG, or WebP image.' });
      return;
    }
    const safePrefix =
      String(fileName || 'pickup')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 16) || 'pickup';
    const targetName = `ret-pickup-${safePrefix}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const resolvedPath = path.resolve(UPLOAD_ROOT, targetName);
    if (!resolvedPath.startsWith(UPLOAD_ROOT + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    fs.writeFileSync(resolvedPath, buffer, { mode: 0o640 });
    recordMediaAttachmentSafe({
      userId: req.user?.id ?? null,
      uploaderRole: req.user?.role ?? 'driver',
      category: 'pickup_proof',
      entityType: 'return_request',
      entityId: String(req.params.returnId || ''),
      storageBucket: 'return-evidence',
      storagePath: targetName,
      url: `/uploads/${targetName}`,
      originalName: String(fileName || 'pickup'),
      mimeType: mime,
      mediaType: 'image',
      fileSize: buffer.length,
    });
    res.status(201).json({ url: `/uploads/${targetName}` });
  });

  app.post(
    '/api/driver/pickups/:returnId/confirm-collection',
    requireDriver,
    (req: AuthenticatedRequest, res: Response) => {
      const myStaff = getStaffById(req.driverStaffId!);
      if (!myStaff || !myStaff.isActive) {
        res.status(403).json({ error: 'Active driver staff profile required.' });
        return;
      }
      const returnId = Number(req.params.returnId);
      const pickup = db.prepare(`SELECT * FROM return_pickups WHERE return_request_id = ?`).get(returnId) as
        | Record<string, unknown>
        | undefined;
      const rr = db.prepare(`SELECT * FROM return_requests WHERE id = ?`).get(returnId) as
        | Record<string, unknown>
        | undefined;
      if (!pickup || !rr) {
        res.status(404).json({ error: 'Return pickup task not found.' });
        return;
      }
      if (Number(pickup.assigned_staff_id) !== myStaff.id) {
        res.status(403).json({ error: 'Forbidden: this return pickup is not assigned to you.' });
        return;
      }
      if (['Rejected', 'Return Rejected', 'Refund Completed'].includes(String(rr.status))) {
        res.status(400).json({ error: 'Cannot confirm collection for a closed or rejected return request.' });
        return;
      }
      if (pickup.pickup_confirmed_at) {
        res.status(400).json({ error: 'Pickup collection has already been confirmed for this return.' });
        return;
      }

      const body = req.body as {
        collectedDate?: string;
        collectedTime?: string;
        confirmationPhotoUrl?: string;
        notes?: string;
      };
      const collectedDate = String(body.collectedDate || '').trim();
      const collectedTime = String(body.collectedTime || '').trim();
      const confirmationPhotoUrl = String(body.confirmationPhotoUrl || '').trim();
      const notes = String(body.notes || '').trim();

      if (!collectedDate || !collectedTime) {
        res.status(400).json({ error: 'Pickup collected date and time are mandatory.' });
        return;
      }
      if (!confirmationPhotoUrl || !isSafeReturnImageUrl(confirmationPhotoUrl)) {
        res.status(400).json({
          error: 'A valid uploaded pickup confirmation photo (/uploads/...) is required to mark Dress Collected.',
        });
        return;
      }

      const order = db.prepare(`SELECT customer_phone FROM orders WHERE id = ?`).get(Number(rr.order_id)) as
        | { customer_phone: string }
        | undefined;

      db.exec('BEGIN IMMEDIATE;');
      try {
        db.prepare(
          `UPDATE return_pickups
           SET pickup_status = 'collected',
               accepted_at = COALESCE(accepted_at, datetime('now')),
               picked_up_at = datetime('now'),
               pickup_confirmed_at = datetime('now'),
               pickup_confirmed_by = ?,
               confirmation_photo_url = ?,
               collected_date = ?,
               collected_time = ?,
               pickup_incentive_amount = CASE WHEN pickup_incentive_amount > 0 THEN pickup_incentive_amount ELSE ? END,
               notes = CASE WHEN ? != '' THEN ? ELSE notes END,
               updated_by = ?,
               updated_at = datetime('now')
           WHERE return_request_id = ?`
        ).run(
          myStaff.staffCode,
          confirmationPhotoUrl,
          collectedDate,
          collectedTime,
          myStaff.returnPickupIncentive,
          notes,
          notes,
          myStaff.staffCode,
          returnId
        );

        db.prepare(
          `UPDATE return_requests
           SET status = 'Dress Collected',
               pickup_confirmed_at = datetime('now'),
               refund_deadline_at = datetime('now', '+12 hours'),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(returnId);

        db.prepare(
          `INSERT INTO return_images (return_request_id, image_url, caption, uploaded_by_user_id)
           VALUES (?, ?, ?, ?)`
        ).run(
          returnId,
          confirmationPhotoUrl,
          `Driver pickup confirmation photo (${collectedDate} ${collectedTime})`,
          req.user!.id
        );

        const histMsg = `Dress collected by driver ${myStaff.fullName} (${myStaff.staffCode}) on ${collectedDate} at ${collectedTime}. 12-hour refund processing window is now active.`;
        db.prepare(
          `INSERT INTO return_status_history (return_request_id, status, note, internal_only, actor_role, actor_email)
           VALUES (?, 'Dress Collected', ?, 0, 'driver', ?)`
        ).run(returnId, histMsg, req.user!.email);

        recordCustomerReturnNotification({
          orderId: Number(rr.order_id),
          userId: Number(rr.user_id),
          customerPhone: order ? String(order.customer_phone) : '',
          returnNumber: String(rr.return_number),
          status: 'Dress Collected',
          message: histMsg,
        });

        logBusinessAudit({
          entityType: 'return_pickup',
          entityId: String(rr.return_number),
          action: 'confirm_collection',
          summary: histMsg,
          after: { collectedDate, collectedTime, confirmationPhotoUrl, staffCode: myStaff.staffCode },
          actorEmail: req.user!.email,
        });

        db.exec('COMMIT;');
      } catch (err) {
        try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
        throw err;
      }

      const now = new Date();
      recalculateSalaryRecord(myStaff.id, now.getUTCMonth() + 1, now.getUTCFullYear(), req.user!.email);

      logStaffActivity({
        staffId: myStaff.id,
        userId: req.user!.id,
        staffCode: myStaff.staffCode,
        roleKey: myStaff.jobRole,
        eventType: 'task_completed',
        summary: `Confirmed dress collection for ${String(rr.return_number)} on ${collectedDate} ${collectedTime}`,
        metadata: { module: 'driver', returnNumber: String(rr.return_number), collectedDate, collectedTime },
      });

      res.json({
        confirmed: true,
        dashboard: getDriverPickupDashboard(myStaff.id, now.getUTCMonth() + 1, now.getUTCFullYear()),
      });
    }
  );

  // Parcel Management & Delivery Assignments
  app.get(
    '/api/admin/parcels',
    requirePermission(['parcels.view', 'parcels.create', 'parcels.assign_driver', 'parcels.dispatch', 'parcels.update_status']),
    (req: AuthenticatedRequest, res: Response) => {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const staffId = req.query.staffId ? Number(req.query.staffId) : undefined;
      const unassignedOnly = req.query.unassignedOnly === 'true' || req.query.unassignedOnly === '1';
      const search = typeof req.query.q === 'string' ? req.query.q : undefined;
      const includeHistory = req.query.includeHistory === 'true' || req.query.includeHistory === '1';
      res.json({ parcels: listParcels({ status, staffId, unassignedOnly, search, includeHistory }) });
    }
  );

  app.post('/api/admin/parcels/sync', requirePermission('parcels.create'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as { orderId?: number };
    let syncedCount = 0;
    if (b.orderId && Number.isInteger(Number(b.orderId))) {
      const p = createOrSyncParcelForOrder(Number(b.orderId));
      if (p) syncedCount = 1;
    } else {
      const ordersToSync = db
        .prepare(
          `SELECT o.id FROM orders o
           LEFT JOIN parcels p ON p.order_id = o.id
           WHERE p.id IS NULL AND o.order_status NOT IN ('cancelled', 'refunded')`
        )
        .all() as Array<{ id: number }>;
      for (const row of ordersToSync) {
        if (createOrSyncParcelForOrder(Number(row.id))) syncedCount += 1;
      }
    }
    if (req.user?.staffId) {
      logStaffActivity({
        staffId: req.user.staffId,
        userId: req.user.id,
        staffCode: req.user.staffCode,
        roleKey: req.user.jobRole,
        eventType: 'action',
        summary: `Synced ${syncedCount} parcel record(s) from orders`,
        metadata: { module: 'parcels', syncedCount },
      });
    }
    res.json({ syncedCount, parcels: listParcels({ includeHistory: false }) });
  });

  app.get(
    '/api/admin/parcels/:id',
    requirePermission(['parcels.view', 'parcels.create', 'parcels.assign_driver', 'parcels.dispatch', 'parcels.update_status']),
    (req: AuthenticatedRequest, res: Response) => {
      const parcel = getParcelDetail(Number(req.params.id));
      if (!parcel) {
        res.status(404).json({ error: 'Parcel not found.' });
        return;
      }
      res.json({ parcel });
    }
  );

  app.post('/api/admin/parcels/:id/assign', requirePermission('parcels.assign_driver'), (req: AuthenticatedRequest, res: Response) => {
    const parcelId = Number(req.params.id);
    const b = req.body as { staffId?: number; staffCode?: string; notes?: string };
    const result = assignParcelToStaff({
      parcelId,
      staffId: b.staffId ? Number(b.staffId) : undefined,
      staffCode: b.staffCode,
      notes: b.notes,
      actorEmail: req.user!.email,
    });
    if ('error' in result) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    if (req.user?.staffId) {
      logStaffActivity({
        staffId: req.user.staffId,
        userId: req.user.id,
        staffCode: req.user.staffCode,
        roleKey: req.user.jobRole,
        eventType: 'action',
        summary: `Assigned parcel ${result.parcel.parcelCode} to ${result.parcel.assignedStaffName}`,
        metadata: { module: 'parcels', parcelCode: result.parcel.parcelCode },
      });
    }
    res.json(result);
  });

  app.put(
    '/api/admin/parcels/:id/status',
    requirePermission(['parcels.dispatch', 'parcels.update_status']),
    (req: AuthenticatedRequest, res: Response) => {
      const parcelId = Number(req.params.id);
      const b = req.body as { status?: ParcelStatus; note?: string; deliveredAt?: string };
      const result = updateParcelStatus({
        parcelId,
        status: b.status as ParcelStatus,
        note: b.note,
        deliveredAt: b.deliveredAt,
        actorEmail: req.user!.email,
      });
      if ('error' in result) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }
      if (req.user?.staffId) {
        logStaffActivity({
          staffId: req.user.staffId,
          userId: req.user.id,
          staffCode: req.user.staffCode,
          roleKey: req.user.jobRole,
          eventType: result.parcel.parcelStatus === 'Delivered' || result.parcel.parcelStatus === 'Dispatched' ? 'task_completed' : 'action',
          summary: `Updated parcel ${result.parcel.parcelCode} to ${result.parcel.parcelStatus}`,
          metadata: { module: 'parcels', parcelCode: result.parcel.parcelCode, parcelStatus: result.parcel.parcelStatus },
        });
      }
      res.json(result);
    }
  );

  app.get(
    '/api/admin/delivery-assignments',
    requirePermission(['parcels.view', 'parcels.assign_driver', 'parcels.dispatch']),
    (req: AuthenticatedRequest, res: Response) => {
      const limit = Number(req.query.limit) || 100;
      res.json({ assignments: listDeliveryAssignments(limit) });
    }
  );

  // Delivery Staff Salary Management
  app.get('/api/admin/salaries', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const now = new Date();
    const month = Math.min(12, Math.max(1, Number(req.query.month) || now.getUTCMonth() + 1));
    const year = Math.min(2100, Math.max(2000, Number(req.query.year) || now.getUTCFullYear()));
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    res.json({ month, year, salaries: listSalaryRecords(month, year, query) });
  });

  app.post('/api/admin/salaries/recalculate', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const now = new Date();
    const b = req.body as { month?: number; year?: number };
    const month = Math.min(12, Math.max(1, Number(b.month) || now.getUTCMonth() + 1));
    const year = Math.min(2100, Math.max(2000, Number(b.year) || now.getUTCFullYear()));
    const salaries = recalculateAllStaffSalaries(month, year, req.user!.email);
    res.json({ month, year, salaries });
  });

  app.post('/api/admin/salaries/:id/adjustments', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const salaryRecordId = Number(req.params.id);
    const b = req.body as { adjustmentType?: 'bonus' | 'deduction'; amount?: number; reason?: string };
    const adjustmentType = b.adjustmentType === 'deduction' ? 'deduction' : 'bonus';
    const result = addSalaryAdjustment({
      salaryRecordId,
      adjustmentType,
      amount: Number(b.amount) || 0,
      reason: String(b.reason || ''),
      actorEmail: req.user!.email,
    });
    if ('error' in result) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  app.post('/api/admin/salaries/:id/payments', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const salaryRecordId = Number(req.params.id);
    const b = req.body as {
      amount?: number;
      paymentDate?: string;
      paymentMethod?: SalaryPaymentMethod;
      transactionReference?: string;
      notes?: string;
    };
    const result = recordSalaryPayment({
      salaryRecordId,
      amount: Number(b.amount) || 0,
      paymentDate: b.paymentDate,
      paymentMethod: b.paymentMethod,
      transactionReference: b.transactionReference,
      notes: b.notes,
      actorEmail: req.user!.email,
    });
    if ('error' in result) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  // Monthly Employee Reports
  app.get('/api/admin/reports/monthly', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const now = new Date();
    const month = Math.min(12, Math.max(1, Number(req.query.month) || now.getUTCMonth() + 1));
    const year = Math.min(2100, Math.max(2000, Number(req.query.year) || now.getUTCFullYear()));
    const staffId = req.query.staffId ? Number(req.query.staffId) : undefined;
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const reports = getMonthlyEmployeeReports({ staffId, query, month, year, startDate, endDate });
    res.json({ month, year, reports });
  });

  // Company Financial Dashboard & Expenses
  app.get(
    '/api/admin/financials',
    requirePermission(['payments.reports', 'payments.supplier_records', 'payments.tailor_records']),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ summary: getCompanyFinancialSummary() });
    }
  );

  app.post(
    '/api/admin/expenses',
    requirePermission(['payments.supplier_records', 'payments.tailor_records', 'payments.record_transactions']),
    (req: AuthenticatedRequest, res: Response) => {
      const b = req.body as Record<string, unknown>;
      const vendorName = String(b.vendorName || '').trim();
      if (!vendorName) {
        res.status(400).json({ error: 'Vendor / supplier / tailor name is required.' });
        return;
      }
      const created = createBusinessExpense(
        {
          expenseCategory: (b.expenseCategory as 'supplier' | 'tailor' | 'packaging' | 'delivery' | 'other') || 'supplier',
          vendorName,
          vendorContact: String(b.vendorContact || ''),
          referenceOrderId: b.referenceOrderId ? Number(b.referenceOrderId) : null,
          referenceProductId: b.referenceProductId ? Number(b.referenceProductId) : null,
          amount: Number(b.amount) || 0,
          paymentStatus: b.paymentStatus === 'paid' ? 'paid' : 'pending',
          paidAmount: b.paidAmount !== undefined ? Number(b.paidAmount) : undefined,
          dueDate: String(b.dueDate || ''),
          notes: String(b.notes || ''),
        },
        req.user!.email
      );
      if (req.user?.staffId) {
        logStaffActivity({
          staffId: req.user.staffId,
          userId: req.user.id,
          staffCode: req.user.staffCode,
          roleKey: req.user.jobRole,
          eventType: 'task_completed',
          summary: `Recorded ${created.expenseCategory} expense for ${created.vendorName} (₹${created.amount})`,
          metadata: { module: 'payments', expenseId: created.id, amount: created.amount },
        });
      }
      res.status(201).json({ expense: created, summary: getCompanyFinancialSummary() });
    }
  );

  app.put(
    '/api/admin/expenses/:id/pay',
    requirePermission(['payments.supplier_records', 'payments.tailor_records', 'payments.record_transactions']),
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const b = req.body as { paidAmount?: number; notes?: string };
      const updated = markBusinessExpensePaid(id, b, req.user!.email);
      if (!updated) {
        res.status(404).json({ error: 'Expense record not found.' });
        return;
      }
      if (req.user?.staffId) {
        logStaffActivity({
          staffId: req.user.staffId,
          userId: req.user.id,
          staffCode: req.user.staffCode,
          roleKey: req.user.jobRole,
          eventType: 'task_completed',
          summary: `Updated payment on ${updated.vendorName} (${updated.paymentStatus})`,
          metadata: { module: 'payments', expenseId: updated.id, status: updated.paymentStatus },
        });
      }
      res.json({ expense: updated, summary: getCompanyFinancialSummary() });
    }
  );

  app.get('/api/admin/audit-logs', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const limit = Number(req.query.limit) || 100;
    res.json({ logs: listBusinessAuditLogs(limit) });
  });

  // ==================== PREMIUM FASHION EXPERIENCE, CUSTOM DESIGNS & TAILOR DESIGNS ====================

  // Customer Custom Design Reference Image Upload (strict MIME + magic bytes + size + path confinement)
  app.post('/api/customer/custom-designs/upload-image', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const { dataUrl, fileName } = req.body as { dataUrl?: string; fileName?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Image data is required.' });
      return;
    }
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Only JPG, JPEG, PNG, and WEBP reference photos are permitted.' });
      return;
    }
    const mime = match[1];
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Design reference image must be between 1 byte and 5MB.' });
      return;
    }
    const isValidJpeg =
      ext === 'jpg' && buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isValidPng =
      ext === 'png' &&
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isValidWebp =
      ext === 'webp' &&
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    if (!isValidJpeg && !isValidPng && !isValidWebp) {
      res.status(400).json({ error: 'Uploaded file does not match a valid JPG, PNG, or WEBP image.' });
      return;
    }

    const safePrefix =
      String(fileName || 'custom-design')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 18) || 'custom';
    const targetName = `cd-${safePrefix}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const resolvedPath = path.resolve(UPLOAD_ROOT, targetName);
    if (!resolvedPath.startsWith(UPLOAD_ROOT + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    fs.writeFileSync(resolvedPath, buffer);
    recordMediaAttachmentSafe({
      userId: req.user?.id ?? null,
      uploaderRole: req.user?.role ?? 'guest',
      category: 'custom_design_reference',
      storageBucket: 'customer-attachments',
      storagePath: targetName,
      url: `/uploads/${targetName}`,
      originalName: String(fileName || 'custom-design'),
      mimeType: mime,
      mediaType: 'image',
      fileSize: buffer.length,
    });
    res.status(201).json({ url: `/uploads/${targetName}` });
  });

  app.get('/api/customer/custom-designs', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(`SELECT * FROM custom_design_requests WHERE user_id = ? ORDER BY id DESC`)
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json({ requests: rows.map(mapCustomDesignRequest) });
  });

  app.post('/api/customer/custom-designs', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const customerName = String(b.fullName ?? b.customerName ?? req.user?.name ?? '')
      .trim()
      .slice(0, 120);
    const customerPhoneRaw = String(b.phone ?? b.customerPhone ?? req.user?.phone ?? '')
      .trim()
      .slice(0, 32);
    const customerEmail = String(b.email ?? b.customerEmail ?? req.user?.email ?? '')
      .trim()
      .slice(0, 160);

    if (customerName.length < 2) {
      res.status(400).json({ error: 'Please enter your Full Name (at least 2 characters).' });
      return;
    }
    const phoneNorm = normalizePhoneNumber(customerPhoneRaw);
    const phoneDigits = customerPhoneRaw.replace(/\D/g, '');
    if (!phoneNorm && (phoneDigits.length < 10 || phoneDigits.length > 15)) {
      res.status(400).json({ error: 'Please enter a valid Phone Number (10 to 15 digits).' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(customerEmail)) {
      res.status(400).json({ error: 'Please enter a valid Email Address.' });
      return;
    }

    const rawImages = Array.isArray(b.referenceImages) ? (b.referenceImages as unknown[]) : [];
    const safeImages = rawImages
      .map((u) => String(u || '').trim())
      .filter((u) => u && isSafeAssetOrUploadUrl(u))
      .slice(0, 8);

    const clothDetails = String(b.clothDetails ?? b.fabricPreference ?? '')
      .trim()
      .slice(0, 1000);
    const anyChanges = String(b.anyChanges ?? b.specialInstructions ?? '')
      .trim()
      .slice(0, 1500);
    const explicitDesc = String(b.description || '')
      .trim()
      .slice(0, 1500);

    if (safeImages.length === 0 && !explicitDesc && !clothDetails && !anyChanges) {
      res.status(400).json({
        error: 'Please upload at least one reference photo or share your dress details.',
      });
      return;
    }

    const colorName = String(b.colorName ?? b.colorPreference ?? '')
      .trim()
      .slice(0, 100);
    const colorHex = normalizeVariantColorHex(b.colorHex);
    const colorPreference =
      colorName && colorHex && !colorName.toUpperCase().includes(colorHex)
        ? `${colorName} (${colorHex})`
        : colorName || colorHex || '';

    const rawUnit = String(b.measurementUnit || '').trim().toLowerCase();
    const measurementUnit = rawUnit === 'cm' ? 'cm' : 'in';
    const rawMeasurements =
      b.measurements && typeof b.measurements === 'object'
        ? (b.measurements as Record<string, unknown>)
        : {};
    const cleanMeasurements: Record<string, string> = {};
    let hasMeasurementValues = false;
    for (const [k, v] of Object.entries(rawMeasurements)) {
      const cleanKey = k.trim().slice(0, 40);
      if (!cleanKey || cleanKey === 'unit') continue;
      const val = String(v ?? '').trim().slice(0, 60);
      if (val) {
        cleanMeasurements[cleanKey] = val;
        hasMeasurementValues = true;
      }
    }
    if (hasMeasurementValues) {
      cleanMeasurements.unit = measurementUnit;
    }

    const dressType = String(b.dressType || 'Your Design, We Stitch').trim().slice(0, 120);
    const description =
      explicitDesc ||
      anyChanges ||
      clothDetails ||
      'Custom dress enquiry submitted via Create Your Own Design (+).';

    const config = getFashionExperienceConfig();
    const estimatedBasePrice = 0;
    const estimatedDeliveryDays = Number(config.customStitchingEstimatedDays) || 10;
    const requestNumber = generateCustomDesignRequestNumber();
    const requestUserId = resolveDirectOrderUserId(req.user);

    const info = db
      .prepare(
        `INSERT INTO custom_design_requests (
          request_number, user_id, customer_name, customer_email, customer_phone,
          dress_type, fabric_preference, color_preference, description,
          reference_images_json, measurements_json, special_instructions,
          estimated_base_price, estimated_delivery_days, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Review')`
      )
      .run(
        requestNumber,
        requestUserId,
        customerName,
        customerEmail,
        phoneNorm ? phoneNorm.e164 : customerPhoneRaw,
        dressType,
        clothDetails,
        colorPreference,
        description,
        JSON.stringify(safeImages),
        JSON.stringify(cleanMeasurements),
        anyChanges,
        estimatedBasePrice,
        estimatedDeliveryDays
      );

    const created = db
      .prepare(`SELECT * FROM custom_design_requests WHERE id = ?`)
      .get(Number(info.lastInsertRowid)) as Record<string, unknown>;
    res.status(201).json({ request: mapCustomDesignRequest(created) });
  });

  // ==================== STITCH MY DRESS MARKETPLACE: PUBLIC, CUSTOMER, TAILOR & ADMIN ====================

  // Public storefront: STRICTLY Admin-approved AND active tailor designs with search, category & price sorting
  app.get('/api/tailor-designs', (req: Request, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
    const department = typeof req.query.department === 'string' ? req.query.department.trim() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort.trim() : 'newest';

    const conditions: string[] = [`approval_status = 'approved'`, `is_active = 1`];
    const params: Array<string | number> = [];

    if (department === 'Womens' || department === 'Mens') {
      conditions.push(`department = ?`);
      params.push(department);
    }
    if (category && category !== 'all') {
      conditions.push(`(LOWER(category_name) = ? OR LOWER(dress_type) = ?)`);
      params.push(category, category);
    }
    if (search) {
      const q = `%${search}%`;
      conditions.push(
        `(LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(fabric_type) LIKE ? OR LOWER(fabric_info) LIKE ? OR LOWER(dress_type) LIKE ? OR LOWER(category_name) LIKE ? OR LOWER(tailor_name) LIKE ?)`
      );
      params.push(q, q, q, q, q, q, q);
    }

    const orderBy =
      sort === 'price_asc'
        ? `COALESCE(NULLIF(total_price, 0), COALESCE(fabric_price, starting_price, 0) + COALESCE(stitching_charges, 0)) ASC, id DESC`
        : sort === 'price_desc'
          ? `COALESCE(NULLIF(total_price, 0), COALESCE(fabric_price, starting_price, 0) + COALESCE(stitching_charges, 0)) DESC, id DESC`
          : `id DESC`;

    const rows = db
      .prepare(`SELECT * FROM tailor_designs WHERE ${conditions.join(' AND ')} ORDER BY ${orderBy}`)
      .all(...params) as Array<Record<string, unknown>>;

    res.json({ designs: rows.map((r) => mapTailorDesign(r)) });
  });

  // Customer: view ONLY own Stitch My Dress requests (never exposes Admin internalNotes)
  const listCustomerStitchRequests = (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT b.*,
                td.design_code AS design_code,
                td.title AS design_title,
                td.description AS design_description,
                COALESCE(NULLIF(td.category_name, ''), td.dress_type) AS dress_category,
                td.images_json AS design_images_json,
                td.fabric_info AS fabric_details,
                td.stitching_details AS stitching_details,
                td.tailor_name AS tailor_name
         FROM tailor_design_bookings b
         JOIN tailor_designs td ON td.id = b.tailor_design_id
         WHERE b.user_id = ?
         ORDER BY b.id DESC`
      )
      .all(req.user!.id) as Array<Record<string, unknown>>;
    const mapped = rows.map((r) => mapTailorDesignBooking(r, { includeAdminFields: false }));
    res.json({ bookings: mapped, requests: mapped });
  };
  app.get('/api/customer/tailor-design-bookings', requireAuth, listCustomerStitchRequests);
  app.get('/api/customer/stitch-requests', requireAuth, listCustomerStitchRequests);

  const STITCH_ORDER_CONFIRMATION_MESSAGE = [
    'Your Request Has Been Submitted!',
    '',
    'Thank you for choosing ZENZE!',
    '',
    'Our ZENZE Customer Care team will contact you within 12 hours to discuss your dress order and confirm the details.',
    '',
    'Please wait for our call.',
  ].join('\n');

  const ALLOWED_STITCH_SIZES = new Set(['S', 'M', 'L', 'XL', 'XXL']);

  // Customer: submit "Order" stitching request (creates request only — NO order creation or payment collection)
  const createCustomerStitchRequest = (req: AuthenticatedRequest, res: Response) => {
    const b = (req.body || {}) as Record<string, unknown>;
    const tailorDesignId = Number(b.tailorDesignId);
    if (!Number.isInteger(tailorDesignId) || tailorDesignId <= 0) {
      res.status(400).json({ error: 'Valid dress design selection is required.' });
      return;
    }

    const designRow = db
      .prepare(`SELECT * FROM tailor_designs WHERE id = ? AND approval_status = 'approved' AND is_active = 1`)
      .get(tailorDesignId) as Record<string, unknown> | undefined;

    if (!designRow) {
      res.status(404).json({ error: 'Selected stitching dress design is not available.' });
      return;
    }

    // Validate required customer contact & request fields
    const fullName = String(b.fullName ?? b.customerName ?? '').trim();
    if (fullName.length < 2 || fullName.length > 120) {
      res.status(400).json({ error: 'Please enter a valid Full Name (at least 2 characters).' });
      return;
    }

    const rawAge = Number(b.age);
    if (!Number.isInteger(rawAge) || rawAge < 1 || rawAge > 120) {
      res.status(400).json({ error: 'Please enter a valid Age between 1 and 120.' });
      return;
    }

    const rawPhone = String(b.phone ?? b.customerPhone ?? '').trim();
    const phoneNorm = normalizePhoneNumber(rawPhone);
    if (!phoneNorm.valid) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }

    const email = String(b.email ?? b.customerEmail ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 160) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const rawSelectedSize = String(b.selectedSize ?? b.size ?? '').trim().toUpperCase();
    if (rawSelectedSize && !ALLOWED_STITCH_SIZES.has(rawSelectedSize)) {
      res.status(400).json({ error: 'Size must be one of S, M, L, XL, XXL, or left unselected.' });
      return;
    }
    const selectedSize = rawSelectedSize;

    const requestUserId = resolveDirectOrderUserId(req.user);
    const clientRequestKey = String(b.clientRequestKey || '').trim().slice(0, 80);
    if (clientRequestKey) {
      const existingByKey = db
        .prepare(
          `SELECT bk.*,
                  td.design_code AS design_code,
                  td.title AS design_title,
                  td.description AS design_description,
                  COALESCE(NULLIF(td.category_name, ''), td.dress_type) AS dress_category,
                  td.images_json AS design_images_json,
                  td.fabric_info AS fabric_details,
                  td.stitching_details AS stitching_details,
                  td.tailor_name AS tailor_name
           FROM tailor_design_bookings bk
           JOIN tailor_designs td ON td.id = bk.tailor_design_id
           WHERE bk.user_id = ? AND bk.client_request_key = ?
           LIMIT 1`
        )
        .get(requestUserId, clientRequestKey) as Record<string, unknown> | undefined;

      if (existingByKey) {
        const mappedExisting = mapTailorDesignBooking(existingByKey, { includeAdminFields: false });
        res.status(200).json({
          booking: mappedExisting,
          request: mappedExisting,
          deduplicated: true,
          message: STITCH_ORDER_CONFIRMATION_MESSAGE,
        });
        return;
      }
    }

    // Prevent duplicate accidental submissions while an active open request already exists
    const duplicateRow = (req.user?.id
      ? db
          .prepare(
            `SELECT id, booking_number, status
             FROM tailor_design_bookings
             WHERE user_id = ?
               AND tailor_design_id = ?
               AND converted_order_id IS NULL
               AND status IN ('New Request', 'Contact Pending', 'Contacted', 'Discussion in Progress', 'Confirmed', 'Order Confirmed')
             ORDER BY id DESC
             LIMIT 1`
          )
          .get(requestUserId, tailorDesignId)
      : db
          .prepare(
            `SELECT id, booking_number, status
             FROM tailor_design_bookings
             WHERE (LOWER(customer_email) = ? OR customer_phone = ?)
               AND tailor_design_id = ?
               AND converted_order_id IS NULL
               AND status IN ('New Request', 'Contact Pending', 'Contacted', 'Discussion in Progress', 'Confirmed', 'Order Confirmed')
             ORDER BY id DESC
             LIMIT 1`
          )
          .get(email, rawPhone, tailorDesignId)) as { id: number; booking_number: string; status: string } | undefined;

    if (duplicateRow) {
      res.status(409).json({
        error: `You already have an active request (${duplicateRow.booking_number}) for this design. Our ZENZE Customer Care team will contact you shortly.`,
        existingRequestId: Number(duplicateRow.id),
      });
      return;
    }

    const rawUnit = String(b.measurementUnit ?? '').trim().toLowerCase();
    const rawMeasurements =
      b.measurements && typeof b.measurements === 'object'
        ? (b.measurements as Record<string, unknown>)
        : {};
    const inferredUnit = String(rawMeasurements.unit ?? '').trim().toLowerCase();
    const measurementUnit: 'in' | 'cm' =
      rawUnit === 'cm' || inferredUnit === 'cm' ? 'cm' : 'in';

    const REQUIRED_MEASUREMENT_KEYS = [
      'chest',
      'waist',
      'hips',
      'shoulder',
      'sleeveLength',
      'dressLength',
      'armhole',
    ] as const;

    const MEASUREMENT_BOUNDS: Record<string, { label: string; minIn: number; maxIn: number; minCm: number; maxCm: number }> = {
      chest: { label: 'Bust / Chest', minIn: 18, maxIn: 62, minCm: 46, maxCm: 158 },
      underbust: { label: 'Underbust', minIn: 18, maxIn: 58, minCm: 46, maxCm: 147 },
      upperWaist: { label: 'Upper Waist', minIn: 17, maxIn: 58, minCm: 43, maxCm: 147 },
      waist: { label: 'Waist', minIn: 16, maxIn: 58, minCm: 40, maxCm: 148 },
      hips: { label: 'Hips', minIn: 20, maxIn: 68, minCm: 50, maxCm: 173 },
      shoulder: { label: 'Shoulder', minIn: 9, maxIn: 24, minCm: 23, maxCm: 61 },
      sleeveLength: { label: 'Sleeve Length', minIn: 3, maxIn: 32, minCm: 8, maxCm: 81 },
      dressLength: { label: 'Dress Length', minIn: 16, maxIn: 68, minCm: 40, maxCm: 173 },
      armhole: { label: 'Armhole', minIn: 9, maxIn: 28, minCm: 23, maxCm: 71 },
    };

    const cleanMeasurements: Record<string, string> = {};
    let hasManualMeasurements = false;
    for (const [k, v] of Object.entries(rawMeasurements)) {
      const cleanKey = k.trim().slice(0, 40);
      if (!cleanKey || cleanKey === 'unit') continue;
      const val = String(v ?? '').trim();
      if (!val) continue;
      const bound = MEASUREMENT_BOUNDS[cleanKey];
      if (bound) {
        const num = Number(val);
        if (!/^\d+(\.\d{1,2})?$/.test(val) || !Number.isFinite(num)) {
          res.status(400).json({ error: `Enter a valid number for ${bound.label}.` });
          return;
        }
        const min = measurementUnit === 'in' ? bound.minIn : bound.minCm;
        const max = measurementUnit === 'in' ? bound.maxIn : bound.maxCm;
        if (num < min || num > max) {
          res.status(400).json({
            error: `${bound.label} must be between ${min} and ${max} ${measurementUnit}.`,
          });
          return;
        }
        cleanMeasurements[cleanKey] = String(Number(num.toFixed(2)));
        hasManualMeasurements = true;
      } else {
        cleanMeasurements[cleanKey] = val.slice(0, 60);
        hasManualMeasurements = true;
      }
    }

    if (b.requireManualMeasurements === true) {
      const missingKey = REQUIRED_MEASUREMENT_KEYS.find((k) => !cleanMeasurements[k]);
      if (missingKey) {
        res.status(400).json({
          error: `Please provide your ${MEASUREMENT_BOUNDS[missingKey].label} measurement before confirming.`,
        });
        return;
      }
    }

    if (hasManualMeasurements) {
      cleanMeasurements.unit = measurementUnit;
    }

    const rawAddr =
      b.deliveryAddress && typeof b.deliveryAddress === 'object'
        ? (b.deliveryAddress as Record<string, unknown>)
        : {};
    const cleanAddress = {
      fullName: String(rawAddr.fullName || fullName).trim().slice(0, 120),
      phone: String(rawAddr.phone || rawPhone).trim().slice(0, 30),
      line1: String(rawAddr.line1 || '').trim().slice(0, 200),
      line2: String(rawAddr.line2 || '').trim().slice(0, 200),
      city: String(rawAddr.city || '').trim().slice(0, 80),
      state: String(rawAddr.state || '').trim().slice(0, 80),
      pincode: String(rawAddr.pincode || '').trim().slice(0, 20),
    };

    const fabricPriceSnap = Math.max(
      0,
      Number(designRow.fabric_price ?? designRow.starting_price ?? 0)
    );
    const stitchingPriceSnap = Math.max(0, Number(designRow.stitching_charges || 0));
    const quotedTotal =
      Number(designRow.total_price || 0) > 0
        ? Number(designRow.total_price)
        : fabricPriceSnap + stitchingPriceSnap;

    const isDesignTasksEnabled = Boolean(designRow.tasks_enabled);
    const rawDesignSpecial = designRow.task_completion_price;
    const parsedDesignSpecial =
      rawDesignSpecial !== null && rawDesignSpecial !== undefined && Number(rawDesignSpecial) > 0
        ? Number(rawDesignSpecial)
        : null;
    const requestedPricingMode =
      b.pricingMode === 'task_completion' || b.useSpecialPrice === true ? 'task_completion' : 'normal';
    const taskSessionKeyInput = String(b.taskSessionKey || req.headers['x-zenze-task-session'] || '').trim();

    if (!isDesignTasksEnabled && requestedPricingMode === 'task_completion') {
      res.status(403).json({
        error: 'Tasks & Games special request pricing is disabled for this design.',
      });
      return;
    }

    let finalQuotedPrice = quotedTotal;
    let verifiedPricingMode: 'normal' | 'task_completion' = 'normal';
    let specialPriceSnapshot: number | null =
      isDesignTasksEnabled && parsedDesignSpecial !== null ? parsedDesignSpecial : null;
    let verifiedSessionKey = '';

    if (isDesignTasksEnabled && requestedPricingMode === 'task_completion') {
      if (!taskSessionKeyInput) {
        res.status(403).json({
          error: 'Complete all 5 assigned Mystery Game levels before requesting this design at the special price.',
        });
        return;
      }
      const taskSess = buildTailorDesignMysterySessionResponse({
        designRow,
        sessionKey: taskSessionKeyInput,
        userId: req.user?.id ?? null,
      });
      if (
        !taskSess.unlockedSpecialPrice ||
        taskSess.specialPrice === null ||
        taskSess.specialPrice <= 0 ||
        taskSess.specialPrice >= quotedTotal
      ) {
        res.status(403).json({
          error: 'Special Mystery Game price has not been unlocked yet. Complete all 5 assigned Mystery Game levels first.',
        });
        return;
      }
      finalQuotedPrice = taskSess.specialPrice;
      verifiedPricingMode = 'task_completion';
      specialPriceSnapshot = taskSess.specialPrice;
      verifiedSessionKey = taskSess.sessionKey;
    }

    let designImageSnapshot = '';
    try {
      const parsedDesignImgs = JSON.parse(String(designRow.images_json || '[]')) as unknown[];
      if (Array.isArray(parsedDesignImgs) && parsedDesignImgs.length > 0) {
        designImageSnapshot = String(parsedDesignImgs[0] || '');
      }
    } catch {
      designImageSnapshot = '';
    }

    const estimatedDeliveryDays = Math.max(1, Number(designRow.estimated_delivery_days || 10));
    const bookingNumber = generateTailorBookingNumber();

    const designAcceptsCustomColors = Boolean(designRow.custom_colors_accepted);
    const customColorRequested = Boolean(b.customColorRequested);
    const customColorDescription = String(b.customColorDescription || '').trim().slice(0, 300);
    const colorReferenceImages = Array.isArray(b.colorReferenceImages)
      ? b.colorReferenceImages
          .map((u) => String(u || '').trim())
          .filter((u) => u && isSafeAssetOrUploadUrl(u))
          .slice(0, 6)
      : [];

    if ((customColorRequested || colorReferenceImages.length > 0) && !designAcceptsCustomColors) {
      res.status(400).json({
        error: 'Custom colour requests are not accepted for this design. Please select from the available colours.',
      });
      return;
    }

    const designTailorNotesSnapshot = [
      String(designRow.tailor_notes || '').trim(),
      String(designRow.design_limitations || '').trim()
        ? `Limitations: ${String(designRow.design_limitations).trim()}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 3000);

    const designStitchingNotesSnapshot = [
      String(designRow.stitching_type || '').trim()
        ? `Stitching Type: ${String(designRow.stitching_type).trim()}`
        : '',
      String(designRow.double_stitching_locations || '').trim()
        ? `Double Stitching: ${String(designRow.double_stitching_locations).trim()}`
        : '',
      String(designRow.special_stitching_instructions || '').trim()
        ? `Special Instructions: ${String(designRow.special_stitching_instructions).trim()}`
        : '',
      String(designRow.extra_care_areas || '').trim()
        ? `Extra Care Areas: ${String(designRow.extra_care_areas).trim()}`
        : '',
      String(designRow.stitching_details || '').trim(),
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 3000);

    const resolvedColorPref = customColorRequested
      ? (customColorDescription || String(b.colorPreference || 'Custom Colour Request')).trim().slice(0, 120)
      : String(b.colorPreference || '').trim().slice(0, 120);

    const info = db
      .prepare(
        `INSERT INTO tailor_design_bookings (
          booking_number, tailor_design_id, tailor_staff_id, tailor_name_snapshot, design_title_snapshot,
          design_image_snapshot, user_id, customer_name, customer_age, customer_email, customer_phone,
          selected_size, color_preference, fabric_preference,
          color_reference_images_json, custom_color_requested, custom_color_description,
          design_tailor_notes_snapshot, design_stitching_notes_snapshot,
          measurements_json, special_instructions,
          delivery_address_json, required_date,
          fabric_price_snapshot, stitching_price_snapshot, quoted_price_snapshot, total_price,
          tasks_enabled_snapshot, pricing_mode, special_price_snapshot, task_session_key,
          estimated_delivery_days, client_request_key, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New Request')`
      )
      .run(
        bookingNumber,
        tailorDesignId,
        designRow.tailor_staff_id ? Number(designRow.tailor_staff_id) : null,
        String(designRow.tailor_name || ''),
        String(designRow.title || ''),
        designImageSnapshot,
        requestUserId,
        fullName,
        rawAge,
        email,
        rawPhone,
        selectedSize,
        resolvedColorPref,
        String(b.fabricPreference || '').trim().slice(0, 120),
        JSON.stringify(colorReferenceImages),
        customColorRequested ? 1 : 0,
        customColorDescription,
        designTailorNotesSnapshot,
        designStitchingNotesSnapshot,
        JSON.stringify(cleanMeasurements),
        String(b.specialInstructions || '').trim().slice(0, 1000),
        JSON.stringify(cleanAddress),
        String(b.requiredDate || '').trim().slice(0, 40),
        fabricPriceSnap,
        stitchingPriceSnap,
        finalQuotedPrice,
        finalQuotedPrice,
        isDesignTasksEnabled ? 1 : 0,
        verifiedPricingMode,
        specialPriceSnapshot,
        verifiedSessionKey,
        estimatedDeliveryDays,
        clientRequestKey
      );

    const created = db
      .prepare(
        `SELECT bk.*,
                td.design_code AS design_code,
                td.title AS design_title,
                td.description AS design_description,
                COALESCE(NULLIF(td.category_name, ''), td.dress_type) AS dress_category,
                td.images_json AS design_images_json,
                td.fabric_info AS fabric_details,
                td.stitching_details AS stitching_details,
                td.tailor_notes AS design_tailor_notes,
                td.tailor_name AS tailor_name
         FROM tailor_design_bookings bk
         JOIN tailor_designs td ON td.id = bk.tailor_design_id
         WHERE bk.id = ?`
      )
      .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

    const mapped = mapTailorDesignBooking(created, { includeAdminFields: false });
    res.status(201).json({
      booking: mapped,
      request: mapped,
      message: STITCH_ORDER_CONFIRMATION_MESSAGE,
    });
  };
  app.post('/api/customer/tailor-design-bookings', optionalAuth, createCustomerStitchRequest);
  app.post('/api/customer/stitch-requests', optionalAuth, createCustomerStitchRequest);

  // Admin Fashion Experience Configuration & Section Manager
  app.get('/api/admin/fashion-experience', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({
      config: getFashionExperienceConfig(),
      sections: listFashionSections(false),
    });
  });

  app.put('/api/admin/fashion-experience', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const config = saveFashionExperienceConfig(req.body as Record<string, unknown>);
    res.json({ config });
  });

  app.get('/api/admin/fashion-sections', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ sections: listFashionSections(false) });
  });

  app.put('/api/admin/fashion-sections/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM fashion_sections WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Fashion section not found.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    db.prepare(
      `UPDATE fashion_sections
       SET title = ?, subtitle = ?, is_active = ?, display_order = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      b.title !== undefined ? String(b.title).trim() || String(existing.title) : String(existing.title),
      b.subtitle !== undefined ? String(b.subtitle).trim() : String(existing.subtitle),
      b.isActive === undefined ? Number(existing.is_active) : b.isActive ? 1 : 0,
      b.displayOrder !== undefined ? Math.max(1, Number(b.displayOrder) || 1) : Number(existing.display_order),
      id
    );
    res.json({ sections: listFashionSections(false) });
  });

  app.patch('/api/admin/fashion-sections/reorder', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const orderedIds = Array.isArray((req.body as { orderedIds?: unknown[] })?.orderedIds)
      ? ((req.body as { orderedIds: unknown[] }).orderedIds
          .map((x) => Number(x))
          .filter((n) => Number.isInteger(n) && n > 0))
      : [];
    if (orderedIds.length === 0) {
      res.status(400).json({ error: 'orderedIds array is required.' });
      return;
    }
    const stmt = db.prepare(`UPDATE fashion_sections SET display_order = ?, updated_at = datetime('now') WHERE id = ?`);
    orderedIds.forEach((secId, idx) => {
      stmt.run(idx + 1, secId);
    });
    res.json({ sections: listFashionSections(false) });
  });

  // Admin & Stitching Staff Custom Design Submissions (Service 2)
  app.get(
    '/api/admin/custom-designs',
    requirePermission(['stitching.view', 'stitching.update_progress', 'products.create']),
    (_req: AuthenticatedRequest, res: Response) => {
      const rows = db
        .prepare(`SELECT * FROM custom_design_requests ORDER BY id DESC`)
        .all() as Array<Record<string, unknown>>;
      res.json({ requests: rows.map(mapCustomDesignRequest) });
    }
  );

  app.put(
    '/api/admin/custom-designs/:id',
    requirePermission(['stitching.update_progress', 'products.edit']),
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const existing = db.prepare(`SELECT * FROM custom_design_requests WHERE id = ?`).get(id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Custom design request not found.' });
        return;
      }
      const b = req.body as Record<string, unknown>;
      const validStatuses: CustomDesignRequestStatus[] = [
        'Pending Review',
        'Quoted',
        'Approved',
        'Rejected',
        'In Stitching',
        'Completed',
      ];
      const nextStatus = validStatuses.includes(String(b.status) as CustomDesignRequestStatus)
        ? String(b.status)
        : String(existing.status);
      const nextQuotedPrice =
        b.quotedPrice !== undefined && b.quotedPrice !== null && b.quotedPrice !== ''
          ? Math.max(0, Number(b.quotedPrice))
          : existing.quoted_price === null
            ? null
            : Number(existing.quoted_price);
      const nextDays =
        b.estimatedDeliveryDays !== undefined
          ? Math.max(1, Math.round(Number(b.estimatedDeliveryDays) || 10))
          : Number(existing.estimated_delivery_days || 10);

      db.prepare(
        `UPDATE custom_design_requests
         SET status = ?, quoted_price = ?, estimated_delivery_days = ?, admin_notes = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        nextStatus,
        nextQuotedPrice,
        nextDays,
        b.adminNotes !== undefined ? String(b.adminNotes) : String(existing.admin_notes || ''),
        id
      );

      const updated = db
        .prepare(`SELECT * FROM custom_design_requests WHERE id = ?`)
        .get(id) as Record<string, unknown>;
      res.json({ request: mapCustomDesignRequest(updated) });
    }
  );

  // ==================== TAILOR STUDIO APIs (OWN DESIGNS ONLY — NO CUSTOMER PII) ====================

  const requireTailorPortalAccess = (req: AuthenticatedRequest, res: Response, next: () => void) => {
    const allowed: PermissionKey[] = [
      'tailor.manage_own_designs',
      'products.create',
      'products.edit',
      'stitching.view',
      'stitching.update_progress',
    ];
    return requirePermission(allowed)(req, res, () => {
      if (req.user!.role !== 'admin' && !req.user!.staffId) {
        res.status(403).json({ error: 'Registered tailor account is required.' });
        return;
      }
      next();
    });
  };

  // Tailor / Stitching Design media upload (strict MIME + magic bytes + 500 MB streaming + legacy base64)
  app.post('/api/tailor/upload-image', requireTailorPortalAccess, async (req: AuthenticatedRequest, res: Response) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentType.includes('application/json')) {
      const saved = handleLegacyBase64ImageUpload(req, res, {
        prefix: 'td',
        defaultFileName: 'tailor',
        allowedKind: 'image_or_video',
      });
      if (saved) {
        recordMediaAttachmentSafe({
          userId: req.user?.id ?? null,
          uploaderRole: req.user?.role ?? 'tailor',
          category: 'tailor_design_media',
          storageBucket: 'product-media',
          storagePath: saved.storedFilename,
          url: saved.url,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          mediaType: saved.mediaType,
          fileSize: saved.fileSize,
        });
        res.status(201).json({
          url: saved.url,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          mediaType: saved.mediaType,
          fileSize: saved.fileSize,
        });
      }
      return;
    }
    const saved = await handleDirectBinaryUpload(req, res, {
      allowedKind: 'image_or_video',
      prefix: `td-${String(req.headers['x-file-name'] || 'tailor').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'tailor'}`,
      defaultFileName: 'tailor',
    });
    if (saved) {
      recordMediaAttachmentSafe({
        userId: req.user?.id ?? null,
        uploaderRole: req.user?.role ?? 'tailor',
        category: 'tailor_design_media',
        storageBucket: 'product-media',
        storagePath: saved.storedFilename,
        url: saved.url,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        mediaType: saved.mediaType,
        fileSize: saved.fileSize,
      });
      res.status(201).json({
        url: saved.url,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        mediaType: saved.mediaType,
        fileSize: saved.fileSize,
      });
    }
  });

  // Tailor: list ONLY own submitted designs (Admin sees all)
  app.get('/api/tailor/designs', requireTailorPortalAccess, (req: AuthenticatedRequest, res: Response) => {
    if (req.user!.role === 'admin') {
      const rows = db.prepare(`SELECT * FROM tailor_designs ORDER BY id DESC`).all() as Array<Record<string, unknown>>;
      res.json({ designs: rows.map((r) => mapTailorDesign(r)) });
      return;
    }
    const rows = db
      .prepare(`SELECT * FROM tailor_designs WHERE tailor_staff_id = ? ORDER BY id DESC`)
      .all(Number(req.user!.staffId)) as Array<Record<string, unknown>>;
    res.json({ designs: rows.map((r) => mapTailorDesign(r)) });
  });

  const validateAndNormalizeDesignInput = (b: Record<string, unknown>, existing?: Record<string, unknown>) => {
    const title = b.title !== undefined ? String(b.title).trim() : String(existing?.title || '').trim();
    if (!title || title.length < 2) {
      return { error: 'Design name / title is required.' } as const;
    }
    const rawCategory = b.categoryName !== undefined
      ? String(b.categoryName).trim()
      : b.dressType !== undefined
        ? String(b.dressType).trim()
        : String(existing?.category_name || existing?.dress_type || '').trim();
    if (!rawCategory) {
      return { error: 'Dress category is required.' } as const;
    }
    const fabricType = b.fabricType !== undefined ? String(b.fabricType).trim() : String(existing?.fabric_type || '').trim();
    const fabricInfo = b.fabricInfo !== undefined ? String(b.fabricInfo).trim() : String(existing?.fabric_info || '').trim();
    const fabricAvailability =
      b.fabricAvailability !== undefined
        ? String(b.fabricAvailability).trim() || 'In Stock'
        : String(existing?.fabric_availability || 'In Stock');
    const stitchingDetails =
      b.stitchingDetails !== undefined
        ? String(b.stitchingDetails).trim()
        : String(existing?.stitching_details || '').trim();
    const description =
      b.description !== undefined ? String(b.description).trim() : String(existing?.description || '').trim();
    const otherDetails =
      b.otherDetails !== undefined ? String(b.otherDetails).trim() : String(existing?.other_details || '').trim();

    const rawFabricPrice =
      b.fabricPrice !== undefined
        ? Number(b.fabricPrice)
        : b.startingPrice !== undefined
          ? Number(b.startingPrice)
          : Number(existing?.fabric_price ?? existing?.starting_price ?? 0);
    const rawStitchingPrice =
      b.stitchingCharges !== undefined
        ? Number(b.stitchingCharges)
        : Number(existing?.stitching_charges ?? 0);

    if (!Number.isFinite(rawFabricPrice) || rawFabricPrice < 0) {
      return { error: 'Fabric price must be a non-negative number.' } as const;
    }
    if (!Number.isFinite(rawStitchingPrice) || rawStitchingPrice < 0) {
      return { error: 'Stitching price must be a non-negative number.' } as const;
    }

    const fabricPrice = Math.round(rawFabricPrice * 100) / 100;
    const stitchingCharges = Math.round(rawStitchingPrice * 100) / 100;
    const computedTotal = Math.round((fabricPrice + stitchingCharges) * 100) / 100;
    let totalPrice = computedTotal;
    if (b.totalPrice !== undefined && b.totalPrice !== null && b.totalPrice !== '') {
      const explicitTotal = Number(b.totalPrice);
      if (!Number.isFinite(explicitTotal) || explicitTotal < 0) {
        return { error: 'Total quoted price must be a non-negative number.' } as const;
      }
      totalPrice = Math.round(explicitTotal * 100) / 100;
    } else if (existing && b.fabricPrice === undefined && b.startingPrice === undefined && b.stitchingCharges === undefined) {
      totalPrice = Number(existing.total_price || computedTotal);
    }

    if (totalPrice <= 0) {
      return { error: 'Total quoted price must be greater than ₹0.' } as const;
    }

    const rawDays =
      b.estimatedDeliveryDays !== undefined
        ? Number(b.estimatedDeliveryDays)
        : Number(existing?.estimated_delivery_days || 10);
    if (!Number.isFinite(rawDays) || rawDays < 1 || rawDays > 180) {
      return { error: 'Estimated preparation time must be between 1 and 180 days.' } as const;
    }
    const estimatedDeliveryDays = Math.round(rawDays);

    let images: string[] = [];
    if (Array.isArray(b.images)) {
      images = b.images
        .map((u) => String(u || '').trim())
        .filter((u) => u && isSafeAssetOrUploadUrl(u))
        .slice(0, 8);
    } else if (existing) {
      try {
        images = JSON.parse(String(existing.images_json || '[]')) as string[];
      } catch {
        images = [];
      }
    }

    const department =
      b.department === 'Mens'
        ? 'Mens'
        : b.department === 'Womens'
          ? 'Womens'
          : existing?.department === 'Mens'
            ? 'Mens'
            : 'Womens';

    let availableColors: Array<{ name: string; hex?: string; imageUrl?: string }> = [];
    if (Array.isArray(b.availableColors)) {
      availableColors = b.availableColors
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => {
          const name = String(c.name || '').trim().slice(0, 60);
          const rawHex = typeof c.hex === 'string' ? c.hex.trim() : '';
          const hex = /^#[0-9A-Fa-f]{6}$/.test(rawHex) ? rawHex : undefined;
          const rawImg = typeof c.imageUrl === 'string' ? c.imageUrl.trim() : '';
          const imageUrl = rawImg && isSafeAssetOrUploadUrl(rawImg) ? rawImg : undefined;
          return { name, hex, imageUrl };
        })
        .filter((c) => Boolean(c.name))
        .slice(0, 24);
    } else if (existing) {
      try {
        const parsed = JSON.parse(String(existing.available_colors_json || '[]')) as unknown[];
        if (Array.isArray(parsed)) {
          availableColors = parsed as Array<{ name: string; hex?: string; imageUrl?: string }>;
        }
      } catch {
        availableColors = [];
      }
    }

    const pickStr = (key: string, dbCol: string, maxLen: number) =>
      (b[key] !== undefined ? String(b[key] || '').trim() : String(existing?.[dbCol] || '').trim()).slice(0, maxLen);

    return {
      title: title.slice(0, 140),
      categoryName: rawCategory.slice(0, 80),
      dressType: (b.dressType !== undefined ? String(b.dressType).trim() : rawCategory).slice(0, 80),
      department,
      fabricType: fabricType.slice(0, 120),
      fabricInfo: fabricInfo.slice(0, 400),
      fabricAvailability: fabricAvailability.slice(0, 80),
      stitchingDetails: stitchingDetails.slice(0, 600),
      description: description.slice(0, 1500),
      otherDetails: otherDetails.slice(0, 600),
      fabricPrice,
      stitchingCharges,
      totalPrice,
      estimatedDeliveryDays,
      customizationAvailable:
        b.customizationAvailable !== undefined
          ? Boolean(b.customizationAvailable)
          : existing
            ? Boolean(existing.customization_available)
            : true,
      images,
      availableColors,
      customColorsAccepted:
        b.customColorsAccepted !== undefined
          ? Boolean(b.customColorsAccepted)
          : Boolean(existing?.custom_colors_accepted),
      doubleStitchingLocations: pickStr('doubleStitchingLocations', 'double_stitching_locations', 800),
      stitchingType: pickStr('stitchingType', 'stitching_type', 600),
      specialStitchingInstructions: pickStr('specialStitchingInstructions', 'special_stitching_instructions', 1200),
      extraCareAreas: pickStr('extraCareAreas', 'extra_care_areas', 800),
      fabricQualityDescription: pickStr('fabricQualityDescription', 'fabric_quality_description', 1000),
      dupattaAvailability: pickStr('dupattaAvailability', 'dupatta_availability', 200),
      liningAvailability: pickStr('liningAvailability', 'lining_availability', 200),
      sleevesDetails: pickStr('sleevesDetails', 'sleeves_details', 400),
      neckDesignDetails: pickStr('neckDesignDetails', 'neck_design_details', 400),
      dressSpecificInfo: pickStr('dressSpecificInfo', 'dress_specific_info', 1000),
      tailorNotes: pickStr('tailorNotes', 'tailor_notes', 2000),
      designLimitations: pickStr('designLimitations', 'design_limitations', 1000),
      isActive:
        b.isActive !== undefined ? Boolean(b.isActive) : existing ? Boolean(existing.is_active) : true,
    } as const;
  };

  // Tailor: submit new design (always remains 'pending' until Admin approval)
  app.post('/api/tailor/designs', requireTailorPortalAccess, (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const parsed = validateAndNormalizeDesignInput(b);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const isAdmin = req.user!.role === 'admin';
    if (!isAdmin && (b.tasksEnabled !== undefined || b.taskCompletionPrice !== undefined)) {
      res.status(403).json({ error: 'Only Admin can configure Tasks & Games or special request pricing for tailor designs.' });
      return;
    }
    const staffRow = req.user!.staffId
      ? (db.prepare(`SELECT id, full_name FROM staff WHERE id = ?`).get(req.user!.staffId) as
          | { id: number; full_name: string }
          | undefined)
      : undefined;

    const tailorStaffId = isAdmin && b.tailorStaffId ? Number(b.tailorStaffId) : req.user!.staffId ?? null;
    let tailorName = isAdmin
      ? String(b.tailorName || staffRow?.full_name || req.user!.name || '').trim()
      : String(staffRow?.full_name || req.user!.name || '').trim();
    if (isAdmin && tailorStaffId && !b.tailorName) {
      const targetStaff = db.prepare(`SELECT full_name FROM staff WHERE id = ?`).get(tailorStaffId) as
        | { full_name: string }
        | undefined;
      if (targetStaff?.full_name) tailorName = targetStaff.full_name;
    }
    if (!tailorName) {
      res.status(400).json({ error: 'Tailor name is required.' });
      return;
    }

    const adminTasksEnabled = isAdmin && Boolean(b.tasksEnabled) ? 1 : 0;
    const adminTaskCompletionPrice =
      isAdmin &&
      b.taskCompletionPrice !== undefined &&
      b.taskCompletionPrice !== null &&
      b.taskCompletionPrice !== '' &&
      Number(b.taskCompletionPrice) > 0
        ? Math.round(Number(b.taskCompletionPrice))
        : null;
    if (adminTasksEnabled === 1 && (adminTaskCompletionPrice === null || adminTaskCompletionPrice <= 0 || adminTaskCompletionPrice >= parsed.totalPrice)) {
      res.status(400).json({
        error: 'When Tasks & Games is enabled, Special Request Price must be greater than ₹0 and lower than the normal total price.',
      });
      return;
    }

    const approvalStatus =
      isAdmin && ['pending', 'approved', 'rejected'].includes(String(b.approvalStatus))
        ? String(b.approvalStatus)
        : 'pending';
    const designCode = generateTailorDesignCode();

    const info = db
      .prepare(
        `INSERT INTO tailor_designs (
          design_code, title, tailor_staff_id, tailor_name, description,
          fabric_type, fabric_info, fabric_availability, stitching_details,
          department, dress_type, category_name,
          fabric_price, starting_price, stitching_charges, total_price,
          estimated_delivery_days, customization_available, other_details,
          images_json, approval_status, approval_notes, is_active,
          tasks_enabled, task_completion_price
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        designCode,
        parsed.title,
        tailorStaffId,
        tailorName,
        parsed.description,
        parsed.fabricType,
        parsed.fabricInfo,
        parsed.fabricAvailability,
        parsed.stitchingDetails,
        parsed.department,
        parsed.dressType,
        parsed.categoryName,
        parsed.fabricPrice,
        parsed.fabricPrice,
        parsed.stitchingCharges,
        parsed.totalPrice,
        parsed.estimatedDeliveryDays,
        parsed.customizationAvailable ? 1 : 0,
        parsed.otherDetails,
        JSON.stringify(parsed.images),
        approvalStatus,
        isAdmin ? String(b.approvalNotes || '') : '',
        parsed.isActive ? 1 : 0,
        adminTasksEnabled,
        adminTaskCompletionPrice
      );

    const created = db
      .prepare(`SELECT * FROM tailor_designs WHERE id = ?`)
      .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

    logStaffActivity({
      staffId: tailorStaffId,
      userId: req.user!.id,
      staffCode: req.user!.staffCode || '',
      roleKey: req.user!.jobRole || req.user!.role,
      eventType: 'tailor_design_created',
      summary: `Submitted design ${parsed.title} (${designCode}) for Admin approval.`,
    });

    res.status(201).json({ design: mapTailorDesign(created, { includeAdminFields: isAdmin }) });
  });

  // Tailor: edit ONLY own design (material edits by non-admin reset approval_status to 'pending')
  app.put('/api/tailor/designs/:id', requireTailorPortalAccess, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM tailor_designs WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }

    const isAdmin = req.user!.role === 'admin';
    if (!isAdmin && Number(existing.tailor_staff_id) !== Number(req.user!.staffId)) {
      res.status(403).json({ error: 'Forbidden: tailors can manage only their own submitted designs.' });
      return;
    }

    const b = req.body as Record<string, unknown>;
    if (!isAdmin && (b.tasksEnabled !== undefined || b.taskCompletionPrice !== undefined)) {
      res.status(403).json({ error: 'Only Admin can configure Tasks & Games or special request pricing for tailor designs.' });
      return;
    }
    const parsed = validateAndNormalizeDesignInput(b, existing);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const materialEdited =
      b.title !== undefined ||
      b.description !== undefined ||
      b.fabricType !== undefined ||
      b.fabricInfo !== undefined ||
      b.fabricAvailability !== undefined ||
      b.stitchingDetails !== undefined ||
      b.dressType !== undefined ||
      b.categoryName !== undefined ||
      b.department !== undefined ||
      b.fabricPrice !== undefined ||
      b.startingPrice !== undefined ||
      b.stitchingCharges !== undefined ||
      b.totalPrice !== undefined ||
      b.estimatedDeliveryDays !== undefined ||
      b.otherDetails !== undefined ||
      b.images !== undefined;

    let nextApprovalStatus = String(existing.approval_status);
    let nextApprovalNotes = String(existing.approval_notes || '');
    if (isAdmin) {
      if (['pending', 'approved', 'rejected'].includes(String(b.approvalStatus))) {
        nextApprovalStatus = String(b.approvalStatus);
      }
      if (b.approvalNotes !== undefined) {
        nextApprovalNotes = String(b.approvalNotes);
      }
    } else if (materialEdited) {
      nextApprovalStatus = 'pending';
    }

    db.prepare(
      `UPDATE tailor_designs SET
        title = ?, description = ?,
        fabric_type = ?, fabric_info = ?, fabric_availability = ?, stitching_details = ?,
        department = ?, dress_type = ?, category_name = ?,
        fabric_price = ?, starting_price = ?, stitching_charges = ?, total_price = ?,
        estimated_delivery_days = ?, customization_available = ?, other_details = ?,
        images_json = ?, approval_status = ?, approval_notes = ?, is_active = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      parsed.title,
      parsed.description,
      parsed.fabricType,
      parsed.fabricInfo,
      parsed.fabricAvailability,
      parsed.stitchingDetails,
      parsed.department,
      parsed.dressType,
      parsed.categoryName,
      parsed.fabricPrice,
      parsed.fabricPrice,
      parsed.stitchingCharges,
      parsed.totalPrice,
      parsed.estimatedDeliveryDays,
      parsed.customizationAvailable ? 1 : 0,
      parsed.otherDetails,
      JSON.stringify(parsed.images),
      nextApprovalStatus,
      nextApprovalNotes,
      parsed.isActive ? 1 : 0,
      id
    );

    const updated = db.prepare(`SELECT * FROM tailor_designs WHERE id = ?`).get(id) as Record<string, unknown>;
    res.json({ design: mapTailorDesign(updated) });
  });

  // Tailor: deactivate/reactivate ONLY own design without triggering re-approval
  app.patch(
    '/api/tailor/designs/:id/status',
    requireTailorPortalAccess,
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const existing = db.prepare(`SELECT * FROM tailor_designs WHERE id = ?`).get(id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Tailor design not found.' });
        return;
      }
      if (req.user!.role !== 'admin' && Number(existing.tailor_staff_id) !== Number(req.user!.staffId)) {
        res.status(403).json({ error: 'Forbidden: tailors can manage only their own submitted designs.' });
        return;
      }
      const nextActive = Boolean((req.body as { isActive?: boolean }).isActive) ? 1 : 0;
      db.prepare(`UPDATE tailor_designs SET is_active = ?, updated_at = datetime('now') WHERE id = ?`).run(
        nextActive,
        id
      );
      const updated = db.prepare(`SELECT * FROM tailor_designs WHERE id = ?`).get(id) as Record<string, unknown>;
      res.json({ design: mapTailorDesign(updated) });
    }
  );

  // ==================== ADMIN-ONLY TAILOR APPROVALS & STITCH MY DRESS REQUESTS ====================

  app.get('/api/admin/tailor-designs', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const approvalStatus = typeof req.query.approvalStatus === 'string' ? req.query.approvalStatus : '';
    const rows =
      approvalStatus && ['pending', 'approved', 'rejected'].includes(approvalStatus)
        ? (db
            .prepare(`SELECT * FROM tailor_designs WHERE approval_status = ? ORDER BY id DESC`)
            .all(approvalStatus) as Array<Record<string, unknown>>)
        : (db.prepare(`SELECT * FROM tailor_designs ORDER BY id DESC`).all() as Array<Record<string, unknown>>);
    res.json({ designs: rows.map((r) => mapTailorDesign(r, { includeAdminFields: true })) });
  });

  app.post('/api/admin/tailor-designs', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const parsed = validateAndNormalizeDesignInput(b);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const tailorStaffId = b.tailorStaffId ? Number(b.tailorStaffId) : null;
    let tailorName = String(b.tailorName || req.user!.name || '').trim();
    if (tailorStaffId && !tailorName) {
      const staffRow = db.prepare(`SELECT full_name FROM staff WHERE id = ?`).get(tailorStaffId) as
        | { full_name: string }
        | undefined;
      if (staffRow?.full_name) tailorName = staffRow.full_name;
    }
    if (!tailorName) {
      res.status(400).json({ error: 'Tailor name is required.' });
      return;
    }

    const tasksEnabled = Boolean(b.tasksEnabled) ? 1 : 0;
    const taskCompletionPrice =
      b.taskCompletionPrice !== undefined &&
      b.taskCompletionPrice !== null &&
      b.taskCompletionPrice !== '' &&
      Number(b.taskCompletionPrice) > 0
        ? Math.round(Number(b.taskCompletionPrice))
        : null;
    if (tasksEnabled === 1 && (taskCompletionPrice === null || taskCompletionPrice <= 0 || taskCompletionPrice >= parsed.totalPrice)) {
      res.status(400).json({
        error: 'When Tasks & Games is enabled, Special Request Price must be greater than ₹0 and lower than the normal total price.',
      });
      return;
    }

    const approvalStatus = ['pending', 'approved', 'rejected'].includes(String(b.approvalStatus))
      ? String(b.approvalStatus)
      : 'approved';
    const designCode = generateTailorDesignCode();

    const info = db
      .prepare(
        `INSERT INTO tailor_designs (
          design_code, title, tailor_staff_id, tailor_name, description,
          fabric_type, fabric_info, fabric_availability, stitching_details,
          department, dress_type, category_name,
          fabric_price, starting_price, stitching_charges, total_price,
          estimated_delivery_days, customization_available, other_details,
          images_json, approval_status, approval_notes, is_active,
          tasks_enabled, task_completion_price,
          available_colors_json, custom_colors_accepted,
          double_stitching_locations, stitching_type, special_stitching_instructions, extra_care_areas,
          fabric_quality_description, dupatta_availability, lining_availability,
          sleeves_details, neck_design_details, dress_specific_info,
          tailor_notes, design_limitations
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        designCode,
        parsed.title,
        tailorStaffId,
        tailorName,
        parsed.description,
        parsed.fabricType,
        parsed.fabricInfo,
        parsed.fabricAvailability,
        parsed.stitchingDetails,
        parsed.department,
        parsed.dressType,
        parsed.categoryName,
        parsed.fabricPrice,
        parsed.fabricPrice,
        parsed.stitchingCharges,
        parsed.totalPrice,
        parsed.estimatedDeliveryDays,
        parsed.customizationAvailable ? 1 : 0,
        parsed.otherDetails,
        JSON.stringify(parsed.images),
        approvalStatus,
        String(b.approvalNotes || ''),
        parsed.isActive ? 1 : 0,
        tasksEnabled,
        taskCompletionPrice,
        JSON.stringify(parsed.availableColors),
        parsed.customColorsAccepted ? 1 : 0,
        parsed.doubleStitchingLocations,
        parsed.stitchingType,
        parsed.specialStitchingInstructions,
        parsed.extraCareAreas,
        parsed.fabricQualityDescription,
        parsed.dupattaAvailability,
        parsed.liningAvailability,
        parsed.sleevesDetails,
        parsed.neckDesignDetails,
        parsed.dressSpecificInfo,
        parsed.tailorNotes,
        parsed.designLimitations
      );

    const created = db
      .prepare(`SELECT * FROM tailor_designs WHERE id = ?`)
      .get(Number(info.lastInsertRowid)) as Record<string, unknown>;
    res.status(201).json({ design: mapTailorDesign(created, { includeAdminFields: true }) });
  });

  app.put('/api/admin/tailor-designs/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM tailor_designs WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Tailor design not found.' });
      return;
    }

    const b = req.body as Record<string, unknown>;
    const parsed = validateAndNormalizeDesignInput(b, existing);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const nextTasksEnabled =
      b.tasksEnabled !== undefined ? (b.tasksEnabled ? 1 : 0) : Number(existing.tasks_enabled || 0);
    const nextTaskCompletionPrice =
      b.taskCompletionPrice !== undefined
        ? b.taskCompletionPrice !== null && b.taskCompletionPrice !== '' && Number(b.taskCompletionPrice) > 0
          ? Math.round(Number(b.taskCompletionPrice))
          : null
        : existing.task_completion_price !== null && existing.task_completion_price !== undefined
          ? Number(existing.task_completion_price)
          : null;

    if (nextTasksEnabled === 1 && (nextTaskCompletionPrice === null || nextTaskCompletionPrice <= 0 || nextTaskCompletionPrice >= parsed.totalPrice)) {
      res.status(400).json({
        error: 'When Tasks & Games is enabled, Special Request Price must be greater than ₹0 and lower than the normal total price.',
      });
      return;
    }

    const nextApprovalStatus = ['pending', 'approved', 'rejected'].includes(String(b.approvalStatus))
      ? String(b.approvalStatus)
      : String(existing.approval_status);
    const nextTailorName =
      b.tailorName !== undefined ? String(b.tailorName).trim() || String(existing.tailor_name) : String(existing.tailor_name);

    db.prepare(
      `UPDATE tailor_designs SET
        title = ?, tailor_name = ?, description = ?,
        fabric_type = ?, fabric_info = ?, fabric_availability = ?, stitching_details = ?,
        department = ?, dress_type = ?, category_name = ?,
        fabric_price = ?, starting_price = ?, stitching_charges = ?, total_price = ?,
        estimated_delivery_days = ?, customization_available = ?, other_details = ?,
        images_json = ?, approval_status = ?, approval_notes = ?, is_active = ?,
        tasks_enabled = ?, task_completion_price = ?,
        available_colors_json = ?, custom_colors_accepted = ?,
        double_stitching_locations = ?, stitching_type = ?, special_stitching_instructions = ?, extra_care_areas = ?,
        fabric_quality_description = ?, dupatta_availability = ?, lining_availability = ?,
        sleeves_details = ?, neck_design_details = ?, dress_specific_info = ?,
        tailor_notes = ?, design_limitations = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      parsed.title,
      nextTailorName,
      parsed.description,
      parsed.fabricType,
      parsed.fabricInfo,
      parsed.fabricAvailability,
      parsed.stitchingDetails,
      parsed.department,
      parsed.dressType,
      parsed.categoryName,
      parsed.fabricPrice,
      parsed.fabricPrice,
      parsed.stitchingCharges,
      parsed.totalPrice,
      parsed.estimatedDeliveryDays,
      parsed.customizationAvailable ? 1 : 0,
      parsed.otherDetails,
      JSON.stringify(parsed.images),
      nextApprovalStatus,
      b.approvalNotes !== undefined ? String(b.approvalNotes) : String(existing.approval_notes || ''),
      parsed.isActive ? 1 : 0,
      nextTasksEnabled,
      nextTaskCompletionPrice,
      JSON.stringify(parsed.availableColors),
      parsed.customColorsAccepted ? 1 : 0,
      parsed.doubleStitchingLocations,
      parsed.stitchingType,
      parsed.specialStitchingInstructions,
      parsed.extraCareAreas,
      parsed.fabricQualityDescription,
      parsed.dupattaAvailability,
      parsed.liningAvailability,
      parsed.sleevesDetails,
      parsed.neckDesignDetails,
      parsed.dressSpecificInfo,
      parsed.tailorNotes,
      parsed.designLimitations,
      id
    );

    logBusinessAudit({
      entityType: 'tailor_design',
      entityId: String(existing.design_code),
      action: `admin_review_${nextApprovalStatus}`,
      summary: `Admin updated tailor design ${parsed.title} (approval=${nextApprovalStatus}, active=${parsed.isActive}, tasksEnabled=${Boolean(nextTasksEnabled)})`,
      actorEmail: req.user!.email,
    });

    const updated = db.prepare(`SELECT * FROM tailor_designs WHERE id = ?`).get(id) as Record<string, unknown>;
    res.json({ design: mapTailorDesign(updated, { includeAdminFields: true }) });
  });

  app.delete('/api/admin/tailor-designs/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.prepare(`DELETE FROM tailor_designs WHERE id = ?`).run(id);
    res.json({ deleted: true });
  });

  // Strict ADMIN-ONLY: Stitch My Dress Customer Requests & Registered Phone Numbers
  const listAdminStitchRequests = (req: AuthenticatedRequest, res: Response) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (statusFilter && STITCH_REQUEST_STATUSES.includes(statusFilter as StitchRequestStatus)) {
      conditions.push(`bk.status = ?`);
      params.push(statusFilter);
    }
    if (q) {
      const like = `%${q}%`;
      conditions.push(
        `(LOWER(bk.booking_number) LIKE ? OR LOWER(bk.customer_name) LIKE ? OR LOWER(bk.customer_email) LIKE ? OR LOWER(COALESCE(NULLIF(u.phone, ''), bk.customer_phone)) LIKE ? OR LOWER(COALESCE(td.title, bk.design_title_snapshot)) LIKE ? OR LOWER(COALESCE(td.tailor_name, bk.tailor_name_snapshot)) LIKE ?)`
      );
      params.push(like, like, like, like, like, like);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT bk.*,
                u.phone AS registered_customer_phone,
                td.design_code AS design_code,
                td.title AS design_title,
                td.description AS design_description,
                COALESCE(NULLIF(td.category_name, ''), td.dress_type) AS dress_category,
                td.images_json AS design_images_json,
                td.fabric_info AS fabric_details,
                td.stitching_details AS stitching_details,
                td.tailor_notes AS design_tailor_notes,
                td.tailor_name AS tailor_name
         FROM tailor_design_bookings bk
         JOIN tailor_designs td ON td.id = bk.tailor_design_id
         LEFT JOIN users u ON u.id = bk.user_id
         ${whereClause}
         ORDER BY bk.id DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const mapped = rows.map((r) => mapTailorDesignBooking(r, { includeAdminFields: true }));
    res.json({ requests: mapped, bookings: mapped });
  };
  app.get('/api/admin/stitch-requests', requireAdmin, listAdminStitchRequests);
  app.get('/api/admin/tailor-design-bookings', requireAdmin, listAdminStitchRequests);

  const updateAdminStitchRequest = (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM tailor_design_bookings WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Stitch request not found.' });
      return;
    }

    const b = req.body as Record<string, unknown>;
    const nextStatus = STITCH_REQUEST_STATUSES.includes(String(b.status) as StitchRequestStatus)
      ? String(b.status)
      : String(existing.status);

    let nextAgreedPrice: number | null =
      existing.agreed_price === null || existing.agreed_price === undefined
        ? null
        : Number(existing.agreed_price);
    if (b.agreedPrice !== undefined) {
      if (b.agreedPrice === null || b.agreedPrice === '') {
        nextAgreedPrice = null;
      } else {
        const val = Number(b.agreedPrice);
        if (!Number.isFinite(val) || val < 0) {
          res.status(400).json({ error: 'Agreed price must be a non-negative number.' });
          return;
        }
        nextAgreedPrice = Math.round(val * 100) / 100;
      }
    } else if (b.totalPrice !== undefined) {
      const val = Number(b.totalPrice);
      if (Number.isFinite(val) && val >= 0) {
        nextAgreedPrice = Math.round(val * 100) / 100;
      }
    }

    if ((nextStatus === 'Order Confirmed' || nextStatus === 'Confirmed') && (nextAgreedPrice === null || nextAgreedPrice <= 0)) {
      const fallbackPrice = Number(existing.quoted_price_snapshot || existing.total_price || 0);
      if (fallbackPrice > 0) {
        nextAgreedPrice = fallbackPrice;
      } else {
        res.status(400).json({ error: 'Enter a valid final agreed price before confirming the order.' });
        return;
      }
    }

    const nextDays =
      b.estimatedDeliveryDays !== undefined
        ? Math.max(1, Math.round(Number(b.estimatedDeliveryDays) || 10))
        : Number(existing.estimated_delivery_days || 10);

    let nextDesignId = Number(existing.tailor_design_id);
    let nextTailorStaffId = existing.tailor_staff_id ? Number(existing.tailor_staff_id) : null;
    let nextTailorNameSnapshot = String(existing.tailor_name_snapshot || '');
    let nextDesignTitleSnapshot = String(existing.design_title_snapshot || '');

    if (b.tailorDesignId !== undefined && Number(b.tailorDesignId) !== nextDesignId) {
      const candidateDesign = db
        .prepare(`SELECT * FROM tailor_designs WHERE id = ?`)
        .get(Number(b.tailorDesignId)) as Record<string, unknown> | undefined;
      if (!candidateDesign) {
        res.status(404).json({ error: 'Confirmed tailor design not found.' });
        return;
      }
      nextDesignId = Number(candidateDesign.id);
      nextTailorStaffId = candidateDesign.tailor_staff_id ? Number(candidateDesign.tailor_staff_id) : null;
      nextTailorNameSnapshot = String(candidateDesign.tailor_name || '');
      nextDesignTitleSnapshot = String(candidateDesign.title || '');
    }

    if (b.tailorStaffId !== undefined) {
      if (b.tailorStaffId === null || b.tailorStaffId === '') {
        nextTailorStaffId = null;
      } else {
        const staffRow = db
          .prepare(`SELECT id, full_name FROM staff WHERE id = ?`)
          .get(Number(b.tailorStaffId)) as { id: number; full_name: string } | undefined;
        if (!staffRow) {
          res.status(404).json({ error: 'Selected tailor staff member not found.' });
          return;
        }
        nextTailorStaffId = Number(staffRow.id);
        nextTailorNameSnapshot = staffRow.full_name;
      }
    }

    let nextMeasurementsJson = String(existing.measurements_json || '{}');
    if (b.measurements && typeof b.measurements === 'object') {
      const cleanMeas: Record<string, string> = {};
      let prevUnit = 'in';
      try {
        const parsedPrev = JSON.parse(String(existing.measurements_json || '{}')) as Record<string, unknown>;
        if (String(parsedPrev?.unit || '').toLowerCase() === 'cm') prevUnit = 'cm';
      } catch {
        prevUnit = 'in';
      }
      for (const [k, v] of Object.entries(b.measurements as Record<string, unknown>)) {
        const val = String(v ?? '').trim();
        if (val) cleanMeas[k.slice(0, 40)] = val.slice(0, 60);
      }
      const hasBodyValues = Object.keys(cleanMeas).some((k) => k !== 'unit');
      if (hasBodyValues && !cleanMeas.unit) {
        cleanMeas.unit = prevUnit;
      } else if (cleanMeas.unit) {
        cleanMeas.unit = cleanMeas.unit.toLowerCase() === 'cm' ? 'cm' : 'in';
      }
      nextMeasurementsJson = JSON.stringify(cleanMeas);
    }

    let nextAddressJson = String(existing.delivery_address_json || '{}');
    if (b.deliveryAddress && typeof b.deliveryAddress === 'object') {
      const a = b.deliveryAddress as Record<string, unknown>;
      nextAddressJson = JSON.stringify({
        fullName: String(a.fullName || '').trim().slice(0, 120),
        phone: String(a.phone || '').trim().slice(0, 30),
        line1: String(a.line1 || '').trim().slice(0, 200),
        line2: String(a.line2 || '').trim().slice(0, 200),
        city: String(a.city || '').trim().slice(0, 80),
        state: String(a.state || '').trim().slice(0, 80),
        pincode: String(a.pincode || '').trim().slice(0, 20),
      });
    }

    const nextInternalNotes =
      b.internalNotes !== undefined
        ? String(b.internalNotes)
        : b.adminNotes !== undefined
          ? String(b.adminNotes)
          : String(existing.internal_notes || existing.admin_notes || '');

    db.prepare(
      `UPDATE tailor_design_bookings
       SET tailor_design_id = ?,
           tailor_staff_id = ?,
           tailor_name_snapshot = ?,
           design_title_snapshot = ?,
           status = ?,
           agreed_price = ?,
           total_price = COALESCE(?, total_price),
           estimated_delivery_days = ?,
           color_preference = ?,
           fabric_preference = ?,
           measurements_json = ?,
           delivery_address_json = ?,
           required_date = ?,
           special_instructions = ?,
           internal_notes = ?,
           admin_notes = ?,
           confirmed_at = CASE WHEN ? IN ('Order Confirmed', 'Confirmed') THEN COALESCE(confirmed_at, datetime('now')) ELSE confirmed_at END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextDesignId,
      nextTailorStaffId,
      nextTailorNameSnapshot,
      nextDesignTitleSnapshot,
      nextStatus,
      nextAgreedPrice,
      nextAgreedPrice,
      nextDays,
      b.colorPreference !== undefined ? String(b.colorPreference).trim() : String(existing.color_preference || ''),
      b.fabricPreference !== undefined ? String(b.fabricPreference).trim() : String(existing.fabric_preference || ''),
      nextMeasurementsJson,
      nextAddressJson,
      b.requiredDate !== undefined ? String(b.requiredDate).trim() : String(existing.required_date || ''),
      b.specialInstructions !== undefined
        ? String(b.specialInstructions).trim()
        : String(existing.special_instructions || ''),
      nextInternalNotes,
      nextInternalNotes,
      nextStatus,
      id
    );

    logBusinessAudit({
      entityType: 'stitch_request',
      entityId: String(existing.booking_number),
      action: 'admin_update_request',
      summary: `Updated Stitch request ${existing.booking_number}: status=${nextStatus}${nextAgreedPrice !== null ? `, agreed=₹${nextAgreedPrice}` : ''}`,
      actorEmail: req.user!.email,
    });

    const updated = db
      .prepare(
        `SELECT bk.*,
                u.phone AS registered_customer_phone,
                td.design_code AS design_code,
                td.title AS design_title,
                td.description AS design_description,
                COALESCE(NULLIF(td.category_name, ''), td.dress_type) AS dress_category,
                td.images_json AS design_images_json,
                td.fabric_info AS fabric_details,
                td.stitching_details AS stitching_details,
                td.tailor_name AS tailor_name
         FROM tailor_design_bookings bk
         JOIN tailor_designs td ON td.id = bk.tailor_design_id
         LEFT JOIN users u ON u.id = bk.user_id
         WHERE bk.id = ?`
      )
      .get(id) as Record<string, unknown>;

    const mapped = mapTailorDesignBooking(updated, { includeAdminFields: true });
    res.json({ request: mapped, booking: mapped });
  };
  app.put('/api/admin/stitch-requests/:id', requireAdmin, updateAdminStitchRequest);
  app.put('/api/admin/tailor-design-bookings/:id', requireAdmin, updateAdminStitchRequest);

  // Strict ADMIN-ONLY: Convert an Order Confirmed request into an official ZENZE Order
  app.post('/api/admin/stitch-requests/:id/convert-to-order', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const b = (req.body || {}) as Record<string, unknown>;

    db.exec('BEGIN IMMEDIATE;');
    let orderId = 0;
    let orderNumber = '';
    try {
      const reqRow = db
        .prepare(
          `SELECT bk.*,
                  u.name AS user_name,
                  u.email AS user_email,
                  u.phone AS registered_customer_phone,
                  td.design_code,
                  td.title AS design_title,
                  td.tailor_staff_id AS design_tailor_staff_id,
                  td.tailor_name AS design_tailor_name,
                  td.fabric_type AS design_fabric_type,
                  td.fabric_info AS design_fabric_info,
                  td.stitching_charges AS design_stitching_charges,
                  td.images_json AS design_images_json
           FROM tailor_design_bookings bk
           JOIN tailor_designs td ON td.id = bk.tailor_design_id
           LEFT JOIN users u ON u.id = bk.user_id
           WHERE bk.id = ?`
        )
        .get(id) as Record<string, unknown> | undefined;

      if (!reqRow) {
        db.exec('ROLLBACK;');
        res.status(404).json({ error: 'Stitching order request not found.' });
        return;
      }

      if (reqRow.converted_order_id) {
        db.exec('ROLLBACK;');
        res.status(409).json({
          error: `This request was already converted to order ${reqRow.converted_order_number}.`,
        });
        return;
      }

      const currentStatus = String(reqRow.status);
      if (currentStatus !== 'Order Confirmed' && currentStatus !== 'Confirmed') {
        db.exec('ROLLBACK;');
        res.status(400).json({
          error: 'Only requests with status "Confirmed" or "Order Confirmed" can be converted into an order.',
        });
        return;
      }

      const rawPrice =
        b.agreedPrice !== undefined && b.agreedPrice !== null && b.agreedPrice !== ''
          ? Number(b.agreedPrice)
          : Number(reqRow.agreed_price ?? reqRow.quoted_price_snapshot ?? reqRow.total_price ?? 0);

      if (!Number.isFinite(rawPrice) || rawPrice <= 0) {
        db.exec('ROLLBACK;');
        res.status(400).json({
          error: 'A positive final agreed price is required before converting to an order.',
        });
        return;
      }
      const agreedPrice = Math.round(rawPrice * 100) / 100;

      let existingAddress: Record<string, unknown> = {};
      try {
        existingAddress = JSON.parse(String(reqRow.delivery_address_json || '{}')) as Record<string, unknown>;
      } catch {
        existingAddress = {};
      }
      const incomingAddr =
        b.deliveryAddress && typeof b.deliveryAddress === 'object'
          ? (b.deliveryAddress as Record<string, unknown>)
          : {};

      const customerName = String(
        incomingAddr.fullName || existingAddress.fullName || reqRow.customer_name || reqRow.user_name || ''
      ).trim();
      const customerEmail = String(reqRow.customer_email || reqRow.user_email || '').trim();
      const customerPhone = String(
        incomingAddr.phone ||
          existingAddress.phone ||
          reqRow.registered_customer_phone ||
          reqRow.customer_phone ||
          ''
      ).trim();

      const deliveryAddress = {
        fullName: customerName,
        phone: customerPhone,
        line1: String(incomingAddr.line1 || existingAddress.line1 || '').trim(),
        line2: String(incomingAddr.line2 || existingAddress.line2 || '').trim(),
        city: String(incomingAddr.city || existingAddress.city || '').trim(),
        state: String(incomingAddr.state || existingAddress.state || '').trim(),
        postalCode: String(incomingAddr.pincode || existingAddress.pincode || '').trim(),
      };

      if (!deliveryAddress.line1 || !deliveryAddress.city) {
        db.exec('ROLLBACK;');
        res.status(400).json({
          error: 'Please enter the confirmed delivery address (Street/Line 1 and City) before creating the order.',
        });
        return;
      }

      const stitchServiceArea = validateHyderabadDeliveryArea({
        city: deliveryAddress.city,
        state: deliveryAddress.state,
        postalCode: deliveryAddress.postalCode,
      });
      if (!stitchServiceArea.ok) {
        db.exec('ROLLBACK;');
        res.status(400).json({ error: stitchServiceArea.error });
        return;
      }
      deliveryAddress.city = stitchServiceArea.city;
      deliveryAddress.state = stitchServiceArea.state;
      deliveryAddress.postalCode = stitchServiceArea.postalCode;

      const designTitle = String(reqRow.design_title_snapshot || reqRow.design_title || 'Custom Tailor Design');
      const tailorStaffId = reqRow.tailor_staff_id
        ? Number(reqRow.tailor_staff_id)
        : reqRow.design_tailor_staff_id
          ? Number(reqRow.design_tailor_staff_id)
          : null;
      const tailorName = String(
        reqRow.tailor_name_snapshot || reqRow.design_tailor_name || 'ZENZE Tailor'
      );

      let designImages: string[] = [];
      try {
        designImages = JSON.parse(String(reqRow.design_images_json || '[]')) as string[];
      } catch {
        designImages = [];
      }
      const primaryImage = designImages[0] || '/src/assets/images/womens_stitch_atelier_1796642623268.jpg';

      const colorPref = String(b.colorPreference ?? reqRow.color_preference ?? 'As Discussed').trim() || 'As Discussed';
      const fabricPref =
        String(
          b.fabricPreference ?? reqRow.fabric_preference ?? reqRow.design_fabric_type ?? reqRow.design_fabric_info ?? ''
        ).trim() || 'Custom Tailor Fabric';
      const requiredDate = String(b.requiredDate ?? reqRow.required_date ?? '').trim();

      let measurementsObj: Record<string, string> = {};
      try {
        measurementsObj = JSON.parse(String(reqRow.measurements_json || '{}')) as Record<string, string>;
      } catch {
        measurementsObj = {};
      }
      if (b.measurements && typeof b.measurements === 'object') {
        const cleaned: Record<string, string> = {};
        for (const [k, v] of Object.entries(b.measurements as Record<string, unknown>)) {
          const val = String(v ?? '').trim();
          if (val) cleaned[k.slice(0, 40)] = val.slice(0, 60);
        }
        measurementsObj = cleaned;
      }

      const customNotes = [
        `Stitch My Dress Request ${String(reqRow.booking_number)}`,
        `Tailor: ${tailorName}`,
        requiredDate ? `Required By: ${requiredDate}` : '',
        String(reqRow.special_instructions || '').trim(),
      ]
        .filter(Boolean)
        .join(' | ');

      orderNumber = generateUnique7DigitOrderNumber();
      const priceSnapshot = {
        baseDressPrice: Number(reqRow.fabric_price_snapshot || 0),
        fabricPrice: Number(reqRow.fabric_price_snapshot || 0),
        stitchingFee: Number(reqRow.stitching_price_snapshot || reqRow.design_stitching_charges || 0),
        unitTotal: agreedPrice,
        lineTotal: agreedPrice,
        quotedPriceSnapshot: Number(reqRow.quoted_price_snapshot || agreedPrice),
        agreedPrice,
      };

      const reqPricingMode = reqRow.pricing_mode === 'task_completion' ? 'task_completion' : 'normal';
      const reqTaskSessionKey = String(reqRow.task_session_key || '');
      const reqTasksEnabledSnap = Number(reqRow.tasks_enabled_snapshot || 0);
      const reqNormalTotal =
        Number(reqRow.fabric_price_snapshot || 0) + Number(reqRow.stitching_price_snapshot || 0) > 0
          ? Number(reqRow.fabric_price_snapshot || 0) + Number(reqRow.stitching_price_snapshot || 0)
          : agreedPrice;
      const reqSpecialSnap =
        reqPricingMode === 'task_completion'
          ? Number(reqRow.special_price_snapshot || agreedPrice)
          : null;

      const stitchOrderConfirmedAt = new Date().toISOString();
      const orderRes = db
        .prepare(
          `INSERT INTO orders (
            order_number, user_id, customer_name, customer_email, customer_phone,
            delivery_address_json, product_type_summary, subtotal, charges_breakdown_json,
            discount_total, tax_total, delivery_charge, packaging_charge, total_amount,
            advance_percentage, amount_paid, remaining_balance, payment_method, payment_status,
            order_status, delivery_mode, whatsapp_dispatch_status, order_pricing_type, task_session_key,
            order_confirmed_at, four_day_guarantee_eligible, promised_delivery_deadline, original_delivery_charge, delivery_delay_status
          ) VALUES (?, ?, ?, ?, ?, ?, 'custom_stitching', ?, ?, 0, 0, 0, 0, ?, 0, 0, ?, 'COD', 'pending', 'Order Received', 'standard', 'not_applicable', ?, ?, ?, 0, NULL, 0, 'not_guaranteed')`
        )
        .run(
          orderNumber,
          Number(reqRow.user_id),
          customerName,
          customerEmail,
          customerPhone,
          JSON.stringify(deliveryAddress),
          agreedPrice,
          JSON.stringify([priceSnapshot]),
          agreedPrice,
          agreedPrice,
          reqPricingMode,
          reqTaskSessionKey,
          stitchOrderConfirmedAt
        );
      orderId = Number(orderRes.lastInsertRowid);
      recordOrderStatusHistory(
        orderId,
        'Order Received',
        `Cash on Delivery Stitch My Dress order received from request ${String(reqRow.booking_number)}. Payment pending until cash collection.`,
        req.user!.email
      );

      const codReferenceId = `cod_${crypto.randomBytes(6).toString('hex')}`;
      db.prepare(
        `INSERT INTO payments (
          order_id, user_id, gateway, gateway_order_id, method, payment_stage, amount, currency, status
        ) VALUES (?, ?, 'demo_verified', ?, 'cod', 'full', ?, 'INR', 'created')`
      ).run(orderId, Number(reqRow.user_id), codReferenceId, agreedPrice);

      const selectedSizeForOrder = String(reqRow.selected_size || '').trim() || 'Custom';
      const itemRes = db
        .prepare(
          `INSERT INTO order_items (
            order_id, product_id, variant_id, tailor_design_id, tailor_request_id, tailor_name,
            product_name, product_type, color_name, color_image_url, size_code, fabric_selected,
            quantity, unit_price, advance_percentage, advance_amount, remaining_amount,
            price_snapshot_json, customization_notes, pricing_mode, tasks_enabled_snapshot, normal_unit_price, special_unit_price
          ) VALUES (?, NULL, NULL, ?, ?, ?, ?, 'custom_stitching', ?, ?, ?, ?, 1, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          orderId,
          Number(reqRow.tailor_design_id),
          id,
          tailorName,
          designTitle,
          colorPref,
          primaryImage,
          selectedSizeForOrder,
          fabricPref,
          agreedPrice,
          agreedPrice,
          JSON.stringify(priceSnapshot),
          customNotes,
          reqPricingMode,
          reqTasksEnabledSnap,
          reqNormalTotal,
          reqSpecialSnap
        );
      const orderItemId = Number(itemRes.lastInsertRowid);

      if (Object.keys(measurementsObj).length > 0) {
        db.prepare(
          `INSERT INTO measurements (
            order_id, order_item_id, user_id, size_mode, chest, waist, hips, shoulder,
            sleeve_length, dress_length, other_measurements, custom_notes, status
          ) VALUES (?, ?, ?, 'custom', ?, ?, ?, ?, ?, ?, ?, ?, 'approved')`
        ).run(
          orderId,
          orderItemId,
          Number(reqRow.user_id),
          String(measurementsObj.chest || ''),
          String(measurementsObj.waist || ''),
          String(measurementsObj.hips || ''),
          String(measurementsObj.shoulder || ''),
          String(measurementsObj.sleeveLength || measurementsObj.sleeve_length || ''),
          String(measurementsObj.dressLength || measurementsObj.dress_length || ''),
          JSON.stringify(measurementsObj),
          customNotes
        );
      }

      db.prepare(
        `INSERT OR IGNORE INTO stitching_tasks (
          order_id, order_item_id, assigned_tailor_staff_id, assigned_tailor_name,
          stitching_charges, stitching_status, notes, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        orderId,
        orderItemId,
        tailorStaffId,
        tailorName,
        Number(reqRow.stitching_price_snapshot || reqRow.design_stitching_charges || 0),
        tailorStaffId ? 'Assigned to Tailor' : 'Pending',
        customNotes,
        req.user!.email
      );

      db.prepare(
        `UPDATE tailor_design_bookings
         SET agreed_price = ?,
             total_price = ?,
             tailor_staff_id = ?,
             tailor_name_snapshot = ?,
             design_title_snapshot = ?,
             color_preference = ?,
             fabric_preference = ?,
             measurements_json = ?,
             delivery_address_json = ?,
             required_date = ?,
             confirmed_at = COALESCE(confirmed_at, datetime('now')),
             converted_order_id = ?,
             converted_order_number = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        agreedPrice,
        agreedPrice,
        tailorStaffId,
        tailorName,
        designTitle,
        colorPref,
        fabricPref,
        JSON.stringify(measurementsObj),
        JSON.stringify({
          fullName: deliveryAddress.fullName,
          phone: deliveryAddress.phone,
          line1: deliveryAddress.line1,
          line2: deliveryAddress.line2,
          city: deliveryAddress.city,
          state: deliveryAddress.state,
          pincode: deliveryAddress.postalCode,
        }),
        requiredDate,
        orderId,
        orderNumber,
        id
      );

      logBusinessAudit({
        entityType: 'order',
        entityId: orderNumber,
        action: 'convert_stitch_request_to_order',
        summary: `Converted Stitch My Dress request ${String(reqRow.booking_number)} into order ${orderNumber} (₹${agreedPrice})`,
        after: { orderId, orderNumber, requestId: id, agreedPrice, tailorStaffId, tailorName },
        actorEmail: req.user!.email,
      });

      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // already rolled back
      }
      throw err;
    }

    const updated = db
      .prepare(
        `SELECT bk.*,
                u.phone AS registered_customer_phone,
                td.design_code AS design_code,
                td.title AS design_title,
                td.description AS design_description,
                COALESCE(NULLIF(td.category_name, ''), td.dress_type) AS dress_category,
                td.images_json AS design_images_json,
                td.fabric_info AS fabric_details,
                td.stitching_details AS stitching_details,
                td.tailor_name AS tailor_name
         FROM tailor_design_bookings bk
         JOIN tailor_designs td ON td.id = bk.tailor_design_id
         LEFT JOIN users u ON u.id = bk.user_id
         WHERE bk.id = ?`
      )
      .get(id) as Record<string, unknown>;

    const supabaseSync = await syncOrderToSupabaseById(orderId);
    if (!supabaseSync.synced && supabaseSync.reason && !/not configured/i.test(supabaseSync.reason)) {
      console.warn(`[supabase-orders] Stitch order ${orderNumber} sync deferred: ${supabaseSync.reason}`);
    }

    const mapped = mapTailorDesignBooking(updated, { includeAdminFields: true });
    res.status(201).json({
      orderId,
      orderNumber,
      request: mapped,
      booking: mapped,
      supabaseSynced: supabaseSync.synced,
    });
  });

  // ==================== ADMIN REVIEWS & SUPPORT PHONE SETTINGS ====================

  app.get('/api/admin/reviews', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    res.json({ reviews: listAdminReviews(status) });
  });

  app.put('/api/admin/reviews/:id/moderate', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const reviewId = Number(req.params.id);
    const body = (req.body || {}) as {
      moderationStatus?: 'approved' | 'pending' | 'rejected' | 'hidden';
      adminNote?: string;
    };
    const result = moderateReview(reviewId, {
      moderationStatus: body.moderationStatus || 'approved',
      adminNote: body.adminNote,
      actorEmail: req.user!.email,
    });
    if (result.error) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }
    res.json({ review: result.review });
  });

  app.delete('/api/admin/reviews/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const reviewId = Number(req.params.id);
    const deleted = deleteAdminReview(reviewId);
    if (!deleted) {
      res.status(404).json({ error: 'Review not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.get('/api/admin/support-settings', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ supportSettings: getSupportCenterSettings() });
  });

  app.put('/api/admin/support-settings', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const result = saveSupportCenterSettings((req.body || {}) as Record<string, unknown>, req.user!.email);
    if (result.error) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }
    logBusinessAudit({
      entityType: 'support_settings',
      entityId: 'support_center_settings',
      action: 'update',
      summary: `Updated Customer Support settings (Enabled=${result.settings!.supportEnabled}, Phone=${result.settings!.supportPhone || 'None'})`,
      after: result.settings,
      actorEmail: req.user!.email,
    });
    res.json({ supportSettings: result.settings });
  });

  app.get('/api/admin/pickup-tutorial-video', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const resolved = getPickupTutorialVideoConfig();
    res.json({ video: buildPublicVideoPayload(resolved) });
  });

  const commitPickupTutorialVideo = (saved: SavedMediaFileInfo, actorEmail: string) => {
    const previous = getPickupTutorialVideoConfig();
    const newConfig: PickupTutorialVideoConfig = {
      storedFilename: saved.storedFilename,
      originalName: saved.originalName,
      mimeType: saved.mimeType,
      fileSize: saved.fileSize,
      updatedAt: new Date().toISOString(),
      updatedBy: actorEmail,
    };

    try {
      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`
      ).run(PICKUP_TUTORIAL_VIDEO_SETTING_KEY, JSON.stringify(newConfig));
    } catch (err) {
      try {
        if (fs.existsSync(saved.targetPath)) fs.unlinkSync(saved.targetPath);
      } catch {
        // ignore cleanup failure
      }
      throw err;
    }

    if (previous && previous.config.storedFilename !== saved.storedFilename) {
      const oldPath = resolveSafeUploadFile(previous.config.storedFilename);
      if (oldPath) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup failure on replaced file
        }
      }
    }

    logBusinessAudit({
      entityType: 'pickup_tutorial_video',
      entityId: PICKUP_TUTORIAL_VIDEO_SETTING_KEY,
      action: previous ? 'replace' : 'upload',
      summary: `${previous ? 'Replaced' : 'Uploaded'} global checkout Pickup Location Tutorial Video (${newConfig.originalName}, ${(newConfig.fileSize / (1024 * 1024)).toFixed(2)} MB)`,
      after: newConfig,
      actorEmail,
    });

    const resolved = getPickupTutorialVideoConfig();
    return { video: buildPublicVideoPayload(resolved) };
  };

  registerMultipartFinalizer('pickup_tutorial_video', ({ saved, user }) => {
    return commitPickupTutorialVideo(saved, user.email);
  });

  app.post(
    '/api/admin/pickup-tutorial-video',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const saved = await handleDirectBinaryUpload(req, res, {
        allowedKind: 'video',
        prefix: `pickup-tutorial-${Date.now()}`,
        defaultFileName: 'pickup-tutorial.mp4',
        maxBytes: MAX_PICKUP_TUTORIAL_VIDEO_BYTES,
      });
      if (!saved) return;

      try {
        const payload = commitPickupTutorialVideo(saved, req.user!.email);
        recordMediaAttachmentSafe({
          userId: req.user!.id,
          uploaderRole: req.user!.role,
          category: 'pickup_tutorial_video',
          storageBucket: 'tutorial-videos',
          storagePath: saved.storedFilename,
          url: saved.url,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          mediaType: saved.mediaType,
          fileSize: saved.fileSize,
        });
        res.status(201).json(payload);
      } catch (err) {
        try {
          if (fs.existsSync(saved.targetPath)) fs.unlinkSync(saved.targetPath);
        } catch {
          // ignore
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to save pickup tutorial video.',
        });
      }
    }
  );

  app.delete('/api/admin/pickup-tutorial-video', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const previous = getPickupTutorialVideoConfig();
    db.prepare(`DELETE FROM admin_settings WHERE key = ?`).run(PICKUP_TUTORIAL_VIDEO_SETTING_KEY);
    if (previous) {
      const oldPath = resolveSafeUploadFile(previous.config.storedFilename);
      if (oldPath) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore unlink errors
        }
      }
      logBusinessAudit({
        entityType: 'pickup_tutorial_video',
        entityId: PICKUP_TUTORIAL_VIDEO_SETTING_KEY,
        action: 'delete',
        summary: `Deleted global checkout Pickup Location Tutorial Video (${previous.config.originalName})`,
        before: previous.config,
        actorEmail: req.user!.email,
      });
    }
    res.json({ deleted: true, video: buildPublicVideoPayload(null) });
  });

  // ==================== LANDING PAGE ADVERTISEMENTS ====================

  const validateSafeAdImageUrl = (raw: unknown): string | null => {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    const m = /^\/uploads\/([a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.(?:jpg|jpeg|png|webp|gif|mp4|webm|mov))$/.exec(trimmed);
    if (!m) return null;
    const filename = m[1];
    if (filename.includes('..')) return null;
    const resolved = resolveSafeUploadFile(filename);
    if (!resolved || !fs.existsSync(resolved)) return null;
    return `/uploads/${filename}`;
  };

  const mapAdRow = (row: Record<string, unknown>) => ({
    id: Number(row.id),
    imageUrl: String(row.image_url || ''),
    title: String(row.title || ''),
    isActive: Number(row.is_active) === 1,
    displayOrder: Number(row.display_order || 0),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  });

  const safeUnlinkUnreferencedAdImage = (imageUrl: string) => {
    if (!imageUrl || !imageUrl.startsWith('/uploads/')) return;
    const filename = path.basename(imageUrl);
    if (!filename.startsWith('ad-')) return;
    const refs = db
      .prepare(`SELECT COUNT(*) AS cnt FROM landing_advertisements WHERE image_url = ?`)
      .get(imageUrl) as { cnt: number };
    if (Number(refs?.cnt || 0) > 0) return;
    const resolved = resolveSafeUploadFile(filename);
    if (resolved) {
      try {
        if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
      } catch {
        // ignore cleanup error
      }
    }
  };

  const listAllAdminAds = () =>
    (
      db
        .prepare(
          `SELECT id, image_url, title, is_active, display_order, created_at, updated_at
           FROM landing_advertisements
           ORDER BY display_order ASC, id ASC`
        )
        .all() as Array<Record<string, unknown>>
    ).map(mapAdRow);

  // Public endpoint: strictly active advertisements only, image-only payload (no admin labels)
  app.get('/api/advertisements', (_req: Request, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, image_url, display_order
         FROM landing_advertisements
         WHERE is_active = 1
         ORDER BY display_order ASC, id ASC`
      )
      .all() as Array<{ id: number; image_url: string; display_order: number }>;

    res.json({
      advertisements: rows
        .filter((r) => typeof r.image_url === 'string' && r.image_url.startsWith('/uploads/'))
        .map((r) => ({
          id: Number(r.id),
          imageUrl: r.image_url,
          displayOrder: Number(r.display_order || 0),
        })),
    });
  });

  // Admin: list all advertisements (active & inactive)
  app.get('/api/admin/advertisements', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ advertisements: listAllAdminAds() });
  });

  // Admin: upload advertisement media (images/videos allowlist, 500 MB streaming + legacy base64)
  app.post('/api/admin/advertisements/upload', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentType.includes('application/json')) {
      const saved = handleLegacyBase64ImageUpload(req, res, {
        prefix: 'ad',
        defaultFileName: 'banner',
        allowedKind: 'image_or_video',
      });
      if (saved) {
        recordMediaAttachmentSafe({
          userId: req.user!.id,
          uploaderRole: req.user!.role,
          category: 'advertisement',
          storageBucket: 'product-media',
          storagePath: saved.storedFilename,
          url: saved.url,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          mediaType: saved.mediaType,
          fileSize: saved.fileSize,
        });
        res.status(201).json({
          url: saved.url,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          mediaType: saved.mediaType,
          fileSize: saved.fileSize,
        });
      }
      return;
    }
    const saved = await handleDirectBinaryUpload(req, res, {
      allowedKind: 'image_or_video',
      prefix: `ad-${String(req.headers['x-file-name'] || 'banner').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'banner'}`,
      defaultFileName: 'banner',
    });
    if (saved) {
      recordMediaAttachmentSafe({
        userId: req.user!.id,
        uploaderRole: req.user!.role,
        category: 'advertisement',
        storageBucket: 'product-media',
        storagePath: saved.storedFilename,
        url: saved.url,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        mediaType: saved.mediaType,
        fileSize: saved.fileSize,
      });
      res.status(201).json({
        url: saved.url,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        mediaType: saved.mediaType,
        fileSize: saved.fileSize,
      });
    }
  });

  // Admin: create advertisement (defaults to inactive so admin can preview before activating)
  app.post('/api/admin/advertisements', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as { imageUrl?: unknown; title?: unknown; isActive?: unknown };
    const imageUrl = validateSafeAdImageUrl(body.imageUrl);
    if (!imageUrl) {
      res.status(400).json({ error: 'Please upload a valid advertisement image first.' });
      return;
    }
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const isActive = body.isActive === true || body.isActive === 1 ? 1 : 0;
    const maxOrderRow = db
      .prepare(`SELECT COALESCE(MAX(display_order), -1) AS max_order FROM landing_advertisements`)
      .get() as { max_order: number };
    const nextOrder = Number(maxOrderRow?.max_order ?? -1) + 1;

    const info = db
      .prepare(
        `INSERT INTO landing_advertisements (image_url, title, is_active, display_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))`
      )
      .run(imageUrl, title, isActive, nextOrder);

    const created = db
      .prepare(`SELECT id, image_url, title, is_active, display_order, created_at, updated_at FROM landing_advertisements WHERE id = ?`)
      .get(info.lastInsertRowid) as Record<string, unknown>;

    logBusinessAudit({
      entityType: 'landing_advertisement',
      entityId: String(info.lastInsertRowid),
      action: 'create',
      summary: `Added landing page advertisement #${info.lastInsertRowid}${title ? ` (${title})` : ''} [${isActive ? 'Active' : 'Inactive'}]`,
      after: mapAdRow(created),
      actorEmail: req.user!.email,
    });

    res.status(201).json({ advertisement: mapAdRow(created), advertisements: listAllAdminAds() });
  });

  // Admin: reorder advertisements atomically
  app.post('/api/admin/advertisements/reorder', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const rawIds = (req.body as { orderedIds?: unknown })?.orderedIds;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      res.status(400).json({ error: 'orderedIds array is required.' });
      return;
    }
    const orderedIds = rawIds
      .map((v) => Number(v))
      .filter((n) => Number.isInteger(n) && n > 0);
    const uniqueIds = Array.from(new Set(orderedIds));
    if (uniqueIds.length === 0) {
      res.status(400).json({ error: 'No valid advertisement IDs supplied.' });
      return;
    }

    const existingRows = db
      .prepare(`SELECT id FROM landing_advertisements ORDER BY display_order ASC, id ASC`)
      .all() as Array<{ id: number }>;
    const existingSet = new Set(existingRows.map((r) => Number(r.id)));
    const finalOrder: number[] = uniqueIds.filter((id) => existingSet.has(id));
    for (const r of existingRows) {
      const id = Number(r.id);
      if (!finalOrder.includes(id)) finalOrder.push(id);
    }

    const updateStmt = db.prepare(
      `UPDATE landing_advertisements SET display_order = ?, updated_at = datetime('now') WHERE id = ?`
    );
    db.exec('BEGIN');
    try {
      finalOrder.forEach((id, idx) => {
        updateStmt.run(idx, id);
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    logBusinessAudit({
      entityType: 'landing_advertisement',
      entityId: 'order',
      action: 'reorder',
      summary: `Reordered ${finalOrder.length} landing page advertisements`,
      after: { orderedIds: finalOrder },
      actorEmail: req.user!.email,
    });

    res.json({ advertisements: listAllAdminAds() });
  });

  // Admin: update/replace image, toggle active state, or update internal label
  app.put('/api/admin/advertisements/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid advertisement ID.' });
      return;
    }
    const existing = db
      .prepare(`SELECT id, image_url, title, is_active, display_order, created_at, updated_at FROM landing_advertisements WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Advertisement not found.' });
      return;
    }

    const body = req.body as {
      imageUrl?: unknown;
      title?: unknown;
      isActive?: unknown;
      displayOrder?: unknown;
    };

    const previousImageUrl = String(existing.image_url || '');
    let nextImageUrl = previousImageUrl;
    if (body.imageUrl !== undefined) {
      const validated = validateSafeAdImageUrl(body.imageUrl);
      if (!validated) {
        res.status(400).json({ error: 'Invalid advertisement image path.' });
        return;
      }
      nextImageUrl = validated;
    }

    const nextTitle =
      body.title !== undefined && typeof body.title === 'string'
        ? body.title.trim().slice(0, 120)
        : String(existing.title || '');

    const nextIsActive =
      body.isActive !== undefined
        ? body.isActive === true || body.isActive === 1
          ? 1
          : 0
        : Number(existing.is_active);

    const nextOrder =
      body.displayOrder !== undefined && Number.isInteger(Number(body.displayOrder)) && Number(body.displayOrder) >= 0
        ? Number(body.displayOrder)
        : Number(existing.display_order || 0);

    db.prepare(
      `UPDATE landing_advertisements
       SET image_url = ?, title = ?, is_active = ?, display_order = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextImageUrl, nextTitle, nextIsActive, nextOrder, id);

    if (nextImageUrl !== previousImageUrl) {
      safeUnlinkUnreferencedAdImage(previousImageUrl);
    }

    const updated = db
      .prepare(`SELECT id, image_url, title, is_active, display_order, created_at, updated_at FROM landing_advertisements WHERE id = ?`)
      .get(id) as Record<string, unknown>;

    logBusinessAudit({
      entityType: 'landing_advertisement',
      entityId: String(id),
      action: 'update',
      summary: `Updated landing page advertisement #${id}${nextTitle ? ` (${nextTitle})` : ''} [${nextIsActive ? 'Active' : 'Inactive'}]`,
      before: mapAdRow(existing),
      after: mapAdRow(updated),
      actorEmail: req.user!.email,
    });

    res.json({ advertisement: mapAdRow(updated), advertisements: listAllAdminAds() });
  });

  // Admin: delete advertisement
  app.delete('/api/admin/advertisements/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid advertisement ID.' });
      return;
    }
    const existing = db
      .prepare(`SELECT id, image_url, title, is_active, display_order, created_at, updated_at FROM landing_advertisements WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Advertisement not found.' });
      return;
    }

    const oldImageUrl = String(existing.image_url || '');
    db.prepare(`DELETE FROM landing_advertisements WHERE id = ?`).run(id);

    // Re-normalize sequential display_order values
    const remaining = db
      .prepare(`SELECT id FROM landing_advertisements ORDER BY display_order ASC, id ASC`)
      .all() as Array<{ id: number }>;
    const updateOrder = db.prepare(`UPDATE landing_advertisements SET display_order = ? WHERE id = ?`);
    remaining.forEach((row, idx) => updateOrder.run(idx, row.id));

    safeUnlinkUnreferencedAdImage(oldImageUrl);

    logBusinessAudit({
      entityType: 'landing_advertisement',
      entityId: String(id),
      action: 'delete',
      summary: `Deleted landing page advertisement #${id}`,
      before: mapAdRow(existing),
      actorEmail: req.user!.email,
    });

    res.json({ deleted: true, advertisements: listAllAdminAds() });
  });

  registerDeliveryAreaRoutes(app);
  registerMultipartUploadRoutes(app, { tailorGuard: requireTailorPortalAccess });
  registerIpTutorialVideoRoutes(app);
  registerGpsTutorialVideoRoutes(app);
  registerPreRequestRoutes(app);
  registerSystemAdminRoutes(app);
  registerSmartAdminAndTaskRoutes(app);
}
