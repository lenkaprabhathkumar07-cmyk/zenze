import React, { useRef, useState } from 'react';
import { AlertCircle, Camera, Loader2, X } from 'lucide-react';
import { AnimatedStarRating } from './AnimatedStarRating';
import { SmartImage } from './SmartImage';
import { apiRequest } from '../lib/api';
import type { ProductReviewRecord, ProductReviewSummary } from '../shared/types';

interface DressReviewFormProps {
  token: string;
  productSlug?: string;
  orderItemId?: number;
  existingReview?: ProductReviewRecord | null;
  initialRating?: number;
  submitLabel?: string;
  onSuccess: (result: { review: ProductReviewRecord; summary?: ProductReviewSummary }) => void | Promise<void>;
  onCancel?: () => void;
  compact?: boolean;
}

const MAX_PHOTOS = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function DressReviewForm({
  token,
  productSlug,
  orderItemId,
  existingReview = null,
  initialRating = 0,
  submitLabel,
  onSuccess,
  onCancel,
  compact = false,
}: DressReviewFormProps) {
  const isEditing = Boolean(existingReview);
  const [rating, setRating] = useState<number>(existingReview ? existingReview.rating : initialRating);
  const [title, setTitle] = useState<string>(existingReview ? existingReview.title : '');
  const [comment, setComment] = useState<string>(existingReview ? existingReview.comment : '');
  const [photoUrls, setPhotoUrls] = useState<string[]>(existingReview ? existingReview.photoUrls : []);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePhotoFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const remaining = MAX_PHOTOS - photoUrls.length;
    if (remaining <= 0) {
      setError(`You can attach up to ${MAX_PHOTOS} dress photos.`);
      return;
    }

    const toProcess = fileList.slice(0, remaining);
    setUploading(true);
    setError(null);
    const uploaded: string[] = [];

    try {
      for (const file of toProcess) {
        if (!ALLOWED_MIME.has(file.type)) {
          throw new Error('Only JPEG, PNG, and WebP photos are supported.');
        }
        if (file.size > MAX_FILE_BYTES) {
          throw new Error(`"${file.name}" exceeds the 5MB photo size limit.`);
        }
        const dataUrl = await readFileAsDataUrl(file);
        const res = await apiRequest<{ url: string }>('/api/reviews/upload-photo', {
          method: 'POST',
          token,
          body: { dataUrl, fileName: file.name },
        });
        if (res.url) {
          uploaded.push(res.url);
        }
      }
      if (uploaded.length > 0) {
        setPhotoUrls((prev) => [...prev, ...uploaded].slice(0, MAX_PHOTOS));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload photo. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const handleRemovePhoto = (index: number) => {
    setPhotoUrls((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (rating < 1 || rating > 5) {
      setError('Please select a star rating between 1 and 5.');
      return;
    }
    const trimmedComment = comment.trim();
    if (trimmedComment.length < 5) {
      setError('Please write at least 5 characters describing your experience with the dress.');
      return;
    }
    if (trimmedComment.length > 2000) {
      setError('Review text must be 2000 characters or fewer.');
      return;
    }

    setSubmitting(true);
    try {
      if (isEditing && existingReview) {
        const res = await apiRequest<{ review: ProductReviewRecord; summary?: ProductReviewSummary }>(
          `/api/reviews/${existingReview.id}`,
          {
            method: 'PUT',
            token,
            body: {
              rating,
              title: title.trim(),
              comment: trimmedComment,
              photoUrls,
            },
          }
        );
        await onSuccess(res);
      } else {
        if (!productSlug) {
          throw new Error('Unable to identify this dress for review submission.');
        }
        const res = await apiRequest<{ review: ProductReviewRecord; summary?: ProductReviewSummary }>(
          `/api/products/${encodeURIComponent(productSlug)}/reviews`,
          {
            method: 'POST',
            token,
            body: {
              orderItemId,
              rating,
              title: title.trim(),
              comment: trimmedComment,
              photoUrls,
            },
          }
        );
        await onSuccess(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit feedback. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const resolvedSubmitLabel = submitLabel || (isEditing ? 'Save Changes' : 'Submit Feedback');

  return (
    <form
      onSubmit={handleSubmit}
      className={`space-y-4 ${
        compact
          ? ''
          : 'p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]'
      }`}
    >
      <div className="space-y-1.5">
        <div className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#6B6862] dark:text-[#A39F97]">
          Your Rating
        </div>
        <AnimatedStarRating
          value={rating}
          onChange={(next) => {
            setRating(next);
            if (error && error.toLowerCase().includes('star')) setError(null);
          }}
          size={compact ? 'md' : 'lg'}
          disabled={submitting}
        />
      </div>

      <div className="space-y-3 pt-1">
        <div>
          <label className="block text-sm font-semibold text-[#141413] dark:text-[#F5F3EE] mb-1.5">
            Write Your Review
          </label>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={compact ? 3 : 4}
            maxLength={2000}
            placeholder="Share how the dress fits, fabric comfort, stitching finish, and color accuracy..."
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DCD7CE] dark:border-[#2E2E35] bg-white dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#9A968F] focus:outline-none focus:ring-2 focus:ring-[#141413] dark:focus:ring-[#F5F3EE]"
          />
          <div className="mt-1 flex items-center justify-between text-[11px] text-[#7A766F] dark:text-[#9A968F]">
            <span>Minimum 5 characters</span>
            <span className="font-mono-tabular">{comment.length} / 2000</span>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#57544F] dark:text-[#C5C1B9] mb-1">
            Review Title <span className="text-[#9A968F]">(Optional)</span>
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder="e.g., Beautiful fabric and true to size"
            className="w-full px-3.5 py-2 text-xs sm:text-sm rounded-lg border border-[#DCD7CE] dark:border-[#2E2E35] bg-white dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] placeholder:text-[#9A968F] focus:outline-none focus:ring-2 focus:ring-[#141413] dark:focus:ring-[#F5F3EE]"
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-medium text-[#57544F] dark:text-[#C5C1B9]">
              Upload Dress Photos <span className="text-[#9A968F]">(Optional)</span>
            </span>
            <p className="text-[11px] text-[#7A766F] dark:text-[#9A968F]">
              JPEG, PNG, or WebP · up to {MAX_PHOTOS} photos (5MB max each)
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            onChange={handlePhotoFiles}
          />
          <button
            type="button"
            disabled={uploading || submitting || photoUrls.length >= MAX_PHOTOS}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD7CE] dark:border-[#2E2E35] bg-white dark:bg-[#16161A] text-xs font-medium text-[#141413] dark:text-[#F5F3EE] hover:border-[#141413] dark:hover:border-[#F5F3EE] transition-colors cursor-pointer disabled:opacity-50"
          >
            {uploading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Uploading...</span>
              </>
            ) : (
              <>
                <Camera className="w-3.5 h-3.5" />
                <span>Add Photo{photoUrls.length > 0 ? ` (${photoUrls.length}/${MAX_PHOTOS})` : ''}</span>
              </>
            )}
          </button>
        </div>

        {photoUrls.length > 0 && (
          <div className="flex flex-wrap gap-2.5 pt-1">
            {photoUrls.map((url, idx) => (
              <div
                key={`${url}-${idx}`}
                className="relative w-16 h-20 sm:w-20 sm:h-24 rounded-lg overflow-hidden border border-[#DCD7CE] dark:border-[#2E2E35] bg-white dark:bg-[#16161A]"
              >
                <SmartImage
                  src={url}
                  alt={`Uploaded dress photo ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  aria-label={`Remove photo ${idx + 1}`}
                  onClick={() => handleRemovePhoto(idx)}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-black cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="submit"
          disabled={submitting || uploading}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-semibold uppercase tracking-[0.1em] hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
        >
          {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>{submitting ? 'Saving...' : resolvedSubmitLabel}</span>
        </button>
        {onCancel && (
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="px-4 py-2.5 rounded-lg border border-[#DCD7CE] dark:border-[#2E2E35] text-xs font-medium text-[#57544F] dark:text-[#C5C1B9] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
