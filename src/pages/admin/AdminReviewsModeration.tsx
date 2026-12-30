import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  EyeOff,
  Loader2,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { StarRatingDisplay } from '../../components/AnimatedStarRating';
import { SmartImage } from '../../components/SmartImage';
import { isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest } from '../../lib/api';
import {
  deleteAdminReviewFromSupabase,
  fetchAdminReviewsFromSupabase,
  moderateAdminReviewInSupabase,
} from '../../lib/supabaseAdmin';
import { formatDate } from '../../lib/format';
import type { ProductReviewRecord } from '../../shared/types';

interface Props {
  token: string;
  onRefresh?: () => Promise<void> | void;
}

const FILTER_TABS: Array<{ id: 'all' | 'approved' | 'pending' | 'hidden' | 'rejected'; label: string }> = [
  { id: 'all', label: 'All Feedback' },
  { id: 'approved', label: 'Published' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'pending', label: 'Pending' },
  { id: 'rejected', label: 'Rejected' },
];

function formatSectionLabel(section?: string, category?: string): string {
  const sec = section === 'Mens' ? 'Boys / Men' : section === 'Womens' ? 'Girls / Women' : section || '';
  if (sec && category) return `${sec} · ${category}`;
  return sec || category || '';
}

export function AdminReviewsModeration({ token, onRefresh }: Props) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved' | 'pending' | 'hidden' | 'rejected'>('all');
  const [allReviews, setAllReviews] = useState<ProductReviewRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notesById, setNotesById] = useState<Record<number, string>>({});
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      if (isSupabaseConfigured()) {
        const reviews = await fetchAdminReviewsFromSupabase();
        setAllReviews(reviews);
        return;
      }
      const res = await apiRequest<{ reviews: ProductReviewRecord[] }>(
        `/api/admin/reviews?status=all`,
        { token }
      );
      setAllReviews(res.reviews || []);
    } catch (err) {
      setToast({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to load dress feedback.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadReviews().catch(() => {});
  }, [loadReviews]);

  const kpis = useMemo(() => {
    const total = allReviews.length;
    let published = 0;
    let hidden = 0;
    let pendingOrRejected = 0;
    let ratingSum = 0;
    for (const r of allReviews) {
      ratingSum += Number(r.rating) || 0;
      if (r.moderationStatus === 'approved') published += 1;
      else if (r.moderationStatus === 'hidden') hidden += 1;
      else pendingOrRejected += 1;
    }
    return {
      total,
      published,
      hidden,
      pendingOrRejected,
      averageRating: total > 0 ? ratingSum / total : 0,
    };
  }, [allReviews]);

  const visibleReviews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allReviews.filter((r) => {
      if (statusFilter !== 'all' && r.moderationStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        String(r.productName || '').toLowerCase().includes(q) ||
        String(r.orderNumber || '').toLowerCase().includes(q) ||
        String(r.customerName || '').toLowerCase().includes(q) ||
        String(r.customerEmail || '').toLowerCase().includes(q) ||
        String(r.title || '').toLowerCase().includes(q) ||
        String(r.comment || '').toLowerCase().includes(q) ||
        String(r.categoryName || '').toLowerCase().includes(q)
      );
    });
  }, [allReviews, statusFilter, searchQuery]);

  const handleModerate = async (
    reviewId: number,
    moderationStatus: 'approved' | 'pending' | 'hidden' | 'rejected'
  ) => {
    setBusyId(reviewId);
    setToast(null);
    try {
      if (isSupabaseConfigured()) {
        await moderateAdminReviewInSupabase(reviewId, {
          moderationStatus,
          adminNote: notesById[reviewId] || '',
        });
      } else {
        await apiRequest(`/api/admin/reviews/${reviewId}/moderate`, {
          method: 'PUT',
          token,
          body: {
            moderationStatus,
            adminNote: notesById[reviewId] || '',
          },
        });
      }
      const label =
        moderationStatus === 'approved'
          ? 'Published'
          : moderationStatus === 'hidden'
            ? 'Hidden'
            : moderationStatus === 'rejected'
              ? 'Rejected'
              : 'Pending';
      setToast({ kind: 'ok', text: `Feedback #${reviewId} updated to ${label}.` });
      await Promise.all([loadReviews(), onRefresh ? Promise.resolve(onRefresh()) : Promise.resolve()]);
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to moderate review.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (reviewId: number) => {
    setBusyId(reviewId);
    setToast(null);
    try {
      if (isSupabaseConfigured()) {
        await deleteAdminReviewFromSupabase(reviewId);
      } else {
        await apiRequest(`/api/admin/reviews/${reviewId}`, {
          method: 'DELETE',
          token,
        });
      }
      setToast({ kind: 'ok', text: `Feedback #${reviewId} permanently deleted.` });
      await Promise.all([loadReviews(), onRefresh ? Promise.resolve(onRefresh()) : Promise.resolve()]);
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to delete review.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-semibold">Dress Feedback &amp; Reviews</h2>
        <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
          Review verified customer ratings, written feedback, and uploaded dress photos. Publish, hide, reject, or delete entries.
        </p>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
          <div className="text-[11px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">Total</div>
          <div className="mt-1 text-xl font-semibold font-mono-tabular">{kpis.total}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
          <div className="text-[11px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">Published</div>
          <div className="mt-1 text-xl font-semibold font-mono-tabular text-[#166534] dark:text-[#4ADE80]">
            {kpis.published}
          </div>
        </div>
        <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
          <div className="text-[11px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">Hidden</div>
          <div className="mt-1 text-xl font-semibold font-mono-tabular text-[#57544F] dark:text-[#C5C1B9]">
            {kpis.hidden}
          </div>
        </div>
        <div className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
          <div className="text-[11px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">Pending / Rejected</div>
          <div className="mt-1 text-xl font-semibold font-mono-tabular text-[#92400E] dark:text-[#FBBF24]">
            {kpis.pendingOrRejected}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-1 p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]">
          <div className="text-[11px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">Avg Rating</div>
          <div className="mt-1 flex items-center gap-2">
            {kpis.total > 0 ? (
              <StarRatingDisplay rating={kpis.averageRating} size="sm" showNumeric />
            ) : (
              <span className="text-sm font-mono-tabular text-[#7A766F]">—</span>
            )}
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
        <div className="flex flex-wrap gap-2">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-2 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                  : 'bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-[#7A766F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search dress, order #, customer..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
          />
        </div>
      </div>

      {toast && (
        <div
          className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
            toast.kind === 'err'
              ? 'bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5]'
              : 'bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#BBF7D0]'
          }`}
        >
          {toast.kind === 'err' ? (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-[#6B6862] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading dress feedback...</span>
        </div>
      ) : visibleReviews.length === 0 ? (
        <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-center text-xs text-[#6B6862]">
          {allReviews.length === 0
            ? 'No customer dress feedback has been submitted yet.'
            : 'No reviews match this filter and search query.'}
        </div>
      ) : (
        <div className="space-y-4">
          {visibleReviews.map((rev) => {
            const sectionLabel = formatSectionLabel(rev.productSection, rev.categoryName);
            return (
              <div
                key={rev.id}
                className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-3.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start gap-3.5">
                  {rev.productImageUrl && (
                    <div className="w-16 h-20 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] shrink-0">
                      <SmartImage
                        src={rev.productImageUrl}
                        alt={rev.productName || 'Reviewed dress'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-[#141413] dark:text-[#F5F3EE]">
                        {rev.productName || `Product #${rev.productId}`}
                      </span>
                      <StarRatingDisplay rating={rev.rating} size="sm" showNumeric />
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                          rev.moderationStatus === 'approved'
                            ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                            : rev.moderationStatus === 'hidden'
                              ? 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#24242B] dark:text-[#9CA3AF]'
                              : rev.moderationStatus === 'rejected'
                                ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                                : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D]'
                        }`}
                      >
                        {rev.moderationStatus === 'approved' ? 'Published' : rev.moderationStatus}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
                      {sectionLabel && (
                        <span className="px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228]">
                          {sectionLabel}
                        </span>
                      )}
                      {rev.productType && (
                        <span className="px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228]">
                          {rev.productType === 'ready_to_ship' ? 'Ready-Made' : 'Custom Stitching'}
                        </span>
                      )}
                      {(rev.colorName || rev.sizeCode) && (
                        <span className="px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228]">
                          {[rev.colorName, rev.sizeCode ? `Size ${rev.sizeCode}` : ''].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                      By <strong>{rev.customerName}</strong>
                      {rev.customerEmail ? ` (${rev.customerEmail})` : ''} · Order{' '}
                      <span className="font-mono-tabular font-semibold">{rev.orderNumber}</span> ·{' '}
                      {formatDate(rev.createdAt)}
                    </div>
                  </div>
                </div>

                {rev.title && (
                  <div className="text-xs sm:text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    {rev.title}
                  </div>
                )}
                <p className="text-xs sm:text-sm text-[#4B4843] dark:text-[#C5C1B9] whitespace-pre-line leading-relaxed">
                  {rev.comment}
                </p>

                {rev.photoUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {rev.photoUrls.map((url, idx) => (
                      <button
                        key={`${rev.id}-p-${idx}`}
                        type="button"
                        onClick={() => setLightboxUrl(url)}
                        className="w-16 h-20 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] hover:opacity-90 cursor-pointer"
                      >
                        <SmartImage
                          src={url}
                          alt={`Customer review photo ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                <div className="pt-3 border-t border-[#E8E4DC]/70 dark:border-[#27272C]/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <input
                    type="text"
                    value={notesById[rev.id] ?? rev.adminNote ?? ''}
                    onChange={(e) => setNotesById((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                    placeholder="Optional admin moderation note..."
                    className="flex-1 px-3 py-1.5 text-xs rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      disabled={busyId === rev.id}
                      onClick={() => handleModerate(rev.id, 'approved')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#16A34A] hover:bg-[#15803D] text-white font-medium cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Publish</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rev.id}
                      onClick={() => handleModerate(rev.id, 'hidden')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#C5C1B9] hover:border-[#141413] dark:hover:border-[#F5F3EE] font-medium cursor-pointer disabled:opacity-50"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hide</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rev.id}
                      onClick={() => handleModerate(rev.id, 'rejected')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-[#DC2626]/40 text-[#DC2626] hover:bg-[#DC2626]/10 font-medium cursor-pointer disabled:opacity-50"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rev.id}
                      aria-label={`Delete review ${rev.id}`}
                      onClick={() => handleDelete(rev.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-w-2xl w-full flex justify-center">
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              aria-label="Close photo"
              className="absolute -top-9 right-0 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxUrl}
              alt="Moderated customer review photo"
              className="max-h-[80vh] rounded-xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
}
