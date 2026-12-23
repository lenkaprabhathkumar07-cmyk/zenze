import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Lock, ShoppingBag, Truck, X } from 'lucide-react';
import { IpAddressInput } from './IpAddressInput';
import { IpAddressTutorialBox } from './IpAddressTutorialBox';
import { SmartImage } from './SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';
import { useServiceablePinCodes } from '../lib/useServiceablePinCodes';
import {
  ALLOWED_DELIVERY_CITY,
  ALLOWED_DELIVERY_STATE,
  UNSUPPORTED_DELIVERY_AREA_MESSAGE,
} from '../shared/checkoutValidation';
import { DELIVERY_POLICY_INLINE_NOTE } from '../shared/deliveryGuarantee';
import { validateRequiredIpAddress } from '../shared/ipAddress';
import type { Product } from '../shared/types';

export function DirectReadyMadeOrderModal({
  product,
  initialVariantId,
  initialSize,
  onClose,
}: {
  product: Product;
  initialVariantId?: number | null;
  initialSize?: string;
  onClose: () => void;
}) {
  const { customerUser, customerToken, refreshStorefront, showToast } = useStore();

  const enabledVariants = useMemo(
    () => product.variants.filter((v) => v.isEnabled && !v.isOutOfStock),
    [product.variants]
  );

  const [selectedVariantId, setSelectedVariantId] = useState<number>(() => {
    if (initialVariantId && enabledVariants.some((v) => v.id === initialVariantId)) {
      return initialVariantId;
    }
    return enabledVariants[0]?.id || product.variants[0]?.id || 0;
  });

  const activeVariant = useMemo(
    () =>
      enabledVariants.find((v) => v.id === selectedVariantId) ||
      enabledVariants[0] ||
      product.variants[0] ||
      null,
    [enabledVariants, product.variants, selectedVariantId]
  );

  const availableSizes = useMemo(() => {
    if (!activeVariant) return [];
    return activeVariant.inventory.filter((inv) => inv.stockQty > 0);
  }, [activeVariant]);

  const [sizeCode, setSizeCode] = useState<string>(() => {
    if (initialSize && availableSizes.some((s) => s.sizeCode === initialSize)) {
      return initialSize;
    }
    return availableSizes[0]?.sizeCode || '';
  });

  useEffect(() => {
    if (!availableSizes.some((s) => s.sizeCode === sizeCode)) {
      setSizeCode(availableSizes[0]?.sizeCode || '');
    }
  }, [availableSizes, sizeCode]);

  const maxStockForSize = useMemo(() => {
    const match = availableSizes.find((s) => s.sizeCode === sizeCode);
    return Math.max(1, Math.min(10, Number(match?.stockQty || 1)));
  }, [availableSizes, sizeCode]);

  const [quantity, setQuantity] = useState<number>(1);
  useEffect(() => {
    if (quantity > maxStockForSize) {
      setQuantity(maxStockForSize);
    }
  }, [maxStockForSize, quantity]);

  const [fullName, setFullName] = useState(customerUser?.name || '');
  const [phone, setPhone] = useState(customerUser?.phone || '');
  const [email, setEmail] = useState(customerUser?.email || '');
  const [houseFlatNumber, setHouseFlatNumber] = useState('');
  const [street, setStreet] = useState('');
  const [area, setArea] = useState('');
  const [landmark, setLandmark] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [ipAddress, setIpAddress] = useState('');
  const [ipAttempted, setIpAttempted] = useState(false);
  const { checkPinCode, loading: loadingServiceAreas } = useServiceablePinCodes();
  const pinCheck = checkPinCode(postalCode);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = React.useRef(false);
  const idempotencyKeyRef = React.useRef<string>('');
  const lastSigRef = React.useRef<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderNumber: string;
    totalAmount: number;
    message: string;
  } | null>(null);

  const previewImg =
    activeVariant?.images?.[0] ||
    product.primaryImages?.[0] ||
    '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg';

  const unitPrice = Math.max(
    0,
    Math.round(Number(product.priceBreakdown.unitTotal || 0) + Number(activeVariant?.priceAdjustment || 0))
  );
  const totalAmount = unitPrice * quantity;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();
    const phoneDigits = cleanPhone.replace(/\D/g, '');
    const cleanEmail = email.trim();
    const cleanHouse = houseFlatNumber.trim();
    const cleanStreet = street.trim();
    const cleanArea = area.trim();
    const cleanLandmark = landmark.trim();
    const cleanPin = postalCode.trim();

    if (cleanName.length < 2) {
      setErrorMsg('Please enter your Full Name.');
      return;
    }
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      setErrorMsg('Please enter a valid 10–15 digit Phone Number.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid Email Address.');
      return;
    }
    if (!cleanHouse) {
      setErrorMsg('Please enter your House / Flat Number.');
      return;
    }
    if (!cleanStreet || !cleanArea) {
      setErrorMsg('Please enter your Street and Area.');
      return;
    }
    if (loadingServiceAreas) {
      setErrorMsg('Checking Hyderabad delivery availability. Please try again in a moment.');
      return;
    }
    if (!pinCheck.serviceable) {
      setErrorMsg(UNSUPPORTED_DELIVERY_AREA_MESSAGE);
      return;
    }
    const cleanAddress = [
      cleanHouse,
      cleanStreet,
      cleanArea,
      cleanLandmark ? `Landmark: ${cleanLandmark}` : '',
      `${ALLOWED_DELIVERY_CITY}, ${ALLOWED_DELIVERY_STATE} - ${cleanPin}`,
    ]
      .filter(Boolean)
      .join(', ');
    setIpAttempted(true);
    const ipValidation = validateRequiredIpAddress(ipAddress);
    if (ipValidation.error || !ipValidation.value) {
      setErrorMsg(ipValidation.error || 'IP Address is required.');
      return;
    }
    if (!sizeCode) {
      setErrorMsg('Please select an Available Dress Size.');
      return;
    }

    if (submittingRef.current) return;
    submittingRef.current = true;
    setErrorMsg(null);
    setSubmitting(true);

    const sig = `${product.id}|${activeVariant?.id || 0}|${sizeCode}|${quantity}|${cleanPhone}`;
    if (!idempotencyKeyRef.current || lastSigRef.current !== sig) {
      lastSigRef.current = sig;
      idempotencyKeyRef.current =
        typeof window.crypto?.randomUUID === 'function'
          ? `dir_${window.crypto.randomUUID().replace(/-/g, '')}`
          : `dir_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
    }

    try {
      const res = await apiRequest<{
        orderNumber: string;
        totalAmount: number;
        message: string;
      }>('/api/orders/ready-made-direct', {
        method: 'POST',
        token: customerToken,
        body: {
          idempotencyKey: idempotencyKeyRef.current,
          productId: product.id,
          variantId: activeVariant?.id || undefined,
          sizeCode,
          quantity,
          fullName: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          houseFlatNumber: cleanHouse,
          street: cleanStreet,
          area: cleanArea,
          landmark: cleanLandmark,
          city: ALLOWED_DELIVERY_CITY,
          state: ALLOWED_DELIVERY_STATE,
          postalCode: cleanPin,
          fullDeliveryAddress: cleanAddress,
          ipAddress: ipValidation.value,
        },
      });
      idempotencyKeyRef.current = '';
      lastSigRef.current = '';
      setConfirmedOrder({
        orderNumber: res.orderNumber,
        totalAmount: res.totalAmount,
        message:
          res.message ||
          'Your Order Has Been Received! Our ZENZE team will contact you to confirm your order.',
      });
      showToast('Order received successfully.');
      await refreshStorefront();
    } catch (err) {
      refreshStorefront().catch(() => {});
      setErrorMsg(err instanceof Error ? err.message : 'Unable to place your order. Please try again.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Order ${product.name}`}
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E]" />
            <h2 className="font-display text-lg font-semibold">
              {confirmedOrder ? 'Order Confirmation' : 'Order Ready-Made Dress'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order modal"
            className="p-1.5 rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#23232A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {confirmedOrder ? (
          <div className="p-6 space-y-5 text-center">
            <div className="w-12 h-12 mx-auto rounded-full bg-[#DCFCE7] dark:bg-[#14532D]/40 text-[#15803D] dark:text-[#86EFAC] flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <p className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Your Order Has Been Received! Our ZENZE team will contact you to confirm your order.
              </p>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Order Reference: <span className="font-mono-tabular font-semibold text-[#141413] dark:text-[#F5F3EE]">{confirmedOrder.orderNumber}</span> · Cash on Delivery ({formatINR(confirmedOrder.totalAmount)})
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-left flex items-center gap-3">
              <SmartImage
                src={previewImg}
                alt={product.name}
                className="w-14 h-18 rounded-lg object-cover shrink-0 border border-[#E8E4DC] dark:border-[#27272C]"
              />
              <div className="min-w-0 text-xs space-y-0.5">
                <div className="font-semibold truncate">{product.name}</div>
                <div className="text-[#6B6862] dark:text-[#A39F97]">
                  Size: {sizeCode} · Qty: {quantity}
                  {activeVariant?.colorName?.trim() ? ` · Colour: ${activeVariant.colorName}` : ''}
                </div>
                <div className="font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                  Pay on Delivery: {formatINR(confirmedOrder.totalAmount)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-lg bg-[#141413] dark:bg-[#F5F3EE] text-white dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 max-h-[82dvh] overflow-y-auto">
            <div className="flex items-center gap-3.5 p-3 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]">
              <SmartImage
                src={previewImg}
                alt={product.name}
                className="w-16 h-20 rounded-lg object-cover shrink-0 border border-[#E8E4DC] dark:border-[#27272C]"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-[11px] font-medium uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                  {product.categoryName || 'Ready-Made Dress'}
                </div>
                <div className="font-display text-base font-semibold leading-tight line-clamp-1">
                  {product.name}
                </div>
                <p className="text-[10px] text-[#57544F] dark:text-[#B5B0A8] leading-snug">
                  {DELIVERY_POLICY_INLINE_NOTE}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs pt-0.5">
                  <span className="font-mono-tabular font-semibold">{formatINR(unitPrice)}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                    <Truck className="w-3 h-3" />
                    Cash on Delivery (COD)
                  </span>
                </div>
              </div>
            </div>

            {enabledVariants.length > 1 && (
              <div>
                <label className="block text-xs font-medium mb-1.5">Colour Option</label>
                <div className="flex flex-wrap gap-2">
                  {enabledVariants.map((v, idx) => {
                    const active = v.id === activeVariant?.id;
                    const namedColor = v.colorName.trim();
                    const thumb = v.images?.[0] || product.primaryImages?.[0] || '';
                    return (
                      <button
                        key={v.id}
                        type="button"
                        aria-label={namedColor || `Colour option ${idx + 1}`}
                        onClick={() => setSelectedVariantId(v.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border text-xs cursor-pointer ${
                          namedColor ? 'px-2 py-1.5' : 'p-1'
                        } ${
                          active
                            ? 'border-[#8C1D2F] bg-[#8C1D2F]/10 font-semibold text-[#8C1D2F] dark:text-[#E06D7E]'
                            : 'border-[#E8E4DC] dark:border-[#27272C]'
                        }`}
                      >
                        {thumb && (
                          <SmartImage
                            src={thumb}
                            alt={namedColor || `Colour option ${idx + 1}`}
                            className="w-7 h-8 rounded object-cover shrink-0"
                          />
                        )}
                        {namedColor && <span>{namedColor}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Phone Number *</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Email *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">House / Flat Number *</label>
                <input
                  type="text"
                  required
                  value={houseFlatNumber}
                  onChange={(e) => setHouseFlatNumber(e.target.value)}
                  placeholder="House No., Flat / Apartment, Building Name"
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Street *</label>
                  <input
                    type="text"
                    required
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    placeholder="Street / Road Name"
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Area *</label>
                  <input
                    type="text"
                    required
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    placeholder="Colony / Locality / Area"
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Landmark <span className="font-normal text-[#6B6862]">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="Near landmark"
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">City *</label>
                  <div className="relative">
                    <input
                      type="text"
                      readOnly
                      value={ALLOWED_DELIVERY_CITY}
                      aria-readonly="true"
                      className="w-full px-3 py-2 pr-8 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6]/70 dark:bg-[#1D1D23] cursor-not-allowed font-medium"
                    />
                    <Lock className="w-3 h-3 text-[#6B6862] absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">State *</label>
                  <div className="relative">
                    <input
                      type="text"
                      readOnly
                      value={ALLOWED_DELIVERY_STATE}
                      aria-readonly="true"
                      className="w-full px-3 py-2 pr-8 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6]/70 dark:bg-[#1D1D23] cursor-not-allowed font-medium"
                    />
                    <Lock className="w-3 h-3 text-[#6B6862] absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">PIN Code *</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit PIN"
                    className={`w-full px-3 py-2 text-xs sm:text-sm font-mono-tabular rounded-lg border bg-[#FAF9F7] dark:bg-[#0E0E10] ${
                      postalCode.length === 6 && !loadingServiceAreas && !pinCheck.serviceable
                        ? 'border-[#DC2626] dark:border-[#F87171]'
                        : 'border-[#E8E4DC] dark:border-[#27272C]'
                    }`}
                  />
                </div>
              </div>
              {pinCheck.message && (
                <p
                  className={`text-[11px] font-medium ${
                    pinCheck.serviceable
                      ? 'text-[#15803D] dark:text-[#86EFAC]'
                      : postalCode.length === 6 && !loadingServiceAreas
                        ? 'text-[#DC2626] dark:text-[#FCA5A5]'
                        : 'text-[#6B6862] dark:text-[#A39F97]'
                  }`}
                >
                  {pinCheck.message}
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              <IpAddressInput
                id="direct-order-ip-address"
                label="IP Address"
                value={ipAddress}
                onChange={setIpAddress}
                placeholder="Enter or paste IPv4 / IPv6 address"
                inputClassName="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]"
                labelClassName="block text-xs font-medium mb-1"
                compact
                required
                showErrorWhenEmpty={ipAttempted}
                onNotify={(msg) => showToast(msg)}
              />
              <IpAddressTutorialBox compact />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Available Dress Size *</label>
                {availableSizes.length === 0 ? (
                  <p className="text-xs text-[#991B1B] dark:text-[#FCA5A5]">Out of stock for all sizes.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {availableSizes.map((s) => {
                      const selected = s.sizeCode === sizeCode;
                      return (
                        <button
                          key={s.sizeCode}
                          type="button"
                          onClick={() => setSizeCode(s.sizeCode)}
                          className={`min-w-[42px] px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                            selected
                              ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] border-[#141413] dark:border-[#F5F3EE]'
                              : 'border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]'
                          }`}
                        >
                          {s.sizeCode}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Quantity *</label>
                <select
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  {Array.from({ length: maxStockForSize }, (_, idx) => idx + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
                {errorMsg}
              </div>
            )}

            <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between gap-3">
              <div className="text-xs">
                {product.priceDisplayMode !== 'selling_price' && (
                  <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] font-mono-tabular mb-0.5">
                    Dress: {formatINR(Math.max(0, Number(product.priceBreakdown.baseDressPrice || 0) + Number(activeVariant?.priceAdjustment || 0)) * quantity)} + Delivery: {formatINR(Number(product.priceBreakdown.unitDeliveryCharge || 0) * quantity)}
                  </div>
                )}
                <span className="text-[#6B6862] dark:text-[#A39F97] block">COD Payable on Delivery</span>
                <span className="font-mono-tabular font-semibold text-base">{formatINR(totalAmount)}</span>
              </div>
              <button
                type="submit"
                disabled={submitting || availableSizes.length === 0}
                className="px-5 py-2.5 rounded-lg bg-[#8C1D2F] hover:bg-[#731625] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Submitting Order...' : 'Place COD Order'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
