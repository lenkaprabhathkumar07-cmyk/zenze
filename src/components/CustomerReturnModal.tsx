import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  ImagePlus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { SmartImage } from './SmartImage';
import { apiRequest } from '../lib/api';
import { formatDate, formatINR } from '../lib/format';
import type {
  ExchangeStockOption,
  ReturnEligibilityInfo,
  ReturnReasonCode,
  ReturnRefundCalculation,
  ReturnRequestDetail,
  ReturnRequestType,
} from '../shared/types';

interface CustomerOrderItemSummary {
  id: number;
  product_name: string;
  product_type: 'ready_to_ship' | 'custom_stitching';
  color_name: string;
  color_image_url: string;
  size_code: string;
  quantity: number;
  unit_price: number;
}

interface CustomerReturnModalProps {
  orderNumber: string;
  orderCreatedAt?: string;
  item: CustomerOrderItemSummary;
  eligibility: ReturnEligibilityInfo;
  customerToken: string;
  forceStatutoryMode?: boolean;
  onClose: () => void;
  onSubmitted: () => void;
}

interface ReasonOption {
  code: ReturnReasonCode;
  label: string;
  isStatutory: boolean;
  readyToShip: boolean;
  customStitching: boolean;
}

const REASON_OPTIONS: ReasonOption[] = [
  {
    code: 'damaged_product',
    label: 'Damaged product received',
    isStatutory: true,
    readyToShip: true,
    customStitching: true,
  },
  {
    code: 'wrong_product',
    label: 'Wrong product delivered',
    isStatutory: true,
    readyToShip: true,
    customStitching: true,
  },
  {
    code: 'not_as_described',
    label: 'Different from product description',
    isStatutory: true,
    readyToShip: true,
    customStitching: true,
  },
  {
    code: 'defective_stitching',
    label: 'Defective stitching',
    isStatutory: true,
    readyToShip: false,
    customStitching: true,
  },
  {
    code: 'incorrect_measurements',
    label: 'Incorrect measurements against confirmed specifications',
    isStatutory: true,
    readyToShip: false,
    customStitching: true,
  },
  {
    code: 'size_fit',
    label: 'Size / Fit issue',
    isStatutory: false,
    readyToShip: true,
    customStitching: false,
  },
  {
    code: 'quality_issue',
    label: 'Quality issue',
    isStatutory: true,
    readyToShip: true,
    customStitching: true,
  },
  {
    code: 'changed_mind',
    label: 'Customer changed mind',
    isStatutory: false,
    readyToShip: true,
    customStitching: false,
  },
  {
    code: 'other',
    label: 'Other',
    isStatutory: false,
    readyToShip: true,
    customStitching: true,
  },
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected photo.'));
    reader.readAsDataURL(file);
  });
}

export function CustomerReturnModal({
  orderNumber,
  orderCreatedAt,
  item,
  eligibility,
  customerToken,
  forceStatutoryMode = false,
  onClose,
  onSubmitted,
}: CustomerReturnModalProps) {
  const isStatutoryFlow = forceStatutoryMode || !eligibility.withinStandardWindow;
  const isCustomStitching = item.product_type === 'custom_stitching';

  const availableReasons = useMemo(() => {
    return REASON_OPTIONS.filter((r) => {
      if (isCustomStitching && !r.customStitching) return false;
      if (!isCustomStitching && !r.readyToShip) return false;
      if (isStatutoryFlow && !r.isStatutory) return false;
      return true;
    });
  }, [isCustomStitching, isStatutoryFlow]);

  const [requestType, setRequestType] = useState<ReturnRequestType>('return');
  const [reasonCode, setReasonCode] = useState<ReturnReasonCode>(
    availableReasons[0]?.code || 'damaged_product'
  );
  const [explanation, setExplanation] = useState('');
  const [uploadedUrls, setUploadedUrls] = useState<string[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);

  const [exchangeOptions, setExchangeOptions] = useState<ExchangeStockOption[]>([]);
  const [loadingExchangeOptions, setLoadingExchangeOptions] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState<number>(0);
  const [selectedSizeCode, setSelectedSizeCode] = useState<string>('');
  const [refundPreview, setRefundPreview] = useState<ReturnRefundCalculation | null>(null);
  const [loadingRefundPreview, setLoadingRefundPreview] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdRequest, setCreatedRequest] = useState<ReturnRequestDetail | null>(null);

  useEffect(() => {
    if (!availableReasons.some((r) => r.code === reasonCode) && availableReasons[0]) {
      setReasonCode(availableReasons[0].code);
    }
  }, [availableReasons, reasonCode]);

  useEffect(() => {
    if (requestType !== 'return') return;
    setLoadingRefundPreview(true);
    const params = new URLSearchParams({
      orderNumber,
      orderItemId: String(item.id),
      reasonCode,
    });
    apiRequest<{ refundCalculation: ReturnRefundCalculation }>(
      `/api/returns/refund-preview?${params.toString()}`,
      { token: customerToken }
    )
      .then((res) => setRefundPreview(res.refundCalculation))
      .catch(() => setRefundPreview(null))
      .finally(() => setLoadingRefundPreview(false));
  }, [orderNumber, item.id, reasonCode, requestType, customerToken]);

  useEffect(() => {
    if (isCustomStitching || !eligibility.canSubmitStandardExchange) {
      setRequestType('return');
      return;
    }
    setLoadingExchangeOptions(true);
    apiRequest<{ isCustomStitching: boolean; options: ExchangeStockOption[] }>(
      `/api/returns/exchange-options/${item.id}`,
      { token: customerToken }
    )
      .then((res) => {
        setExchangeOptions(res.options || []);
        const firstWithStock =
          res.options.find((opt) => opt.sizes.some((s) => s.inStock)) || res.options[0];
        if (firstWithStock) {
          setSelectedVariantId(firstWithStock.variantId);
          const firstSize =
            firstWithStock.sizes.find((s) => s.inStock) || firstWithStock.sizes[0];
          if (firstSize) {
            setSelectedSizeCode(firstSize.sizeCode);
          }
        }
      })
      .catch(() => {
        setExchangeOptions([]);
      })
      .finally(() => setLoadingExchangeOptions(false));
  }, [item.id, customerToken, isCustomStitching, eligibility.canSubmitStandardExchange]);

  const activeVariantOption = useMemo(
    () => exchangeOptions.find((v) => v.variantId === selectedVariantId) || exchangeOptions[0],
    [exchangeOptions, selectedVariantId]
  );

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = Math.max(0, 5 - uploadedUrls.length);
    if (remainingSlots === 0) {
      setError('Maximum 5 proof photos are allowed per request.');
      return;
    }
    setError(null);
    setUploadingImages(true);
    try {
      const selected = Array.from(files).slice(0, remainingSlots);
      const nextUrls: string[] = [];
      for (const file of selected) {
        const dataUrl = await readFileAsDataUrl(file);
        const uploaded = await apiRequest<{ url: string }>('/api/returns/upload-image', {
          method: 'POST',
          token: customerToken,
          body: { dataUrl, fileName: file.name },
        });
        if (uploaded.url) nextUrls.push(uploaded.url);
      }
      setUploadedUrls((prev) => [...prev, ...nextUrls]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploadingImages(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (explanation.trim().length < 10) {
      setError('Please describe the issue in detail (at least 10 characters).');
      return;
    }

    if (requestType === 'exchange') {
      if (!selectedVariantId || !selectedSizeCode) {
        setError('Please select a replacement colour and size for your exchange.');
        return;
      }
      const chosenSize = activeVariantOption?.sizes.find((s) => s.sizeCode === selectedSizeCode);
      if (!chosenSize || !chosenSize.inStock) {
        setError('Selected replacement size is currently out of stock. Please pick an available size or choose Return.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ request: ReturnRequestDetail }>('/api/returns', {
        method: 'POST',
        token: customerToken,
        body: {
          orderNumber,
          orderItemId: item.id,
          requestType,
          reasonCode,
          customerExplanation: explanation.trim(),
          imageUrls: uploadedUrls,
          replacementVariantId: requestType === 'exchange' ? selectedVariantId : undefined,
          replacementSizeCode: requestType === 'exchange' ? selectedSizeCode : undefined,
        },
      });
      setCreatedRequest(res.request);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit return/exchange request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Return and Exchange Request"
    >
      <div className="w-full max-w-2xl bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] rounded-2xl shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between gap-3 shrink-0 bg-[#FAF9F7] dark:bg-[#111114]">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
              {isStatutoryFlow
                ? 'Statutory Consumer Rights Review'
                : '3-Day Return & Exchange Window'}
            </div>
            <h2 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              {createdRequest ? 'Request Confirmed' : 'Submit Return / Exchange'}
            </h2>
          </div>
          <button
            type="button"
            onClick={createdRequest ? onSubmitted : onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#222228] text-[#6B6862] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {createdRequest ? (
            <div className="py-4 space-y-5 text-center">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#DCFCE7] dark:bg-[#14532D] text-[#15803D] dark:text-[#86EFAC] flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#6B6862]">
                  Return Reference ID
                </div>
                <div className="font-mono-tabular text-2xl font-bold text-[#141413] dark:text-[#F5F3EE]">
                  {createdRequest.returnNumber}
                </div>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97] max-w-md mx-auto pt-1">
                  Your {createdRequest.requestType === 'exchange' ? 'exchange' : 'return'} request has been logged for Order{' '}
                  <strong>{orderNumber}</strong> and queued for Admin review.
                </p>
              </div>

              <div className="text-left p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B6862]">Current Status</span>
                  <span className="font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                    {createdRequest.status}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B6862]">Reason Selected</span>
                  <span className="font-medium text-right">{createdRequest.reasonLabel}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B6862]">Submitted On</span>
                  <span className="font-mono-tabular">{formatDate(createdRequest.createdAt)}</span>
                </div>
                {createdRequest.requestType === 'return' && createdRequest.refundCalculation && (
                  <div className="flex justify-between gap-2 pt-1 border-t border-[#E8E4DC] dark:border-[#27272C]">
                    <span className="text-[#6B6862]">Estimated Final Refund</span>
                    <strong className="font-mono-tabular text-[#15803D]">
                      {formatINR(createdRequest.refundCalculation.finalRefundAmount)}
                    </strong>
                  </div>
                )}
                {createdRequest.exchange && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#6B6862]">Requested Replacement</span>
                    <span className="font-medium">
                      {createdRequest.exchange.replacementColorName} · Size{' '}
                      {createdRequest.exchange.replacementSizeCode}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onSubmitted}
                className="w-full py-3 px-4 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#731625] text-white rounded-lg cursor-pointer"
              >
                Track Request in My Orders
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Item & Delivery Window Summary */}
              <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] flex items-center gap-3.5">
                <div className="w-16 h-20 rounded-lg overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                  <SmartImage
                    src={item.color_image_url}
                    alt={item.product_name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-[11px] text-[#6B6862]">
                      Order {orderNumber}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228] text-[10px] font-semibold">
                      {isCustomStitching ? 'Custom Stitching' : 'Ready-to-Ship'}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                    {item.product_name}
                  </div>
                  <div className="text-[#6B6862] dark:text-[#A39F97]">
                    {item.color_name} · Size {item.size_code} · Qty {item.quantity} ·{' '}
                    <strong className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                      {formatINR(item.unit_price * item.quantity)}
                    </strong>
                  </div>
                  {eligibility.deliveredAt && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[#6B6862]">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>
                        {orderCreatedAt ? `Purchased ${formatDate(orderCreatedAt)} · ` : ''}
                        Delivered {formatDate(eligibility.deliveredAt)}
                        {eligibility.returnDeadlineAt &&
                          ` · Return deadline: ${formatDate(eligibility.returnDeadlineAt)}`}
                      </span>
                    </div>
                  )}
                  <div className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E] font-medium">
                    Pickup Promise: Reverse pickup within 2 days of approval · Refund processed within 12 hours after collection.
                  </div>
                </div>
              </div>

              {/* Policy Notices */}
              {isStatutoryFlow && (
                <div className="p-3.5 rounded-xl border border-[#D97706]/30 bg-[#FEF3C7]/60 dark:bg-[#451A03]/40 text-xs text-[#92400E] dark:text-[#FCD34D] flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <strong>Statutory Consumer Protection:</strong> Standard 3-day change-of-mind
                    returns have closed, however wrong, damaged, defective, or misdescribed products
                    remain reportable for manual Admin review.
                  </div>
                </div>
              )}

              {isCustomStitching && (
                <div className="p-3.5 rounded-xl border border-[#8C1D2F]/25 bg-[#8C1D2F]/5 text-xs text-[#141413] dark:text-[#F5F3EE] flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#8C1D2F] dark:text-[#E06D7E]" />
                  <div>
                    <strong>Custom-Stitched Garment Policy:</strong> Tailored pieces cannot be
                    returned for change of mind, but stitching defects, measurement discrepancies
                    against confirmed specifications, or transit damage qualify for manual Atelier
                    Admin review. Upload clear photos to speed up verification.
                  </div>
                </div>
              )}

              {/* Return vs Exchange Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Select Resolution Type
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRequestType('return')}
                    className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                      requestType === 'return'
                        ? 'border-[#8C1D2F] bg-[#8C1D2F]/8 dark:bg-[#8C1D2F]/20'
                        : 'border-[#E8E4DC] dark:border-[#27272C]'
                    }`}
                  >
                    <RotateCcw className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold">Return & Refund Review</div>
                      <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                        Return item for quality check & manual refund processing.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={isCustomStitching || !eligibility.canSubmitStandardExchange}
                    onClick={() => setRequestType('exchange')}
                    className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors ${
                      isCustomStitching || !eligibility.canSubmitStandardExchange
                        ? 'opacity-50 cursor-not-allowed border-[#E8E4DC] dark:border-[#27272C]'
                        : requestType === 'exchange'
                          ? 'border-[#8C1D2F] bg-[#8C1D2F]/8 dark:bg-[#8C1D2F]/20 cursor-pointer'
                          : 'border-[#E8E4DC] dark:border-[#27272C] cursor-pointer'
                    }`}
                  >
                    <ArrowLeftRight className="w-4 h-4 text-[#8C1D2F] dark:text-[#E06D7E] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold">Exchange Size / Colour</div>
                      <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                        {isCustomStitching
                          ? 'Manual Admin resolution only for custom pieces'
                          : !eligibility.withinStandardWindow
                            ? 'Available only within 3-day window'
                            : 'Swap for an in-stock size or shade'}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Exchange Variant & Live Inventory Selector */}
              {requestType === 'exchange' && !isCustomStitching && (
                <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-3">
                  <div className="text-xs font-semibold">
                    Select Replacement Shade & Size (Live Stock Verified)
                  </div>
                  {loadingExchangeOptions ? (
                    <p className="text-xs text-[#6B6862]">Checking live variant inventory...</p>
                  ) : exchangeOptions.length === 0 ? (
                    <p className="text-xs text-[#DC2626]">
                      No replacement stock options found for this product. Please choose Return instead.
                    </p>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <div className="text-[11px] text-[#6B6862]">Colour Variant</div>
                        <div className="flex flex-wrap gap-2">
                          {exchangeOptions.map((opt) => {
                            const hasAnyStock = opt.sizes.some((s) => s.inStock);
                            return (
                              <button
                                key={opt.variantId}
                                type="button"
                                onClick={() => {
                                  setSelectedVariantId(opt.variantId);
                                  const firstAvail =
                                    opt.sizes.find((s) => s.inStock) || opt.sizes[0];
                                  if (firstAvail) setSelectedSizeCode(firstAvail.sizeCode);
                                }}
                                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                                  selectedVariantId === opt.variantId
                                    ? 'border-[#8C1D2F] bg-[#8C1D2F] text-white'
                                    : 'border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]'
                                }`}
                              >
                                <span
                                  className="w-3 h-3 rounded-full border border-black/20"
                                  style={{ backgroundColor: opt.colorHex }}
                                />
                                <span>{opt.colorName}</span>
                                {!hasAnyStock && (
                                  <span className="text-[10px] opacity-75">(Out of stock)</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {activeVariantOption && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] text-[#6B6862]">
                            Replacement Size (Need {item.quantity})
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {activeVariantOption.sizes.map((sz) => (
                              <button
                                key={sz.sizeCode}
                                type="button"
                                disabled={!sz.inStock}
                                onClick={() => setSelectedSizeCode(sz.sizeCode)}
                                className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                                  !sz.inStock
                                    ? 'opacity-45 cursor-not-allowed border-[#E8E4DC] dark:border-[#27272C] line-through'
                                    : selectedSizeCode === sz.sizeCode
                                      ? 'border-[#141413] bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] cursor-pointer'
                                      : 'border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] cursor-pointer'
                                }`}
                              >
                                {sz.sizeCode}{' '}
                                <span className="text-[10px] opacity-80">
                                  ({sz.inStock ? `${sz.stockQty} left` : 'Out of stock'})
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Reason Selector */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Reason for {requestType === 'exchange' ? 'Exchange' : 'Return'} *
                </label>
                <select
                  value={reasonCode}
                  onChange={(e) => setReasonCode(e.target.value as ReturnReasonCode)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  {availableReasons.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Pre-Submission Transparent Refund Breakdown */}
              {requestType === 'return' && (
                <div className="p-3.5 rounded-xl border border-[#8C1D2F]/25 bg-[#8C1D2F]/5 dark:bg-[#8C1D2F]/15 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      Transparent Refund Calculation
                    </span>
                    {loadingRefundPreview && (
                      <span className="text-[11px] text-[#6B6862]">Updating...</span>
                    )}
                  </div>
                  {refundPreview && (
                    <>
                      <div className="grid grid-cols-1 min-[380px]:grid-cols-3 gap-2.5 font-mono-tabular">
                        <div>
                          <span className="block text-[10px] text-[#6B6862] dark:text-[#A39F97]">
                            Customer Paid
                          </span>
                          <strong>{formatINR(refundPreview.customerPaidAmount)}</strong>
                        </div>
                        <div>
                          <span className="block text-[10px] text-[#6B6862] dark:text-[#A39F97]">
                            Disclosed Deductions
                          </span>
                          <strong className="text-[#D97706]">
                            -{formatINR(refundPreview.applicableDeductions)}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[10px] text-[#6B6862] dark:text-[#A39F97]">
                            Estimated Refund
                          </span>
                          <strong className="text-[#15803D] text-sm">
                            {formatINR(refundPreview.finalRefundAmount)}
                          </strong>
                        </div>
                      </div>
                      {refundPreview.policyNotice && (
                        <p className="text-[11px] text-[#57544F] dark:text-[#C5C0B8]">
                          {refundPreview.policyNotice}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Detailed Explanation */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    Detailed Explanation *
                  </label>
                  <span className="text-[11px] text-[#6B6862]">
                    {explanation.trim().length} / 10+ chars
                  </span>
                </div>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder={
                    isCustomStitching
                      ? 'Describe exact stitching defect or measurement variance against your submitted specifications...'
                      : 'Describe the damage, wrong item received, fit issue, or discrepancy...'
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>

              {/* Multi-Photo Upload */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    Upload Proof Photos (Optional · Up to 5 JPEG/PNG/WebP)
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#E8E4DC] dark:border-[#27272C] rounded-lg hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24] cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-[#8C1D2F] dark:text-[#E06D7E]" />
                    <span>{uploadingImages ? 'Uploading...' : 'Add Photos'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={uploadingImages || uploadedUrls.length >= 5}
                      onChange={(e) => {
                        handlePhotoUpload(e.target.files);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>

                {uploadedUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    {uploadedUrls.map((url, idx) => (
                      <div
                        key={url}
                        className="relative w-18 h-20 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6]"
                      >
                        <SmartImage
                          src={url}
                          alt={`Return proof ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setUploadedUrls((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove uploaded photo"
                          className="absolute top-1 right-1 p-1 rounded-full bg-black/70 text-white hover:bg-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingImages}
                  className="px-5 py-2.5 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#731625] text-white rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? 'Submitting Request...'
                    : requestType === 'exchange'
                      ? 'Submit Exchange Request'
                      : 'Submit Return Request'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
