import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, MessageSquare, ShieldAlert } from 'lucide-react';
import { isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest } from '../../lib/api';
import {
  fetchAdminSupportTicketsFromSupabase,
  updateAdminSupportTicketInSupabase,
} from '../../lib/supabaseAdmin';
import { formatDate } from '../../lib/format';
import type { SupportTicketCategory, SupportTicketRecord, SupportTicketStatus } from '../../shared/types';

const TICKET_STATUSES: SupportTicketStatus[] = [
  'Open',
  'In Progress',
  'Resolved',
  'Escalated to Admin',
  'Closed',
];

const CATEGORY_LABELS: Record<SupportTicketCategory, string> = {
  query: 'General Query',
  complaint: 'Complaint',
  cancellation: 'Order Cancellation',
  return_help: 'Return Assistance',
  refund_escalation: 'Refund Escalation',
};

export function AdminSupportManagement({
  token,
  canRespond = true,
  canCancelOrder = true,
  canEscalate = true,
}: {
  token: string;
  canRespond?: boolean;
  canCancelOrder?: boolean;
  canEscalate?: boolean;
}) {
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<
    Record<
      number,
      {
        status: SupportTicketStatus;
        staffReply: string;
        escalationReason: string;
      }
    >
  >({});
  const [savingId, setSavingId] = useState<number | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let loadedTickets: SupportTicketRecord[];
      if (isSupabaseConfigured()) {
        loadedTickets = await fetchAdminSupportTicketsFromSupabase({
          status: statusFilter || undefined,
          category: categoryFilter || undefined,
          q: search.trim() || undefined,
        });
      } else {
        const params = new URLSearchParams();
        if (statusFilter) params.set('status', statusFilter);
        if (categoryFilter) params.set('category', categoryFilter);
        if (search.trim()) params.set('q', search.trim());
        const res = await apiRequest<{ tickets: SupportTicketRecord[] }>(
          `/api/admin/support-tickets${params.toString() ? `?${params.toString()}` : ''}`,
          { token }
        );
        loadedTickets = res.tickets;
      }
      setTickets(loadedTickets);
      const next: typeof drafts = {};
      for (const tk of loadedTickets) {
        next[tk.id] = {
          status: tk.status,
          staffReply: tk.staffReply || '',
          escalationReason: tk.escalationReason || '',
        };
      }
      setDrafts(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load support tickets.');
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, categoryFilter, search]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleUpdateTicket = async (
    ticketId: number,
    options?: { approveCancellation?: boolean; escalateToAdmin?: boolean }
  ) => {
    const d = drafts[ticketId];
    if (!d) return;
    setSavingId(ticketId);
    setError(null);
    setMessage(null);
    try {
      if (isSupabaseConfigured() && options?.approveCancellation) {
        throw new Error(
          'Automated order cancellation requires updating the order status in Orders & Status and replying on this ticket.'
        );
      }
      const updatedTicket = isSupabaseConfigured()
        ? await updateAdminSupportTicketInSupabase(ticketId, {
            status: options?.escalateToAdmin ? 'Escalated to Admin' : d.status,
            staffReply: d.staffReply,
            escalateToAdmin: Boolean(options?.escalateToAdmin),
          })
        : (
            await apiRequest<{ ticket: SupportTicketRecord }>(`/api/admin/support-tickets/${ticketId}`, {
              method: 'PUT',
              token,
              body: {
                status: options?.escalateToAdmin ? 'Escalated to Admin' : d.status,
                staffReply: d.staffReply,
                escalateToAdmin: Boolean(options?.escalateToAdmin),
                escalationReason: options?.escalateToAdmin ? d.escalationReason || d.staffReply : undefined,
                approveCancellation: Boolean(options?.approveCancellation),
              },
            })
          ).ticket;
      setMessage(
        options?.approveCancellation
          ? `Approved cancellation & updated ticket ${updatedTicket.ticketNumber}.`
          : options?.escalateToAdmin
            ? `Escalated ticket ${updatedTicket.ticketNumber} to Main Admin.`
            : `Updated ticket ${updatedTicket.ticketNumber}.`
      );
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ticket.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Customer Support Tickets & Cancellations</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Respond to customer queries and complaints, process cancellation requests for undelivered orders, and escalate refund issues to the Main Admin.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Ticket #, Order #, Customer..."
            className="w-full sm:w-56 px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full min-[420px]:w-auto px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          >
            <option value="">All Categories</option>
            {(Object.keys(CATEGORY_LABELS) as SupportTicketCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full min-[420px]:w-auto px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          >
            <option value="">All Statuses</option>
            {TICKET_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D]/40 text-[#166534] dark:text-[#BBF7D0] text-xs flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-[#6B6862]">Loading support tickets...</p>
      ) : tickets.length === 0 ? (
        <div className="p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
          No customer support tickets match your current filters.
        </div>
      ) : (
        <div className="space-y-4">
          {tickets.map((tk) => {
            const d = drafts[tk.id] || {
              status: tk.status,
              staffReply: '',
              escalationReason: '',
            };
            return (
              <article
                key={tk.id}
                className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-tabular font-semibold text-[#8C1D2F]">{tk.ticketNumber}</span>
                      <span className="text-[#6B6862]">· {CATEGORY_LABELS[tk.category]}</span>
                      {tk.orderNumber && (
                        <span className="font-mono-tabular text-[#6B6862]">· Order {tk.orderNumber}</span>
                      )}
                      {tk.escalatedToAdmin && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#DC2626]">
                          <ShieldAlert className="w-3.5 h-3.5" /> Escalated to Main Admin
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold">{tk.subject}</h3>
                    <p className="text-xs text-[#6B6862]">
                      {tk.customerName} · {tk.customerEmail} {tk.customerPhone ? `· ${tk.customerPhone}` : ''}
                    </p>
                  </div>
                  <div className="text-left sm:text-right text-xs">
                    <span className="inline-block px-2.5 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] font-medium">
                      {tk.status}
                    </span>
                    <div className="text-[11px] text-[#6B6862] mt-1">{formatDate(tk.createdAt)}</div>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC]/70 dark:border-[#27272C] text-xs space-y-1">
                  <div className="text-[11px] text-[#6B6862] font-medium flex items-center gap-1">
                    <MessageSquare className="w-3 h-3" /> Customer Message
                  </div>
                  <p>{tk.message}</p>
                  {tk.escalationReason && (
                    <div className="pt-2 mt-2 border-t border-[#E8E4DC] dark:border-[#27272C] text-[#991B1B] dark:text-[#FCA5A5] flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Escalation Note: {tk.escalationReason}</span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-medium mb-1">Response to Customer</label>
                    <textarea
                      rows={2}
                      disabled={!canRespond}
                      value={d.staffReply}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [tk.id]: { ...d, staffReply: e.target.value },
                        }))
                      }
                      placeholder="Write a clear response or resolution update for the customer..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Ticket Status</label>
                    <select
                      disabled={!canRespond}
                      value={d.status}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [tk.id]: { ...d, status: e.target.value as SupportTicketStatus },
                        }))
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    >
                      {TICKET_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    {canEscalate && (
                      <input
                        type="text"
                        value={d.escalationReason}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [tk.id]: { ...d, escalationReason: e.target.value },
                          }))
                        }
                        placeholder="Escalation reason (if escalating)..."
                        className="mt-2 w-full px-3 py-1.5 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                      />
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {canCancelOrder && tk.orderId && tk.category === 'cancellation' && tk.status !== 'Closed' && (
                    <button
                      type="button"
                      disabled={savingId === tk.id}
                      onClick={() => handleUpdateTicket(tk.id, { approveCancellation: true })}
                      className="px-3 py-1.5 text-xs font-medium border border-[#DC2626] text-[#DC2626] rounded-lg cursor-pointer hover:bg-[#FEE2E2]/40 disabled:opacity-50"
                    >
                      Approve Cancellation & Cancel Order
                    </button>
                  )}
                  {canEscalate && !tk.escalatedToAdmin && (
                    <button
                      type="button"
                      disabled={savingId === tk.id}
                      onClick={() => handleUpdateTicket(tk.id, { escalateToAdmin: true })}
                      className="px-3 py-1.5 text-xs font-medium border border-[#D97706] text-[#D97706] rounded-lg cursor-pointer hover:bg-[#FEF3C7]/40 disabled:opacity-50"
                    >
                      Escalate Refund Issue to Admin
                    </button>
                  )}
                  {canRespond && (
                    <button
                      type="button"
                      disabled={savingId === tk.id}
                      onClick={() => handleUpdateTicket(tk.id)}
                      className="px-4 py-1.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {savingId === tk.id ? 'Saving...' : 'Save Response'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
