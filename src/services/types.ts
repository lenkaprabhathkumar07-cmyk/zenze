import type {
  Category,
  CustomerPreferences,
  Product,
  ProductType,
  ReturnRequestDetail,
  SupportTicketRecord,
  UserProfile,
} from '../shared/types';
import type { ServiceablePinCodeOption } from '../shared/checkoutValidation';

export type {
  Category,
  CustomerPreferences,
  Product,
  ProductType,
  ReturnRequestDetail,
  ServiceablePinCodeOption,
  SupportTicketRecord,
  UserProfile,
};

export interface CustomerOrderItemRecord {
  id: number;
  product_id?: number;
  product_slug?: string | null;
  variant_id?: number;
  product_name: string;
  product_type: ProductType;
  color_name: string;
  color_hex?: string;
  color_image_url: string;
  size_code: string;
  quantity: number;
  unit_price: number;
}

export interface CustomerOrderRecord {
  id: number;
  order_number: string;
  product_type_summary?: string;
  total_amount: number;
  amount_paid?: number;
  remaining_balance?: number;
  payment_method?: string;
  paymentMethod?: string;
  payment_status: string;
  order_status: string;
  created_at: string;
  delivered_at?: string | null;
  order_confirmed_at?: string | null;
  promised_delivery_deadline?: string | null;
  four_day_guarantee_eligible?: number | boolean;
  delivery_charge?: number;
  original_delivery_charge?: number;
  deliveryIpAddress?: string;
  delivery_ip_address?: string;
  deliveryAddress?: Record<string, unknown> | null;
  items?: CustomerOrderItemRecord[];
  measurements?: Array<Record<string, unknown>>;
  statusHistory?: Array<Record<string, unknown>>;
}

/**
 * Canonical ZENZE business rules preserved for tomorrow's Supabase integration.
 * Enforced authoritatively on the backend (DB constraints, RLS, RPC/Edge Functions).
 */
export const ZENZE_BUSINESS_RULES = {
  curatedProductPlan: {
    boysReadyMade: 2,
    girlsReadyMade: 2,
    stitchingDesigns: 2,
    total: 6,
  },
  returnWindowCalendarDays: 3,
  reviewsRequireDeliveredOrder: true,
  orderNumberDigits: 7,
  allowedDeliveryState: 'Telangana',
  allowedDeliveryCity: 'Hyderabad',
  ipAddressRequired: true,
  featuresDisabled: {
    referral: true,
    aiVirtualTryOn: true,
  },
} as const;

export interface AuthSessionResponse {
  token: string;
  user: UserProfile;
  mfaRequired?: boolean;
  challengeToken?: string;
  email?: string;
}

export interface AdminSetupStatusResponse {
  requiresSetup: boolean;
  hasEnvAdmin: boolean;
  authorizedAdminEmail?: string;
  devBypassActive?: boolean;
}

export interface ProductQueryParams {
  productType?: ProductType;
  parentSection?: string;
  categorySlug?: string;
  search?: string;
  trendingOnly?: boolean;
  newArrivalsOnly?: boolean;
}

export interface CustomerAddressInput {
  fullName: string;
  phone: string;
  email: string;
  houseFlatNumber: string;
  street?: string;
  area?: string;
  landmark?: string;
  streetArea: string;
  city: 'Hyderabad';
  state: 'Telangana';
  postalCode: string;
  country?: string;
  pickupLocationCoordinates?: string;
  /** Mandatory IPv4 or IPv6 reference entered by the customer (never auto-generated). */
  ipAddress: string;
}

export interface SavedAddressRecord {
  id: number;
  label?: string;
  fullName: string;
  phone: string;
  houseFlatNumber?: string;
  street?: string;
  area?: string;
  landmark?: string;
  line1?: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  isDefault?: boolean;
}

export interface CheckoutOrderPayload {
  items: Array<{
    productId: number;
    variantId?: number;
    sizeCode: string;
    quantity: number;
  }>;
  address: CustomerAddressInput;
  paymentMethod: 'cod';
  deliveryMode?: 'standard' | 'express';
  couponCode?: string;
}

export interface DirectReadyMadeOrderPayload {
  productId: number;
  variantId?: number;
  sizeCode: string;
  quantity: number;
  fullName: string;
  phone: string;
  email: string;
  houseFlatNumber: string;
  street?: string;
  area?: string;
  landmark?: string;
  city: 'Hyderabad';
  state: 'Telangana';
  postalCode: string;
  fullDeliveryAddress: string;
  /** Mandatory IPv4 or IPv6 reference entered by the customer. */
  ipAddress: string;
}

export interface ServiceAreasResponse {
  state: string;
  city: string;
  unsupportedMessage: string;
  pincodes: ServiceablePinCodeOption[];
}

export interface IpTutorialVideoStatus {
  available: boolean;
  title: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  updatedAt: string | null;
  videoUrl: string | null;
}

export interface AdminIpTutorialVideoPayload extends IpTutorialVideoStatus {
  isPublished: boolean;
  updatedBy: string;
  previewUrl: string | null;
}

export interface CreateReviewPayload {
  rating: number;
  title?: string;
  comment: string;
  photos?: string[];
  orderId?: number;
}

export interface CreateReturnRequestPayload {
  orderId: number;
  orderItemId?: number;
  reason: string;
  details?: string;
  images?: string[];
}
