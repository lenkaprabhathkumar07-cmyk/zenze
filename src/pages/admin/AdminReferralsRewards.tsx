import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Gift, Loader2, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/format';
import type { CustomerReferralRecord, ReferralProgramConfig } from '../../shared/types';

interface Props {
  token: string;
}

export function AdminReferralsRewards({ token }: Props) {
  const [config, setConfig] = useState<ReferralProgramConfig | null>(null);
  const [referrals, setReferrals] = useState<CustomerReferralRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ config: ReferralProgramConfig; referrals: CustomerReferralRecord[] }>(
        '/api/admin/referrals',
        { token }
      );
      setConfig(res.config);
      setReferrals(res.referrals || []);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData().catch(() => {});
  }, [loadData]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ config: ReferralProgramConfig }>('/api/admin/referrals/config', {
        method: 'PUT',
        token,
        body: config,
      });
      setConfig(res.config);
      setNotice({ type: 'ok', text: 'ZENZE Referral & Rewards configuration saved.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save configuration.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading && !config) {
    return (
      <div className="p-8 text-center text-xs text-[#6B6862] flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading referral configuration &amp; history...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold">ZENZE Rewards &amp; Referral Program</h2>
        <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
          Configure referral reward values and eligibility verification rules, and audit referral signups, qualifying orders, and anti-abuse blocks.
        </p>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
              : 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {config && (
        <form
          onSubmit={handleSaveConfig}
          className="p-5 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Gift className="w-4 h-4 text-[#8C1D2F]" />
              <span>Reward Values &amp; Eligibility Rules</span>
            </div>
            <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={config.isEnabled}
                onChange={(e) => setConfig({ ...config, isEnabled: e.target.checked })}
                className="accent-[#8C1D2F]"
              />
              <span>Enable Referral Program</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block font-medium mb-1">Referrer Reward (₹)</label>
              <input
                type="number"
                min={0}
                value={config.referrerRewardAmount}
                onChange={(e) => setConfig({ ...config, referrerRewardAmount: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Referred Friend Bonus (₹)</label>
              <input
                type="number"
                min={0}
                value={config.refereeRewardAmount}
                onChange={(e) => setConfig({ ...config, refereeRewardAmount: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Minimum Order Value (₹)</label>
              <input
                type="number"
                min={0}
                value={config.minOrderAmount}
                onChange={(e) => setConfig({ ...config, minOrderAmount: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Max Rewards Per Referrer</label>
              <input
                type="number"
                min={1}
                value={config.maxRewardsPerReferrer}
                onChange={(e) =>
                  setConfig({ ...config, maxRewardsPerReferrer: Math.max(1, Number(e.target.value) || 1) })
                }
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-mono-tabular"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-1">
            <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={config.requirePaidOrder}
                onChange={(e) => setConfig({ ...config, requirePaidOrder: e.target.checked })}
                className="accent-[#8C1D2F]"
              />
              <span>Require order payment status = paid</span>
            </label>
            <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={config.requireDeliveredOrder}
                onChange={(e) => setConfig({ ...config, requireDeliveredOrder: e.target.checked })}
                className="accent-[#8C1D2F]"
              />
              <span>Require Admin manual order status = Delivered</span>
            </label>
          </div>

          <div>
            <label className="block font-medium mb-1">Customer-Facing Program Description</label>
            <textarea
              rows={2}
              value={config.programDescription}
              onChange={(e) => setConfig({ ...config, programDescription: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving Configuration...' : 'Save Referral Configuration'}
          </button>
        </form>
      )}

      {/* Referral Tracking & Anti-Abuse Log */}
      <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="w-4 h-4 text-[#8C1D2F]" />
            <span>Tracked Referrals &amp; Abuse Protection Log ({referrals.length})</span>
          </div>
        </div>

        {referrals.length === 0 ? (
          <p className="text-xs text-[#6B6862]">No customer referrals recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  <th className="py-2 pr-3">Referrer</th>
                  <th className="py-2 pr-3">Referred Customer</th>
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Qualifying Order</th>
                  <th className="py-2 pr-3">Rewards</th>
                  <th className="py-2">Notes / Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                {referrals.map((ref) => (
                  <tr key={ref.id}>
                    <td className="py-3 pr-3">
                      <div className="font-medium">{ref.referrerName || `#${ref.referrerUserId}`}</div>
                      {ref.referrerEmail && <div className="text-[11px] text-[#6B6862]">{ref.referrerEmail}</div>}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium">{ref.referredName}</div>
                      {ref.referredEmail && <div className="text-[11px] text-[#6B6862]">{ref.referredEmail}</div>}
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular font-semibold">{ref.referralCodeUsed}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                          ref.status === 'rewarded'
                            ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                            : ref.status === 'blocked' || ref.status === 'reversed'
                              ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                              : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D]'
                        }`}
                      >
                        {ref.status}
                      </span>
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular">
                      {ref.qualifyingOrderNumber ? (
                        <div>
                          <div>{ref.qualifyingOrderNumber}</div>
                          <div className="text-[11px] text-[#6B6862]">{formatINR(ref.qualifyingOrderAmount)}</div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular">
                      {ref.status === 'rewarded' ? (
                        <div>
                          <div>Referrer: +{formatINR(ref.referrerRewardAmount)}</div>
                          <div className="text-[11px] text-[#6B6862]">Friend: +{formatINR(ref.refereeRewardAmount)}</div>
                        </div>
                      ) : (
                        '₹0'
                      )}
                    </td>
                    <td className="py-3 text-[11px] text-[#6B6862]">
                      {ref.blockReason ? <div className="text-[#DC2626]">{ref.blockReason}</div> : null}
                      <div>{formatDate(ref.createdAt)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
