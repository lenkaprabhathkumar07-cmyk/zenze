import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, ExternalLink, Lock, Minus, Plus, Phone, Ruler, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';
import { CUSTOMER_RETURN_POLICY_PARAGRAPHS } from '../shared/types';

interface PricingPreviewResponse {
  items?: Array<{
    productId: number;
    variantId: number;
    sizeCode: string;
    quantity: number;
    breakdown: {
      unitTotal: number;
      originalUnitPrice?: number;
      lineTotal: number;
      taskSpecialPriceApplied?: boolean;
    };
  }>;
  subtotal: number;
  discountTotal: number;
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
    paymentGateway,
    supportSettings,
    navigate,
    showToast,
  } = useStore();

  const [deliveryMode, setDeliveryMode] = useState<'standard' | 'express'>('standard');
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking' | 'wallet' | 'cod'>('upi');
  const [preview, setPreview] = useState<PricingPreviewResponse | null>(null);

  const [fullName, setFullName] = useState(customerUser?.name || '');
  const [phone, setPhone] = useState(customerUser?.phone || '');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [distanceKm] = useState(12);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<OrderConfirmationState | null>(null);

  useEffect(() => {
    if (customerUser) {
      setFullName((prev) => prev || customerUser.name);
      setPhone((prev) => prev || customerUser.phone);
    }
  }, [customerUser]);

  useEffect(() => {
    if (cart.length === 0) {
      setPreview(null);
      return;
    }
    apiRequest<PricingPreviewResponse>('/api/pricing/preview', {
      method: 'POST',
      token: customerToken || undefined,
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
  }, [cart, deliveryMode, distanceKm, customerToken]);

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if ((window as unknown as { Razorpay?: unknown }).Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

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
    if (!customerToken || !customerUser) {
      setAuthModalOpen(true);
      showToast('Please sign in or create an account to complete checkout.');
      return;
    }
    setSubmitting(true);
    try {
      const checkoutRes = await apiRequest<{
        orderNumber: string;
        dueNow: number;
        totalAmount?: number;
        remainingBalance?: number;
        paymentMethod?: string;
        paymentStatus?: string;
        codConfirmed?: boolean;
        items?: ConfirmedOrderItemSummary[];
        whatsapp?: OrderConfirmationState['whatsapp'];
        gatewayOrder: {
          gateway: 'razorpay' | 'demo_verified' | 'cod';
          gatewayOrderId: string;
          amountPaise: number;
          currency: string;
          keyId: string;
          mode: 'live' | 'demo' | 'cod';
        };
      }>('/api/orders/checkout', {
        method: 'POST',
        token: customerToken,
        body: {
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
            fullName,
            phone,
            line1,
            line2,
            city,
            state: stateName,
            postalCode,
            country: 'India',
            distanceKm,
          },
          deliveryMode,
          paymentMethod,
        },
      });

      if (paymentMethod === 'cod' || checkoutRes.codConfirmed || checkoutRes.gatewayOrder.mode === 'cod') {
        clearCart();
        setConfirmation({
          orderNumber: checkoutRes.orderNumber,
          paymentMethod: 'cod',
          codConfirmed: true,
          paymentStatus: checkoutRes.paymentStatus || 'pending',
          amountPaid: 0,
          remainingBalance: Number(checkoutRes.remainingBalance ?? checkoutRes.totalAmount ?? 0),
          items: checkoutRes.items,
          whatsapp: checkoutRes.whatsapp ?? null,
        });
        return;
      }

      if (checkoutRes.gatewayOrder.mode === 'live' && checkoutRes.gatewayOrder.keyId) {
        const loaded = await loadRazorpayScript();
        if (!loaded) {
          throw new Error('Could not load Razorpay checkout SDK.');
        }
        const RazorpayCtor = (window as unknown as {
          Razorpay: new (opts: Record<string, unknown>) => { open: () => void };
        }).Razorpay;

        await new Promise<void>((resolve, reject) => {
          const rzp = new RazorpayCtor({
            key: checkoutRes.gatewayOrder.keyId,
            amount: checkoutRes.gatewayOrder.amountPaise,
            currency: checkoutRes.gatewayOrder.currency,
            name: 'ZENZE',
            description: `Order ${checkoutRes.orderNumber}`,
            order_id: checkoutRes.gatewayOrder.gatewayOrderId,
            prefill: { name: fullName, email: customerUser.email, contact: phone },
            handler: async (resp: {
              razorpay_payment_id: string;
              razorpay_order_id: string;
              razorpay_signature: string;
            }) => {
              try {
                const verified = await apiRequest<OrderConfirmationState>('/api/payments/verify', {
                  method: 'POST',
                  token: customerToken,
                  body: {
                    orderNumber: checkoutRes.orderNumber,
                    gatewayOrderId: resp.razorpay_order_id,
                    razorpayPaymentId: resp.razorpay_payment_id,
                    razorpaySignature: resp.razorpay_signature,
                    method: paymentMethod,
                  },
                });
                clearCart();
                setConfirmation(verified);
                resolve();
              } catch (err) {
                reject(err);
              }
            },
            modal: {
              ondismiss: () => reject(new Error('Payment window closed before completion.')),
            },
          });
          rzp.open();
        });
      } else {
        // Explicit transparent Demo Mode verification on backend
        const verified = await apiRequest<OrderConfirmationState>('/api/payments/verify', {
          method: 'POST',
          token: customerToken,
          body: {
            orderNumber: checkoutRes.orderNumber,
            gatewayOrderId: checkoutRes.gatewayOrder.gatewayOrderId,
            method: paymentMethod,
          },
        });
        clearCart();
        setConfirmation(verified);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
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
                {confirmation.codConfirmed || confirmation.paymentMethod === 'cod'
                  ? 'Cash on Delivery Confirmed'
                  : confirmation.paymentStatus === 'advance_paid'
                    ? 'Advance Payment Verified'
                    : 'Full Payment Verified'}
              </p>
              <h1 className="font-display text-[clamp(1.5rem,3.5vw,2rem)] leading-[1.15] font-semibold text-[#141413] dark:text-[#F5F3EE] break-words">
                Order {confirmation.orderNumber} Confirmed
              </h1>
              <p className="text-sm text-[#6B6862] dark:text-[#A39F97] mt-1">
                {confirmation.codConfirmed || confirmation.paymentMethod === 'cod' ? (
                  <>
                    Payment Mode: <strong className="text-[#141413] dark:text-[#F5F3EE]">Cash on Delivery</strong> · Payable on Delivery:{' '}
                    <strong className="font-mono-tabular text-[#8C1D2F] dark:text-[#E06D7E]">
                      {formatINR(confirmation.remainingBalance)}
                    </strong>
                  </>
                ) : (
                  <>
                    Amount Paid: <strong className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">{formatINR(confirmation.amountPaid)}</strong>
                    {confirmation.remainingBalance > 0 && (
                      <>
                        {' '}· Remaining Balance: <strong className="font-mono-tabular text-[#8C1D2F] dark:text-[#E06D7E]">{formatINR(confirmation.remainingBalance)}</strong>
                      </>
                    )}
                  </>
                )}
              </p>
            </div>
          </div>

          {confirmation.items && confirmation.items.length > 0 && (
            <div className="p-4 sm:p-5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                Ordered Items &amp; Selected Colours
              </h2>
              <div className="space-y-3">
                {confirmation.items.map((item, idx) => (
                  <div
                    key={item.id ?? `${item.product_name}-${idx}`}
                    className="flex items-center gap-3.5 p-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC]/80 dark:border-[#27272C]/80"
                  >
                    <div className="w-14 h-18 rounded-md overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                      <SmartImage
                        src={item.color_image_url}
                        alt={`${item.product_name} in ${item.color_name}`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                        {item.product_name}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6862] dark:text-[#A39F97]">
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
                        </span>
                        <span>· Size: <strong className="text-[#141413] dark:text-[#F5F3EE]">{item.size_code}</strong></span>
                        <span>· Qty: <strong className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">{item.quantity}</strong></span>
                      </div>
                    </div>
                    <div className="text-sm font-mono-tabular font-semibold text-[#141413] dark:text-[#F5F3EE] shrink-0">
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
          Browse Collection
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <div className="pb-5 sm:pb-6 border-b border-[#E8E4DC] dark:border-[#27272C] mb-6 sm:mb-8">
        <h1 className="font-display text-[clamp(1.75rem,3.5vw,2.25rem)] leading-[1.12] font-semibold text-[#141413] dark:text-[#F5F3EE]">
          Shopping Basket & Secure Checkout
        </h1>
      </div>

      {paymentGateway.mode === 'demo' && (
        <div className="mb-8 p-4 rounded-xl border border-[#D97706]/40 bg-[#FEF3C7]/60 dark:bg-[#451A03]/40 flex items-start gap-3 text-xs text-[#92400E] dark:text-[#FCD34D]">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 break-words">
            <strong>Payment Gateway Demo Mode:</strong> Razorpay live credentials (`RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`) are not configured in server secrets. Placing an order runs an explicit server-verified demo transaction (`demo_verified`) without collecting real card/UPI funds.
          </div>
        </div>
      )}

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
                (previewItem?.breakdown?.originalUnitPrice ??
                  item.product.priceBreakdown.originalUnitPrice ??
                  item.product.priceBreakdown.unitTotal) * item.quantity;
              const taskSpecialApplied = Boolean(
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
                            ? `Custom Stitching (${item.product.advancePercentage}% Advance)`
                            : 'Ready-to-Ship (100% Payment)'}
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
                    </span>
                    <span>· Size: <strong className="text-[#141413] dark:text-[#F5F3EE]">{item.sizeCode}</strong></span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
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
                        onClick={() => updateCartQty(item.key, item.quantity + 1)}
                        className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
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
                  </div>
                </div>
              </div>
              );
            })}
          </div>

          <form id="checkout-form" onSubmit={handleCheckout} className="space-y-6 pt-4 border-t border-[#E8E4DC] dark:border-[#27272C]">
            <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Delivery Details
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  Recipient Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  Phone / WhatsApp Number
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98200 11223"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  Address Line 1
                </label>
                <input
                  type="text"
                  required
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                  placeholder="House / Flat No., Building, Street"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  Landmark / Apartment (Optional)
                </label>
                <input
                  type="text"
                  value={line2}
                  onChange={(e) => setLine2(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">City</label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">State</label>
                <input
                  type="text"
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">PIN Code</label>
                <input
                  type="text"
                  required
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div>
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
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <h3 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  {paymentMethod === 'cod' ? 'Payment Method (Cash on Delivery)' : 'Payment Method (Razorpay Secure Checkout)'}
                </h3>
                <BrandLogo variant="simplified" imgClassName="h-5" />
              </div>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                {paymentMethod === 'cod'
                  ? 'Pay securely in cash or UPI upon delivery.'
                  : 'ZENZE never stores card numbers, CVV, or UPI PINs. Online payment authorization is handled exclusively through the payment gateway.'}
              </p>
              <div className="grid grid-cols-1 min-[340px]:grid-cols-2 sm:grid-cols-5 gap-2.5">
                {(
                  [
                    { id: 'upi', label: 'UPI' },
                    { id: 'card', label: 'Credit / Debit Card' },
                    { id: 'netbanking', label: 'Net Banking' },
                    { id: 'wallet', label: 'Wallets' },
                    { id: 'cod', label: 'Cash on Delivery' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`min-h-[42px] py-2.5 px-3 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      paymentMethod === m.id
                        ? 'border-[#141413] bg-[#141413] text-white dark:border-[#F5F3EE] dark:bg-[#F5F3EE] dark:text-[#141413]'
                        : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </form>
        </div>

        {/* Right: Authoritative Order Summary */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 p-5 sm:p-7 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5 min-w-0">
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Order Summary
          </h2>

          {preview ? (
            <div className="space-y-3 text-xs">
              <div className="pt-1 flex justify-between gap-2 text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                <span className="min-w-0">Total Payable Amount</span>
                <span className="font-mono-tabular shrink-0">{formatINR(preview.grandTotal)}</span>
              </div>

              <div className="p-3.5 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1.5">
                {paymentMethod === 'cod' ? (
                  <>
                    <div className="flex justify-between gap-2 text-sm font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                      <span className="min-w-0">Payable Now</span>
                      <span className="font-mono-tabular shrink-0">₹0 (Cash on Delivery)</span>
                    </div>
                    <div className="flex justify-between gap-2 text-xs text-[#6B6862] dark:text-[#A39F97]">
                      <span className="min-w-0">Payable on Delivery</span>
                      <span className="font-mono-tabular font-semibold shrink-0">{formatINR(preview.grandTotal)}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between gap-2 text-sm font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                      <span className="min-w-0">Payable Now</span>
                      <span className="font-mono-tabular shrink-0">{formatINR(preview.dueNow)}</span>
                    </div>
                    {preview.remainingBalance > 0 && (
                      <div className="flex justify-between gap-2 text-xs text-[#6B6862] dark:text-[#A39F97]">
                        <span className="min-w-0">Remaining Balance (Due before dispatch)</span>
                        <span className="font-mono-tabular shrink-0">{formatINR(preview.remainingBalance)}</span>
                      </div>
                    )}
                  </>
                )}
              </div>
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
                  ? paymentMethod === 'cod'
                    ? 'Confirming Cash on Delivery Order...'
                    : 'Verifying with Payment Gateway...'
                  : paymentMethod === 'cod'
                    ? `Place Cash on Delivery Order — ${preview ? formatINR(preview.grandTotal) : ''}`
                    : paymentGateway.mode === 'live'
                      ? `Pay ${preview ? formatINR(preview.dueNow) : ''} via Razorpay`
                      : `Confirm & Verify ${preview ? formatINR(preview.dueNow) : ''} (Demo Mode)`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
