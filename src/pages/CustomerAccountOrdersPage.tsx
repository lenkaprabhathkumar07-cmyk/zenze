import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  Headphones,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Package,
  Phone,
  PhoneCall,
  PhoneOff,
  Plus,
  RotateCcw,
  Ruler,
  Send,
  Settings,
  ShieldCheck,
  Shirt,
  Sparkles,
  Star,
  Timer,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import { AnimatedStarRating, StarRatingDisplay } from '../components/AnimatedStarRating';
import { BrandLogo } from '../components/BrandLogo';
import { CustomerPreRequestsTab } from '../components/CustomerPreRequestsTab';
import { CustomerReturnModal } from '../components/CustomerReturnModal';
import { DressReviewForm } from '../components/DressReviewForm';
import { ProductCard } from '../components/ProductCard';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatDate, formatINR } from '../lib/format';
import { ACCOUNT_I18N, LANGUAGE_OPTIONS } from '../lib/i18n';
import {
  DeliveryCoordinatesInput,
  type SelectedDeliveryCoordinates,
} from '../components/DeliveryCoordinatesInput';
import { GpsCoordinatesTutorialBox } from '../components/GpsCoordinatesTutorialBox';
import {
  ALLOWED_DELIVERY_CITY,
  ALLOWED_DELIVERY_STATE,
  buildGoogleMapsDirectionsUrl,
  formatDeliveryCoordinates,
  parseCoordinatesPairInput,
} from '../shared/checkoutValidation';
import {
  DELIVERY_DELAYED_CUSTOMER_MESSAGE,
  DELIVERY_GUARANTEE_TITLE,
  formatGuaranteeDate,
  formatGuaranteeDateTime,
  type DeliveryGuaranteeSummary,
} from '../shared/deliveryGuarantee';
import { getOrCreateCartUnlockSessionKey } from '../components/CartZenzeUnlockSection';
import type { CartUnlockStatusResponse } from '../shared/cartUnlock';
import {
  CUSTOMER_RETURN_POLICY_PARAGRAPHS,
  POLICY_RETURN_STATUSES,
  type Address,
  type CustomerAccountOverview,
  type LanguageCode,
  type OrderStatusHistoryItem,
  type PreferredPaymentMethod,
  type Product,
  type ProductReviewRecord,
  type ReturnEligibilityInfo,
  type ReturnRequestDetail,
  type SupportTicketCategory,
  type SupportTicketRecord,
  type UserProfile,
} from '../shared/types';

interface CustomerOrderItem {
  id: number;
  product_id?: number;
  product_slug?: string | null;
  variant_id?: number;
  product_name: string;
  product_type: 'ready_to_ship' | 'custom_stitching';
  color_name: string;
  color_hex?: string;
  color_image_url: string;
  size_code: string;
  quantity: number;
  unit_price: number;
  review?: ProductReviewRecord | null;
}

interface CustomerOrder {
  id: number;
  order_number: string;
  product_type_summary: string;
  total_amount: number;
  amount_paid: number;
  remaining_balance: number;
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
  deliveryGuarantee?: DeliveryGuaranteeSummary | null;
  deliveryIpAddress?: string;
  delivery_ip_address?: string;
  deliveryLatitude?: number | null;
  deliveryLongitude?: number | null;
  deliveryLocationAccuracyM?: number | null;
  deliveryLocationCapturedAt?: string | null;
  delivery_latitude?: number | null;
  delivery_longitude?: number | null;
  deliveryAddress?: (Partial<Address> & {
    fullDeliveryAddress?: string;
    houseFlatNumber?: string;
    streetArea?: string;
    landmark?: string;
    ipAddress?: string;
  }) | null;
  statusHistory?: OrderStatusHistoryItem[];
  items: CustomerOrderItem[];
  measurements: Array<{
    id?: number;
    order_item_id?: number;
    status: string;
    size_mode?: string;
    standard_size?: string;
    chest?: string;
    waist?: string;
    hips?: string;
    shoulder?: string;
    sleeve_length?: string;
    dress_length?: string;
    neck_depth?: string;
    armhole?: string;
    other_measurements?: string;
    custom_notes?: string;
  }>;
  payments?: Array<{ method?: string; status?: string }>;
  notifications: Array<{ measurement_link: string; manualWhatsAppUrl: string; api_status: string }>;
  returnEligibilityByItemId?: Record<number, ReturnEligibilityInfo>;
  returnRequests?: ReturnRequestDetail[];
  refundSummary?: {
    returnNumber: string;
    returnStatus: string;
    refundAmount: number | null;
    applicableDeduction: number | null;
    refundStatus: string | null;
    itemCondition: string;
  } | null;
}

function formatRemainingWindow(remainingMs: number): string {
  if (remainingMs <= 0) return 'Return period expired';
  const totalMinutes = Math.floor(remainingMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h left to return`;
  if (hours > 0) return `${hours}h ${mins}m left to return`;
  return `${Math.max(1, mins)}m left to return`;
}

function formatCustomerReturnStatus(status: string): string {
  if (status === 'Return Requested' || status === 'Request Submitted' || status === 'Admin Review') {
    return 'Pending Review';
  }
  if (status === 'Under Review') return 'Under Review';
  if (status === 'Approved' || status === 'Return Approved') return 'Approved';
  if (status === 'Rejected' || status === 'Return Rejected') return 'Rejected';
  if (status === 'Refund Completed' || status === 'Refunded') return 'Return Completed';
  return status;
}

function getReturnStatusPillClass(status: string): string {
  if (status === 'Rejected' || status === 'Return Rejected') {
    return 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]';
  }
  if (
    status === 'Refunded' ||
    status === 'Refund Completed' ||
    status === 'Exchange Delivered' ||
    status === 'Approved' ||
    status === 'Return Approved' ||
    status === 'Verified'
  ) {
    return 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]';
  }
  if (
    status === 'Refund Processing' ||
    status === 'Return In Transit' ||
    status === 'Received' ||
    status === 'Exchange Processing' ||
    status === 'Exchange Shipped' ||
    status === 'Quality Inspection' ||
    status === 'Dress Collected' ||
    status === 'Received at Inspection Location'
  ) {
    return 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]';
  }
  return 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D]';
}

function formatCustomerSla(deadlineIso: string | null | undefined, nowMs: number): {
  text: string;
  overdue: boolean;
} | null {
  if (!deadlineIso) return null;
  const iso = deadlineIso.includes('T') ? deadlineIso : `${deadlineIso.replace(' ', 'T')}Z`;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return null;
  const diff = ts - nowMs;
  if (diff <= 0) {
    return { text: '12h Refund SLA due — final verification in progress', overdue: true };
  }
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return { text: `12h Refund SLA: ${hours}h ${remMins}m remaining`, overdue: false };
}

const CANONICAL_RETURN_STEP_MAP: Record<string, string> = {
  'Request Submitted': 'Return Requested',
  'Under Review': 'Return Requested',
  'Admin Review': 'Return Requested',
  'Return Approved': 'Approved',
  'Pickup Assigned': 'Approved',
  'Pickup Scheduled': 'Approved',
  'Driver On The Way': 'Return In Transit',
  'Dress Collected': 'Return In Transit',
  'Product Picked Up': 'Return In Transit',
  'Product Received': 'Received',
  'Received at Inspection Location': 'Received',
  'Quality Check': 'Verified',
  'Quality Inspection': 'Verified',
  'Refund Completed': 'Refunded',
};

const EXCHANGE_STEP_MAP: Record<string, string> = {
  'Request Submitted': 'Return Requested',
  'Under Review': 'Admin Review',
  Approved: 'Return Approved',
  'Product Picked Up': 'Dress Collected',
  'Product Received': 'Received at Inspection Location',
  'Quality Check': 'Quality Inspection',
};

type AccountSection =
  | 'menu'
  | 'pre_requests'
  | 'addresses'
  | 'language'
  | 'care'
  | 'settings'
  | 'notifications'
  | 'privacy'
  | 'terms';

function getInitials(name: string): string {
  const parts = String(name || 'ZK')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'ZK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function CustomerAccountOrdersPage({ view }: { view: 'wishlist' | 'orders' | 'account' }) {
  const {
    route,
    customerUser,
    customerToken,
    setCustomerAuth,
    setAuthModalOpen,
    products,
    wishlistIds,
    homepageBanners,
    supportSettings,
    supportSettingsLoading,
    supportSettingsError,
    refreshSupportSettings,
    navigate,
    navigateBannerDestination,
    showToast,
    language,
    setLanguage,
  } = useStore();

  const t = ACCOUNT_I18N[language] || ACCOUNT_I18N.en;

  const activeSection: AccountSection = useMemo(() => {
    const queryPart = route.split('?')[1] || '';
    const tab = new URLSearchParams(queryPart).get('tab') || '';
    const valid: AccountSection[] = [
      'pre_requests',
      'addresses',
      'language',
      'care',
      'settings',
      'notifications',
      'privacy',
      'terms',
    ];
    return valid.includes(tab as AccountSection) ? (tab as AccountSection) : 'menu';
  }, [route]);

  useEffect(() => {
    if (activeSection === 'care') {
      void refreshSupportSettings();
    }
  }, [activeSection, refreshSupportSettings]);

  const setAccountSection = (section: AccountSection) => {
    if (section === 'menu') {
      navigate('/account');
    } else {
      navigate(`/account?tab=${section}`);
    }
  };

  // Orders state
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [expandedReturnIds, setExpandedReturnIds] = useState<Record<number, boolean>>({});
  const [returnModalTarget, setReturnModalTarget] = useState<{
    orderNumber: string;
    orderCreatedAt: string;
    item: CustomerOrderItem;
    eligibility: ReturnEligibilityInfo;
  } | null>(null);
  const [activeReviewItemId, setActiveReviewItemId] = useState<number | null>(null);
  const [prefillStarByItemId, setPrefillStarByItemId] = useState<Record<number, number>>({});
  const [reviewLightboxUrl, setReviewLightboxUrl] = useState<string | null>(null);
  const [orderDetailTarget, setOrderDetailTarget] = useState<{
    order: CustomerOrder;
    item: CustomerOrderItem;
  } | null>(null);
  const [orderDetailLoading, setOrderDetailLoading] = useState(false);
  const [orderDetailError, setOrderDetailError] = useState<string | null>(null);
  const [copiedOrderNumber, setCopiedOrderNumber] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [supportTickets, setSupportTickets] = useState<SupportTicketRecord[]>([]);
  const [ticketCategory, setTicketCategory] = useState<SupportTicketCategory>('query');
  const [ticketOrderNumber, setTicketOrderNumber] = useState('');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);

  // Account overview state
  const [overview, setOverview] = useState<CustomerAccountOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [unlockStatus, setUnlockStatus] = useState<CartUnlockStatusResponse | null>(null);

  // Profile edit drawer/modal state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState(customerUser?.name || '');
  const [profilePhone, setProfilePhone] = useState(customerUser?.phone || '');
  const [profileEmail, setProfileEmail] = useState(customerUser?.email || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Promotional Carousel state
  const accountBanners = useMemo(
    () => homepageBanners.filter((b) => b.placement === 'account_carousel'),
    [homepageBanners]
  );
  const [bannerIdx, setBannerIdx] = useState(0);

  // Address CRUD state
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<number | null>(null);
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrFullName, setAddrFullName] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrLine1, setAddrLine1] = useState('');
  const [addrLine2, setAddrLine2] = useState('');
  const [addrIsDefault, setAddrIsDefault] = useState(false);
  const [addrCoordsText, setAddrCoordsText] = useState('');
  const [addrGps, setAddrGps] = useState<SelectedDeliveryCoordinates | null>(null);
  const [savingAddress, setSavingAddress] = useState(false);

  // Account Settings / Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!customerToken) return;
    setLoadingOrders(true);
    try {
      const res = await apiRequest<{ orders: CustomerOrder[] }>('/api/orders', { token: customerToken });
      setOrders(res.orders);
    } catch {
      // handled silently
    } finally {
      setLoadingOrders(false);
    }
  }, [customerToken]);

  const loadAccountOverview = useCallback(async () => {
    if (!customerToken) return;
    setLoadingOverview(true);
    try {
      const data = await apiRequest<CustomerAccountOverview>('/api/account/overview', {
        token: customerToken,
      });
      setOverview(data);
      if (data.preferences?.preferredLanguage) {
        setLanguage(data.preferences.preferredLanguage);
      }
      try {
        const sk = getOrCreateCartUnlockSessionKey();
        const cu = await apiRequest<CartUnlockStatusResponse>(
          `/api/cart-unlock/status?sessionKey=${encodeURIComponent(sk)}`,
          { token: customerToken, headers: { 'X-Zenze-Task-Session': sk } }
        );
        setUnlockStatus(cu);
      } catch {
        // non-blocking
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load account details.');
    } finally {
      setLoadingOverview(false);
    }
  }, [customerToken, setLanguage, showToast]);

  const loadSupportTickets = useCallback(async () => {
    if (!customerToken) return;
    try {
      const res = await apiRequest<{ tickets: SupportTicketRecord[] }>('/api/customer/support-tickets', {
        token: customerToken,
      });
      setSupportTickets(res.tickets || []);
    } catch {
      // handled silently
    }
  }, [customerToken]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (customerUser) {
      setProfileName(customerUser.name);
      setProfilePhone(customerUser.phone);
      setProfileEmail(customerUser.email);
    }
    if (view === 'orders' && customerToken) {
      loadOrders();
    }
    if (view === 'account' && customerToken) {
      loadAccountOverview();
      loadSupportTickets();
    }
  }, [view, customerToken, customerUser, loadOrders, loadAccountOverview, loadSupportTickets]);

  useEffect(() => {
    if (accountBanners.length <= 1) return;
    const timer = window.setInterval(() => {
      setBannerIdx((prev) => (prev + 1) % accountBanners.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [accountBanners.length]);

  useEffect(() => {
    if (bannerIdx >= accountBanners.length && accountBanners.length > 0) {
      setBannerIdx(0);
    }
  }, [accountBanners.length, bannerIdx]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: UserProfile; token?: string }>('/api/account/profile', {
        method: 'PUT',
        token: customerToken,
        body: { name: profileName, phone: profilePhone, email: profileEmail },
      });
      if (res.user) {
        setCustomerAuth(res.user, res.token || customerToken);
        setEditingProfile(false);
        showToast('Profile details updated.');
        loadAccountOverview();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePreferences = async (patch: {
    preferredLanguage?: LanguageCode;
    preferredPaymentMethod?: PreferredPaymentMethod;
    notifyOrderUpdates?: boolean;
    notifyPromotions?: boolean;
  }) => {
    if (!customerToken) return;
    setSavingPrefs(true);
    try {
      const res = await apiRequest<{ preferences: CustomerAccountOverview['preferences'] }>(
        '/api/account/preferences',
        {
          method: 'PUT',
          token: customerToken,
          body: patch,
        }
      );
      setOverview((prev) => (prev ? { ...prev, preferences: res.preferences } : prev));
      if (patch.preferredLanguage) {
        setLanguage(patch.preferredLanguage);
        showToast('Language updated.');
      } else {
        showToast('Preferences saved.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    if (newPassword.length < 6) {
      showToast('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('New password and confirmation do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      await apiRequest('/api/account/password', {
        method: 'PUT',
        token: customerToken,
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated securely.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const openNewAddressForm = () => {
    setEditingAddressId(null);
    setAddrLabel('Home');
    setAddrFullName(customerUser?.name || '');
    setAddrPhone(customerUser?.phone || '');
    setAddrLine1('');
    setAddrLine2('');
    setAddrIsDefault((overview?.addresses.length || 0) === 0);
    setAddrCoordsText('');
    setAddrGps(null);
    setShowAddressForm(true);
  };

  const openEditAddressForm = (addr: Address) => {
    setEditingAddressId(addr.id);
    setAddrLabel(addr.label || 'Home');
    setAddrFullName(addr.fullName);
    setAddrPhone(addr.phone);
    setAddrLine1(addr.line1);
    setAddrLine2(addr.line2 || '');
    setAddrIsDefault(addr.isDefault);
    if (addr.deliveryLatitude != null && addr.deliveryLongitude != null) {
      setAddrCoordsText(formatDeliveryCoordinates(addr.deliveryLatitude, addr.deliveryLongitude));
      setAddrGps({
        latitude: addr.deliveryLatitude,
        longitude: addr.deliveryLongitude,
        accuracyM: addr.deliveryLocationAccuracyM ?? null,
        capturedAt: addr.deliveryLocationCapturedAt ?? null,
      });
    } else {
      setAddrCoordsText('');
      setAddrGps(null);
    }
    setShowAddressForm(true);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    const coordsCheck = parseCoordinatesPairInput(addrCoordsText);
    if (coordsCheck.error) {
      showToast(coordsCheck.error);
      return;
    }
    const effectiveLat = addrGps?.latitude ?? coordsCheck.coords?.latitude;
    const effectiveLng = addrGps?.longitude ?? coordsCheck.coords?.longitude;
    setSavingAddress(true);
    try {
      const payload = {
        label: addrLabel,
        fullName: addrFullName,
        phone: addrPhone,
        line1: addrLine1,
        line2: addrLine2,
        city: ALLOWED_DELIVERY_CITY,
        state: ALLOWED_DELIVERY_STATE,
        ...(editingAddressId ? {} : { postalCode: '' }),
        ...(effectiveLat != null && effectiveLng != null
          ? {
              deliveryLatitude: effectiveLat,
              deliveryLongitude: effectiveLng,
              ...(addrGps?.accuracyM != null ? { deliveryLocationAccuracyM: addrGps.accuracyM } : {}),
              ...(addrGps?.capturedAt ? { deliveryLocationCapturedAt: addrGps.capturedAt } : {}),
            }
          : editingAddressId
            ? { clearDeliveryLocation: true }
            : {}),
        isDefault: addrIsDefault,
      };
      if (editingAddressId) {
        await apiRequest(`/api/account/addresses/${editingAddressId}`, {
          method: 'PUT',
          token: customerToken,
          body: payload,
        });
        showToast('Delivery address updated.');
      } else {
        await apiRequest('/api/account/addresses', {
          method: 'POST',
          token: customerToken,
          body: payload,
        });
        showToast('Delivery address added.');
      }
      setShowAddressForm(false);
      setEditingAddressId(null);
      loadAccountOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save address.');
    } finally {
      setSavingAddress(false);
    }
  };

  const handleSetDefaultAddress = async (addr: Address) => {
    if (!customerToken) return;
    try {
      await apiRequest(`/api/account/addresses/${addr.id}`, {
        method: 'PUT',
        token: customerToken,
        body: { isDefault: true },
      });
      showToast(`${addr.label} set as default delivery address.`);
      loadAccountOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update default address.');
    }
  };

  const handleDeleteAddress = async (addressId: number) => {
    if (!customerToken) return;
    try {
      await apiRequest(`/api/account/addresses/${addressId}`, {
        method: 'DELETE',
        token: customerToken,
      });
      showToast('Address removed.');
      loadAccountOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete address.');
    }
  };

  const handleSubmitSupportTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    setSubmittingTicket(true);
    try {
      await apiRequest<{ ticket: SupportTicketRecord }>('/api/customer/support-tickets', {
        method: 'POST',
        token: customerToken,
        body: {
          orderNumber: ticketOrderNumber.trim() || undefined,
          category: ticketCategory,
          subject: ticketSubject.trim(),
          message: ticketMessage.trim(),
        },
      });
      setTicketOrderNumber('');
      setTicketSubject('');
      setTicketMessage('');
      showToast('Support ticket submitted.');
      loadSupportTickets();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit support ticket.');
    } finally {
      setSubmittingTicket(false);
    }
  };

  const handleLogout = () => {
    setCustomerAuth(null, null);
    showToast('Signed out from ZENZE.');
    navigate('/login', { replace: true });
  };

  const openOrderDetails = async (order: CustomerOrder, item: CustomerOrderItem) => {
    setOrderDetailTarget({ order, item });
    setOrderDetailError(null);
    setCopiedOrderNumber(false);
    if (!customerToken) return;
    setOrderDetailLoading(true);
    try {
      const res = await apiRequest<{ order: CustomerOrder }>(`/api/orders/by-id/${order.id}`, {
        token: customerToken,
      });
      if (res?.order) {
        const refreshedItem = res.order.items?.find((i) => i.id === item.id) || item;
        setOrderDetailTarget({ order: res.order, item: refreshedItem });
      }
    } catch (err) {
      setOrderDetailError(err instanceof Error ? err.message : 'Unable to load latest order details.');
    } finally {
      setOrderDetailLoading(false);
    }
  };

  const handleCopyOrderNumber = async (orderNumber: string) => {
    try {
      await navigator.clipboard.writeText(orderNumber);
      setCopiedOrderNumber(true);
      showToast(`Order Number #${orderNumber} copied.`);
      window.setTimeout(() => setCopiedOrderNumber(false), 2000);
    } catch {
      showToast(`Order Number: #${orderNumber}`);
    }
  };

  if (!customerUser || !customerToken) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 sm:py-20 text-center space-y-5">
        <div className="w-16 h-16 mx-auto rounded-full bg-[#EFECE6] dark:bg-[#1E1E24] flex items-center justify-center p-3">
          <BrandLogo variant="submark" imgClassName="h-9" />
        </div>
        <h1 className="font-display text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
          {view === 'wishlist'
            ? 'Your Saved Wishlist'
            : view === 'orders'
              ? 'Track Your ZENZE Orders'
              : t.signInTitle}
        </h1>
        <p className="text-sm text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
          {view === 'account'
            ? t.signInDesc
            : 'Sign in or register your customer account to view your saved pieces, track custom-stitching progress, and manage deliveries.'}
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="px-6 py-3 text-xs font-semibold tracking-wide bg-[#8C1D2F] hover:bg-[#731625] text-white rounded-lg transition-colors cursor-pointer"
        >
          {t.signInBtn}
        </button>
      </div>
    );
  }

  if (view === 'wishlist') {
    const wishlistedProducts: Product[] = products.filter((p) => wishlistIds.includes(p.id));
    return (
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <div className="pb-5 sm:pb-6 border-b border-[#E8E4DC] dark:border-[#27272C] mb-6 sm:mb-8">
          <h1 className="font-display text-[clamp(1.6rem,3.5vw,2rem)] leading-[1.15] font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Saved Wishlist ({wishlistedProducts.length})
          </h1>
        </div>
        {wishlistedProducts.length === 0 ? (
          <div className="py-16 px-5 text-center border border-[#E8E4DC] dark:border-[#27272C] rounded-xl bg-[#FFFFFF] dark:bg-[#16161A] space-y-2">
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              No Wishlist Items
            </h2>
            <p className="text-sm text-[#6B6862] dark:text-[#A39F97]">
              Your wishlist is currently empty.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-8">
            {wishlistedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view === 'account') {
    const activeBanner = accountBanners[bannerIdx] || accountBanners[0];
    const prefs = overview?.preferences;
    const rewards = overview?.rewards;

    const menuRows: Array<{
      id: string;
      icon: React.ComponentType<{ className?: string }>;
      title: string;
      subtitle: string;
      accent?: string;
      badgeText?: string;
      danger?: boolean;
      onClick: () => void;
    }> = [
      {
        id: 'style',
        icon: Sparkles,
        title: 'Fashion Experience (Boy / Girl)',
        subtitle:
          customerUser.preferredFashionSection === 'Mens'
            ? "Currently set to Men's Fashion · Tap to switch"
            : customerUser.preferredFashionSection === 'Womens'
              ? "Currently set to Women's Fashion · Tap to switch"
              : "Choose Men's or Women's curated shopping experience",
        badgeText: customerUser.preferredFashionSection || 'Select',
        onClick: () => navigate('/style-select'),
      },
      {
        id: 'orders',
        icon: Package,
        title: t.menuMyOrders,
        subtitle: t.menuMyOrdersSub,
        badgeText: rewards && rewards.totalOrdersCount > 0 ? `${rewards.totalOrdersCount}` : undefined,
        onClick: () => navigate('/orders'),
      },
      {
        id: 'pre_requests',
        icon: Shirt,
        title: 'Get My Dress',
        subtitle: 'Track Girls & Boys sourcing requests, 24-hour updates & availability',
        onClick: () => setAccountSection('pre_requests'),
      },
      {
        id: 'addresses',
        icon: MapPin,
        title: t.menuSavedAddresses,
        subtitle: t.menuSavedAddressesSub,
        badgeText:
          overview && overview.addresses.length > 0 ? `${overview.addresses.length}` : undefined,
        onClick: () => setAccountSection('addresses'),
      },
      {
        id: 'language',
        icon: Globe,
        title: t.menuChangeLanguage,
        subtitle: t.menuChangeLanguageSub,
        badgeText: LANGUAGE_OPTIONS.find((l) => l.code === language)?.nativeLabel,
        onClick: () => setAccountSection('language'),
      },
      {
        id: 'care',
        icon: Headphones,
        title: t.menuCustomerCare,
        subtitle: t.menuCustomerCareSub,
        onClick: () => setAccountSection('care'),
      },
      {
        id: 'settings',
        icon: Settings,
        title: t.menuAccountSettings,
        subtitle: t.menuAccountSettingsSub,
        onClick: () => setAccountSection('settings'),
      },
      {
        id: 'notifications',
        icon: Bell,
        title: t.menuNotifications,
        subtitle: t.menuNotificationsSub,
        badgeText:
          overview && overview.notifications.length > 0
            ? `${overview.notifications.length}`
            : undefined,
        onClick: () => setAccountSection('notifications'),
      },
      {
        id: 'privacy',
        icon: ShieldCheck,
        title: t.menuPrivacyPolicy,
        subtitle: t.menuPrivacyPolicySub,
        onClick: () => setAccountSection('privacy'),
      },
      {
        id: 'terms',
        icon: FileText,
        title: t.menuTermsConditions,
        subtitle: t.menuTermsConditionsSub,
        onClick: () => setAccountSection('terms'),
      },
      {
        id: 'logout',
        icon: LogOut,
        title: t.menuLogout,
        subtitle: t.menuLogoutSub,
        danger: true,
        onClick: handleLogout,
      },
    ];

    return (
      <div className="max-w-2xl md:max-w-3xl mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-4">
        {/* 1. My Account Top Header Bar */}
        <div className="bg-[#FFFFFF] dark:bg-[#16161A] rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E4DC]/80 dark:border-[#27272C] pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo variant="simplified" imgClassName="h-6" />
              <span className="text-[#D4CEC4] dark:text-[#33333A]">·</span>
              <h1 className="text-base sm:text-lg font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                {t.myAccount}
              </h1>
            </div>

            <button
              type="button"
              onClick={() => setEditingProfile((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E] bg-[#8C1D2F]/8 hover:bg-[#8C1D2F]/15 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              {editingProfile ? <X className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
              <span>{editingProfile ? 'Close' : t.editProfile}</span>
            </button>
          </div>

          {/* Customer Profile Identity Row */}
          <div className="flex items-center gap-3.5 sm:gap-4">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-gradient-to-br from-[#8C1D2F] to-[#4A0E19] text-white flex items-center justify-center font-display text-lg sm:text-xl font-bold shrink-0 shadow-sm ring-2 ring-[#8C1D2F]/20">
              {getInitials(customerUser.name)}
            </div>
            <div className="flex-1 min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                  {customerUser.name}
                </h2>
                {rewards && (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228] text-[#57544F] dark:text-[#C5C0B8]">
                    {rewards.memberTier}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#57544F] dark:text-[#B5B0A8]">
                <Phone className="w-3 h-3 shrink-0 text-[#8C1D2F] dark:text-[#E06D7E]" />
                <span className="truncate font-mono-tabular">
                  {customerUser.phone || 'Add mobile number'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#6B6862] dark:text-[#A39F97]">
                <Mail className="w-3 h-3 shrink-0" />
                <span className="truncate">{customerUser.email}</span>
              </div>
            </div>
          </div>

          {/* Inline Profile Edit Form */}
          {editingProfile && (
            <form
              onSubmit={handleSaveProfile}
              className="pt-4 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#57544F] dark:text-[#A39F97] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#57544F] dark:text-[#A39F97] mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#57544F] dark:text-[#A39F97] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={profileEmail}
                  onChange={(e) => setProfileEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="px-4 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#731625] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {savingProfile ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Main Account Hub vs Active Sub-View */}
        {activeSection === 'menu' ? (
          <>
            {/* ZENZE UNLOCK GAME CHANCES Card */}
            {unlockStatus && (
              <div className="p-4 sm:p-5 rounded-2xl border border-[#C6A769]/55 bg-[#FFFFFF] dark:bg-[#16161A] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#8C1D2F] dark:text-[#E06D7E]">
                    <Sparkles className="w-4 h-4 text-[#C6A769]" />
                    <span>ZENZE UNLOCK</span>
                  </div>
                  <span className="text-[11px] font-mono-tabular font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    Game Chances: {unlockStatus.availableChances} Available
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#111115] border border-[#E8E4DC] dark:border-[#27272C]">
                    <div className="text-[10px] uppercase tracking-wider text-[#6B6862]">Earned</div>
                    <div className="font-mono-tabular text-lg font-bold">{unlockStatus.grantedChances}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#111115] border border-[#E8E4DC] dark:border-[#27272C]">
                    <div className="text-[10px] uppercase tracking-wider text-[#6B6862]">Used</div>
                    <div className="font-mono-tabular text-lg font-bold">{unlockStatus.consumedChances}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#111115] border border-[#E8E4DC] dark:border-[#27272C]">
                    <div className="text-[10px] uppercase tracking-wider text-[#6B6862]">Available</div>
                    <div
                      className={`font-mono-tabular text-lg font-bold ${
                        unlockStatus.availableChances > 0
                          ? 'text-[#15803D] dark:text-[#86EFAC]'
                          : 'text-[#6B6862] dark:text-[#A39F97]'
                      }`}
                    >
                      {unlockStatus.availableChances}
                    </div>
                  </div>
                </div>
                {unlockStatus.availableChances <= 0 && (
                  <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                    Add an eligible dress or increase quantity by +1 in your cart to earn a new Dino Runner game chance.
                  </p>
                )}
                {unlockStatus.activeRewards.length > 0 && (
                  <p className="text-[11px] text-[#15803D] dark:text-[#86EFAC] font-medium">
                    {unlockStatus.activeRewards.length} active unlocked product{' '}
                    {unlockStatus.activeRewards.length === 1 ? 'offer' : 'offers'} ready in your cart.
                  </p>
                )}
              </div>
            )}

            {/* 2. Admin-Manageable Promotional Banner Carousel */}
            {accountBanners.length > 0 && activeBanner && (
              <div className="relative rounded-2xl overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#141413] text-white shadow-xs">
                <div className="relative min-h-[176px] sm:min-h-[192px] p-4 sm:p-5 flex flex-col justify-between gap-4">
                  <SmartImage
                    src={activeBanner.bannerImage}
                    alt={activeBanner.title}
                    className="absolute inset-0 w-full h-full object-cover opacity-80"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#141413]/92 via-[#141413]/72 to-transparent" />
                  <div className="relative z-10 max-w-full sm:max-w-[78%] space-y-1.5">
                    <h3 className="font-display text-lg sm:text-xl font-semibold leading-snug text-white">
                      {activeBanner.title}
                    </h3>
                    {activeBanner.subtitle && (
                      <p className="text-xs text-[#E8E4DC] line-clamp-2 leading-relaxed">
                        {activeBanner.subtitle}
                      </p>
                    )}
                  </div>

                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => navigateBannerDestination(activeBanner)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white text-[#141413] hover:bg-[#FAF9F7] rounded-lg transition-colors cursor-pointer"
                    >
                      <span>{activeBanner.offerText || 'Explore'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    {accountBanners.length > 1 && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setBannerIdx(
                              (prev) => (prev - 1 + accountBanners.length) % accountBanners.length
                            )
                          }
                          aria-label="Previous banner"
                          className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-full bg-black/45 hover:bg-black/70 text-white cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <div className="flex items-center gap-1 px-1">
                          {accountBanners.map((b, i) => (
                            <button
                              key={b.id}
                              type="button"
                              aria-label={`Slide ${i + 1}`}
                              onClick={() => setBannerIdx(i)}
                              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                i === bannerIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                              }`}
                            />
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setBannerIdx((prev) => (prev + 1) % accountBanners.length)}
                          aria-label="Next banner"
                          className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-full bg-black/45 hover:bg-black/70 text-white cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 3. Account Menu Rows (11 Rows) */}
            <div className="bg-[#FFFFFF] dark:bg-[#16161A] rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] divide-y divide-[#EFECE6] dark:divide-[#24242B] overflow-hidden shadow-xs">
              {menuRows.map((row) => {
                const Icon = row.icon;
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={row.onClick}
                    className="w-full px-4 sm:px-5 py-3.5 flex items-center gap-3.5 text-left hover:bg-[#FAF9F7] dark:hover:bg-[#1D1D22] active:bg-[#EFECE6] transition-colors cursor-pointer"
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        row.danger
                          ? 'bg-[#DC2626]/10 text-[#DC2626]'
                          : 'bg-[#8C1D2F]/8 dark:bg-[#8C1D2F]/20 text-[#8C1D2F] dark:text-[#E06D7E]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-medium truncate ${
                            row.danger
                              ? 'text-[#DC2626]'
                              : 'text-[#141413] dark:text-[#F5F3EE]'
                          }`}
                        >
                          {row.title}
                        </span>
                        {row.badgeText && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#24242B] text-[#57544F] dark:text-[#C5C0B8] shrink-0">
                            {row.badgeText}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#6B6862] dark:text-[#A39F97] truncate mt-0.5">
                        {row.subtitle}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#9A958D] shrink-0" />
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="bg-[#FFFFFF] dark:bg-[#16161A] rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] p-4 sm:p-6 space-y-5 shadow-xs">
            {loadingOverview && !overview && activeSection !== 'pre_requests' ? (
              <p className="text-sm text-[#6B6862]">Loading your account details...</p>
            ) : (
              <>
                {activeSection === 'pre_requests' && <CustomerPreRequestsTab />}

                {/* SAVED ADDRESSES SUB-VIEW */}
                {activeSection === 'addresses' && overview && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                          {t.menuSavedAddresses}
                        </h2>
                        <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                          Manage delivery addresses for Ready-to-Ship & Custom-Stitched orders.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={openNewAddressForm}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#8C1D2F] text-white rounded-lg cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Address</span>
                      </button>
                    </div>

                    {showAddressForm && (
                      <form
                        onSubmit={handleSaveAddress}
                        className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold">
                            {editingAddressId ? 'Edit Delivery Address' : 'Add New Delivery Address'}
                          </h3>
                          <button
                            type="button"
                            onClick={() => setShowAddressForm(false)}
                            className="text-xs text-[#6B6862] hover:text-[#141413] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] text-[#57544F] mb-1">Label</label>
                            <select
                              value={addrLabel}
                              onChange={(e) => setAddrLabel(e.target.value)}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                            >
                              <option value="Home">Home</option>
                              <option value="Work">Work</option>
                              <option value="Studio">Studio</option>
                              <option value="Other">Other</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#57544F] mb-1">Recipient Name</label>
                            <input
                              type="text"
                              required
                              value={addrFullName}
                              onChange={(e) => setAddrFullName(e.target.value)}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#57544F] mb-1">Phone Number</label>
                            <input
                              type="tel"
                              required
                              value={addrPhone}
                              onChange={(e) => setAddrPhone(e.target.value)}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#57544F] mb-1">House / Flat Number</label>
                          <input
                            type="text"
                            required
                            value={addrLine1}
                            onChange={(e) => setAddrLine1(e.target.value)}
                            placeholder="House / Flat No., Building Name"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#57544F] mb-1">Street, Area &amp; Landmark</label>
                          <input
                            type="text"
                            value={addrLine2}
                            onChange={(e) => setAddrLine2(e.target.value)}
                            placeholder="Street, Colony / Area, Landmark (optional)"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] text-[#57544F] mb-1">City</label>
                            <div className="relative">
                              <input
                                type="text"
                                readOnly
                                aria-readonly="true"
                                value={ALLOWED_DELIVERY_CITY}
                                className="w-full px-3 py-2 pr-8 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6]/70 dark:bg-[#1D1D23] font-medium cursor-not-allowed"
                              />
                              <Lock className="w-3.5 h-3.5 text-[#6B6862] absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#57544F] mb-1">State</label>
                            <div className="relative">
                              <input
                                type="text"
                                readOnly
                                aria-readonly="true"
                                value={ALLOWED_DELIVERY_STATE}
                                className="w-full px-3 py-2 pr-8 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6]/70 dark:bg-[#1D1D23] font-medium cursor-not-allowed"
                              />
                              <Lock className="w-3.5 h-3.5 text-[#6B6862] absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                            </div>
                          </div>
                        </div>
                        <div className="space-y-2.5">
                          <DeliveryCoordinatesInput
                            id="account-address-lat-lng"
                            value={addrCoordsText}
                            onChange={(nextText, parsed) => {
                              setAddrCoordsText(nextText);
                              setAddrGps(parsed);
                            }}
                            compact
                            onNotify={(msg) => showToast(msg)}
                          />
                          <GpsCoordinatesTutorialBox compact />
                        </div>
                        <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={addrIsDefault}
                            onChange={(e) => setAddrIsDefault(e.target.checked)}
                          />
                          <span>Set as default delivery address</span>
                        </label>
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={savingAddress}
                            className="px-5 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer disabled:opacity-60"
                          >
                            {savingAddress ? 'Saving...' : editingAddressId ? 'Update Address' : 'Save Address'}
                          </button>
                        </div>
                      </form>
                    )}

                    {overview.addresses.length === 0 ? (
                      <div className="p-8 text-center border border-[#E8E4DC] dark:border-[#27272C] rounded-xl">
                        <p className="text-sm text-[#6B6862]">No delivery addresses saved yet.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {overview.addresses.map((addr) => (
                          <div
                            key={addr.id}
                            className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#24242B]">
                                  {addr.label}
                                </span>
                                {addr.isDefault && (
                                  <span className="text-[11px] font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                                    Default
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {!addr.isDefault && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetDefaultAddress(addr)}
                                    className="text-xs text-[#57544F] hover:text-[#141413] cursor-pointer"
                                  >
                                    Make Default
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditAddressForm(addr)}
                                  className="p-1.5 rounded hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                                  aria-label="Edit address"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAddress(addr.id)}
                                  className="p-1.5 rounded text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                                  aria-label="Delete address"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="text-sm font-medium text-[#141413] dark:text-[#F5F3EE] break-words">
                              {addr.fullName} · <span className="font-mono-tabular text-xs">{addr.phone}</span>
                            </div>
                            <p className="text-xs text-[#6B6862] dark:text-[#A39F97] break-words">
                              {addr.line1}
                              {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state}{addr.postalCode ? ` — ${addr.postalCode}` : ''}
                            </p>
                            {addr.deliveryLatitude != null && addr.deliveryLongitude != null && (
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                                <MapPin className="w-3 h-3 text-[#8C1D2F] shrink-0" />
                                <span className="font-mono-tabular">
                                  GPS: {formatDeliveryCoordinates(addr.deliveryLatitude, addr.deliveryLongitude)}
                                </span>
                                {buildGoogleMapsDirectionsUrl(addr.deliveryLatitude, addr.deliveryLongitude) && (
                                  <a
                                    href={buildGoogleMapsDirectionsUrl(addr.deliveryLatitude, addr.deliveryLongitude)!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[#8C1D2F] dark:text-[#E06D7E] hover:underline font-medium"
                                  >
                                    <span>View on Map</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* CHANGE LANGUAGE SUB-VIEW */}
                {activeSection === 'language' && (
                  <div className="space-y-4">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        {t.menuChangeLanguage}
                      </h2>
                      <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                        Select your preferred language for My Account and mobile navigation.
                      </p>
                    </div>
                    <div className="space-y-2.5">
                      {LANGUAGE_OPTIONS.map((opt) => {
                        const selected = language === opt.code;
                        return (
                          <button
                            key={opt.code}
                            type="button"
                            disabled={savingPrefs}
                            onClick={() => handleUpdatePreferences({ preferredLanguage: opt.code })}
                            className={`w-full p-4 rounded-xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                              selected
                                ? 'border-[#8C1D2F] bg-[#8C1D2F]/6 dark:bg-[#8C1D2F]/15'
                                : 'border-[#E8E4DC] dark:border-[#27272C] hover:bg-[#FAF9F7] dark:hover:bg-[#1D1D22]'
                            }`}
                          >
                            <div>
                              <div className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                {opt.nativeLabel} <span className="text-xs font-normal text-[#6B6862]">({opt.label})</span>
                              </div>
                              <div className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5">{opt.note}</div>
                            </div>
                            {selected && (
                              <span className="w-6 h-6 rounded-full bg-[#8C1D2F] text-white flex items-center justify-center">
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* CUSTOMER CARE SUB-VIEW */}
                {activeSection === 'care' && (
                  <div className="space-y-4">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        {t.menuCustomerCare}
                      </h2>
                      <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                        Direct assistance for orders, custom measurements, alterations, and returns.
                      </p>
                    </div>
                    {supportSettingsError && (
                      <div className="p-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200">
                        Unable to load live Customer Care details: {supportSettingsError}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {supportSettings.supportEmail ? (
                        <a
                          href={`mailto:${supportSettings.supportEmail}`}
                          className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F] transition-colors space-y-1"
                        >
                          <div className="flex items-center gap-2 text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                            <Mail className="w-4 h-4" />
                            <span>Email Concierge</span>
                          </div>
                          <div className="text-sm font-medium break-all">{supportSettings.supportEmail}</div>
                          <div className="text-xs text-[#6B6862]">Replies within 24 business hours</div>
                        </a>
                      ) : (
                        <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-1.5">
                          <div className="flex items-center gap-2 text-xs font-semibold text-[#6B6862] dark:text-[#A39F97]">
                            <Mail className="w-4 h-4" />
                            <span>Email Concierge</span>
                          </div>
                          <div className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                            {supportSettingsLoading
                              ? 'Loading Customer Care email address...'
                              : 'Customer Care email address will be displayed here once updated.'}
                          </div>
                        </div>
                      )}

                      {supportSettings.supportEnabled && supportSettings.isCallable && supportSettings.dialablePhone ? (
                        <a
                          href={`tel:${supportSettings.dialablePhone}`}
                          className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F] transition-colors space-y-1.5"
                        >
                          <div className="flex items-center gap-2 text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                            <PhoneCall className="w-4 h-4" />
                            <span>Call Support</span>
                          </div>
                          <div className="text-sm font-medium font-mono-tabular">{supportSettings.supportPhone}</div>
                          {supportSettings.supportHours && (
                            <div className="text-xs text-[#6B6862]">{supportSettings.supportHours}</div>
                          )}
                        </a>
                      ) : (
                        <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-1.5">
                          <div className="flex items-center gap-2 text-xs font-semibold text-[#6B6862] dark:text-[#A39F97]">
                            <PhoneOff className="w-4 h-4" />
                            <span>Phone Support Unavailable</span>
                          </div>
                          <div className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                            {supportSettingsLoading
                              ? 'Loading Customer Care phone number...'
                              : 'Direct telephone support is currently unavailable. Please email us or submit a ticket below.'}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold">Need help with an existing order?</div>
                        <div className="text-xs text-[#6B6862]">
                          View your order timeline, submit bespoke measurements, or contact ZENZE Customer Care for cancellations and return requests.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/orders')}
                        className="px-4 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
                      >
                        Go to My Orders
                      </button>
                    </div>

                    {/* Customer Support Ticket Submission & History */}
                    <form
                      onSubmit={handleSubmitSupportTicket}
                      className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] space-y-3 text-xs"
                    >
                      <div className="text-sm font-semibold">Submit Support Desk Inquiry (Order &amp; Return Assistance)</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-medium mb-1">Category</label>
                          <select
                            value={ticketCategory}
                            onChange={(e) => setTicketCategory(e.target.value as SupportTicketCategory)}
                            className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                          >
                            <option value="query">Order / Sizing Query</option>
                            <option value="cancellation">Order Cancellation Assistance</option>
                            <option value="return_help">Return / Exchange Help</option>
                            <option value="complaint">Complaint / Escalation</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Order Number (Optional)</label>
                          <input
                            type="text"
                            value={ticketOrderNumber}
                            onChange={(e) => setTicketOrderNumber(e.target.value)}
                            placeholder="e.g. 5831047"
                            className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Subject *</label>
                        <input
                          type="text"
                          required
                          minLength={3}
                          value={ticketSubject}
                          onChange={(e) => setTicketSubject(e.target.value)}
                          placeholder="Brief topic of your inquiry"
                          className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Details *</label>
                        <textarea
                          rows={3}
                          required
                          minLength={5}
                          value={ticketMessage}
                          onChange={(e) => setTicketMessage(e.target.value)}
                          placeholder="Describe how our support specialists can help..."
                          className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={submittingTicket}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{submittingTicket ? 'Sending...' : 'Submit Ticket'}</span>
                        </button>
                      </div>
                    </form>

                    {supportTickets.length > 0 && (
                      <div className="space-y-2.5 text-xs">
                        <div className="text-xs font-semibold uppercase tracking-wider text-[#6B6862]">
                          Your Recent Support Tickets ({supportTickets.length})
                        </div>
                        {supportTickets.map((st) => (
                          <div
                            key={st.id}
                            className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono-tabular font-semibold break-words min-w-0">
                                {st.ticketNumber} · {st.status}
                              </span>
                              <span className="text-[11px] text-[#6B6862] shrink-0">{formatDate(st.createdAt)}</span>
                            </div>
                            <div className="font-medium break-words">{st.subject}</div>
                            <p className="text-[#6B6862] break-words">{st.message}</p>
                            {st.staffReply && (
                              <div className="p-2.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] break-words">
                                <strong className="text-[#15803D]">Reply:</strong> {st.staffReply}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ACCOUNT SETTINGS SUB-VIEW */}
                {activeSection === 'settings' && prefs && (
                  <div className="space-y-6">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        {t.menuAccountSettings}
                      </h2>
                      <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                        Cash on Delivery (COD) is automatically active for all ZENZE orders. Manage your account password below.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        Payment Method
                      </span>
                      <span className="px-2.5 py-1 rounded bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0] font-semibold">
                        Cash on Delivery (COD) Only
                      </span>
                    </div>

                    <form
                      onSubmit={handleUpdatePassword}
                      className="pt-4 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-3"
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <Lock className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E]" />
                        <span>Update Account Password</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="password"
                          required
                          placeholder="Current Password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          className="px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                        <input
                          type="password"
                          required
                          minLength={6}
                          placeholder="New Password (min 6)"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                        <input
                          type="password"
                          required
                          minLength={6}
                          placeholder="Confirm New Password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={savingPassword}
                        className="px-4 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer disabled:opacity-60"
                      >
                        {savingPassword ? 'Updating...' : 'Change Password'}
                      </button>
                    </form>
                  </div>
                )}

                {/* NOTIFICATIONS SUB-VIEW */}
                {activeSection === 'notifications' && overview && prefs && (
                  <div className="space-y-5">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        {t.menuNotifications}
                      </h2>
                      <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                        Control order alerts and review your recent ZENZE notifications.
                      </p>
                    </div>

                    <div className="space-y-3">
                      <label className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between gap-3 cursor-pointer">
                        <div className="min-w-0">
                          <div className="text-sm font-medium">Order, Stitching & Delivery Updates</div>
                          <div className="text-xs text-[#6B6862]">
                            Payment receipts, measurement reminders, and dispatch alerts.
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={prefs.notifyOrderUpdates}
                          disabled={savingPrefs}
                          onChange={(e) =>
                            handleUpdatePreferences({ notifyOrderUpdates: e.target.checked })
                          }
                          className="w-4 h-4 accent-[#8C1D2F] shrink-0"
                        />
                      </label>

                      <label className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between gap-3 cursor-pointer">
                        <div className="min-w-0">
                          <div className="text-sm font-medium">Collection & New Arrival Updates</div>
                          <div className="text-xs text-[#6B6862]">
                            New collection drops and seasonal releases.
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={prefs.notifyPromotions}
                          disabled={savingPrefs}
                          onChange={(e) =>
                            handleUpdatePreferences({ notifyPromotions: e.target.checked })
                          }
                          className="w-4 h-4 accent-[#8C1D2F]"
                        />
                      </label>
                    </div>

                    <div className="space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B6862]">
                        Recent Account Notifications
                      </h3>
                      {overview.notifications.length === 0 ? (
                        <div className="p-6 text-center border border-[#E8E4DC] dark:border-[#27272C] rounded-xl text-xs text-[#6B6862]">
                          No order notifications yet. Alerts for your orders and bespoke measurements will appear here.
                        </div>
                      ) : (
                        overview.notifications.map((n) => (
                          <div
                            key={n.id}
                            className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                              <span className="font-semibold text-[#8C1D2F] dark:text-[#E06D7E] break-words min-w-0">
                                {n.orderNumber ? `Order ${n.orderNumber}` : 'ZENZE Update'}
                              </span>
                              <span className="text-[#6B6862] shrink-0">{formatDate(n.createdAt)}</span>
                            </div>
                            <p className="text-xs text-[#141413] dark:text-[#F5F3EE] break-words">{n.messageBody}</p>
                            {n.measurementLink && (
                              <button
                                type="button"
                                onClick={() => {
                                  try {
                                    const parsed = new URL(n.measurementLink, window.location.origin);
                                    navigate(parsed.pathname + parsed.search);
                                  } catch {
                                    navigate(`/measurements/${n.orderNumber}`);
                                  }
                                }}
                                className="text-xs font-semibold text-[#8C1D2F] hover:underline cursor-pointer"
                              >
                                Open Measurement Form →
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* PRIVACY POLICY SUB-VIEW */}
                {activeSection === 'privacy' && (
                  <div className="space-y-3 text-sm text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                    <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      {t.menuPrivacyPolicy}
                    </h2>
                    <p>
                      ZENZE respects your privacy and collects only the details required to fulfill Ready-to-Ship orders, craft Custom-Stitched garments, and support your deliveries.
                    </p>
                    <p>
                      <strong>1. Account & Contact Information:</strong> Your name, mobile number, email address, and saved delivery addresses are stored securely and are only visible to you and authorized ZENZE order administrators.
                    </p>
                    <p>
                      <strong>2. Custom Measurements:</strong> Body measurements submitted for bespoke outfits are used strictly by our tailoring team to craft your commissioned garment.
                    </p>
                    <p>
                      <strong>3. Cash on Delivery (COD) Payment:</strong> All ZENZE orders are fulfilled via Cash on Delivery. Payment is collected when your order is delivered, and ZENZE never collects or stores card details or banking PINs.
                    </p>
                  </div>
                )}

                {/* TERMS & CONDITIONS SUB-VIEW */}
                {activeSection === 'terms' && (
                  <div className="space-y-3 text-sm text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                    <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      {t.menuTermsConditions}
                    </h2>
                    <p>
                      <strong>1. Ready-to-Ship &amp; Custom Stitching:</strong> Ready-to-Ship dresses dispatch within published timelines. Custom-Stitched pieces require accurate measurement submission after placing your order.
                    </p>
                    <p>
                      <strong>2. Cash on Delivery (COD):</strong> All orders on ZENZE use Cash on Delivery, with the full order total payable in cash upon delivery.
                    </p>
                    <p>
                      <strong>3. Cancellations &amp; Returns:</strong> {CUSTOMER_RETURN_POLICY_PARAGRAPHS[0]} {CUSTOMER_RETURN_POLICY_PARAGRAPHS[1]} {CUSTOMER_RETURN_POLICY_PARAGRAPHS[2]}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  // MY ORDERS VIEW
  return (
    <div className="max-w-5xl 2xl:max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 sm:pb-6 border-b border-[#E8E4DC] dark:border-[#27272C]">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(1.6rem,3.5vw,2rem)] leading-[1.15] font-semibold text-[#141413] dark:text-[#F5F3EE]">
            {t.menuMyOrders}
          </h1>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-1">
            Track order status, submit custom measurements, and view return &amp; refund updates or contact ZENZE Customer Care.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/account')}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
        >
          <User className="w-3.5 h-3.5" />
          <span>{t.myAccount}</span>
        </button>
      </div>

      {loadingOrders ? (
        <p className="text-sm text-[#6B6862]">Loading your orders...</p>
      ) : orders.length === 0 ? (
        <div className="py-16 px-5 text-center border border-[#E8E4DC] dark:border-[#27272C] rounded-xl bg-[#FFFFFF] dark:bg-[#16161A] space-y-2">
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            No Orders Yet
          </h2>
          <p className="text-sm text-[#6B6862] dark:text-[#A39F97]">
            You haven&apos;t placed any orders yet.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {orders.map((order) => {
            const dg = order.deliveryGuarantee;
            const guaranteeEligible = dg
              ? dg.eligible
              : order.four_day_guarantee_eligible !== 0 &&
                order.four_day_guarantee_eligible !== false;
            const confirmedAtStr =
              dg?.orderConfirmedAt || order.order_confirmed_at || order.created_at;
            const deadlineStr =
              dg?.promisedDeliveryDeadline || order.promised_delivery_deadline || null;
            const isDelayed = Boolean(guaranteeEligible && dg?.isDelayed);
            return (
              <div
                key={order.id}
                className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs text-[#6B6862] dark:text-[#A39F97] break-words">
                      Order{' '}
                      <span className="font-mono-tabular font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        {order.order_number}
                      </span>{' '}
                      · Confirmed {formatGuaranteeDateTime(confirmedAtStr)}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                        Status: {order.order_status}
                      </span>
                      {order.delivered_at && order.order_status === 'Delivered' && (
                        <span className="text-xs font-normal text-[#6B6862] dark:text-[#A39F97]">
                          · Delivered on {formatDate(order.delivered_at)}
                        </span>
                      )}
                      {guaranteeEligible && dg && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                            isDelayed
                              ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                              : 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                          }`}
                        >
                          <Truck className="w-3 h-3 shrink-0" />
                          <span>{dg.statusLabel}</span>
                        </span>
                      )}
                    </div>
                    {guaranteeEligible && deadlineStr && (
                      <div className="text-xs text-[#57544F] dark:text-[#B5B0A8]">
                        {DELIVERY_GUARANTEE_TITLE} · Expected Delivery Date:{' '}
                        <strong className="text-[#141413] dark:text-[#F5F3EE]">
                          {formatGuaranteeDate(deadlineStr)}
                        </strong>
                      </div>
                    )}
                  </div>
                  <div className="text-left sm:text-right text-xs space-y-0.5">
                    <div className="inline-flex items-center gap-1.5 px-2 py-0.5 mb-0.5 rounded bg-[#FAF9F7] dark:bg-[#1E1E24] border border-[#E8E4DC] dark:border-[#27272C] text-[10px] font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      <span>
                        {String(order.paymentMethod || order.payment_method || order.payments?.[0]?.method || 'COD').toUpperCase() === 'COD'
                          ? 'Cash on Delivery (COD)'
                          : String(order.paymentMethod || order.payment_method || 'COD').toUpperCase()}
                      </span>
                      <span>·</span>
                      <span className="capitalize">{order.payment_status.replace(/_/g, ' ')}</span>
                    </div>
                    <div className="font-mono-tabular">
                      Total: <strong>{formatINR(order.total_amount)}</strong> · Paid:{' '}
                      <strong>{formatINR(order.amount_paid)}</strong>
                    </div>
                    {isDelayed && (
                      <div className="font-mono-tabular text-[#15803D] dark:text-[#86EFAC] font-semibold">
                        Parcel Delivery: FREE (₹0)
                      </div>
                    )}
                    {order.remaining_balance > 0 && (
                      <div className="font-mono-tabular text-[#8C1D2F] dark:text-[#E06D7E]">
                        Payable on Delivery:{' '}
                        <strong>{formatINR(order.remaining_balance)}</strong>
                      </div>
                    )}
                  </div>
                </div>

                {isDelayed && (
                  <div className="p-3.5 rounded-lg border border-[#16A34A]/35 bg-[#DCFCE7]/70 dark:bg-[#14532D]/40 text-xs space-y-1">
                    <div className="flex items-center gap-2 font-semibold text-[#166534] dark:text-[#BBF7D0]">
                      <Truck className="w-4 h-4 shrink-0" />
                      <span>{dg?.customerMessage || DELIVERY_DELAYED_CUSTOMER_MESSAGE}</span>
                    </div>
                    {dg && dg.waivedDeliveryAmount > 0 && dg.deliveryRefundStatus === 'waived_cod' && (
                      <p className="text-[#166534]/90 dark:text-[#BBF7D0]/90">
                        Your delivery charge of {formatINR(dg.waivedDeliveryAmount)} has been automatically waived from your COD payable total.
                      </p>
                    )}
                    {dg && dg.deliveryRefundEligibleAmount > 0 && (
                      <p className="text-[#166534]/90 dark:text-[#BBF7D0]/90">
                        Delivery charge of {formatINR(dg.deliveryRefundEligibleAmount)} is{' '}
                        <strong>
                          {dg.deliveryRefundStatus === 'refunded'
                            ? 'Refunded'
                            : 'Eligible for Refund'}
                        </strong>
                        .
                      </p>
                    )}
                  </div>
                )}

                {/* Manual Admin Order Status Timeline */}
                {order.statusHistory && order.statusHistory.length > 0 && (
                  <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#111115] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                      <span>Order Status Timeline</span>
                      <div className="flex flex-wrap items-center gap-3">
                        {guaranteeEligible && deadlineStr && (
                          <span className="normal-case font-medium text-[#141413] dark:text-[#F5F3EE]">
                            Expected Delivery: <strong>{formatGuaranteeDate(deadlineStr)}</strong>
                            {dg ? ` · ${dg.statusLabel}` : ''}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => navigate('/contact')}
                          className="text-[#8C1D2F] dark:text-[#E06D7E] hover:underline normal-case font-medium cursor-pointer"
                        >
                          Need Help? Support Center
                        </button>
                      </div>
                    </div>
                    <ol className="space-y-1.5 text-xs">
                      {order.statusHistory.map((step, sIdx) => {
                        const isLatest = sIdx === order.statusHistory!.length - 1;
                        return (
                          <li key={step.id} className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <span
                                className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                                  isLatest ? 'bg-[#8C1D2F] dark:bg-[#E06D7E]' : 'bg-[#B8B2A7] dark:bg-[#4B4B55]'
                                }`}
                              />
                              <div>
                                <span
                                  className={`font-semibold ${
                                    isLatest
                                      ? 'text-[#141413] dark:text-[#F5F3EE]'
                                      : 'text-[#57544F] dark:text-[#A39F97]'
                                  }`}
                                >
                                  {step.status}
                                </span>
                                {step.note && (
                                  <span className="text-[#6B6862] dark:text-[#A39F97] ml-1.5">· {step.note}</span>
                                )}
                              </div>
                            </div>
                            <span className="font-mono-tabular text-[11px] text-[#6B6862] dark:text-[#A39F97] shrink-0">
                              {formatDate(step.createdAt)}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}

                <div className="space-y-3">
                  {order.items.map((item) => {
                    const elig = order.returnEligibilityByItemId?.[item.id];
                    const itemReturnReq = order.returnRequests?.find((r) =>
                      r.items.some((ri) => ri.orderItemId === item.id)
                    );
                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => void openOrderDetails(order, item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            void openOrderDetails(order, item);
                          }
                        }}
                        aria-label={`View order details for ${item.product_name}, Order Number ${order.order_number}`}
                        className="p-3 rounded-lg border border-[#E8E4DC]/80 dark:border-[#27272C]/80 bg-[#FAF9F7]/60 dark:bg-[#0E0E10]/50 space-y-2.5 cursor-pointer hover:border-[#8C1D2F]/60 hover:bg-[#FAF9F7] dark:hover:bg-[#16161C] transition-colors focus:outline-none focus:ring-2 focus:ring-[#8C1D2F]/40"
                      >
                        <div className="flex flex-col min-[380px]:flex-row items-start min-[380px]:items-center gap-3 sm:gap-4">
                          <div className="w-20 h-24 min-[380px]:w-16 min-[380px]:h-20 rounded-md overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                            <SmartImage
                              src={item.color_image_url}
                              alt={item.product_name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex-1 w-full min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold line-clamp-2 break-words">{item.product_name}</p>
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228] text-[#57544F] dark:text-[#C5C0B8] shrink-0">
                                {item.product_type === 'custom_stitching' ? 'Custom Stitching' : 'Ready-to-Ship'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6862] dark:text-[#A39F97]">
                              {item.color_name && item.color_name.trim() !== '' && (
                                <span className="inline-flex items-center gap-1.5">
                                  {item.color_hex && (
                                    <span
                                      className="w-3 h-3 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                                      style={{ backgroundColor: item.color_hex }}
                                    />
                                  )}
                                  <span>
                                    Colour: <strong className="text-[#141413] dark:text-[#F5F3EE]">{item.color_name}</strong>
                                    {item.color_hex ? ` (${item.color_hex})` : ''}
                                  </span>
                                  <span>·</span>
                                </span>
                              )}
                              <span>Size: <strong className="text-[#141413] dark:text-[#F5F3EE]">{item.size_code}</strong></span>
                              <span>· Qty: <strong className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">{item.quantity}</strong></span>
                            </div>
                            {order.order_status === 'Delivered' && elig?.deliveredAt && (
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium ${
                                    elig.hasActiveRequest
                                      ? 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]'
                                      : elig.withinStandardWindow
                                        ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                                        : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#24242B] dark:text-[#9CA3AF]'
                                  }`}
                                >
                                  <Clock className="w-3 h-3" />
                                  <span>
                                    {elig.hasActiveRequest
                                      ? `Active Request: ${elig.activeReturnNumber}`
                                      : formatRemainingWindow(elig.remainingMs)}
                                  </span>
                                </span>
                                {elig.returnDeadlineAt && (
                                  <span className="text-[#6B6862] dark:text-[#A39F97]">
                                    Return Deadline: {elig.returnDeadlineFormatted || formatDate(elig.returnDeadlineAt)}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="w-full min-[380px]:w-auto flex flex-row min-[380px]:flex-col items-center min-[380px]:items-end justify-between gap-2 shrink-0 pt-1 min-[380px]:pt-0">
                            <div className="text-sm font-mono-tabular font-semibold">
                              {formatINR(item.unit_price * item.quantity)}
                            </div>

                            {order.order_status === 'Delivered' &&
                              elig &&
                              !elig.hasActiveRequest &&
                              (elig.withinStandardWindow && elig.canSubmitStandardReturn ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setReturnModalTarget({
                                      orderNumber: order.order_number,
                                      orderCreatedAt: order.created_at,
                                      item,
                                      eligibility: elig,
                                    });
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#8C1D2F] hover:bg-[#701625] text-white transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Return</span>
                                </button>
                              ) : (
                                <div className="flex flex-col items-end gap-1 max-w-[240px] text-right">
                                  <button
                                    type="button"
                                    disabled
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#E5E7EB] dark:bg-[#27272C] text-[#6B7280] dark:text-[#9CA3AF] cursor-not-allowed"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>Return</span>
                                  </button>
                                  <span className="text-[11px] leading-snug text-[#991B1B] dark:text-[#FCA5A5]">
                                    Return period has expired. Returns are accepted only within 3 days of delivery.
                                  </span>
                                </div>
                              ))}

                            {order.order_status === 'Delivered' && elig?.hasActiveRequest && itemReturnReq && (
                              <div className="flex flex-col items-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedReturnIds((prev) => ({
                                      ...prev,
                                      [itemReturnReq.id]: !prev[itemReturnReq.id],
                                    }));
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold rounded-md border border-[#8C1D2F]/40 text-[#8C1D2F] dark:text-[#E06D7E] hover:bg-[#8C1D2F]/10 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>
                                    {formatCustomerReturnStatus(itemReturnReq.status)} · {itemReturnReq.returnNumber}
                                  </span>
                                </button>
                              </div>
                            )}
                            <span className="text-[11px] font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline">
                              View Order Details →
                            </span>
                          </div>
                        </div>

                        {/* Rate & Review — strictly for Delivered orders */}
                        {order.order_status === 'Delivered' &&
                          Boolean(item.product_id) &&
                          customerToken && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => e.stopPropagation()}
                              className="pt-3 mt-1 border-t border-[#E8E4DC]/80 dark:border-[#27272C]/80 cursor-default"
                            >
                              {activeReviewItemId === item.id ? (
                                <div className="space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 min-w-0 text-xs font-semibold uppercase tracking-[0.12em] text-[#141413] dark:text-[#F5F3EE]">
                                      <Star className="w-3.5 h-3.5 shrink-0 text-[#D97706] fill-current" />
                                      <span className="break-words">
                                        {item.review ? 'Edit Your Review' : 'Rate & Review'}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setActiveReviewItemId(null)}
                                      className="text-xs text-[#6B6862] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
                                    >
                                      Close
                                    </button>
                                  </div>
                                  <DressReviewForm
                                    token={customerToken}
                                    productSlug={item.product_slug || undefined}
                                    orderItemId={item.id}
                                    existingReview={item.review || null}
                                    initialRating={prefillStarByItemId[item.id] || 0}
                                    compact
                                    onCancel={() => setActiveReviewItemId(null)}
                                    onSuccess={async () => {
                                      setActiveReviewItemId(null);
                                      setPrefillStarByItemId((prev) => {
                                        const next = { ...prev };
                                        delete next[item.id];
                                        return next;
                                      });
                                      showToast(
                                        item.review
                                          ? 'Review Updated!'
                                          : 'Review Submitted! Thank you for sharing your experience.'
                                      );
                                      await loadOrders();
                                    }}
                                  />
                                </div>
                              ) : item.review ? (
                                <div className="space-y-2.5 bg-white dark:bg-[#16161A] rounded-lg border border-[#E8E4DC] dark:border-[#27272C] p-3.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                        Your Review
                                      </span>
                                      <StarRatingDisplay rating={item.review.rating} size="sm" showNumeric />
                                      <span
                                        className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                                          item.review.moderationStatus === 'approved'
                                            ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                                            : item.review.moderationStatus === 'hidden'
                                              ? 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#24242B] dark:text-[#9CA3AF]'
                                              : item.review.moderationStatus === 'rejected'
                                                ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                                                : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D]'
                                        }`}
                                      >
                                        {item.review.moderationStatus === 'approved'
                                          ? 'Published'
                                          : item.review.moderationStatus === 'hidden'
                                            ? 'Hidden by Admin'
                                            : item.review.moderationStatus === 'rejected'
                                              ? 'Rejected'
                                              : 'Pending Review'}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setActiveReviewItemId(item.id)}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#DCD7CE] dark:border-[#2E2E35] text-xs font-medium text-[#141413] dark:text-[#F5F3EE] hover:border-[#141413] dark:hover:border-[#F5F3EE] cursor-pointer"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                      <span>Edit Review</span>
                                    </button>
                                  </div>
                                  {item.review.title && (
                                    <div className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                      {item.review.title}
                                    </div>
                                  )}
                                  <p className="text-xs sm:text-sm text-[#4B4843] dark:text-[#C5C1B9] whitespace-pre-line leading-relaxed">
                                    {item.review.comment}
                                  </p>
                                  {item.review.photoUrls.length > 0 && (
                                    <div className="flex flex-wrap gap-2 pt-0.5">
                                      {item.review.photoUrls.map((url, idx) => (
                                        <button
                                          key={`${item.review!.id}-p-${idx}`}
                                          type="button"
                                          onClick={() => setReviewLightboxUrl(url)}
                                          className="w-14 h-16 rounded-md overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] hover:opacity-90 cursor-pointer"
                                        >
                                          <SmartImage
                                            src={url}
                                            alt={`Your review photo ${idx + 1}`}
                                            className="w-full h-full object-cover"
                                          />
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                  <div className="text-[11px] text-[#7A766F] dark:text-[#9A968F]">
                                    Submitted {formatDate(item.review.createdAt)}
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#16161A] rounded-lg border border-[#E8E4DC] dark:border-[#27272C] px-3.5 py-3">
                                  <div className="space-y-1.5">
                                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                      <Star className="w-3.5 h-3.5 text-[#D97706] fill-current" />
                                      <span>Rate &amp; Review</span>
                                    </div>
                                    <p className="text-xs text-[#57544F] dark:text-[#B5B0A8]">
                                      Your order has been delivered! We hope you love your dress. Please share your experience.
                                    </p>
                                    <AnimatedStarRating
                                      value={prefillStarByItemId[item.id] || 0}
                                      onChange={(star) => {
                                        setPrefillStarByItemId((prev) => ({ ...prev, [item.id]: star }));
                                        setActiveReviewItemId(item.id);
                                      }}
                                      size="sm"
                                      compact
                                      showLabel={false}
                                      ariaLabel={`Rate ${item.product_name}`}
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setActiveReviewItemId(item.id)}
                                    disabled={!item.product_slug}
                                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 shrink-0"
                                  >
                                    <Star className="w-3.5 h-3.5" />
                                    <span>Rate &amp; Review</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                      </div>
                    );
                  })}
                </div>

                {/* Refund Amount & Refund Status Summary in Order Details */}
                {(order.refundSummary ||
                  order.payment_status === 'refunded' ||
                  order.payment_status === 'partially_refunded') && (
                  <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#111115] space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                        Return &amp; Refund Summary
                        {order.refundSummary?.returnNumber
                          ? ` (${order.refundSummary.returnNumber})`
                          : ''}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${getReturnStatusPillClass(
                          order.refundSummary?.refundStatus ||
                            order.refundSummary?.returnStatus ||
                            order.payment_status
                        )}`}
                      >
                        Refund Status:{' '}
                        {order.refundSummary?.refundStatus ||
                          (order.payment_status === 'refunded'
                            ? 'Refunded'
                            : 'Partially Refunded')}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <span className="text-[#6B6862] dark:text-[#A39F97]">Return Status: </span>
                        <strong>{order.refundSummary?.returnStatus || 'Updated'}</strong>
                      </div>
                      {order.refundSummary?.applicableDeduction !== null &&
                        order.refundSummary?.applicableDeduction !== undefined && (
                          <div>
                            <span className="text-[#6B6862] dark:text-[#A39F97]">Handling Deduction: </span>
                            <strong className="font-mono-tabular">
                              {formatINR(order.refundSummary.applicableDeduction)}
                            </strong>{' '}
                            <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                              {order.refundSummary.applicableDeduction > 0
                                ? '(Voluntary Return)'
                                : '(Full Refund / ₹0 Deduction)'}
                            </span>
                          </div>
                        )}
                      {order.refundSummary?.refundAmount !== null &&
                        order.refundSummary?.refundAmount !== undefined && (
                          <div>
                            <span className="text-[#6B6862] dark:text-[#A39F97]">Refund Amount: </span>
                            <strong className="font-mono-tabular text-[#15803D] dark:text-[#86EFAC]">
                              {formatINR(order.refundSummary.refundAmount)}
                            </strong>
                          </div>
                        )}
                    </div>
                    {order.refundSummary?.itemCondition && (
                      <div className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                        <strong>Recorded Item Condition:</strong> {order.refundSummary.itemCondition}
                      </div>
                    )}
                  </div>
                )}

                {/* Live Return & Exchange Tracking Cards */}
                {order.returnRequests && order.returnRequests.length > 0 && (
                  <div className="space-y-3 pt-1">
                    {order.returnRequests.map((rr) => {
                      const isExpanded = expandedReturnIds[rr.id] ?? true;
                      const steps: readonly string[] =
                        rr.requestType === 'exchange'
                          ? [
                              'Return Requested',
                              'Admin Review',
                              'Return Approved',
                              'Pickup Assigned',
                              'Pickup Scheduled',
                              'Driver On The Way',
                              'Dress Collected',
                              'Received at Inspection Location',
                              'Exchange Processing',
                              'Exchange Shipped',
                              'Exchange Delivered',
                            ]
                          : POLICY_RETURN_STATUSES.slice(0, 7);
                      const stepMap = rr.requestType === 'exchange' ? EXCHANGE_STEP_MAP : CANONICAL_RETURN_STEP_MAP;
                      const normalizedStatus = stepMap[rr.status] || rr.status;
                      const currentStepIdx = steps.indexOf(normalizedStatus);
                      const isRejectedStatus =
                        rr.status === 'Rejected' || rr.status === 'Return Rejected';
                      const slaBanner =
                        !isRejectedStatus && rr.status !== 'Refund Completed' && rr.status !== 'Refunded'
                          ? formatCustomerSla(rr.refundDeadlineAt, nowMs)
                          : null;

                      return (
                        <div
                          key={rr.id}
                          className="p-4 rounded-xl border border-[#D8D1C5] dark:border-[#303038] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-tabular text-xs font-bold text-[#141413] dark:text-[#F5F3EE]">
                                {rr.returnNumber}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold ${getReturnStatusPillClass(
                                  rr.status
                                )}`}
                              >
                                {formatCustomerReturnStatus(rr.status)}
                              </span>
                              {rr.hasOriginalPackaging && (
                                <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#DCFCE7]/70 dark:bg-[#14532D]/50 text-[#166534] dark:text-[#BBF7D0]">
                                  Original Box Confirmed
                                </span>
                              )}
                              <span className="text-[11px] px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228] text-[#57544F] dark:text-[#C5C0B8]">
                                {rr.requestType === 'exchange' ? 'Exchange' : 'Return'}
                              </span>
                              {rr.isStatutoryException && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E]">
                                  Full Refund Protection (₹0 Deduction)
                                </span>
                              )}
                              {slaBanner && (
                                <span
                                  className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded ${
                                    slaBanner.overdue
                                      ? 'bg-[#FEE2E2] text-[#991B1B]'
                                      : 'bg-[#FEF3C7] text-[#92400E]'
                                  }`}
                                >
                                  <Timer className="w-3 h-3" />
                                  <span>{slaBanner.text}</span>
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedReturnIds((prev) => ({ ...prev, [rr.id]: !isExpanded }))
                              }
                              className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                            >
                              {isExpanded ? 'Hide Tracking' : 'View Tracking'}
                            </button>
                          </div>

                          <div className="text-xs text-[#57544F] dark:text-[#B5B0A8]">
                            <strong>Reason:</strong> {rr.reasonLabel} · Logged {formatDate(rr.createdAt)}
                            {rr.pickupDeadlineAt && !isRejectedStatus && (
                              <span className="ml-2 text-[#8C1D2F] dark:text-[#E06D7E]">
                                · 2-Day Pickup Due: {formatDate(rr.pickupDeadlineAt)}
                              </span>
                            )}
                          </div>

                          {rr.itemCondition && (
                            <div className="p-2.5 rounded-lg bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] text-xs">
                              <strong>Returned Item Condition:</strong> {rr.itemCondition}
                              {rr.conditionNotes ? ` — ${rr.conditionNotes}` : ''}
                            </div>
                          )}

                          {(rr.rejectionReason || rr.refundRejectionReason) && isRejectedStatus && (
                            <div className="p-2.5 rounded-lg bg-[#FEE2E2]/80 dark:bg-[#451A1A] text-xs text-[#991B1B] dark:text-[#FCA5A5]">
                              <strong>Rejection Explanation:</strong>{' '}
                              {rr.refundRejectionReason || rr.rejectionReason}
                            </div>
                          )}

                          {rr.customerComment && (
                            <div className="p-2.5 rounded-lg bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] text-xs">
                              <strong>Admin Update:</strong> {rr.customerComment}
                            </div>
                          )}

                          {isExpanded && (
                            <div className="space-y-3 pt-1">
                              {/* Lifecycle Stepper */}
                              {!isRejectedStatus && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {steps.map((st, idx) => {
                                    const completed = currentStepIdx >= idx;
                                    return (
                                      <span
                                        key={st}
                                        className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                                          completed
                                            ? 'border-[#8C1D2F] bg-[#8C1D2F] text-white'
                                            : 'border-[#E8E4DC] dark:border-[#27272C] text-[#9A958D]'
                                        }`}
                                      >
                                        {idx + 1}. {st}
                                      </span>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Pickup, Refund Calculation, Refund & Exchange Details */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                                {rr.pickup && rr.pickup.pickupStatus !== 'not_scheduled' && (
                                  <div className="p-3 rounded-lg bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] space-y-1.5">
                                    <div className="font-semibold flex items-center gap-1.5 text-[#141413] dark:text-[#F5F3EE]">
                                      <Truck className="w-3.5 h-3.5 text-[#8C1D2F]" />
                                      <span>Reverse Pickup Details</span>
                                    </div>
                                    <div className="text-[#6B6862] dark:text-[#A39F97]">
                                      Status:{' '}
                                      <strong className="capitalize">
                                        {rr.pickup.pickupStatus.replace(/_/g, ' ')}
                                      </strong>
                                    </div>
                                    {rr.pickup.assignedStaffName && (
                                      <div>
                                        Driver: <strong>{rr.pickup.assignedStaffName}</strong>
                                      </div>
                                    )}
                                    {rr.pickup.pickupDate && (
                                      <div>
                                        Scheduled: {rr.pickup.pickupDate}{' '}
                                        {rr.pickup.pickupSlot ? `(${rr.pickup.pickupSlot})` : ''}
                                      </div>
                                    )}
                                    {rr.pickup.collectedDate && (
                                      <div className="text-[#15803D] dark:text-[#86EFAC] font-medium">
                                        Collected on {rr.pickup.collectedDate}{' '}
                                        {rr.pickup.collectedTime ? `at ${rr.pickup.collectedTime}` : ''}
                                      </div>
                                    )}
                                    {rr.pickup.confirmationPhotoUrl && (
                                      <a
                                        href={rr.pickup.confirmationPhotoUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#8C1D2F] dark:text-[#E06D7E] hover:underline"
                                      >
                                        <Camera className="w-3 h-3" />
                                        <span>View Driver Collection Photo</span>
                                      </a>
                                    )}
                                  </div>
                                )}

                                {rr.refundCalculation && rr.requestType === 'return' && (
                                  <div className="p-3 rounded-lg bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] space-y-1">
                                    <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                      Refund Breakdown
                                    </div>
                                    <div>
                                      Customer Paid:{' '}
                                      <strong className="font-mono-tabular">
                                        {formatINR(rr.refundCalculation.customerPaidAmount)}
                                      </strong>
                                    </div>
                                    <div>
                                      Disclosed Deductions:{' '}
                                      <strong className="font-mono-tabular text-[#D97706]">
                                        -{formatINR(rr.refundCalculation.applicableDeductions)}
                                      </strong>
                                    </div>
                                    <div>
                                      Final Refund Amount:{' '}
                                      <strong className="font-mono-tabular text-[#15803D]">
                                        {formatINR(rr.refundCalculation.finalRefundAmount)}
                                      </strong>
                                    </div>
                                    {(rr.refundCalculation.deductionReason || rr.refundCalculation.policyNotice) && (
                                      <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] pt-1">
                                        {rr.refundCalculation.deductionReason || rr.refundCalculation.policyNotice}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {rr.refund && (
                                  <div className="p-3 rounded-lg bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] space-y-1">
                                    <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                      Refund Payment Status
                                    </div>
                                    <div>
                                      Amount:{' '}
                                      <strong className="font-mono-tabular">
                                        {formatINR(rr.refund.amount)}
                                      </strong>{' '}
                                      · Status: <strong className="capitalize">{rr.refund.status}</strong>
                                    </div>
                                    <div className="text-[#6B6862] dark:text-[#A39F97] capitalize">
                                      Mode: {rr.refund.refundMode.replace(/_/g, ' ')}
                                    </div>
                                    {rr.refund.transactionReference && (
                                      <div className="font-mono-tabular text-[11px]">
                                        Ref / UTR ID: <strong>{rr.refund.transactionReference}</strong>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {rr.exchange && (
                                  <div className="p-3 rounded-lg bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] space-y-1">
                                    <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                                      Exchange Replacement
                                    </div>
                                    <div>
                                      {rr.exchange.replacementColorName} · Size{' '}
                                      <strong>{rr.exchange.replacementSizeCode}</strong>
                                    </div>
                                    <div className="text-[#6B6862] dark:text-[#A39F97] capitalize">
                                      Status: {rr.exchange.status.replace(/_/g, ' ')}
                                    </div>
                                    {(rr.exchange.courierName || rr.exchange.trackingNumber) && (
                                      <div className="font-mono-tabular text-[11px]">
                                        {rr.exchange.courierName}{' '}
                                        {rr.exchange.trackingNumber
                                          ? `· Tracking: ${rr.exchange.trackingNumber}`
                                          : ''}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Proof Photos */}
                              {rr.images.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {rr.images.map((im) => (
                                    <a
                                      key={im.id}
                                      href={im.imageUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="w-12 h-14 rounded overflow-hidden border border-[#E8E4DC] dark:border-[#27272C]"
                                    >
                                      <SmartImage
                                        src={im.imageUrl}
                                        alt="Return proof"
                                        className="w-full h-full object-cover"
                                      />
                                    </a>
                                  ))}
                                </div>
                              )}

                              {/* Public Status History */}
                              {rr.history.length > 0 && (
                                <div className="space-y-1.5 border-t border-[#E8E4DC]/70 dark:border-[#27272C]/70 pt-2">
                                  <div className="text-[11px] font-semibold text-[#6B6862]">
                                    Timeline Updates
                                  </div>
                                  <ul className="space-y-1 text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                                    {rr.history.map((h) => (
                                      <li key={h.id} className="flex flex-wrap justify-between gap-2">
                                        <span>
                                          <strong className="text-[#141413] dark:text-[#F5F3EE]">
                                            {h.status}:
                                          </strong>{' '}
                                          {h.note}
                                        </span>
                                        <span className="font-mono-tabular text-[10px] text-[#9A958D]">
                                          {formatDate(h.createdAt)}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {order.product_type_summary !== 'ready_to_ship' && order.order_status !== 'Cancelled' && (
                    <button
                      type="button"
                      onClick={() => navigate(`/measurements/${order.order_number}`)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
                    >
                      <Ruler className="w-3.5 h-3.5" />
                      <span>
                        {order.measurements[0]?.status === 'submitted'
                          ? 'View / Update Measurements'
                          : 'Submit Measurements'}
                      </span>
                    </button>
                  )}

                  {order.notifications[0]?.manualWhatsAppUrl && (
                    <a
                      href={order.notifications[0].manualWhatsAppUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md"
                    >
                      <span>WhatsApp Link</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}

                </div>

                {/* Cancellation, Return & Customer Care Assistance Policy inside Order Details */}
                <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      <Headphones className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E]" />
                      <span>Order Cancellation, Return &amp; Refund Policy</span>
                    </div>
                    {supportSettings.supportEnabled && supportSettings.isCallable && supportSettings.dialablePhone && (
                      <a
                        href={`tel:${supportSettings.dialablePhone}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#701625] text-white rounded-md transition-colors"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>Call Customer Care</span>
                      </a>
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                    {CUSTOMER_RETURN_POLICY_PARAGRAPHS.map((para, idx) => (
                      <p key={idx}>{para}</p>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center justify-between gap-2 text-xs">
                    {supportSettings.supportEnabled && supportSettings.isCallable && supportSettings.dialablePhone ? (
                      <div className="text-[#141413] dark:text-[#F5F3EE]">
                        <span className="text-[#6B6862] dark:text-[#A39F97]">Customer Care Number: </span>
                        <strong className="font-mono-tabular">{supportSettings.supportPhone}</strong>
                        {supportSettings.supportHours && (
                          <span className="text-[#6B6862] dark:text-[#A39F97] ml-2">
                            ({supportSettings.supportHours})
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-[#6B6862] dark:text-[#A39F97]">
                        Contact ZENZE Customer Care via our Support Desk for cancellation or return assistance.
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('/account?tab=care')}
                      className="text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] hover:underline cursor-pointer"
                    >
                      Open Support Desk
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {orderDetailTarget && (() => {
        const activeOrder = orderDetailTarget.order;
        const activeItem = orderDetailTarget.item;
        const matchedMeasurement = activeOrder.measurements?.find(
          (m) => m.order_item_id === activeItem.id
        );
        const addr = activeOrder.deliveryAddress || null;
        const deliveryChargeValue = Number(activeOrder.delivery_charge || 0);
        const productSubtotal = Number(activeItem.unit_price || 0) * Number(activeItem.quantity || 1);
        const measurementEntries = matchedMeasurement
          ? [
              ['Chest', matchedMeasurement.chest],
              ['Waist', matchedMeasurement.waist],
              ['Hips', matchedMeasurement.hips],
              ['Shoulder', matchedMeasurement.shoulder],
              ['Sleeve Length', matchedMeasurement.sleeve_length],
              ['Dress Length', matchedMeasurement.dress_length],
              ['Neck Depth', matchedMeasurement.neck_depth],
              ['Armhole', matchedMeasurement.armhole],
              ['Other', matchedMeasurement.other_measurements],
            ].filter((entry): entry is [string, string] => Boolean(entry[1] && String(entry[1]).trim()))
          : [];
        const streetLines = addr?.fullDeliveryAddress
          ? [addr.fullDeliveryAddress]
          : [
              [addr?.line1, addr?.line2].filter(Boolean).join(', '),
              addr?.landmark ? `Landmark: ${addr.landmark}` : '',
              [addr?.city, addr?.state, addr?.postalCode].filter(Boolean).join(', '),
              addr?.country && addr.country !== 'India' ? addr.country : '',
            ].filter(Boolean);
        const formattedAddress = addr
          ? [
              addr.fullName || '',
              addr.phone ? `Phone: ${addr.phone}` : '',
              ...streetLines,
            ].filter(Boolean)
          : [];

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-details-modal-title"
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
            onClick={() => setOrderDetailTarget(null)}
          >
            <div
              className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 sm:p-6 space-y-5 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header with Prominent Order Number */}
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
                <div className="space-y-2 min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
                    Order Details
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2
                      id="order-details-modal-title"
                      className="font-display text-2xl sm:text-[1.7rem] font-semibold text-[#141413] dark:text-[#F5F3EE] font-mono-tabular break-all"
                    >
                      Order Number: #{activeOrder.order_number}
                    </h2>
                    <button
                      type="button"
                      onClick={() => void handleCopyOrderNumber(activeOrder.order_number)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs font-medium hover:border-[#8C1D2F] cursor-pointer"
                    >
                      {copiedOrderNumber ? (
                        <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedOrderNumber ? 'Copied' : 'Copy Order Number'}</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded bg-[#8C1D2F]/10 text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
                      {activeOrder.order_status}
                    </span>
                    <span className="text-[#6B6862] dark:text-[#A39F97]">
                      Ordered: {formatDate(activeOrder.created_at)}
                    </span>
                    {activeOrder.delivered_at && (
                      <span className="text-[#166534] dark:text-[#86EFAC] font-medium">
                        · Delivered: {formatDate(activeOrder.delivered_at)}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOrderDetailTarget(null)}
                  aria-label="Close order details"
                  className="p-1.5 rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {orderDetailLoading && (
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">Refreshing latest order details…</p>
              )}
              {orderDetailError && (
                <div className="p-2.5 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-xs text-[#991B1B] dark:text-[#FCA5A5]">
                  {orderDetailError}
                </div>
              )}

              {/* Dress Summary */}
              <div className="flex flex-col sm:flex-row gap-4 p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]">
                <div className="w-24 h-32 rounded-md overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                  <SmartImage
                    src={activeItem.color_image_url}
                    alt={activeItem.product_name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1.5 min-w-0 flex-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      {activeItem.product_name}
                    </h3>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228] text-[#57544F] dark:text-[#C5C0B8]">
                      {activeItem.product_type === 'custom_stitching' ? 'Custom Stitching' : 'Ready-to-Ship'}
                    </span>
                  </div>
                  {activeItem.color_name && (
                    <p className="inline-flex items-center gap-1.5 text-[#57544F] dark:text-[#B5B0A8]">
                      {activeItem.color_hex && (
                        <span
                          className="w-3 h-3 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                          style={{ backgroundColor: activeItem.color_hex }}
                        />
                      )}
                      <span>
                        Selected Colour:{' '}
                        <strong className="text-[#141413] dark:text-[#F5F3EE]">{activeItem.color_name}</strong>
                      </span>
                    </p>
                  )}
                  <p className="text-[#57544F] dark:text-[#B5B0A8]">
                    Size:{' '}
                    <strong className="text-[#141413] dark:text-[#F5F3EE]">
                      {activeItem.size_code || matchedMeasurement?.standard_size || 'Standard'}
                    </strong>
                  </p>
                  <p className="text-[#57544F] dark:text-[#B5B0A8]">
                    Quantity:{' '}
                    <strong className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                      {activeItem.quantity}
                    </strong>
                  </p>
                  <p className="text-[#57544F] dark:text-[#B5B0A8]">
                    Product Price:{' '}
                    <strong className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                      {formatINR(activeItem.unit_price)}
                    </strong>
                    {activeItem.quantity > 1 && (
                      <span className="ml-1 font-mono-tabular">
                        (Subtotal: {formatINR(productSubtotal)})
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Measurements (when applicable) */}
              {matchedMeasurement && (measurementEntries.length > 0 || matchedMeasurement.custom_notes) && (
                <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] space-y-2 text-xs">
                  <p className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
                    <Ruler className="w-3.5 h-3.5 text-[#8C1D2F]" />
                    <span>Measurements ({matchedMeasurement.status})</span>
                  </p>
                  {measurementEntries.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {measurementEntries.map(([label, value]) => (
                        <div key={label} className="p-2 rounded bg-[#FAF9F7] dark:bg-[#0E0E10]">
                          <span className="text-[#6B6862] dark:text-[#A39F97] block">{label}</span>
                          <span className="font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                            {value}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {matchedMeasurement.custom_notes && (
                    <p className="text-[#57544F] dark:text-[#B5B0A8]">
                      Notes: {matchedMeasurement.custom_notes}
                    </p>
                  )}
                </div>
              )}

              {/* Price Breakdown */}
              <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] space-y-2 text-xs">
                <p className="font-semibold text-[#141413] dark:text-[#F5F3EE]">Payment Summary</p>
                <div className="flex justify-between">
                  <span className="text-[#6B6862] dark:text-[#A39F97]">
                    Product Price ({activeItem.quantity} × {formatINR(activeItem.unit_price)})
                  </span>
                  <span className="font-mono-tabular font-medium">{formatINR(productSubtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B6862] dark:text-[#A39F97]">Delivery Charges</span>
                  <span className="font-mono-tabular font-medium">
                    {deliveryChargeValue <= 0 ? 'FREE' : formatINR(deliveryChargeValue)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-sm font-semibold">
                  <span>Total Amount</span>
                  <span className="font-mono-tabular">{formatINR(activeOrder.total_amount)}</span>
                </div>
                <div className="flex justify-between text-[#57544F] dark:text-[#B5B0A8]">
                  <span>Payment Method</span>
                  <span className="font-medium">
                    {String(activeOrder.paymentMethod || activeOrder.payment_method || 'COD').toUpperCase() === 'COD'
                      ? 'Cash on Delivery (COD)'
                      : String(activeOrder.paymentMethod || activeOrder.payment_method || 'COD').toUpperCase()}
                  </span>
                </div>
              </div>

              {/* Delivery Address */}
              {formattedAddress.length > 0 && (
                <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] space-y-1 text-xs">
                  <p className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#8C1D2F]" />
                    <span>Delivery Address</span>
                  </p>
                  <div className="text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                    {formattedAddress.map((line, idx) => (
                      <p key={idx}>{line}</p>
                    ))}
                  </div>
                  {(() => {
                    const orderLat =
                      activeOrder.deliveryLatitude ??
                      activeOrder.delivery_latitude ??
                      addr?.deliveryLatitude;
                    const orderLng =
                      activeOrder.deliveryLongitude ??
                      activeOrder.delivery_longitude ??
                      addr?.deliveryLongitude;
                    const valid =
                      orderLat != null &&
                      orderLng != null &&
                      Number.isFinite(Number(orderLat)) &&
                      Number.isFinite(Number(orderLng)) &&
                      !(Number(orderLat) === 0 && Number(orderLng) === 0);
                    if (!valid) return null;
                    const latNum = Number(orderLat);
                    const lngNum = Number(orderLng);
                    const navUrl = buildGoogleMapsDirectionsUrl(latNum, lngNum);
                    return (
                      <div className="pt-2 mt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                          Latitude &amp; Longitude: <strong>{formatDeliveryCoordinates(latNum, lngNum)}</strong>
                        </span>
                        {navUrl && (
                          <a
                            href={navUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#8C1D2F] dark:text-[#E06D7E] hover:underline font-medium"
                          >
                            <span>Open in Maps</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setOrderDetailTarget(null)}
                  className="px-4 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-semibold hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {returnModalTarget && customerToken && (
        <CustomerReturnModal
          orderNumber={returnModalTarget.orderNumber}
          orderCreatedAt={returnModalTarget.orderCreatedAt}
          item={returnModalTarget.item}
          eligibility={returnModalTarget.eligibility}
          customerToken={customerToken}
          onClose={() => setReturnModalTarget(null)}
          onSubmitted={() => {
            setReturnModalTarget(null);
            void loadOrders();
          }}
        />
      )}

      {reviewLightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setReviewLightboxUrl(null)}
        >
          <div className="relative max-w-2xl w-full flex justify-center">
            <button
              type="button"
              onClick={() => setReviewLightboxUrl(null)}
              aria-label="Close photo preview"
              className="absolute -top-9 right-0 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={reviewLightboxUrl}
              alt="Customer review photo"
              className="max-h-[80vh] rounded-xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
}
