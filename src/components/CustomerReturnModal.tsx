import React, { useState } from 'react';
import {
  CheckCircle2,
  ImagePlus,
  PackageCheck,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { SmartImage } from './SmartImage';
import { apiRequest } from '../lib/api';
import { formatDate, formatINR } from '../lib/format';
import type {
  ReturnEligibilityInfo,
  ReturnReasonCode,
  ReturnRequestDetail,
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
  onClose: () => void;
  onSubmitted: () => void;
}

const RETURN_REASONS: Array<{ code: ReturnReasonCode; label: string }> = [
  { code: 'wrong_product', label: 'Wrong product received.' },
  { code: 'damaged_product', label: 'Damaged product.' },
  { code: 'size_fit', label: 'Size or fitting issue.' },
  { code: 'not_as_described', label: 'Colour or design difference.' },
  { code: 'quality_issue', label: 'Quality issue.' },
  { code: 'other', label: 'Other.' },
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected photo.'));
    reader.readAsDataURL(file);
  });
}

function formatStatusLabel(status: string): string {
  if (status === 'Return Requested' || status === 'Request Submitted' || status === 'Admin Review') {
    return 'Pending Review';
  }
  if (status === 'Refund Completed' || status === 'Refunded') {
    return 'Return Completed';
  }
  if (status === 'Return Approved') return 'Approved';
  if (status === 'Return Rejected') return 'Rejected';
  return status;
}

export function CustomerReturnModal({
  orderNumber,
  orderCreatedAt,
  item,
  eligibility,
  customerToken,
  onClose,
  onSubmitted,
}: CustomerReturnModalProps) {
  const [reasonCode, setReasonCode] = useState<ReturnReasonCode>('wrong_product');
  const [explanation, setExplanation] = useState('');
  const [uploadedUrls, setUploadedUrls] = useState<string[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [hasOriginalPackaging, setHasOriginalPackaging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdRequest, setCreatedRequest] = useState<ReturnRequestDetail | null>(null);

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = Math.max(0, 5 - uploadedUrls.length);
    if (remainingSlots === 0) {
      setError('Maximum 5 supporting photos are allowed per return request.');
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
      setError(err instanceof Error ? err.message : 'Unable to upload supporting photo.');
    } finally {
      setUploadingImages(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    setSubmitting(true);
    try {
      const res = await apiRequest<{ request: ReturnRequestDetail }>('/api/returns', {
        method: 'POST',
        token: customerToken,
        body: {
          orderNumber,
          orderItemId: item.id,
          requestType: 'return',
          reasonCode,
          customerExplanation: explanation.trim(),
          imageUrls: uploadedUrls,
          hasOriginalPackaging,
        },
      });
      setCreatedRequest(res.request);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit return request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Return Dress Request"
    >
      <div className="w-full max-w-xl bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] rounded-2xl shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between gap-3 shrink-0 bg-[#FAF9F7] dark:bg-[#111114]">
          <div className="flex items-center gap-2.5 min-w-0">
            <RotateCcw className="w-4 h-4 text-[#8C1D2F] dark:text-[#E5C98B] shrink-0" />
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8C1D2F] dark:text-[#E5C98B]">
                Return Dress
              </div>
              <h2 className="font-display text-lg sm:text-xl font-semibold text-[#141413] dark:text-[#F5F3EE] leading-tight">
                {createdRequest ? 'Return Request Submitted' : 'Submit Return Request'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={createdRequest ? onSubmitted : onClose}
            aria-label="Close return request modal"
            className="p-2 rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#222228] text-[#6B6862] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {createdRequest ? (
            <div className="py-3 space-y-5 text-center">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#DCFCE7] dark:bg-[#14532D] text-[#15803D] dark:text-[#86EFAC] flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
                  Return Reference ID
                </div>
                <div className="font-mono-tabular text-2xl font-bold text-[#141413] dark:text-[#F5F3EE]">
                  {createdRequest.returnNumber}
                </div>
                <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] max-w-md mx-auto leading-relaxed">
                  Your return request for Order <strong>{orderNumber}</strong> has been saved and is awaiting Admin review. Submitting a request does not automatically approve a return or refund.
                </p>
              </div>

              <div className="text-left p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-[#6B6862] dark:text-[#A39F97]">Status</span>
                  <span className="font-semibold text-[#92400E] dark:text-[#FCD34D]">
                    {formatStatusLabel(createdRequest.status)}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#6B6862] dark:text-[#A39F97]">Reason Selected</span>
                  <span className="font-medium text-right">{createdRequest.reasonLabel}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#6B6862] dark:text-[#A39F97]">Original Packaging Box</span>
                  <span className="font-medium text-[#15803D] dark:text-[#86EFAC]">
                    {createdRequest.hasOriginalPackaging ? 'Confirmed' : 'Pending confirmation'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#6B6862] dark:text-[#A39F97]">Submitted On</span>
                  <span className="font-mono-tabular">{formatDate(createdRequest.createdAt)}</span>
                </div>
              </div>

              <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                You can track status updates anytime inside your My Orders section.
              </p>

              <button
                type="button"
                onClick={onSubmitted}
                className="w-full py-3 px-4 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#731625] text-white rounded-lg cursor-pointer"
              >
                Done · View in My Orders
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Order Item Summary */}
              <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] flex items-center gap-3.5">
                <div className="w-16 h-20 rounded-lg overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                  <SmartImage
                    src={item.color_image_url}
                    alt={item.product_name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1 text-xs">
                  <div className="font-mono-tabular text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                    Order {orderNumber}
                    {orderCreatedAt ? ` · Placed ${formatDate(orderCreatedAt)}` : ''}
                  </div>
                  <div className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] truncate">
                    {item.product_name}
                  </div>
                  <div className="text-[#6B6862] dark:text-[#A39F97]">
                    {item.color_name ? `${item.color_name} · ` : ''}Size {item.size_code} · Qty {item.quantity} ·{' '}
                    <strong className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                      {formatINR(item.unit_price * item.quantity)}
                    </strong>
                  </div>
                  {eligibility.deliveredAt && (
                    <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                      Delivered {formatDate(eligibility.deliveredAt)}
                    </div>
                  )}
                  {eligibility.returnDeadlineAt && (
                    <div className="text-[11px] font-medium text-[#8C1D2F] dark:text-[#E5C98B]">
                      Return Deadline: {eligibility.returnDeadlineFormatted || formatDate(eligibility.returnDeadlineAt)}
                    </div>
                  )}
                </div>
              </div>

              {/* Policy Reminder */}
              <div className="p-3 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#111115] text-[11px] text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                Customers can request a return within 3 calendar days from the actual date of delivery (until 11:59 PM on the 3rd calendar day{eligibility.returnDeadlineTimezone ? `, ${eligibility.returnDeadlineTimezone}` : ''}). Return requests submitted after the deadline will not be accepted. Every request is reviewed by our Admin team before any approval or refund decision.
              </div>

              {/* Return Reason */}
              <div className="space-y-1.5">
                <label
                  htmlFor="return-reason-select"
                  className="block text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]"
                >
                  Select Return Reason *
                </label>
                <select
                  id="return-reason-select"
                  value={reasonCode}
                  onChange={(e) => setReasonCode(e.target.value as ReturnReasonCode)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]"
                >
                  {RETURN_REASONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Explanation */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="return-explanation"
                    className="font-semibold text-[#141413] dark:text-[#F5F3EE]"
                  >
                    Description (Optional)
                  </label>
                  <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                    {explanation.trim().length} / 2000
                  </span>
                </div>
                <textarea
                  id="return-explanation"
                  rows={3}
                  maxLength={2000}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Optionally describe the issue with your dress so our team can review your request..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE]"
                />
              </div>

              {/* Supporting Photos */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    Supporting Photos (Optional · Up to 5)
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#E8E4DC] dark:border-[#27272C] rounded-lg hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24] cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-[#8C1D2F] dark:text-[#E5C98B]" />
                    <span>{uploadingImages ? 'Uploading...' : 'Upload Photos'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={uploadingImages || uploadedUrls.length >= 5}
                      onChange={(e) => {
                        void handlePhotoUpload(e.target.files);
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
                        className="relative w-16 h-20 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6]"
                      >
                        <SmartImage
                          src={url}
                          alt={`Supporting photo ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setUploadedUrls((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove supporting photo"
                          className="absolute top-1 right-1 p-1 rounded-full bg-black/70 text-white hover:bg-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Original Packaging Box Reminder */}
              <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[#D97706]/35 bg-[#FEF3C7]/45 dark:bg-[#451A03]/25 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasOriginalPackaging}
                  onChange={(e) => setHasOriginalPackaging(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[#8C1D2F] shrink-0"
                />
                <span className="text-xs leading-relaxed text-[#78350F] dark:text-[#FDE68A]">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <PackageCheck className="w-3.5 h-3.5" />
                    Original ZENZE Packaging Box (Optional Confirmation)
                  </span>
                  <span className="block mt-0.5">
                    Please keep the original ZENZE packaging box and return the dress with its original packaging when possible.
                  </span>
                </span>
              </label>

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
                  disabled={submitting || uploadingImages || !eligibility.withinStandardWindow}
                  className="px-5 py-2.5 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#731625] text-white rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {!eligibility.withinStandardWindow
                    ? 'Return Window Expired'
                    : submitting
                      ? 'Submitting...'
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
