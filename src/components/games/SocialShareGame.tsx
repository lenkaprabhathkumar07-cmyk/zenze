import React, { useEffect, useState } from 'react';
import { Check, Copy, ImagePlus, Loader2, Share2, ShieldAlert, Sparkles } from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { apiRequest } from '../../lib/api';
import { playErrorSound, playSuccessSound, playTapSound } from '../../lib/challengeAudio';
import type { CustomerProductTaskSession, TaskSubmissionStatus } from '../../shared/types';
import type { GameModuleProps } from './types';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read proof screenshot.'));
    reader.readAsDataURL(file);
  });
}

export function SocialShareGame({
  slug,
  taskApiBase,
  shareFallbackPath,
  sessionKey,
  customerToken,
  task,
  onSessionUpdate,
}: GameModuleProps) {
  const resolvedTaskApiBase = taskApiBase || `/api/products/${encodeURIComponent(slug)}/tasks`;
  const productTitle = task.publicConfig.productTitle || 'ZENZE Collection';
  const productImg = task.publicConfig.productImageUrl || '';
  const accountHandle = task.publicConfig.accountHandle || '@zenze.fashion';
  const relativeProductUrl = task.publicConfig.productUrl || shareFallbackPath || `/product/${slug}`;
  const fullShareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${relativeProductUrl}`
      : relativeProductUrl;
  const shareCaption =
    task.publicConfig.shareCaption ||
    `Exploring ${productTitle} on ZENZE (${fullShareUrl}) ${accountHandle}`;

  const [proofImageUrl, setProofImageUrl] = useState(task.proofImageUrl || '');
  const [note, setNote] = useState(task.submittedAnswer || '');
  const [copiedKey, setCopiedKey] = useState<'link' | 'caption' | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setProofImageUrl(task.proofImageUrl || '');
    setNote(task.submittedAnswer || '');
    setFeedback(null);
  }, [task.taskId, task.proofImageUrl, task.submittedAnswer]);

  const isApproved = task.status === 'Approved';

  const handleCopy = async (kind: 'link' | 'caption', text: string) => {
    playTapSound();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // fallback ignore
    }
  };

  const handleNativeShare = async () => {
    playTapSound();
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `${productTitle} — ZENZE`,
          text: shareCaption,
          url: fullShareUrl,
        });
        return;
      } catch {
        // user dismissed share sheet — fall back cleanly
      }
    }
    handleCopy('link', fullShareUrl);
  };

  const handleUploadProof = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await apiRequest<{ url: string }>('/api/products/tasks/upload-proof', {
        method: 'POST',
        token: customerToken || undefined,
        body: { dataUrl, fileName: file.name },
      });
      setProofImageUrl(res.url);
      playTapSound();
    } catch (err) {
      playErrorSound();
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Unable to upload screenshot.' });
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || isApproved) return;
    if (!proofImageUrl) {
      setFeedback({
        ok: false,
        text: 'Upload your screenshot proof after sharing so verification can confirm it.',
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        submissionStatus: TaskSubmissionStatus;
        feedback: string;
        session: CustomerProductTaskSession;
      }>(`${resolvedTaskApiBase}/${task.taskId}/submit`, {
        method: 'POST',
        token: customerToken || undefined,
        body: {
          sessionKey,
          answer: note.trim() || accountHandle,
          proofImageUrl,
        },
      });
      onSessionUpdate(res.session);
      const ok = res.submissionStatus === 'Approved' || res.submissionStatus === 'Admin Review';
      if (res.submissionStatus === 'Approved') playSuccessSound();
      else if (ok) playTapSound();
      else playErrorSound();
      setFeedback({ ok, text: res.feedback });
    } catch (err) {
      playErrorSound();
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Submission failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Product Spotlight Card */}
      <div className="p-3.5 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0F0F12] flex items-center gap-3.5">
        {productImg && (
          <div className="w-16 h-20 shrink-0 overflow-hidden border border-[#E8E4DC] dark:border-[#27272C]">
            <SmartImage src={productImg} alt={productTitle} className="w-full h-full object-cover" />
          </div>
        )}
        <div className="min-w-0 space-y-1">
          <div className="text-[10px] uppercase tracking-[0.18em] text-[#8C1D2F] font-semibold">
            Featured Product · {accountHandle}
          </div>
          <div className="font-display text-lg font-semibold truncate text-[#141413] dark:text-[#F5F3EE]">
            {productTitle}
          </div>
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] line-clamp-2">
            {task.publicConfig.proofInstructions ||
              'Share this product and attach a screenshot of your story or post.'}
          </p>
        </div>
      </div>

      {/* Share Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={handleNativeShare}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-[11px] uppercase tracking-wider font-medium cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Share Product</span>
        </button>
        <button
          type="button"
          onClick={() => handleCopy('link', fullShareUrl)}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 border border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-wider font-medium hover:border-[#141413] cursor-pointer"
        >
          {copiedKey === 'link' ? <Check className="w-3.5 h-3.5 text-[#166534]" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedKey === 'link' ? 'Link Copied' : 'Copy Link'}</span>
        </button>
        <button
          type="button"
          onClick={() => handleCopy('caption', shareCaption)}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 border border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-wider font-medium hover:border-[#141413] cursor-pointer"
        >
          {copiedKey === 'caption' ? <Check className="w-3.5 h-3.5 text-[#166534]" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedKey === 'caption' ? 'Caption Copied' : 'Copy Caption'}</span>
        </button>
      </div>

      {/* Anti-bypass notice */}
      <div className="p-3 bg-[#FAF9F7] dark:bg-[#1B1B20] border-l-2 border-[#8C1D2F] flex items-start gap-2.5 text-[11px] text-[#4B4843] dark:text-[#D5D1C8]">
        <ShieldAlert className="w-4 h-4 text-[#8C1D2F] shrink-0 mt-0.5" />
        <span>
          Tapping Share prepares your link cleanly, but verification requires uploading your screenshot proof below for AI / Admin inspection.
        </span>
      </div>

      {/* Handle & Screenshot Upload */}
      <div className="space-y-3">
        <div>
          <label className="block text-[11px] uppercase tracking-[0.14em] text-[#6B6862] mb-1">
            Your Social Handle or Post Note
          </label>
          <input
            type="text"
            value={note}
            disabled={isApproved}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. @your_handle or Instagram Story link"
            className="w-full px-3.5 py-2.5 text-xs border border-[#E8E4DC] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 border border-dashed border-[#D9D4CA] dark:border-[#32323A] bg-[#FAF9F7] dark:bg-[#0F0F12]">
          <div className="flex items-center gap-3">
            {proofImageUrl ? (
              <div className="w-12 h-14 overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] shrink-0">
                <SmartImage src={proofImageUrl} alt="Uploaded proof" className="w-full h-full object-cover" />
              </div>
            ) : (
              <div className="w-12 h-14 border border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-center text-[#8E8980]">
                <ImagePlus className="w-4 h-4" />
              </div>
            )}
            <div className="text-xs">
              <div className="font-medium text-[#141413] dark:text-[#F5F3EE]">
                {proofImageUrl ? 'Screenshot Attached' : 'Share Proof Screenshot *'}
              </div>
              <div className="text-[11px] text-[#6B6862]">JPEG, PNG or WebP (max 8MB)</div>
            </div>
          </div>

          {!isApproved && (
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#1B1B20] border border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F] text-[11px] uppercase tracking-wider font-medium cursor-pointer">
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5 text-[#8C1D2F]" />}
              <span>{uploading ? 'Uploading...' : proofImageUrl ? 'Replace' : 'Upload Proof'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploading}
                onChange={(e) => {
                  handleUploadProof(e.target.files?.[0] || null);
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 border text-xs ${
            feedback.ok
              ? 'border-[#166534]/40 bg-[#ECFDF5] text-[#065F46] dark:bg-[#122B20] dark:text-[#6EE7B7]'
              : 'border-[#8C1D2F]/40 bg-[#FEF2F2] text-[#991B1B] dark:bg-[#3A161A] dark:text-[#FCA5A5]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
        <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
          Status: {task.status}
        </span>
        <button
          type="submit"
          disabled={isApproved || submitting || uploading || !proofImageUrl}
          className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white text-xs font-semibold uppercase tracking-[0.14em] transition-colors disabled:opacity-40 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isApproved ? 'Verified' : submitting ? 'Inspecting...' : 'Submit Proof'}</span>
        </button>
      </div>
    </form>
  );
}
