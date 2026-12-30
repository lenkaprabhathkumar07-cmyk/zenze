export type UserRole = 'customer' | 'admin' | 'staff' | 'driver';
export type ProductType = 'ready_to_ship' | 'custom_stitching';

export type StaffPortalRoleKey =
  | 'product_manager'
  | 'stitching_manager'
  | 'payment_manager'
  | 'parcel_manager'
  | 'customer_support_manager';

export type PermissionKey =
  | 'products.create'
  | 'products.edit'
  | 'products.submit_approval'
  | 'products.publish'
  | 'suppliers.manage'
  | 'categories.view'
  | 'stitching.view'
  | 'stitching.assign_tailor'
  | 'stitching.view_measurements'
  | 'stitching.update_charges'
  | 'stitching.update_progress'
  | 'stitching.report_problem'
  | 'payments.view'
  | 'payments.supplier_records'
  | 'payments.tailor_records'
  | 'payments.view_refunds'
  | 'payments.reports'
  | 'payments.record_transactions'
  | 'payments.authorize_refund'
  | 'parcels.view'
  | 'parcels.create'
  | 'parcels.assign_driver'
  | 'parcels.dispatch'
  | 'parcels.update_status'
  | 'parcels.return_pickups'
  | 'support.view_queries'
  | 'support.respond_queries'
  | 'support.cancellations'
  | 'support.review_returns'
  | 'support.escalate_refunds'
  | 'tailor.manage_own_designs';

export interface UserProfile {
  id: number;
  authUid?: string;
  email: string;
  name: string;
  phone: string;
  role: UserRole;
  staffId?: number | null;
  staffCode?: string;
  jobRole?: StaffJobRole;
  permissions?: PermissionKey[];
  isActive?: boolean;
  preferredFashionSection?: '' | 'Mens' | 'Womens';
  createdAt: string;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
  parentSection: 'Womens' | 'Mens' | 'Kids' | 'Traditional' | 'Special';
  imageUrl?: string;
  displayOrder: number;
  isActive: boolean;
}

export const READY_MADE_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;

const SIZE_ORDER_MAP = new Map<string, number>(
  READY_MADE_SIZES.map((s, idx) => [s, idx])
);

export function sortInventoryBySize<T extends { sizeCode: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aKey = a.sizeCode.trim().toUpperCase();
    const bKey = b.sizeCode.trim().toUpperCase();
    const aIdx = SIZE_ORDER_MAP.has(aKey) ? SIZE_ORDER_MAP.get(aKey)! : 100;
    const bIdx = SIZE_ORDER_MAP.has(bKey) ? SIZE_ORDER_MAP.get(bKey)! : 100;
    if (aIdx !== bIdx) return aIdx - bIdx;
    const aNum = Number(aKey);
    const bNum = Number(bKey);
    if (Number.isFinite(aNum) && Number.isFinite(bNum)) return aNum - bNum;
    return aKey.localeCompare(bKey);
  });
}

export interface VariantInventory {
  sizeCode: string;
  stockQty: number;
  sku: string;
  isEnabled?: boolean;
}

export interface ProductVariant {
  id: number;
  productId: number;
  colorName: string;
  colorHex: string;
  brand?: string;
  fabricName?: string;
  dressModel?: string;
  priceAdjustment: number;
  isEnabled: boolean;
  isOutOfStock: boolean;
  totalStockQty?: number;
  isAvailable?: boolean;
  sortOrder: number;
  images: string[];
  inventory: VariantInventory[];
}

export interface ProductCustomCharge {
  id?: number;
  chargeName: string;
  amount: number;
  isEnabled: boolean;
  chargeScope: 'customer_visible' | 'internal_cost';
}

export type PriceDisplayMode = 'selling_price' | 'bill_breakdown';

export interface CustomerPriceBreakdown {
  priceDisplayMode?: PriceDisplayMode;
  baseDressPrice: number;
  unitDeliveryCharge?: number;
  fabricPrice: number;
  stitchingFee: number;
  embroideryFee: number;
  customizationFee: number;
  packagingCharge: number;
  deliveryCharge: number;
  convenienceCharge: number;
  urgentStitchingCharge: number;
  customCharges: Array<{ name: string; amount: number }>;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  subtotalBeforeTax: number;
  originalUnitPrice: number;
  unitTotal: number;
  lineTotal: number;
  discountPercentage: number;
  appliedOfferId?: number | null;
  appliedOfferTitle?: string | null;
  taskSpecialPriceApplied?: boolean;
  advancePercentage: number;
  advanceAmount: number;
  remainingBalance: number;
}

export interface AdminProductPricing {
  customerDressPrice?: number | null;
  deliveryCharges?: number | null;
  companyProfitInput?: number | null;
  dressCostSummary?: number;
  dressCost: number;
  fabricCost: number;
  stitchingCost: number;
  designCost: number;
  embroideryCost: number;
  customizationCost: number;
  additionalMaterialCost: number;
  packagingExpense: number;
  deliveryExpense: number;
  otherExpenses: number;
  companyCommission: number;
  companyAllocation: number;
  directOperatingCost: number;
  totalInternalCostWithAllocation: number;
  normalEstimatedBalance: number;
  taskEstimatedBalance: number | null;
  tasksEnabled: boolean;
  taskCompletionPrice: number | null;
  gstRate: number;
  gstMode: 'exclusive' | 'inclusive';
  gstAmount: number;
  sellingPrice: number;
  discountType: 'none' | 'flat' | 'percent';
  discountValue: number;
  taxType: 'global' | 'flat' | 'percent';
  taxValue: number;
  overridePackagingCharge: number | null;
  overrideDeliveryCharge: number | null;
  overrideConvenienceCharge: number | null;
  overrideUrgentStitchingCharge: number | null;
  totalProductCost: number;
  totalAdditionalExpenses: number;
  companyProfit: number;
  finalSellingPrice: number;
  internalTotalCost: number;
  estimatedMargin: number;
  returnPickupCharge: number;
  refundAmountOverride: number | null;
  returnDeductionDisclosed: boolean;
  returnDeductionPolicy: string;
  estimatedFinalRefund: number;
}

export interface TaxRegistrationConfig {
  isGstRegistered: boolean;
  enableTaxCalculation: boolean;
  gstin: string;
  defaultGstRate: number;
  taxMode: 'inclusive' | 'exclusive';
  updatedAt?: string;
}

export type ProductViewSlot = 'front' | 'back' | 'side' | 'detail' | 'showcase' | 'turntable';

export interface ProductViewMedia {
  slot: ProductViewSlot;
  label: string;
  imageUrl: string;
  sourceType: 'front_photo' | 'back_photo';
  isAiGenerated: boolean;
  caption: string;
  zoomScale?: number;
  objectPosition?: string;
}

export type {
  DeliveryGuaranteeDelayStatus,
  DeliveryGuaranteeSummary,
  DeliveryRefundStatus,
} from './deliveryGuarantee';

export interface Product {
  id: number;
  slug: string;
  name: string;
  productType: ProductType;
  categoryId: number;
  categoryName: string;
  parentSection: string;
  collectionName: string;
  brand?: string;
  description: string;
  dressType?: string;
  seoTitle?: string;
  searchKeywords?: string;
  productTags?: string[];
  productHighlights?: string[];
  productCaption?: string;
  generatedViews?: ProductViewMedia[];
  tasksEnabled: boolean;
  taskCompletionPrice?: number | null;
  assignedGameId?: number | null;
  assignedGameTitle?: string | null;
  assignedGameEngineKey?: string | null;
  assignedGameStatus?: string | null;
  unlockDiscounts?: {
    under2m: number;
    between2And5m: number;
    between5And6m: number;
    between6And7m: number;
    after7m: number;
  };
  dinoRewards?: {
    enabled: boolean;
    discountAt700: number;
    discountAt1500: number;
    discountAt2500: number;
    maxDiscount: number | null;
  };
  specialPriceUnlocked?: boolean;
  isPublished: boolean;
  isTrending: boolean;
  isNewArrival: boolean;
  isBestSeller?: boolean;
  fourDayGuaranteeEnabled: boolean;
  styleTags?: string[];
  estimatedStitchingDays?: number;
  fabricName: string;
  dressModel?: string;
  priceDisplayMode?: PriceDisplayMode;
  fabricComposition: string;
  fabricQuality: string;
  dressMaterial: string;
  dressLength: string;
  neckDesign: string;
  sleeveType: string;
  sleeveLength: string;
  fitType: string;
  pattern: string;
  shoulderDetails: string;
  waistDetails: string;
  liningDetails: string;
  embroideryDetails: string;
  customizationOptions: string[];
  washingInstructions: string;
  countryOfOrigin: string;
  preparationOrStitchingTime: string;
  returnPolicy: string;
  advancePercentage: number;
  primaryImages: string[];
  variants: ProductVariant[];
  customCharges: ProductCustomCharge[];
  priceBreakdown: CustomerPriceBreakdown;
  adminPricing?: AdminProductPricing;
  productCode?: string;
  supplierId?: number | null;
  supplierName?: string;
  supplierContact?: string;
  totalStockQty?: number;
  approvalStatus?: 'draft' | 'pending_approval' | 'approved' | 'rejected';
  submittedByStaffId?: number | null;
  submittedAt?: string | null;
  approvalNotes?: string;
  approvedBy?: string;
  approvedAt?: string | null;
  reviewSummary?: ProductReviewSummary;
  departmentGender?: 'Mens' | 'Girls' | 'Kids';
  unitsSold?: number;
  completedSalesCount?: number;
  isDemo?: boolean;
  createdAt: string;
}

export interface PricingRule {
  id: number;
  ruleName: string;
  ruleType:
    | 'packaging'
    | 'premium_packaging'
    | 'convenience'
    | 'customization'
    | 'alteration'
    | 'urgent_stitching'
    | 'discount'
    | 'tax'
    | 'custom';
  chargeName: string;
  calcMode: 'flat' | 'percent';
  amount: number;
  isEnabled: boolean;
  appliesTo: 'all' | 'ready_to_ship' | 'custom_stitching';
  productId: number | null;
  categoryId: number | null;
}

export interface DeliverySettings {
  id: number;
  categoryId: number | null;
  categoryName?: string | null;
  baseCharge: number;
  distanceRatePerKm: number;
  distanceEnabled: boolean;
  expressCharge: number;
  specialHandlingCharge: number;
  freeDeliveryThreshold: number;
  isActive: boolean;
}

export interface CartItemInput {
  productId: number;
  variantId: number;
  sizeCode: string;
  quantity: number;
  fabricSelected?: string;
  urgentStitching?: boolean;
  premiumPackaging?: boolean;
  customizationNotes?: string;
  taskSessionKey?: string;
}

export interface Address {
  id: number;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  distanceKm: number;
  isDefault: boolean;
  deliveryLatitude?: number | null;
  deliveryLongitude?: number | null;
  deliveryLocationAccuracyM?: number | null;
  deliveryLocationCapturedAt?: string | null;
}

export interface WebsiteSettings {
  brandName: string;
  tagline: string;
  announcementText: string;
  showAnnouncement: boolean;
  heroTitle: string;
  heroSubtitle: string;
  supportEmail: string;
  supportPhone: string;
  atelierCity: string;
  defaultAdvancePercentage: number;
  remainingBalancePolicy: string;
}

export type BrandLogoVariant = 'primary' | 'secondary' | 'simplified' | 'submark';

export interface BrandIdentityConfig {
  brandName: string;
  tagline: string;
  subTagline: string;
  logoVersion: 'zenze-v1-monochrome' | 'zenze-v1-inverted' | 'custom';
  primaryLogoLight: string;
  primaryLogoDark: string;
  secondaryLogoLight: string;
  secondaryLogoDark: string;
  simplifiedLogoLight: string;
  simplifiedLogoDark: string;
  submarkLogoLight: string;
  submarkLogoDark: string;
  faviconUrl: string;
  supportEmail: string;
  footerHeritageLine: string;
  updatedAt?: string;
}

export type OfferType =
  | 'under_299'
  | 'under_599'
  | 'under_999'
  | 'percentage_discount'
  | 'flat_discount'
  | 'best_deals'
  | 'trending_now'
  | 'new_arrivals'
  | 'traditional_wear'
  | 'deal_of_the_day'
  | 'grand_sale'
  | 'festival'
  | 'first_order'
  | 'custom_banner';

export type HomepageOfferSectionKey =
  | 'deal_of_the_day'
  | 'under_299'
  | 'under_599'
  | 'under_999'
  | 'trending_now'
  | 'grand_sale'
  | 'festival'
  | 'first_order'
  | 'mens_fashion'
  | 'womens_fashion'
  | 'kids_fashion'
  | 'traditional_wear'
  | 'custom_stitching'
  | 'new_arrivals'
  | 'best_deals'
  | 'banner_only';

export type BannerPlacement =
  | 'hero_slider'
  | 'top_promo'
  | 'grand_sale'
  | 'mid_strip'
  | 'deal_banner'
  | 'account_carousel'
  | 'mens_hero'
  | 'womens_hero'
  | 'mens_promo'
  | 'womens_promo';

export type BannerDestinationType = 'category' | 'product' | 'offer' | 'section' | 'url';

export type LanguageCode = 'en' | 'te' | 'hi';
export type PreferredPaymentMethod = 'cod';

export interface CustomerPreferences {
  preferredLanguage: LanguageCode;
  preferredPaymentMethod: PreferredPaymentMethod;
  notifyOrderUpdates: boolean;
  notifyPromotions: boolean;
}

export interface CustomerRewardsSummary {
  completedOrdersCount: number;
  totalOrdersCount: number;
  totalSpent: number;
  totalSavingsEarned: number;
  firstOrderEligible: boolean;
  memberTier: 'Member' | 'Style Insider' | 'Patron';
  unlockedCouponsCount: number;
}

export interface CustomerUsedCoupon {
  orderNumber: string;
  couponCode: string;
  couponDiscount: number;
  orderStatus: string;
  createdAt: string;
}

export interface CustomerNotificationItem {
  id: number;
  orderId: number | null;
  orderNumber: string;
  channel: 'whatsapp' | 'system';
  templateName: string;
  messageBody: string;
  measurementLink: string;
  apiStatus: string;
  createdAt: string;
}

export interface CustomerAccountOverview {
  user: UserProfile;
  preferences: CustomerPreferences;
  addresses: Address[];
  rewards: CustomerRewardsSummary;
  availableCoupons: Array<Coupon & { isEligible: boolean }>;
  usedCoupons: CustomerUsedCoupon[];
  notifications: CustomerNotificationItem[];
}

export interface HomepageBanner {
  id: number;
  title: string;
  subtitle: string;
  description: string;
  buttonText: string;
  offerText: string;
  discountType: 'none' | 'percent' | 'flat';
  discountValue: number;
  bannerImage: string;
  destinationType: BannerDestinationType;
  destinationValue: string;
  placement: BannerPlacement;
  displayOrder: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  scheduleStatus: 'live' | 'scheduled' | 'expired' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface Coupon {
  id: number;
  code: string;
  title: string;
  description: string;
  offerCategory: 'coupon' | 'first_order' | 'festival' | 'grand_sale' | 'general';
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number;
  firstOrderOnly: boolean;
  usageLimit: number;
  usedCount: number;
  applicableProductIds: number[];
  startDate: string;
  endDate: string;
  isActive: boolean;
  scheduleStatus: 'live' | 'scheduled' | 'expired' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface OfferProductAssignment {
  id?: number;
  offerId?: number;
  productId: number;
  promoPrice: number | null;
  discountPercent: number | null;
  sortOrder: number;
  productName?: string;
  productSlug?: string;
  productType?: ProductType;
  categoryName?: string;
  isPublished?: boolean;
  baseSellingPrice?: number;
  computedUnitPrice?: number;
  computedOriginalPrice?: number;
  computedDiscountPercent?: number;
}

export interface Offer {
  id: number;
  title: string;
  subtitle: string;
  offerCategory: string;
  offerType: OfferType;
  discountType: 'none' | 'percent' | 'flat';
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number;
  startDate: string;
  endDate: string;
  bannerImage: string;
  displayPriority: number;
  targetSection: HomepageOfferSectionKey;
  isActive: boolean;
  scheduleStatus: 'live' | 'scheduled' | 'expired' | 'inactive';
  products: OfferProductAssignment[];
  createdAt: string;
  updatedAt: string;
}

export interface HomepageOfferSection {
  sectionKey: Exclude<HomepageOfferSectionKey, 'banner_only'>;
  title: string;
  subtitle: string;
  bannerImage: string;
  activeOfferId: number | null;
  displayPriority: number;
  maxPriceCap: number | null;
  products: Product[];
}

export type ReturnReasonCode =
  | 'damaged_product'
  | 'wrong_product'
  | 'not_as_described'
  | 'size_fit'
  | 'quality_issue'
  | 'changed_mind'
  | 'defective_stitching'
  | 'incorrect_measurements'
  | 'other';

export type ReturnLifecycleStatus =
  | 'Return Requested'
  | 'Admin Review'
  | 'Return Approved'
  | 'Pickup Assigned'
  | 'Pickup Scheduled'
  | 'Driver On The Way'
  | 'Return In Transit'
  | 'Dress Collected'
  | 'Received'
  | 'Received at Inspection Location'
  | 'Verified'
  | 'Quality Inspection'
  | 'Refund Processing'
  | 'Refunded'
  | 'Refund Completed'
  | 'Return Rejected'
  // Legacy / exchange compatibility statuses
  | 'Request Submitted'
  | 'Under Review'
  | 'Approved'
  | 'Rejected'
  | 'Product Picked Up'
  | 'Product Received'
  | 'Quality Check'
  | 'Exchange Processing'
  | 'Exchange Shipped'
  | 'Exchange Delivered';

export const POLICY_RETURN_STATUSES = [
  'Return Requested',
  'Approved',
  'Return In Transit',
  'Received',
  'Verified',
  'Refund Processing',
  'Refunded',
  'Rejected',
] as const;

export const RETURN_ADMIN_STATUS_OPTIONS = [
  { value: 'Return Requested', label: 'Pending Review' },
  { value: 'Under Review', label: 'Under Review' },
  { value: 'Approved', label: 'Approved' },
  { value: 'Rejected', label: 'Rejected' },
  { value: 'Refund Completed', label: 'Return Completed' },
] as const;

export const RETURN_POLICY_3_DAY_TEXT =
  'Customers can request a return within 3 calendar days from the actual date of delivery. Return requests submitted after the deadline will not be accepted.';

export const RETURN_WINDOW_EXPIRED_MESSAGE =
  'Return period has expired. Returns are accepted only within 3 calendar days of delivery.';

export const DELIVERY_REVIEW_PROMPT_MESSAGE =
  'Your order has been delivered! We hope you love your dress. Please share your experience.';

export const CUSTOMER_RETURN_POLICY_PARAGRAPHS = [
  RETURN_POLICY_3_DAY_TEXT,
  'The 3 calendar day return period starts from the actual date of delivery recorded in our system and ends at 11:59 PM on the 3rd calendar day (configured store timezone). It applies only to Delivered orders submitted from My Orders.',
  'ZENZE does not provide product exchanges, and once an order is placed it cannot be cancelled.',
  'The original ZENZE packaging box is important for returns. Customers must keep the original packaging box and return the dress with its original packaging.',
] as const;

export type ReturnRequestType = 'return' | 'exchange';

export interface ReturnEligibilityInfo {
  orderItemId: number;
  isDelivered: boolean;
  deliveredAt: string | null;
  returnDeadlineAt: string | null;
  returnDeadlineFormatted?: string | null;
  returnDeadlineTimezone?: string;
  withinStandardWindow: boolean;
  remainingMs: number;
  hasActiveRequest: boolean;
  activeReturnId: number | null;
  activeReturnNumber: string | null;
  isCustomStitching: boolean;
  canSubmitStandardReturn: boolean;
  canSubmitStandardExchange: boolean;
  canSubmitStatutoryComplaint: boolean;
  allowReRequest?: boolean;
  blockedReason: string | null;
}

export interface ReturnRequestItemRecord {
  id: number;
  returnRequestId: number;
  orderItemId: number;
  productId: number;
  variantId: number;
  productName: string;
  productType: ProductType;
  colorName: string;
  colorImageUrl: string;
  sizeCode: string;
  quantity: number;
  purchaseUnitPrice: number;
  purchaseLineTotal: number;
}

export interface ReturnImageRecord {
  id: number;
  returnRequestId: number;
  imageUrl: string;
  caption: string;
  createdAt: string;
}

export interface ReturnStatusHistoryRecord {
  id: number;
  returnRequestId: number;
  status: string;
  note: string;
  internalOnly: boolean;
  actorRole: 'customer' | 'admin' | 'driver' | 'system';
  actorEmail?: string;
  createdAt: string;
}

export interface ReturnPickupRecord {
  id: number;
  returnRequestId: number;
  pickupDate: string;
  pickupSlot: string;
  courierPartner: string;
  trackingNumber: string;
  pickupStatus:
    | 'not_scheduled'
    | 'assigned'
    | 'accepted'
    | 'scheduled'
    | 'on_the_way'
    | 'collected'
    | 'picked_up'
    | 'in_transit'
    | 'received'
    | 'failed';
  assignedStaffId: number | null;
  assignedStaffCode: string;
  assignedStaffName: string;
  assignedAt: string | null;
  acceptedAt: string | null;
  driverOnTheWayAt: string | null;
  scheduledAt: string | null;
  pickedUpAt: string | null;
  receivedAt: string | null;
  pickupConfirmedAt: string | null;
  pickupConfirmedBy: string;
  confirmationPhotoUrl: string;
  collectedDate: string;
  collectedTime: string;
  pickupIncentiveAmount: number;
  notes: string;
  updatedBy: string;
  updatedAt: string;
}

export interface ReturnRefundRecord {
  id: number;
  returnRequestId: number;
  orderId: number;
  paymentId: number | null;
  refundId: number | null;
  amount: number;
  refundMode:
    | 'original_payment_method'
    | 'manual_confirmation'
    | 'razorpay_manual'
    | 'bank_transfer'
    | 'upi_refund';
  status: 'pending' | 'processing' | 'completed' | 'rejected';
  transactionReference: string;
  initiatedAt: string | null;
  completedAt: string | null;
  processedByAdmin: string;
  notes: string;
  updatedAt: string;
}

export interface ReturnRefundCalculation {
  id?: number;
  returnRequestId?: number;
  orderId: number;
  orderItemId: number;
  productId: number;
  customerPaidAmount: number;
  productSellingPrice: number;
  returnPickupCharge: number;
  otherDisclosedDeductions: number;
  applicableDeductions: number;
  deductionDisclosed: boolean;
  deductionReason: string;
  finalRefundAmount: number;
  policyNotice?: string;
  createdAt?: string;
}

export interface ReturnExchangeRecord {
  id: number;
  returnRequestId: number;
  orderId: number;
  originalOrderItemId: number;
  replacementProductId: number;
  replacementVariantId: number;
  replacementColorName: string;
  replacementSizeCode: string;
  stockVerified: boolean;
  stockQtySnapshot: number;
  status: 'requested' | 'stock_verified' | 'approved' | 'rejected' | 'processing' | 'shipped' | 'delivered';
  courierName: string;
  trackingNumber: string;
  shippedAt: string | null;
  deliveredAt: string | null;
  notes: string;
  updatedAt: string;
}

export interface ExchangeStockOption {
  variantId: number;
  colorName: string;
  colorHex: string;
  imageUrl: string;
  sizes: Array<{
    sizeCode: string;
    stockQty: number;
    inStock: boolean;
  }>;
}

export interface ReturnRequestDetail {
  id: number;
  returnNumber: string;
  orderId: number;
  orderNumber: string;
  userId: number;
  requestType: ReturnRequestType;
  reasonCode: ReturnReasonCode;
  reasonLabel: string;
  customerExplanation: string;
  isStatutoryException: boolean;
  isCustomStitching: boolean;
  deliveredAtSnapshot: string;
  returnDeadlineAt: string;
  pickupDeadlineAt: string | null;
  pickupConfirmedAt: string | null;
  refundDeadlineAt: string | null;
  assignedStaffId: number | null;
  assignedStaffCode: string;
  assignedStaffName: string;
  refundRejectionReason: string;
  status: ReturnLifecycleStatus;
  customerComment: string;
  adminNotes?: string;
  rejectionReason: string;
  inspectionStatus: 'pending' | 'passed' | 'failed';
  inspectionNotes: string;
  itemCondition?: string;
  conditionNotes?: string;
  conditionRecordedAt?: string | null;
  createdByRole?: string;
  createdByEmail?: string;
  approvedAt?: string | null;
  inTransitAt?: string | null;
  receivedAt?: string | null;
  verifiedAt?: string | null;
  refundedAt?: string | null;
  rejectedAt?: string | null;
  refundApproved: boolean;
  escalatedToAdmin?: boolean;
  escalationNote?: string;
  escalatedBy?: string;
  escalatedAt?: string | null;
  hasOriginalPackaging?: boolean;
  allowReRequest?: boolean;
  createdAt: string;
  updatedAt: string;
  customer?: {
    name: string;
    email: string;
    phone: string;
    deliveryAddress: Record<string, unknown>;
  };
  orderSummary?: {
    orderDate: string;
    deliveredAt: string | null;
    totalAmount: number;
    amountPaid: number;
    paymentStatus: string;
    orderStatus: string;
  };
  items: ReturnRequestItemRecord[];
  images: ReturnImageRecord[];
  history: ReturnStatusHistoryRecord[];
  pickup: ReturnPickupRecord | null;
  refund: ReturnRefundRecord | null;
  refundCalculation: ReturnRefundCalculation | null;
  exchange: ReturnExchangeRecord | null;
}

export interface AdminReturnsSummary {
  totalRequests: number;
  pendingRequests: number;
  approvedReturns: number;
  pickupPending: number;
  dressesCollected: number;
  inspectionPending: number;
  refundsPending: number;
  completedReturns: number;
  rejectedRequests: number;
  refundsRejected: number;
  exchangeRequests: number;
}

// ==================== BUSINESS, STAFF, PARCEL & SALARY MANAGEMENT TYPES ====================

export interface SupplierRecord {
  id: number;
  supplierCode: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type StaffJobRole =
  | StaffPortalRoleKey
  | 'delivery_person'
  | 'tailor'
  | 'packer'
  | 'manager'
  | 'support'
  | 'other';
export type StaffPaymentType = 'per_parcel' | 'fixed_monthly';

export interface RolePermissionConfig {
  roleKey: StaffPortalRoleKey;
  displayName: string;
  description: string;
  permissions: PermissionKey[];
  isActive: boolean;
  updatedAt: string;
}

export interface StaffMember {
  id: number;
  staffCode: string;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  joiningDate: string;
  jobRole: StaffJobRole;
  paymentType: StaffPaymentType;
  perParcelAmount: number;
  monthlySalary: number;
  returnPickupIncentive: number;
  isActive: boolean;
  userId: number | null;
  userIsActive: boolean;
  customPermissions: PermissionKey[] | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffActivityLog {
  id: number;
  staffId: number | null;
  userId: number | null;
  staffCode: string;
  staffName?: string;
  roleKey: string;
  eventType: string;
  summary: string;
  metadataJson: string;
  createdAt: string;
}

export interface EmployeeMonitoringSummary {
  staff: StaffMember;
  roleDisplayName: string;
  tasksAssigned: number;
  tasksCompleted: number;
  pendingTasks: number;
  lastCompletionDate: string | null;
  recentActivities: StaffActivityLog[];
  monthlyDeliveryParcels: number;
  monthlyReturnPickups: number;
}

export type StitchingTaskStatus =
  | 'Pending'
  | 'Assigned to Tailor'
  | 'Measurements Verified'
  | 'In Stitching'
  | 'Completed'
  | 'Problem Reported';

export interface StitchingTaskRecord {
  id: number;
  orderId: number;
  orderNumber: string;
  orderItemId: number | null;
  customerName: string;
  customerPhone: string;
  productName: string;
  productImage: string;
  colorName: string;
  sizeCode: string;
  quantity: number;
  orderStatus: string;
  measurementStatus: string;
  measurementsJson: string;
  measurementNotes: string;
  customizationNotes: string;
  assignedTailorStaffId: number | null;
  assignedTailorCode: string;
  assignedTailorName: string;
  stitchingCharges: number;
  stitchingStatus: StitchingTaskStatus;
  problemReport: string;
  problemReportedAt: string | null;
  notes: string;
  updatedBy: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SupportTicketCategory =
  | 'query'
  | 'complaint'
  | 'cancellation'
  | 'return_help'
  | 'refund_escalation';

export type SupportTicketStatus =
  | 'Open'
  | 'In Progress'
  | 'Resolved'
  | 'Escalated to Admin'
  | 'Closed';

export interface SupportTicketRecord {
  id: number;
  ticketNumber: string;
  userId: number | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  orderId: number | null;
  orderNumber: string;
  returnRequestId: number | null;
  category: SupportTicketCategory;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  staffReply: string;
  escalatedToAdmin: boolean;
  escalationReason: string;
  handledByStaffId: number | null;
  handledByName: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ParcelStatus =
  | 'Order Confirmed'
  | 'Preparing'
  | 'Packed'
  | 'Dispatched'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Delivery Failed'
  | 'Return Requested'
  | 'Returned';

export interface ParcelHistoryEntry {
  id: number;
  parcelId: number;
  status: string;
  staffId: number | null;
  staffCode: string;
  note: string;
  actorEmail: string;
  createdAt: string;
}

export interface DeliveryAssignmentRecord {
  id: number;
  parcelId: number;
  parcelCode?: string;
  orderId: number;
  orderNumber?: string;
  staffId: number;
  staffCode: string;
  staffName?: string;
  assignedBy: string;
  assignedAt: string;
  unassignedAt: string | null;
  isCurrent: boolean;
  notes: string;
}

export interface ParcelRecord {
  id: number;
  parcelCode: string;
  orderId: number;
  orderNumber: string;
  orderStatus: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: Record<string, unknown>;
  itemsSummary: string;
  productNames: string;
  totalQuantity: number;
  orderAmount: number;
  parcelStatus: ParcelStatus;
  assignedStaffId: number | null;
  assignedStaffCode: string;
  assignedStaffName: string;
  assignedStaffPhone: string;
  assignedAt: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
  history?: ParcelHistoryEntry[];
  assignments?: DeliveryAssignmentRecord[];
}

export type SalaryPaymentStatus = 'Pending' | 'Partially Paid' | 'Paid';
export type SalaryPaymentMethod = 'UPI' | 'Bank Transfer' | 'Cash';

export interface SalaryAdjustment {
  id: number;
  salaryRecordId: number;
  staffId: number;
  adjustmentType: 'bonus' | 'deduction';
  amount: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface SalaryPaymentRecord {
  id: number;
  salaryRecordId: number;
  staffId: number;
  amount: number;
  paymentDate: string;
  paymentMethod: SalaryPaymentMethod;
  transactionReference: string;
  notes: string;
  recordedBy: string;
  createdAt: string;
}

export interface SalaryRecord {
  id: number;
  staffId: number;
  staffCode: string;
  staffName: string;
  jobRole: StaffJobRole;
  isActive: boolean;
  month: number;
  year: number;
  paymentType: StaffPaymentType;
  rateAmount: number;
  deliveredParcelsCount: number;
  assignedParcelsCount: number;
  pendingParcelsCount: number;
  failedParcelsCount: number;
  returnedParcelsCount: number;
  returnPickupsCount: number;
  returnPickupEarnings: number;
  baseEarnings: number;
  totalBonuses: number;
  totalDeductions: number;
  finalSalary: number;
  totalPaid: number;
  remainingSalary: number;
  paymentStatus: SalaryPaymentStatus;
  generatedAt: string;
  updatedAt: string;
  adjustments: SalaryAdjustment[];
  payments: SalaryPaymentRecord[];
}

export interface MonthlyStaffReport {
  staff: StaffMember;
  month: number;
  year: number;
  startDate: string;
  endDate: string;
  totalParcelsAssigned: number;
  deliveredParcels: number;
  pendingParcels: number;
  failedDeliveries: number;
  returnedParcels: number;
  returnPickupsCount: number;
  returnPickupIncentiveRate: number;
  returnPickupEarnings: number;
  paymentType: StaffPaymentType;
  paymentPerParcel: number;
  fixedMonthlyRate: number;
  baseEarnings: number;
  totalBonuses: number;
  totalDeductions: number;
  deductionDetails: SalaryAdjustment[];
  bonusDetails: SalaryAdjustment[];
  previouslyPaidAmount: number;
  remainingSalary: number;
  finalPayableAmount: number;
  paymentStatus: SalaryPaymentStatus;
  payments: SalaryPaymentRecord[];
  parcels: Array<{
    parcelId: number;
    parcelCode: string;
    orderNumber: string;
    customerName: string;
    productNames: string;
    orderAmount: number;
    parcelStatus: ParcelStatus;
    assignedAt: string | null;
    dispatchedAt: string | null;
    deliveredAt: string | null;
  }>;
  returnPickups: Array<{
    id: number;
    returnRequestId: number;
    returnNumber: string;
    customerName: string;
    collectedDate: string;
    collectedTime: string;
    pickupConfirmedAt: string | null;
    pickupIncentiveAmount: number;
    pickupStatus: string;
  }>;
}

export interface DriverPickupTask {
  returnRequestId: number;
  returnNumber: string;
  orderNumber: string;
  productName: string;
  productImage: string;
  colorName: string;
  sizeCode: string;
  quantity: number;
  reasonLabel: string;
  returnStatus: ReturnLifecycleStatus;
  pickupDeadlineAt: string | null;
  refundDeadlineAt: string | null;
  customerName: string;
  customerPhone: string;
  deliveryAddress: Record<string, unknown>;
  pickup: ReturnPickupRecord;
}

export interface DriverPickupDashboardData {
  staff: StaffMember;
  deliveries: ParcelRecord[];
  tasks: DriverPickupTask[];
  monthlyStats: {
    month: number;
    year: number;
    deliveredParcels: number;
    pendingDeliveries: number;
    perParcelRate: number;
    deliveryEarnings: number;
    completedPickups: number;
    pendingPickups: number;
    incentiveRate: number;
    totalPickupEarnings: number;
    totalBonuses: number;
    totalDeductions: number;
    totalPaid: number;
    remainingSalary: number;
    finalMonthlyPayable: number;
  };
}

export interface BusinessExpenseRecord {
  id: number;
  expenseCode: string;
  expenseCategory: 'supplier' | 'tailor' | 'packaging' | 'delivery' | 'other';
  vendorName: string;
  vendorContact: string;
  referenceOrderId: number | null;
  referenceProductId: number | null;
  amount: number;
  paymentStatus: 'pending' | 'paid';
  paidAmount: number;
  dueDate: string;
  paidAt: string | null;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyFinancialSummary {
  totalCustomerOrders: number;
  deliveredOrdersCount: number;
  cancelledOrdersCount: number;
  totalSales: number;
  netSalesExclGst: number;
  totalGstCollected: number;
  totalDressPurchaseCosts: number;
  totalTailorPayments: number;
  totalTailorCostsEstimated: number;
  totalDeliveryExpenses: number;
  totalPackagingExpenses: number;
  totalOtherBusinessExpenses: number;
  totalStaffSalariesEarned: number;
  totalStaffSalariesPaid: number;
  totalCompanyRevenue: number;
  actualCompanyProfit: number;
  pendingSupplierPayments: number;
  pendingTailorPayments: number;
  pendingDeliveryStaffSalaries: number;
  recentExpenses: BusinessExpenseRecord[];
}

export interface BusinessAuditLog {
  id: number;
  entityType: string;
  entityId: string;
  action: string;
  summary: string;
  beforeJson: string;
  afterJson: string;
  actorEmail: string;
  createdAt: string;
}

// ==================== PREMIUM FASHION EXPERIENCE, CUSTOM DESIGNS & TAILOR DESIGNS ====================

export type FashionDepartment = 'Mens' | 'Womens';

export interface FashionExperienceConfig {
  welcomeHeading: string;
  welcomeSubheading: string;
  boyLabel: string;
  boyTitle: string;
  boySubtitle: string;
  boyCta: string;
  boyImage: string;
  girlLabel: string;
  girlTitle: string;
  girlSubtitle: string;
  girlCta: string;
  girlImage: string;
  mensHeroTitle: string;
  mensHeroSubtitle: string;
  mensHeroImage: string;
  womensHeroTitle: string;
  womensHeroSubtitle: string;
  womensHeroImage: string;
  instantTitle: string;
  instantSubtitle: string;
  instantCta: string;
  instantImage: string;
  stitchTitle: string;
  stitchSubtitle: string;
  stitchCta: string;
  stitchImage: string;
  stitchCoutureBannerImage: string;
  customStitchingBasePrice: number;
  customStitchingEstimatedDays: number;
  customDressTypeRates: Record<string, number>;
}

export interface FashionSectionConfig {
  id: number;
  department: 'Mens' | 'Womens_Instant';
  sectionKey: string;
  title: string;
  subtitle: string;
  filterType: 'flag' | 'tag' | 'price_tier' | 'product_type' | 'recommended';
  filterValue: string;
  isActive: boolean;
  displayOrder: number;
}

export type CustomDesignRequestStatus =
  | 'Pending Review'
  | 'Quoted'
  | 'Approved'
  | 'Rejected'
  | 'In Stitching'
  | 'Completed';

export interface CustomDesignRequestRecord {
  id: number;
  requestNumber: string;
  userId: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  dressType: string;
  fabricPreference: string;
  colorPreference: string;
  description: string;
  referenceImages: string[];
  measurements: Record<string, string>;
  specialInstructions: string;
  estimatedBasePrice: number;
  quotedPrice: number | null;
  estimatedDeliveryDays: number;
  status: CustomDesignRequestStatus;
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
}

export type TailorDesignApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface TailorDesignColorOption {
  name: string;
  hex?: string;
  imageUrl?: string;
}

export interface TailorDesignRecord {
  id: number;
  designCode: string;
  title: string;
  tailorStaffId: number | null;
  tailorName: string;
  description: string;
  fabricType: string;
  fabricInfo: string;
  fabricAvailability: string;
  stitchingDetails: string;
  department: FashionDepartment;
  dressType: string;
  categoryName: string;
  fabricPrice: number;
  startingPrice: number;
  stitchingCharges: number;
  totalPrice: number;
  estimatedDeliveryDays: number;
  customizationAvailable: boolean;
  otherDetails: string;
  images: string[];
  /** Design-wise independent details & tailor instructions (only shown when entered by admin) */
  availableColors: TailorDesignColorOption[];
  customColorsAccepted: boolean;
  doubleStitchingLocations: string;
  stitchingType: string;
  specialStitchingInstructions: string;
  extraCareAreas: string;
  fabricQualityDescription: string;
  dupattaAvailability: string;
  liningAvailability: string;
  sleevesDetails: string;
  neckDesignDetails: string;
  dressSpecificInfo: string;
  tailorNotes: string;
  designLimitations: string;
  approvalStatus: TailorDesignApprovalStatus;
  approvalNotes: string;
  isActive: boolean;
  tasksEnabled: boolean;
  taskCompletionPrice?: number | null;
  createdAt: string;
  updatedAt: string;
}

export type StitchRequestStatus =
  | 'New Request'
  | 'Contact Pending'
  | 'Contacted'
  | 'Discussion in Progress'
  | 'Confirmed'
  | 'Rejected'
  | 'Order Confirmed'
  | 'Order Rejected'
  | 'Cancelled';

export interface StitchRequestDeliveryAddress {
  fullName?: string;
  phone?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface TailorDesignBookingRecord {
  id: number;
  bookingNumber: string;
  tailorDesignId: number;
  tailorStaffId: number | null;
  designCode?: string;
  designTitle: string;
  designDescription?: string;
  dressCategory?: string;
  designImages?: string[];
  designImageSnapshot?: string;
  fabricDetails?: string;
  stitchingDetails?: string;
  tailorName: string;
  userId: number;
  customerName: string;
  customerAge?: number | null;
  customerEmail: string;
  customerPhone?: string;
  selectedSize?: string;
  colorPreference: string;
  fabricPreference: string;
  colorReferenceImages: string[];
  customColorRequested: boolean;
  customColorDescription: string;
  designTailorNotesSnapshot: string;
  designStitchingNotesSnapshot: string;
  measurements: Record<string, string>;
  specialInstructions: string;
  deliveryAddress: StitchRequestDeliveryAddress;
  requiredDate: string;
  fabricPriceSnapshot: number;
  stitchingPriceSnapshot: number;
  quotedPriceSnapshot: number;
  totalPrice: number;
  agreedPrice: number | null;
  tasksEnabledSnapshot?: boolean;
  pricingMode?: 'normal' | 'task_completion';
  specialPriceSnapshot?: number | null;
  estimatedDeliveryDays: number;
  status: StitchRequestStatus;
  adminNotes: string;
  internalNotes?: string;
  confirmedAt: string | null;
  convertedOrderId: number | null;
  convertedOrderNumber: string;
  createdAt: string;
  updatedAt: string;
}

// ==================== AI ADMIN ASSISTANT, STUDIO VIEWS, TASKS & GAMES, RETURN POLICY ====================

export type CoreChallengeType =
  | 'word_intelligence'
  | 'memory_intelligence'
  | 'image_reconstruction'
  | 'fashion_intelligence'
  | 'number_intelligence'
  | 'colour_precision'
  | 'social_share'
  | 'style_opinion';

export type ChallengeDifficulty = 'medium';

export type TaskGameType =
  | CoreChallengeType
  | 'instagram_follow'
  | 'instagram_story'
  | 'product_review'
  | 'screenshot_proof'
  | 'custom_task'
  | 'quiz'
  | 'word_jumble'
  | 'puzzle'
  | 'custom_game';

export type TaskSubmissionStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Submitted'
  | 'AI Verification'
  | 'Admin Review'
  | 'Approved'
  | 'Rejected';

export interface StylePairingOption {
  id: string;
  title: string;
  subtitle: string;
  fabricNote: string;
  imageUrl: string;
}

export interface ColourSwatchOption {
  index: number;
  hex: string;
  descriptor: string;
}

export interface TaskGameConfig {
  difficulty?: ChallengeDifficulty;
  estimatedTimeSec?: number;
  minCompletionSec?: number;
  timeLimitSec?: number;
  maxAttempts?: number;
  maxMoves?: number;
  // Quiz / General Knowledge
  question?: string;
  options?: string[];
  correctOptionIndex?: number;
  categoryLabel?: string;
  // Word Intelligence
  scrambledWord?: string;
  answer?: string;
  hint?: string;
  categoryClue?: string;
  // Number Intelligence / Puzzle
  puzzlePrompt?: string;
  sequence?: Array<number | string>;
  unitLabel?: string;
  // Image Reconstruction & Memory Intelligence
  imageUrl?: string;
  imagePool?: string[];
  gridSize?: number;
  // Colour Precision
  colourRounds?: number;
  // Social Share / Proof
  targetUrl?: string;
  accountHandle?: string;
  proofInstructions?: string;
  shareCaption?: string;
  // General Knowledge Match Studio (legacy key style_opinion)
  scenarioPrompt?: string;
  pairingOptions?: StylePairingOption[];
  followUpQuestion?: string;
  expiresAt?: string | null;
}

export interface TaskGameRecord {
  id: number;
  title: string;
  kind: 'task' | 'game';
  taskType: TaskGameType;
  coreType?: CoreChallengeType;
  description: string;
  instructions: string;
  verificationMode: 'deterministic' | 'ai_vision' | 'admin_review';
  config: TaskGameConfig;
  isActive: boolean;
  expiresAt: string | null;
  assignedProductIds: number[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomerChallengePublicConfig {
  // Multi-step progress tracking
  currentStep?: number;
  totalSteps?: number;
  // Common display hints
  categoryLabel?: string;
  hint?: string;
  hintsRevealed?: string[];
  // General Knowledge Quiz (coreType: fashion_intelligence)
  question?: string;
  options?: string[];
  // Word Intelligence
  scrambledLetters?: string[];
  scrambledWord?: string;
  wordLength?: number;
  // Number Intelligence / Logic
  puzzlePrompt?: string;
  sequence?: Array<number | string>;
  unitLabel?: string;
  // Memory Intelligence (4x5 = 20 cards, 10 pairs)
  gridSize?: number;
  totalCards?: number;
  totalPairs?: number;
  maxMoves?: number;
  movesUsed?: number;
  matchedPairs?: number;
  matchedCards?: Array<{
    index: number;
    pairId: string;
    label: string;
    subtitle: string;
    imageUrl: string;
    toneHex: string;
  }>;
  // Image Reconstruction (4x4 sliding puzzle)
  initialBoard?: number[];
  currentBoard?: number[];
  movesHistory?: number[];
  imageUrl?: string;
  // Colour Precision (multi-round hex discrimination)
  currentRound?: number;
  totalRounds?: number;
  targetHex?: string;
  targetDescriptor?: string;
  roundSwatches?: ColourSwatchOption[];
  // Social Share / Proof
  productTitle?: string;
  productUrl?: string;
  productImageUrl?: string;
  targetUrl?: string;
  accountHandle?: string;
  shareCaption?: string;
  proofInstructions?: string;
  // General Knowledge Match Studio (coreType: style_opinion)
  scenarioPrompt?: string;
  pairingOptions?: StylePairingOption[];
  followUpQuestion?: string;
}

export interface CustomerProductTaskItem {
  taskId: number;
  instanceId?: string;
  title: string;
  kind: 'task' | 'game';
  taskType: TaskGameType;
  coreType: CoreChallengeType;
  description: string;
  instructions: string;
  verificationMode: 'deterministic' | 'ai_vision' | 'admin_review';
  difficulty: ChallengeDifficulty;
  estimatedTimeSec: number;
  minCompletionSec: number;
  timeLimitSec: number;
  maxAttempts: number;
  attemptsUsed: number;
  startedAt: string | null;
  completedAt: string | null;
  completionDurationSec: number | null;
  aiGenerated?: boolean;
  isRequired: boolean;
  displayOrder: number;
  publicConfig: CustomerChallengePublicConfig;
  status: TaskSubmissionStatus;
  proofImageUrl: string;
  submittedAnswer: string;
  aiVerificationNotes: string;
  adminReviewNotes: string;
  updatedAt: string | null;
}

export interface CustomerProductTaskSession {
  sessionKey: string;
  targetType?: 'product' | 'tailor_design';
  tailorDesignId?: number;
  tasksEnabled: boolean;
  productId: number;
  productName: string;
  productSlug?: string;
  productImageUrl?: string;
  normalPrice: number;
  specialPrice: number | null;
  hasSpecialOffer: boolean;
  unlockedSpecialPrice: boolean;
  unlockedAt: string | null;
  totalRequired: number;
  approvedCount: number;
  tasks: CustomerProductTaskItem[];
}

export interface GameAbandonmentStat {
  taskId: number;
  title: string;
  coreType: CoreChallengeType;
  difficulty: ChallengeDifficulty;
  startedCount: number;
  completedCount: number;
  rejectedCount: number;
  pendingReviewCount: number;
  abandonedCount: number;
  abandonmentRate: number;
  completionRate: number;
}

export interface AdminTaskSubmissionRecord {
  id: number;
  targetType?: 'product' | 'tailor_design';
  sessionKey: string;
  productId: number;
  productName: string;
  taskId: number;
  taskTitle: string;
  taskType: TaskGameType;
  userId: number | null;
  customerEmail: string;
  customerName: string;
  status: TaskSubmissionStatus;
  submittedAnswer: string;
  proofImageUrl: string;
  aiVerdictJson: string;
  aiConfidence: number | null;
  aiVerificationNotes: string;
  adminReviewNotes: string;
  startedAt?: string | null;
  completedAt?: string | null;
  completionDurationSec?: number | null;
  attemptsUsed?: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiProductDraft {
  name: string;
  department: 'Mens' | 'Womens';
  productType: ProductType;
  dressType: string;
  categoryId: number | null;
  categorySuggestion: string;
  fabricName: string;
  fabricComposition: string;
  fabricQuality: string;
  pattern: string;
  fitType: string;
  neckDesign: string;
  sleeveType: string;
  frontImageUrl: string;
  backImageUrl: string;
  extraImages: string[];
  generatedViews: ProductViewMedia[];
  supplierName: string;
  supplierContact: string;
  wholesaleCost: number | null;
  deliveryCharge: number | null;
  packagingCharge: number | null;
  otherCharges: number | null;
  companyProfit: number | null;
  normalPrice: number | null;
  tasksEnabled: boolean;
  taskCompletionPrice: number | null;
  pricingMismatchConfirmed: boolean;
  availableSizes: string[];
  colors: Array<{ name: string; hex: string }>;
  stockPerSize: number | null;
  description: string;
  productCaption: string;
  productHighlights: string[];
  seoTitle: string;
  searchKeywords: string;
  productTags: string[];
  styleTags: string[];
  attachTaskIds: number[];
  isPublished: boolean;
}

export interface SmartPricingEvaluation {
  wholesaleCost: number;
  deliveryCharge: number;
  packagingCharge: number;
  otherCharges: number;
  companyProfit: number;
  totalInternalCost: number;
  calculatedTargetPrice: number;
  enteredNormalPrice: number | null;
  enteredSpecialPrice: number | null;
  hasMismatch: boolean;
  hasLossRisk: boolean;
  warnings: string[];
}

export interface AiPendingOrderAction {
  actionId: string;
  actionType: 'update_order_status' | 'update_payment_status';
  orderId: number;
  orderNumber: string;
  customerName: string;
  currentOrderStatus: string;
  currentPaymentStatus: string;
  proposedOrderStatus?: string;
  proposedPaymentStatus?: string;
  reason: string;
  createdAt: string;
}

export interface AiChatMessage {
  id: number;
  sessionId: number;
  role: 'user' | 'assistant';
  content: string;
  imageUrls: string[];
  createdAt: string;
}

export interface AiAdminSessionState {
  sessionId: number;
  draft: AiProductDraft;
  smartPricing: SmartPricingEvaluation;
  completionPercent: number;
  missingFields: string[];
  pendingOrderAction: AiPendingOrderAction | null;
  messages: AiChatMessage[];
}

export interface ReturnPolicyConfig {
  normalOrderDeductionEnabled: boolean;
  normalOrderDeductionAmount: number;
  normalOrderPolicyText: string;
  taskOrderDeductionEnabled: boolean;
  taskOrderDeductionAmount: number;
  taskOrderPolicyText: string;
  exemptStatutoryDefects: boolean;
  updatedAt?: string;
}

// ==================== 7 NEW FEATURES: TYPES ====================

export const MANUAL_ORDER_STATUSES = [
  'Order Received',
  'Order Confirmed',
  'Preparing',
  'Packing',
  'Ready for Dispatch',
  'Shipped',
  'Delivered',
  'Cancelled',
] as const;

export type ManualOrderStatus = (typeof MANUAL_ORDER_STATUSES)[number];

export interface OrderStatusHistoryItem {
  id: number;
  orderId: number;
  status: string;
  note: string;
  updatedBy: string;
  createdAt: string;
}

export interface ProductReviewSummary {
  averageRating: number;
  reviewCount: number;
  ratingCounts: Record<1 | 2 | 3 | 4 | 5, number>;
}

export interface ProductReviewRecord {
  id: number;
  productId: number;
  productName?: string;
  productSlug?: string;
  productImageUrl?: string;
  productType?: ProductType;
  productSection?: string;
  categoryName?: string;
  colorName?: string;
  sizeCode?: string;
  userId: number;
  customerName: string;
  customerEmail?: string;
  orderId: number;
  orderNumber: string;
  orderItemId: number;
  rating: number;
  title: string;
  comment: string;
  photoUrls: string[];
  verifiedPurchase: boolean;
  moderationStatus: 'approved' | 'pending' | 'rejected' | 'hidden';
  adminNote: string;
  moderatedBy: string;
  moderatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewEligibilityPurchase {
  orderId: number;
  orderNumber: string;
  orderItemId: number;
  productId: number;
  productName: string;
  colorName: string;
  sizeCode: string;
  deliveredAt: string | null;
}

export interface SupportCenterSettings {
  supportEnabled: boolean;
  supportPhone: string;
  supportEmail?: string;
  supportHours: string;
  supportNote: string;
  isCallable: boolean;
  dialablePhone: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ChallengeHubChallengeItem {
  id: number;
  title: string;
  kind: 'task' | 'game';
  taskType: TaskGameType;
  coreType: CoreChallengeType;
  description: string;
  instructions: string;
  difficulty: ChallengeDifficulty;
  estimatedTimeSec: number;
  verificationMode: 'deterministic' | 'ai_vision' | 'admin_review';
}

export interface ChallengeHubSessionSummary {
  productId: number;
  productSlug: string;
  productName: string;
  productImageUrl: string;
  departmentGender: 'Mens' | 'Girls' | 'Kids';
  normalPrice: number;
  specialPrice: number | null;
  totalRequired: number;
  approvedCount: number;
  pendingCount: number;
  unlockedSpecialPrice: boolean;
  sessionKey: string;
  updatedAt: string;
}

export interface ChallengeHubData {
  sessionKey: string;
  challenges: ChallengeHubChallengeItem[];
  activeSessions: ChallengeHubSessionSummary[];
  eligibleProductsCount: number;
  totalApprovedAcrossProducts: number;
  unlockedProductsCount: number;
}

export interface MysteryHubSessionSummary {
  productId: number;
  productSlug: string;
  productName: string;
  productImageUrl: string;
  departmentGender: 'Mens' | 'Girls' | 'Kids';
  normalPrice: number;
  specialPrice: number | null;
  totalRequired: number;
  completedCount: number;
  pendingCount: number;
  unlockedSpecialPrice: boolean;
  sessionKey: string;
  updatedAt: string;
}

// ==================== ZENZE 3D MYSTERY ADVENTURE GAMES (50 GAMES x 50 LEVELS) ====================

export type MysteryMechanicType =
  | 'cipher_decode'
  | 'code_cracker'
  | 'grid_puzzle'
  | 'logic_deduction'
  | 'mines_deduction'
  | 'sequence_vault'
  | 'truth_tribunal'
  | 'path_pattern';

export type MysteryDifficultyTier =
  | 'Easy'
  | 'Hard'
  | 'Very Hard'
  | 'Extremely Hard'
  | 'Brutal'
  | 'Master Mystery';

export type MysteryWorldBiome =
  | 'manor'
  | 'submarine'
  | 'tomb'
  | 'station'
  | 'train'
  | 'clocktower'
  | 'apothecary'
  | 'catacomb'
  | 'palazzo'
  | 'conservatory'
  | 'mansion'
  | 'hospital'
  | 'prison'
  | 'school'
  | 'library'
  | 'hotel'
  | 'lab'
  | 'mall'
  | 'factory'
  | 'garage'
  | 'forest'
  | 'waterfall'
  | 'jungle'
  | 'mountain_village'
  | 'cave'
  | 'mine'
  | 'snow_mountain'
  | 'desert_town'
  | 'swamp'
  | 'campground'
  | 'city_street'
  | 'railway'
  | 'metro'
  | 'airport'
  | 'warehouse'
  | 'ruined_mall'
  | 'parking'
  | 'construction'
  | 'colony'
  | 'tunnel'
  | 'graveyard'
  | 'chapel'
  | 'church'
  | 'orphanage'
  | 'bunker'
  | 'circus'
  | 'theatre'
  | 'museum'
  | 'research_facility'
  | 'ship'
  | 'deep_sea'
  | 'lighthouse'
  | 'temple'
  | 'water_facility'
  | 'power_plant'
  | 'dam'
  | 'island'
  | 'military_base'
  | 'underground_city';

export type Mystery3DFloorPattern =
  | 'marble'
  | 'wood'
  | 'stone'
  | 'steel'
  | 'sandstone'
  | 'tile'
  | 'grass'
  | 'dirt'
  | 'asphalt'
  | 'concrete'
  | 'snow'
  | 'sand'
  | 'gravel'
  | 'water_stone';

export type Mystery3DMusicProfile =
  | 'manor'
  | 'nautical'
  | 'ancient'
  | 'scifi'
  | 'clockwork'
  | 'forest'
  | 'waterfall'
  | 'garage'
  | 'factory'
  | 'graveyard'
  | 'urban'
  | 'indoor_echo'
  | 'snow'
  | 'desert'
  | 'cave';

export type MysteryEnvironmentCategory =
  | 'indoor'
  | 'nature'
  | 'urban'
  | 'horror'
  | 'extreme';

export interface Mystery3DRoomSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  floorHex?: string;
}

export interface Mystery3DWallSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  accent?: boolean;
}

export interface Mystery3DDoorSpec {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  width: number;
  height: number;
  lockedByItemId?: string | null;
  lockedByItemLabel?: string | null;
  lockedBySwitchId?: string | null;
  lockedByMechanism?: boolean;
  isLocked?: boolean;
  isOpen: boolean;
}

export interface Mystery3DSecretPassageSpec {
  id: string;
  label: string;
  facadeType: 'bookcase' | 'tapestry' | 'brick_wall' | 'mirror';
  x: number;
  y: number;
  z: number;
  rotY: number;
  w: number;
  h: number;
  d: number;
  triggerSwitchId?: string | null;
  revealed: boolean;
  clueText: string;
}

export interface Mystery3DContainerSpec {
  id: string;
  label: string;
  containerType: 'drawer_desk' | 'cupboard' | 'chest' | 'safe_box';
  x: number;
  y: number;
  z: number;
  rotY: number;
  opened: boolean;
  lockedByItemId?: string | null;
  lockedByItemLabel?: string | null;
  insideItemIds: string[];
  insideDocIds: string[];
}

export interface Mystery3DItemSpec {
  id: string;
  label: string;
  itemType:
    | 'brass_key'
    | 'silver_key'
    | 'emerald_key'
    | 'master_key'
    | 'gear'
    | 'crystal'
    | 'seal'
    | 'keycard'
    | 'medallion'
    | 'flashlight'
    | 'battery'
    | 'tool_prybar'
    | 'puzzle_half_a'
    | 'puzzle_half_b'
    | 'note_item';
  x: number;
  y: number;
  z: number;
  colorHex: string;
  parentContainerId?: string | null;
  collected: boolean;
  loreNote: string;
  category?: 'key' | 'tool' | 'power' | 'puzzle' | 'relic' | 'note';
  combinableWith?: string[];
  combinesIntoLabel?: string;
}

export interface MysteryJournalEntry {
  id: number | string;
  gameId: number;
  levelNumber: number;
  entryType: 'auto_clue' | 'code' | 'door_lock' | 'item_note' | 'player_note';
  title: string;
  content: string;
  createdAt: string;
}

export interface Mystery3DDocumentSpec {
  id: string;
  title: string;
  docType: 'letter' | 'photo' | 'blueprint' | 'ledger' | 'telegram';
  x: number;
  y: number;
  z: number;
  rotY: number;
  parentContainerId?: string | null;
  headline: string;
  bodyLines: string[];
  badgeCode?: string;
  inspected: boolean;
}

export interface Mystery3DNpcSpec {
  id: string;
  name: string;
  role: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  coatColor: string;
  accentColor: string;
  hatStyle: 'none' | 'fedora' | 'crown' | 'hood' | 'cap';
  dialogueLines: string[];
  suspiciousNote: string;
  talked: boolean;
}

export interface Mystery3DSwitchSpec {
  id: string;
  label: string;
  switchType: 'lever' | 'rune' | 'valve';
  x: number;
  y: number;
  z: number;
  rotY: number;
  colorHex: string;
  toggled: boolean;
  disarmsTrapId?: string | null;
  revealsSecretId?: string | null;
}

export interface Mystery3DTrapSpec {
  id: string;
  label: string;
  trapType: 'laser_sweep' | 'pendulum_blade' | 'spike_plate';
  x: number;
  y: number;
  z: number;
  axis: 'x' | 'z';
  range: number;
  speed: number;
  phase: number;
  active: boolean;
}

export interface Mystery3DLandmarkSpec {
  id: string;
  landmarkType:
    | 'chandelier'
    | 'fountain'
    | 'sarcophagus'
    | 'turbine'
    | 'clock_pendulum'
    | 'telescope'
    | 'alembic'
    | 'train_berth'
    | 'vault_wheel'
    | 'masquerade_mirror';
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
}

export interface Mystery3DMechanismSpec {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  inputMode: 'code_digits' | 'code_word' | 'suspect_verdict' | 'switch_pattern';
  prompt: string;
  dialCount?: number;
  wordLength?: number;
  options?: Array<{ id: string; label: string }>;
  solved: boolean;
}

export interface Mystery3DSceneConfig {
  biome: MysteryWorldBiome;
  locationId?: number;
  environmentCategory?: MysteryEnvironmentCategory;
  isOutdoor?: boolean;
  skyTopHex?: string;
  skyHorizonHex?: string;
  groundOuterHex?: string;
  hasWater?: boolean;
  hasWaterfall?: boolean;
  weatherEffect?: 'none' | 'storm' | 'rain' | 'snow' | 'mist';
  worldTitle: string;
  storyHook: string;
  chapterObjective: string;
  endingSummary: string;
  musicProfile: Mystery3DMusicProfile;
  theme: {
    wallHex: string;
    floorHex: string;
    ceilingHex: string;
    accentHex: string;
    fogHex: string;
    fogDensity: number;
    ambientHex: string;
    keyLightHex: string;
    floorPattern: Mystery3DFloorPattern;
  };
  spawn: {
    x: number;
    y: number;
    z: number;
    yaw: number;
  };
  checkpoint: {
    x: number;
    y: number;
    z: number;
  };
  rooms: Mystery3DRoomSpec[];
  walls: Mystery3DWallSpec[];
  doors: Mystery3DDoorSpec[];
  secretPassages: Mystery3DSecretPassageSpec[];
  containers: Mystery3DContainerSpec[];
  items: Mystery3DItemSpec[];
  documents: Mystery3DDocumentSpec[];
  npcs: Mystery3DNpcSpec[];
  switches: Mystery3DSwitchSpec[];
  traps: Mystery3DTrapSpec[];
  landmarks: Mystery3DLandmarkSpec[];
  mechanism: Mystery3DMechanismSpec;
  exitPortal: {
    id: string;
    label: string;
    x: number;
    y: number;
    z: number;
    rotY: number;
    unlocked: boolean;
  };
}

export type MysteryLevelStatus = 'Not Started' | 'In Progress' | 'Completed';

export interface MysteryLevelPublicConfig {
  gameId: number;
  gameSlug: string;
  gameTitle: string;
  category: string;
  mechanic: MysteryMechanicType;
  variantKey: string;
  levelNumber: number;
  difficultyTier: MysteryDifficultyTier;
  promptTitle: string;
  promptText: string;
  rulesSummary: string;
  scene3d?: Mystery3DSceneConfig;
  // Runtime progress fields hydrated from server (never solutions)
  collectedItemIds?: string[];
  heldItemIds?: string[];
  droppedItems?: Record<string, { x: number; y: number; z: number }>;
  consumedItemIds?: string[];
  craftedItems?: Mystery3DItemSpec[];
  openedContainerIds?: string[];
  openedDoorIds?: string[];
  unlockedDoorIds?: string[];
  lockedDoorIds?: string[];
  discoveredLockInfo?: Record<string, string>;
  flashlightPowered?: boolean;
  flashlightOn?: boolean;
  revealedSecretIds?: string[];
  inspectedDocIds?: string[];
  talkedNpcIds?: string[];
  toggledSwitchIds?: string[];
  disarmedTrapIds?: string[];
  mechanismSolved?: boolean;
  completedMissionStepIds?: string[];
  trapHits?: number;
  journalEntries?: MysteryJournalEntry[];
  // Common hints & attempt state
  hintsTotal: 3;
  hintsUsed: number;
  hintsRevealed: string[];
  attemptsUsed: number;
  maxAttempts: number;
  estimatedTimeSec: number;
}

export interface CustomerMysterySlotItem {
  slotIndex: number; // 1..5
  gameId: number;
  gameSlug: string;
  gameTitle: string;
  category: string;
  mechanic: MysteryMechanicType;
  levelNumber: number; // 1..50
  difficultyTier: MysteryDifficultyTier;
  status: MysteryLevelStatus;
  isUnlocked?: boolean;
  lockReason?: string | null;
  hintsUsed: number;
  hintsTotal: 3;
  attemptsUsed: number;
  maxAttempts: number;
  completedSummary: string;
  feedbackNote: string;
  startedAt: string | null;
  completedAt: string | null;
  completionDurationSec: number | null;
  publicConfig: MysteryLevelPublicConfig;
}

export interface CustomerMysterySession {
  sessionKey: string;
  targetType: 'product' | 'tailor_design';
  targetId: number;
  productId: number;
  tailorDesignId?: number;
  productName: string;
  productSlug: string;
  productImageUrl: string;
  tasksEnabled: boolean;
  normalPrice: number;
  specialPrice: number | null;
  hasSpecialOffer: boolean;
  unlockedSpecialPrice: boolean;
  unlockedAt: string | null;
  totalRequired: number;
  completedCount: number;
  assignedGameId?: number;
  assignedGameTitle?: string;
  slots: CustomerMysterySlotItem[];
}

export interface AdminMysteryGameRecord {
  id: number;
  slug: string;
  title: string;
  category: string;
  mechanic: MysteryMechanicType;
  variantKey: string;
  biome: MysteryWorldBiome;
  tagline: string;
  rulesSummary: string;
  isActive: boolean;
  totalLevels: number;
  activeLevelsCount: number;
  totalStarted: number;
  totalCompleted: number;
  totalHintsUsed: number;
  completionRate: number;
  updatedAt: string;
}

export interface AdminMysteryLevelPreview {
  gameId: number;
  levelNumber: number;
  difficultyTier: MysteryDifficultyTier;
  isActive: boolean;
  hasCustomHints: boolean;
  promptTitle: string;
  promptText: string;
  missionSummary: string;
  hints: [string, string, string];
  solutionSummary: string;
  publicConfig: MysteryLevelPublicConfig;
}

export interface AdminMysteryAssignmentRecord {
  id: number;
  sessionKey: string;
  targetType: 'product' | 'tailor_design';
  targetId: number;
  targetName: string;
  userId: number | null;
  customerName: string;
  customerEmail: string;
  unlockedSpecialPrice: boolean;
  unlockedAt: string | null;
  completedCount: number;
  totalSlots: number;
  totalHintsUsed: number;
  assignedGameId: number;
  assignedGameTitle: string;
  slots: Array<{
    slotIndex: number;
    gameId: number;
    gameTitle: string;
    levelNumber: number;
    difficultyTier: string;
    status: MysteryLevelStatus;
    hintsUsed: number;
  }>;
  updatedAt: string;
}

export interface MysteryAnalyticsSummary {
  totalAssignments: number;
  unlockedAssignments: number;
  unlockRate: number;
  totalLevelStarts: number;
  totalLevelCompletions: number;
  totalHintsUsed: number;
  averageHintsPerLevel: number;
  games: AdminMysteryGameRecord[];
}

export interface PublicLandingAdvertisement {
  id: number;
  imageUrl: string;
  displayOrder: number;
}

export interface LandingAdvertisementRecord {
  id: number;
  imageUrl: string;
  title: string;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}
