import React, { useCallback, useEffect, useState } from 'react';
import { Clock, ExternalLink, RefreshCw, Shirt } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatDate, formatINR } from '../lib/format';
import {
  PRE_REQUEST_STATUS_LABELS,
  type CustomerPreRequest,
  type PreRequestStatus,
} from '../shared/preRequest';

function statusBadgeStyle(status: PreRequestStatus): string {
  switch (status) {
    case 'available':
      return 'text-[#047857] dark:text-[#6EE7B7]';
    case 'sourcing':
      return 'text-[#1D4ED8] dark:text-[#93C5FD]';
    case 'not_available':
      return 'text-[#991B1B] dark:text-[#FCA5A5]';
    default:
      return 'text-[#92400E] dark:text-[#FCD34D]';
  }
}

export function CustomerPreRequestsTab() {
  const { customerToken, navigate } = useStore();
  const [requests, setRequests] = useState<CustomerPreRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    if (!customerToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ requests: CustomerPreRequest[] }>(
        '/api/pre-request/my-requests',
        { token: customerToken }
      );
      setRequests(data.requests || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your pre-requests.');
    } finally {
      setLoading(false);
    }
  }, [customerToken]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            My Pre-Requests
          </h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5">
            Track sourcing requests for Girls and Boys dresses, 24-hour response updates, and available Ready-Made listings.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadRequests()}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/pre-request')}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#8C1D2F] text-white hover:bg-[#701625] rounded-lg cursor-pointer"
          >
            <Shirt className="w-3.5 h-3.5" />
            <span>New Request</span>
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-[#6B6862] dark:text-[#A39F97]">Loading your pre-requests...</p>
      ) : error ? (
        <div className="rounded-xl border border-[#FEE2E2] dark:border-[#451A1A] bg-[#FEF2F2] dark:bg-[#241313] p-4 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
          {error}
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] p-8 text-center space-y-3">
          <p className="text-sm font-medium text-[#141413] dark:text-[#F5F3EE]">
            You haven&apos;t submitted any dress pre-requests yet.
          </p>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Browse Girls &amp; Boys reference designs or upload photos of a dress you want sourced.
          </p>
          <button
            type="button"
            onClick={() => navigate('/pre-request')}
            className="min-h-[42px] px-5 py-2 text-xs font-semibold bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
          >
            Explore Pre-Request Dresses
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[#EFECE6] dark:divide-[#24242B] border border-[#E8E4DC] dark:border-[#27272C] rounded-xl overflow-hidden bg-[#FFFFFF] dark:bg-[#16161A]">
          {requests.map((req) => (
            <div key={req.id} className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  {req.referenceImages[0] ? (
                    <img
                      src={req.referenceImages[0]}
                      alt={req.dressName}
                      referrerPolicy="no-referrer"
                      className="w-14 aspect-[3/4] object-cover rounded-lg border border-[#E8E4DC] dark:border-[#27272C] shrink-0"
                    />
                  ) : (
                    <div className="w-14 aspect-[3/4] rounded-lg bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0" />
                  )}
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs text-[#6B6862] dark:text-[#9CA3AF] tabular-nums">
                      {req.requestCode} · {req.gender === 'girls' ? 'Girls' : 'Boys'} ·{' '}
                      {req.requestType === 'custom_upload' ? 'Uploaded Design' : 'Catalog Reference'}
                    </p>
                    <h3 className="text-sm sm:text-base font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      {req.dressName}
                    </h3>
                    {req.message && (
                      <p className="text-xs text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
                        {req.message}
                      </p>
                    )}
                  </div>
                </div>
                <div className="sm:text-right shrink-0 space-y-1">
                  <p className={`text-xs font-semibold ${statusBadgeStyle(req.status)}`}>
                    {PRE_REQUEST_STATUS_LABELS[req.status]}
                  </p>
                  <p className="text-[11px] text-[#6B6862] dark:text-[#9CA3AF] flex sm:justify-end items-center gap-1 tabular-nums">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>24h deadline: {formatDate(req.responseDeadlineAt)}</span>
                  </p>
                </div>
              </div>

              {req.referenceImages.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {req.referenceImages.map((url, idx) => (
                    <img
                      key={`${url}-${idx}`}
                      src={url}
                      alt={`${req.dressName} photo ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-12 h-16 object-cover rounded-md border border-[#E8E4DC] dark:border-[#27272C] shrink-0"
                    />
                  ))}
                </div>
              )}

              {(req.status === 'available' || req.sourcedPrice || req.sourcedDetails) && (
                <div className="rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    {req.sourcedPrice !== null && (
                      <p className="font-semibold text-[#141413] dark:text-[#F5F3EE] tabular-nums">
                        Estimated / Sourced Price: {formatINR(req.sourcedPrice)}
                      </p>
                    )}
                    {req.sourcedDetails && (
                      <p className="text-[#57544F] dark:text-[#B5B0A8]">{req.sourcedDetails}</p>
                    )}
                    <p className="text-[11px] text-[#6B6862] dark:text-[#9CA3AF]">
                      No order is placed automatically. Review the dress before purchasing.
                    </p>
                  </div>
                  {req.linkedProductSlug && (
                    <button
                      type="button"
                      onClick={() => navigate(`/product/${req.linkedProductSlug}`)}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>View in Ready-Made</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
