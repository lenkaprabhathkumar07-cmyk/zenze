import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Banknote, CheckCircle2, ExternalLink, Lock, MapPin, Minus, Plus, Phone, Ruler, ShieldCheck, Trash2 } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import {
  CartZenzeUnlockSection,
  getOrCreateCartUnlockSessionKey,
} from '../components/CartZenzeUnlockSection';
import { DeliveryGuaranteeBadge } from '../components/DeliveryGuaranteeBadge';
import {
  DeliveryCoordinatesInput,
  type SelectedDeliveryCoordinates,
} from '../components/DeliveryCoordinatesInput';
import { GpsCoordinatesTutorialBox } from '../components/GpsCoordinatesTutorialBox';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';
import {
  ALLOWED_DELIVERY_CITY,
  ALLOWED_DELIVERY_STATE,
  parseCoordinatesPairInput,
  validateCheckoutAddress,
} from '../shared/checkoutValidation';
import {
  calculatePromisedDeliveryDeadline,
  type DeliveryGuaranteeSummary,
} from '../shared/deliveryGuarantee';
import { formatValidityRemaining } from '../shared/cartUnlock';
import type { DinoRewardSummary } from '../shared/dinoRunner';
import { CUSTOMER_RETURN_POLICY_PARAGRAPHS } from '../shared/types';

interface PricingPreviewResponse {
  items?: Array<{
    productId: number;
    variantId: number;
    sizeCode: string;
    quantity: number;
    taskUnlocked?: boolean;
    normalLineTotal?: number;
    cartUnlockDiscount?: number;
    cartUnlockUnitsDiscounted?: number;
    cartUnlockTier?: string | null;
    cartUnlockExpiresAt?: string | null;
    breakdown: {
      baseDressPrice?: number;
      unitDeliveryCharge?: number;
      deliveryCharge?: number;
      unitTotal: number;
      originalUnitPrice?: number;
      lineTotal: number;
      taskSpecialPriceApplied?: boolean;
    };
  }>;
  subtotal: number;
  discountTotal: number;
  cartUnlockDiscountTotal?: number;
  dinoCartDiscount?: number;
  dinoRewardSummary?: DinoRewardSummary | null;
  couponDiscountTotal?: number;
  couponCode?: string;
  couponTitle?: string;
  couponError?: string;
  packagingTotal: number;
  convenienceTotal: number;
  urgentStitchingTotal: number;
  deliveryTotal: number;
  taxTotal: number;
  grandTotal: number;
  dueNow: number;
  remainingBalance: number;
  fourDayGuaranteeEligible?: boolean;
  estimatedDeliveryDeadline?: string | null;
}

interface ConfirmedOrderItemSummary {
  id?: number;
  product_id?: number;
  variant_id?: number;
  product_name: string;
  product_type?: string;
  color_name: string;
  color_hex?: string;
  color_image_url: string;
  size_code: string;
  quantity: number;
  unit_price: number;
}

interface OrderConfirmationState {
  orderNumber: string;
  paymentMethod?: string;
  codConfirmed?: boolean;
  paymentStatus: string;
  amountPaid: number;
  remainingBalance: number;
  orderConfirmedAt?: string | null;
  promisedDeliveryDeadline?: string | null;
  fourDayGuaranteeEligible?: boolean;
  deliveryGuarantee?: DeliveryGuaranteeSummary | null;
  items?: ConfirmedOrderItemSummary[];
  whatsapp: {
    apiStatus: string;
    measurementLink: string;
    manualWhatsAppUrl: string;
    errorDetail: string;
  } | null;
}

export function CartCheckoutPage() {
  const {
    cart,
    updateCartQty,
    removeFromCart,
    clearCart,
    customerUser,
    customerToken,
    setAuthModalOpen,
    supportSettings,
    navigate,
    showToast,
    refreshStorefront,
  } = useStore();

  const [deliveryMode, setDeliveryMode] = useState<'standard' | 'express'>('standard');
  const [preview, setPreview] = useState<PricingPreviewResponse | null>(null);
  const [pricingRefreshTick, setPricingRefreshTick] = useState(0);

  const [fullName, setFullName] = useState(customerUser?.name || '');
  const [phone, setPhone] = useState(customerUser?.phone || '');
  const [email, setEmail] = useState(customerUser?.email || '');
  const [houseFlatNumber, setHouseFlatNumber] = useState('');
  const [street, setStreet] = useState('');
  const [area, setArea] = useState('');
  const [landmark, setLandmark] = useState('');
  const [coordsText, setCoordsText] = useState('');
  const [gpsLocation, setGpsLocation] = useState<SelectedDeliveryCoordinates | null>(null);
  const [distanceKm] = useState(12);

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const checkoutKeyRef = useRef<string>('');
  const lastCartSigRef = useRef<string>('');
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<OrderConfirmationState | null>(null);

  useEffect(() => {
    if (customerUser) {
      setFullName((prev) => prev || customerUser.name);
      setPhone((prev) => prev || customerUser.phone);
      setEmail((prev) => prev || customerUser.email);
    }
  }, [customerUser]);

  useEffect(() => {
    if (cart.length === 0) {
      setPreview(null);
      return;
    }
    const unlockSessionKey = getOrCreateCartUnlockSessionKey();
    apiRequest<PricingPreviewResponse>('/api/pricing/preview', {
      method: 'POST',
      token: customerToken || undefined,
      headers: { 'X-Zenze-Task-Session': unlockSessionKey },
      body: {
        items: cart.map((c) => ({
          productId: c.product.id,
          variantId: c.variantId,
          sizeCode: c.sizeCode,
          quantity: c.quantity,
          urgentStitching: false,
          premiumPackaging: false,
          taskSessionKey: c.taskSessionKey,
        })),
        deliveryMode,
        distanceKm,
      },
    })
      .then((res) => {
        setPreview(res);
      })
      .catch(() => {});
  }, [cart, deliveryMode, distanceKm, customerToken, pricingRefreshTick]);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const missingSizeItem = cart.find((c) => !String(c.sizeCode || '').trim());
    if (missingSizeItem) {
      const msg = `Please select a size for ${missingSizeItem.product.name} before placing your order.`;
      setError(msg);
      showToast(msg);
      return;
    }
    const stockIssueItem = cart.find((c) => {
      if (c.product.productType !== 'ready_to_ship') return false;
      const v = c.product.variants.find((vr) => vr.id === c.variantId);
      const inv = v?.inventory.find(
        (i) => i.sizeCode === c.sizeCode && i.isEnabled !== false
      );
      return !v || !v.isEnabled || !inv || inv.stockQty <= 0 || c.quantity > inv.stockQty;
    });
    if (stockIssueItem) {
      const v = stockIssueItem.product.variants.find((vr) => vr.id === stockIssueItem.variantId);
      const inv = v?.inventory.find(
        (i) => i.sizeCode === stockIssueItem.sizeCode && i.isEnabled !== false
      );
      const avail = inv ? Math.max(0, inv.stockQty) : 0;
      const colorPart = stockIssueItem.colorName.trim() ? ` (${stockIssueItem.colorName.trim()}, Size ${stockIssueItem.sizeCode})` : ` (Size ${stockIssueItem.sizeCode})`;
      const msg =
        avail <= 0
          ? `${stockIssueItem.product.name}${colorPart} is currently not available. Please remove it or choose another colour/size.`
          : `Only ${avail} available in stock for ${stockIssueItem.product.name}${colorPart}. Please reduce quantity.`;
      setError(msg);
      showToast(msg);
      return;
    }
    if (!customerToken || !customerUser) {
      setAuthModalOpen(true);
      showToast('Please sign in or create an account to complete checkout.');
      return;
    }
    const streetAreaCombined = [
      street.trim(),
      area.trim(),
      landmark.trim() ? `Landmark: ${landmark.trim()}` : '',
    ]
      .filter(Boolean)
      .join(', ');
    const coordsCheck = parseCoordinatesPairInput(coordsText);
    if (coordsCheck.error) {
      setError(coordsCheck.error);
      showToast(coordsCheck.error);
      return;
    }
    const effectiveLat = gpsLocation?.latitude ?? coordsCheck.coords?.latitude;
    const effectiveLng = gpsLocation?.longitude ?? coordsCheck.coords?.longitude;
    const validation = validateCheckoutAddress({
      fullName,
      phone,
      email,
      houseFlatNumber,
      street,
      area,
      landmark,
      streetArea: streetAreaCombined,
      city: ALLOWED_DELIVERY_CITY,
      state: ALLOWED_DELIVERY_STATE,
      ...(effectiveLat != null && effectiveLng != null
        ? {
            deliveryLatitude: effectiveLat,
            deliveryLongitude: effectiveLng,
            ...(gpsLocation?.accuracyM != null ? { deliveryLocationAccuracyM: gpsLocation.accuracyM } : {}),
            ...(gpsLocation?.capturedAt ? { deliveryLocationCapturedAt: gpsLocation.capturedAt } : {}),
          }
        : {}),
    });
    if (!validation.address) {
      const msg = validation.error || 'Please enter a complete delivery address.';
      setError(msg);
      showToast(msg);
      return;
    }

    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);

    const cartSig = JSON.stringify(
      cart.map((c) => [c.product.id, c.variantId, c.sizeCode, c.quantity])
    ) + `|${deliveryMode}|${validation.address.phone}`;
    if (!checkoutKeyRef.current || lastCartSigRef.current !== cartSig) {
      lastCartSigRef.current = cartSig;
      checkoutKeyRef.current =
        typeof window.crypto?.randomUUID === 'function'
          ? `chk_${window.crypto.randomUUID().replace(/-/g, '')}`
          : `chk_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
    }

    try {
      const checkoutRes = await apiRequest<{
        orderNumber: string;
        dueNow: number;
        totalAmount?: number;
        remainingBalance?: number;
        paymentMethod?: string;
        paymentStatus?: string;
        codConfirmed?: boolean;
        orderConfirmedAt?: string | null;
        promisedDeliveryDeadline?: string | null;
        fourDayGuaranteeEligible?: boolean;
        deliveryGuarantee?: DeliveryGuaranteeSummary | null;
        items?: ConfirmedOrderItemSummary[];
        whatsapp?: OrderConfirmationState['whatsapp'];
      }>('/api/orders/checkout', {
        method: 'POST',
        token: customerToken,
        headers: { 'X-Zenze-Task-Session': getOrCreateCartUnlockSessionKey() },
        body: {
          idempotencyKey: checkoutKeyRef.current,
          items: cart.map((c) => ({
            productId: c.product.id,
            variantId: c.variantId,
            sizeCode: c.sizeCode,
            quantity: c.quantity,
            fabricSelected: c.fabricSelected,
            urgentStitching: false,
            premiumPackaging: false,
            customizationNotes: c.customizationNotes,
            taskSessionKey: c.taskSessionKey,
            pricingMode:
              c.taskSessionKey || c.product.specialPriceUnlocked || c.product.priceBreakdown?.taskSpecialPriceApplied
                ? 'task_completion'
                : 'normal',
          })),
          address: {
            ...validation.address,
            distanceKm,
          },
          deliveryMode,
          paymentMethod: 'cod',
        },
      });

      checkoutKeyRef.current = '';
      lastCartSigRef.current = '';
      clearCart();
      refreshStorefront().catch(() => {});
      setConfirmation({
        orderNumber: checkoutRes.orderNumber,
        paymentMethod: checkoutRes.paymentMethod || 'COD',
        codConfirmed: true,
        paymentStatus: checkoutRes.paymentStatus || 'pending',
        amountPaid: 0,
        remainingBalance: Number(checkoutRes.remainingBalance ?? checkoutRes.totalAmount ?? 0),
        orderConfirmedAt: checkoutRes.orderConfirmedAt ?? null,
        promisedDeliveryDeadline: checkoutRes.promisedDeliveryDeadline ?? null,
        fourDayGuaranteeEligible: checkoutRes.fourDayGuaranteeEligible,
        deliveryGuarantee: checkoutRes.deliveryGuarantee ?? null,
        items: checkoutRes.items,
        whatsapp: checkoutRes.whatsapp ?? null,
      });
    } catch (err) {
      refreshStorefront().catch(() => {});
      setError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <div className="p-5 sm:p-10 rounded-xl bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] space-y-6">
          <div className="flex items-start gap-3.5 sm:gap-4">
            <CheckCircle2 className="w-8 h-8 text-[#16A34A] shrink-0 mt-1" />
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#16A34A] mb-1">
                Cash on Delivery Confirmed
              </p>
              <h1 className="font-display text-[clamp(1.5rem,3.5vw,2rem)] leading-[1.15] font-semibold text-[#141413] dark:text-[#F5F3EE] break-words">
                Order {confirmation.orderNumber} Confirmed
              </h1>
              <p className="text-sm text-[#6B6862] dark:text-[#A39F97] mt-1">
                Payment Mode: <strong className="text-[#141413] dark:text-[#F5F3EE]">Cash on Delivery (COD)</strong> · Payment Status:{' '}
                <strong className="capitalize text-[#141413] dark:text-[#F5F3EE]">{confirmation.paymentStatus || 'Pending'}</strong> · Payable on Delivery:{' '}
                <strong className="font-mono-tabular text-[#8C1D2F] dark:text-[#E06D7E]">
                  {formatINR(confirmation.remainingBalance)}
                </strong>
              </p>
            </div>
          </div>

          <DeliveryGuaranteeBadge
            eligible={
              confirmation.deliveryGuarantee
                ? confirmation.deliveryGuarantee.eligible
                : confirmation.fourDayGuaranteeEligible !== false
            }
            variant="detailed"
            expectedDeliveryDate={
              confirmation.deliveryGuarantee?.promisedDeliveryDeadline ||
              confirmation.promisedDeliveryDeadline ||
              calculatePromisedDeliveryDeadline(confirmation.orderConfirmedAt)
            }
          />

          {confirmation.items && confirmation.items.length > 0 && (
            <div className="p-4 sm:p-5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                Ordered Items &amp; Selected Colours
              </h2>
              <div className="space-y-3">
                {confirmation.items.map((item, idx) => (
                  <div
                    key={item.id ?? `${item.product_name}-${idx}`}
                    className="flex flex-wrap min-[420px]:flex-nowrap items-center gap-3 p-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC]/80 dark:border-[#27272C]/80"
                  >
                    <div className="w-14 h-18 rounded-md overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                      <SmartImage
                        src={item.color_image_url}
                        alt={`${item.product_name} in ${item.color_name}`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-[140px] space-y-1">
                      <p className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] line-clamp-2 break-words">
                        {item.product_name}
                      </p>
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
                    </div>
                    <div className="w-full min-[420px]:w-auto text-right text-sm font-mono-tabular font-semibold text-[#141413] dark:text-[#F5F3EE] shrink-0">
                      {formatINR(item.unit_price * item.quantity)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {confirmation.whatsapp && (
            <div className="p-5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                <Ruler className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E]" />
                <span>Custom-Stitching Measurements & WhatsApp Dispatch</span>
              </div>
              <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                {confirmation.whatsapp.apiStatus === 'sent'
                  ? 'We have sent your secure measurement form link directly to your WhatsApp number. You may also complete your measurements right now below.'
                  : `WhatsApp Cloud API status: ${confirmation.whatsapp.apiStatus}. ${confirmation.whatsapp.errorDetail} Use the direct measurement form button or open WhatsApp manually below.`}
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const urlObj = new URL(confirmation.whatsapp!.measurementLink);
                    navigate(urlObj.pathname + urlObj.search);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#8C1D2F] text-white rounded-md hover:bg-[#701625] cursor-pointer"
                >
                  <span>Complete Measurement Form Now</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <a
                  href={confirmation.whatsapp.manualWhatsAppUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] rounded-md"
                >
                  <span>Open in WhatsApp</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}

          <div className="p-5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
              <ShieldCheck className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E]" />
              <span>Order Cancellation, Return &amp; Refund Policy</span>
            </div>
            <div className="space-y-2 text-xs text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
              {CUSTOMER_RETURN_POLICY_PARAGRAPHS.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>
            {supportSettings.supportEnabled && supportSettings.isCallable && supportSettings.dialablePhone ? (
              <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[#141413] dark:text-[#F5F3EE]">
                  <span className="text-[#6B6862] dark:text-[#A39F97]">ZENZE Customer Care: </span>
                  <strong className="font-mono-tabular">{supportSettings.supportPhone}</strong>
                  {supportSettings.supportHours && (
                    <span className="block text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      Hours: {supportSettings.supportHours}
                    </span>
                  )}
                </div>
                <a
                  href={`tel:${supportSettings.dialablePhone}`}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#701625] text-white rounded-md transition-colors"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call Customer Care</span>
                </a>
              </div>
            ) : (
              <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center justify-between gap-3 text-xs text-[#6B6862] dark:text-[#A39F97]">
                <span>Need assistance with this order? Reach our Customer Care team via the Support Desk.</span>
                <button
                  type="button"
                  onClick={() => navigate('/account?tab=care')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] rounded-md cursor-pointer"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Contact Customer Care</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="px-5 py-2.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
            >
              View in My Orders
            </button>
            <button
              type="button"
              onClick={() => navigate('/shop')}
              className="px-5 py-2.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md cursor-pointer"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center">
        <h1 className="font-display text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE] mb-2">
          Your Shopping Basket is Empty
        </h1>
        <p className="text-sm text-[#6B6862] dark:text-[#A39F97] mb-6">
          Explore our Ready-to-Ship dresses or commission a Custom-Stitched piece.
        </p>
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="px-6 py-3 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
        >
          Continue Shopping
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 py-6 sm:py-10">
      <div className="pb-5 sm:pb-6 border-b border-[#E8E4DC] dark:border-[#27272C] mb-6 sm:mb-8">
        <h1 className="font-display text-[clamp(1.75rem,3.5vw,2.25rem)] leading-[1.12] font-semibold text-[#141413] dark:text-[#F5F3EE]">
          Shopping Basket & Cash on Delivery Checkout
        </h1>
      </div>

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left: Cart Items + Address + Payment Method */}
        <div className="lg:col-span-7 space-y-8 min-w-0">
          <div className="space-y-4">
            <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Selected Garments ({cart.length})
            </h2>

            {cart.map((item, idx) => {
              const previewItem = preview?.items?.[idx];
              const displayLineTotal =
                previewItem?.breakdown?.lineTotal ?? item.product.priceBreakdown.unitTotal * item.quantity;
              const originalLineTotal =
                previewItem?.normalLineTotal ??
                (previewItem?.breakdown?.originalUnitPrice ??
                  item.product.priceBreakdown.originalUnitPrice ??
                  item.product.priceBreakdown.unitTotal) * item.quantity;
              const lineUnlockDiscount = Math.max(0, Number(previewItem?.cartUnlockDiscount || 0));
              const lineUnlockUnits = Math.max(0, Number(previewItem?.cartUnlockUnitsDiscounted || 0));
              const lineUnlockExpiresAt = previewItem?.cartUnlockExpiresAt || null;
              const taskSpecialApplied = Boolean(
                lineUnlockDiscount > 0 ||
                  previewItem?.taskUnlocked ||
                  previewItem?.breakdown?.taskSpecialPriceApplied ||
                  item.product.priceBreakdown?.taskSpecialPriceApplied ||
                  item.product.specialPriceUnlocked
              );
              return (
              <div
                key={item.key}
                className="flex flex-col min-[360px]:flex-row gap-3.5 sm:gap-4 p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              >
                <div className="w-full h-44 min-[360px]:w-20 min-[360px]:h-28 rounded-lg overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                  <SmartImage src={item.colorImage} alt={item.product.name} className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs text-[#8C1D2F] dark:text-[#E06D7E]">
                          {item.product.productType === 'custom_stitching'
                            ? 'Custom Stitching · Cash on Delivery'
                            : 'Ready-to-Ship · Cash on Delivery'}
                        </p>
                        {taskSpecialApplied && (
                          <span className="px-2 py-0.5 rounded bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0] text-[10px] font-semibold">
                            ZENZE UNLOCK Price Unlocked
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] line-clamp-2 break-words">
                        {item.product.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.key)}
                      aria-label="Remove item"
                      className="text-[#6B6862] hover:text-[#DC2626] p-1.5 min-w-[34px] min-h-[34px] inline-flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6862] dark:text-[#A39F97] break-words">
                    {item.colorName && item.colorName.trim() !== '' && (
                      <span className="inline-flex items-center gap-1.5">
                        {(item.colorHex || item.product.variants.find((v) => v.id === item.variantId)?.colorHex) && (
                          <span
                            className="w-3 h-3 rounded-full border border-black/20 dark:border-white/20 shrink-0"
                            style={{
                              backgroundColor:
                                item.colorHex ||
                                item.product.variants.find((v) => v.id === item.variantId)?.colorHex,
                            }}
                          />
                        )}
                        <span>
                          Colour: <strong className="text-[#141413] dark:text-[#F5F3EE]">{item.colorName}</strong>
                          {(item.colorHex || item.product.variants.find((v) => v.id === item.variantId)?.colorHex)
                            ? ` (${item.colorHex || item.product.variants.find((v) => v.id === item.variantId)?.colorHex})`
                            : ''}
                        </span>
                        <span>·</span>
                      </span>
                    )}
                    <span>Size: <strong className="text-[#141413] dark:text-[#F5F3EE]">{item.sizeCode}</strong></span>
                  </div>

                  <DeliveryGuaranteeBadge
                    eligible={item.product.fourDayGuaranteeEnabled !== false}
                    variant="inline"
                    className="pt-1"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    {(() => {
                      const matchedVar = item.product.variants.find((vr) => vr.id === item.variantId);
                      const matchedInv = matchedVar?.inventory.find(
                        (i) => i.sizeCode === item.sizeCode && i.isEnabled !== false
                      );
                      const isReady = item.product.productType === 'ready_to_ship';
                      const maxStock = isReady ? (matchedInv ? Math.max(0, matchedInv.stockQty) : 0) : 99;
                      return (
                        <div className="flex items-center gap-2">
                          <div className="inline-flex items-center border border-[#E8E4DC] dark:border-[#27272C] rounded-md">
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.key, item.quantity - 1)}
                              className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2.5 text-xs font-mono-tabular">{item.quantity}</span>
                            <button
                              type="button"
                              disabled={isReady && item.quantity >= maxStock}
                              onClick={() => updateCartQty(item.key, item.quantity + 1)}
                              className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {isReady && maxStock <= 0 && (
                            <span className="text-[10px] font-semibold text-[#DC2626] dark:text-[#FCA5A5]">
                              Not Available
                            </span>
                          )}
                          {isReady && maxStock > 0 && item.quantity >= maxStock && (
                            <span className="text-[10px] font-medium text-[#B45309] dark:text-[#FCD34D]">
                              Max stock ({maxStock})
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    <div className="flex flex-col items-end gap-0.5">
                      <div className="flex items-baseline gap-2">
                        {taskSpecialApplied && originalLineTotal > displayLineTotal && (
                          <span className="text-xs font-mono-tabular text-[#8E8980] line-through">
                            {formatINR(originalLineTotal)}
                          </span>
                        )}
                        <span className="text-sm font-semibold font-mono-tabular">
                          {formatINR(displayLineTotal)}
                        </span>
                      </div>
                      {lineUnlockDiscount > 0 && (
                        <span className="text-[10px] font-medium text-[#15803D] dark:text-[#86EFAC]">
                          Saved {formatINR(lineUnlockDiscount)}
                          {lineUnlockUnits > 1 ? ` on ${lineUnlockUnits} units` : ''}
                          {lineUnlockExpiresAt ? ` · ${formatValidityRemaining(lineUnlockExpiresAt)}` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              );
            })}

            {/* Primary ZENZE UNLOCK Game Launch Button inside the Shopping Cart */}
            <div className="pt-2">
              <CartZenzeUnlockSection
                cartId={
                  customerUser?.id
                    ? `cart_u_${customerUser.id}`
                    : (() => {
                        try {
                          let cid = window.localStorage.getItem('zenze_cart_id');
                          if (!cid) {
                            cid = `cart_g_${Math.random().toString(36).slice(2, 12)}`;
                            window.localStorage.setItem('zenze_cart_id', cid);
                          }
                          return cid;
                        } catch {
                          return 'cart_guest';
                        }
                      })()
                }
                productIds={cart.map((c) => c.product.id)}
                cartSnapshot={cart.map((c) => ({
                  productId: c.product.id,
                  variantId: c.variantId,
                  sizeCode: c.sizeCode,
                  colorName: c.colorName,
                  quantity: c.quantity,
                }))}
                onRewardsUpdated={() => {
                  setPricingRefreshTick((n) => n + 1);
                  refreshStorefront().catch(() => {});
                }}
              />
            </div>
          </div>

          <form id="checkout-form" onSubmit={handleCheckout} className="space-y-6 pt-4 border-t border-[#E8E4DC] dark:border-[#27272C]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <MapPin className="w-5 h-5 text-[#8C1D2F] dark:text-[#E06D7E]" />
                <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Delivery Address Details
                </h2>
              </div>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Currently delivering only in selected areas of <strong>{ALLOWED_DELIVERY_CITY}, {ALLOWED_DELIVERY_STATE}</strong>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="checkout-full-name" className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  1. Full Name <span className="text-[#8C1D2F]">*</span>
                </label>
                <input
                  id="checkout-full-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter recipient full name"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div>
                <label htmlFor="checkout-phone" className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  2. Phone Number <span className="text-[#8C1D2F]">*</span>
                </label>
                <input
                  id="checkout-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="checkout-email" className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  3. Email Address <span className="text-[#8C1D2F]">*</span>
                </label>
                <input
                  id="checkout-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="checkout-house-flat" className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  4. House / Flat Number <span className="text-[#8C1D2F]">*</span>
                </label>
                <input
                  id="checkout-house-flat"
                  type="text"
                  required
                  value={houseFlatNumber}
                  onChange={(e) => setHouseFlatNumber(e.target.value)}
                  placeholder="House No., Flat / Apartment, Building Name"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div>
                <label htmlFor="checkout-street" className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  5. Street <span className="text-[#8C1D2F]">*</span>
                </label>
                <input
                  id="checkout-street"
                  type="text"
                  required
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  placeholder="Street / Road Name"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div>
                <label htmlFor="checkout-area" className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  6. Area / Locality <span className="text-[#8C1D2F]">*</span>
                </label>
                <input
                  id="checkout-area"
                  type="text"
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="Colony / Neighbourhood / Area"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="checkout-landmark" className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  Landmark <span className="font-normal text-[#6B6862] dark:text-[#A39F97]">(Optional)</span>
                </label>
                <input
                  id="checkout-landmark"
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="Near school, temple, metro station, etc."
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div>
                <label htmlFor="checkout-city" className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  City <span className="text-[#8C1D2F]">*</span>
                </label>
                <div className="relative">
                  <input
                    id="checkout-city"
                    type="text"
                    readOnly
                    value={ALLOWED_DELIVERY_CITY}
                    aria-readonly="true"
                    className="w-full px-3.5 py-2.5 pr-9 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6]/70 dark:bg-[#1D1D23] text-[#141413] dark:text-[#F5F3EE] cursor-not-allowed font-medium"
                  />
                  <Lock className="w-3.5 h-3.5 text-[#6B6862] absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                </div>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1">
                  Fixed — delivering within Hyderabad only.
                </p>
              </div>
              <div>
                <label htmlFor="checkout-state" className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  State <span className="text-[#8C1D2F]">*</span>
                </label>
                <div className="relative">
                  <input
                    id="checkout-state"
                    type="text"
                    readOnly
                    value={ALLOWED_DELIVERY_STATE}
                    aria-readonly="true"
                    className="w-full px-3.5 py-2.5 pr-9 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6]/70 dark:bg-[#1D1D23] text-[#141413] dark:text-[#F5F3EE] cursor-not-allowed font-medium"
                  />
                  <Lock className="w-3.5 h-3.5 text-[#6B6862] absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                </div>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1">
                  Fixed — Telangana only.
                </p>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  Delivery Speed
                </label>
                <select
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value as 'standard' | 'express')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                >
                  <option value="standard">Standard Delivery</option>
                  <option value="express">Express Priority Courier</option>
                </select>
              </div>

              <div className="sm:col-span-2 space-y-3">
                <DeliveryCoordinatesInput
                  id="checkout-lat-lng"
                  value={coordsText}
                  onChange={(nextText, parsed) => {
                    setCoordsText(nextText);
                    setGpsLocation(parsed);
                  }}
                  onNotify={(msg) => showToast(msg)}
                />
                <GpsCoordinatesTutorialBox />
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <h3 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Payment Method
                </h3>
                <BrandLogo variant="simplified" imgClassName="h-5" />
              </div>
              <div className="p-4 rounded-xl border border-[#141413] dark:border-[#F5F3EE] bg-[#FAF9F7] dark:bg-[#0E0E10] flex items-start gap-3">
                <Banknote className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    Cash on Delivery (COD) — Automatically Selected
                  </div>
                  <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                    Cash on Delivery is available for all ZENZE garments. Pay in cash when your order is delivered.
                  </p>
                </div>
              </div>
            </div>
          </form>
        </div>

        {/* Right: Authoritative Order Summary */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 p-4 sm:p-7 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5 min-w-0">
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Order Summary
          </h2>

          {preview ? (
            <div className="space-y-3 text-xs">
              <div className="space-y-1.5 pb-2.5 border-b border-[#E8E4DC] dark:border-[#27272C]">
                <div className="flex justify-between gap-2 text-[#57544F] dark:text-[#B5B0A8]">
                  <span className="min-w-0">Product Subtotal</span>
                  <span className="font-mono-tabular shrink-0">{formatINR(preview.subtotal)}</span>
                </div>
                {(preview.cartUnlockDiscountTotal || 0) > 0 ? (
                  <div className="flex justify-between gap-2 text-[#15803D] dark:text-[#86EFAC] font-medium">
                    <span className="min-w-0">
                      {preview.dinoRewardSummary && (preview.dinoCartDiscount || 0) > 0
                        ? `Dino Reward (${preview.dinoRewardSummary.calculationLabel})`
                        : 'ZENZE UNLOCK Discount'}
                    </span>
                    <span className="font-mono-tabular shrink-0">-{formatINR(preview.cartUnlockDiscountTotal || 0)}</span>
                  </div>
                ) : preview.discountTotal > 0 ? (
                  <div className="flex justify-between gap-2 text-[#15803D] dark:text-[#86EFAC] font-medium">
                    <span className="min-w-0">Total Discount</span>
                    <span className="font-mono-tabular shrink-0">-{formatINR(preview.discountTotal)}</span>
                  </div>
                ) : null}
                {preview.dinoRewardSummary &&
                  preview.dinoRewardSummary.eligibleDressCount > 0 &&
                  (preview.dinoCartDiscount || 0) > 0 && (
                    <div className="mt-2 p-3 rounded-lg bg-[#ECFDF5] dark:bg-[#064E3B]/25 border border-[#0F6B4E]/30 space-y-1 text-[11px] text-[#064E3B] dark:text-[#A7F3D0]">
                      <div className="flex justify-between gap-2">
                        <span>Calculation Type</span>
                        <span className="font-semibold">{preview.dinoRewardSummary.calculationLabel}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Eligible Dresses</span>
                        <span className="font-mono-tabular font-semibold">{preview.dinoRewardSummary.eligibleDressCount}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Verified Dino Score</span>
                        <span className="font-mono-tabular font-semibold">{preview.dinoRewardSummary.verifiedScore}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Achieved Milestone</span>
                        <span className="font-mono-tabular font-semibold">{preview.dinoRewardSummary.milestoneLabel}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Applied Discount</span>
                        <span className="font-mono-tabular font-bold">-{formatINR(preview.dinoCartDiscount || 0)}</span>
                      </div>
                    </div>
                  )}
                <div className="flex justify-between gap-2 text-[#57544F] dark:text-[#B5B0A8]">
                  <span className="min-w-0">Delivery Charges</span>
                  <span className="font-mono-tabular shrink-0">{formatINR(preview.deliveryTotal)}</span>
                </div>
              </div>

              <div className="pt-0.5 flex justify-between gap-2 text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                <span className="min-w-0">FINAL PAYABLE AMOUNT</span>
                <span className="font-mono-tabular shrink-0">{formatINR(preview.grandTotal)}</span>
              </div>

              <div className="p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1.5">
                <div className="flex justify-between gap-2 text-sm font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                  <span className="min-w-0">Payable Now</span>
                  <span className="font-mono-tabular shrink-0">₹0 (Cash on Delivery)</span>
                </div>
                <div className="flex justify-between gap-2 text-xs text-[#6B6862] dark:text-[#A39F97]">
                  <span className="min-w-0">Final Amount Payable on Delivery</span>
                  <span className="font-mono-tabular font-semibold shrink-0">{formatINR(preview.grandTotal)}</span>
                </div>
              </div>

              <DeliveryGuaranteeBadge
                eligible={
                  preview.fourDayGuaranteeEligible ??
                  cart.every((c) => c.product.fourDayGuaranteeEnabled !== false)
                }
                variant="detailed"
                expectedDeliveryDate={
                  preview.estimatedDeliveryDeadline || calculatePromisedDeliveryDeadline()
                }
              />
            </div>
          ) : (
            <div className="text-xs text-[#6B6862]">Calculating exact total...</div>
          )}

          <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#8C1D2F] dark:text-[#E06D7E]" />
              <span>Order Cancellation &amp; Return Policy</span>
            </div>
            <div className="space-y-1.5 text-[11px] text-[#57544F] dark:text-[#A39F97] leading-relaxed">
              {CUSTOMER_RETURN_POLICY_PARAGRAPHS.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>
          </div>

          {!customerUser ? (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="w-full py-3 px-5 text-sm font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
            >
              Sign In to Complete Order
            </button>
          ) : (
            <button
              type="submit"
              form="checkout-form"
              disabled={submitting || !preview}
              className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 text-xs sm:text-sm font-medium bg-[#8C1D2F] text-white hover:bg-[#701625] rounded-lg transition-colors disabled:opacity-50 cursor-pointer text-center"
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                {submitting
                  ? 'Confirming Cash on Delivery Order...'
                  : `Place Order (Cash on Delivery — ${preview ? formatINR(preview.grandTotal) : ''})`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
