import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Headphones, Loader2, PhoneCall, PhoneOff, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { SupportCenterSettings } from '../../shared/types';

interface Props {
  token: string;
  onRefresh?: () => Promise<void> | void;
}

export function AdminSupportSettings({ token, onRefresh }: Props) {
  const [supportEnabled, setSupportEnabled] = useState(false);
  const [supportPhone, setSupportPhone] = useState('');
  const [supportHours, setSupportHours] = useState('Monday – Saturday · 10:00 AM to 7:00 PM IST');
  const [supportNote, setSupportNote] = useState(
    'Speak directly with our ZENZE support team for order help, custom sizing, or returns.'
  );
  const [livePreview, setLivePreview] = useState<SupportCenterSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ supportSettings: SupportCenterSettings }>('/api/admin/support-settings', {
        token,
      });
      const cfg = res.supportSettings;
      setSupportEnabled(Boolean(cfg.supportEnabled));
      setSupportPhone(cfg.supportPhone || '');
      setSupportHours(cfg.supportHours || 'Monday – Saturday · 10:00 AM to 7:00 PM IST');
      setSupportNote(cfg.supportNote || '');
      setLivePreview(cfg);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadSettings().catch(() => {});
  }, [loadSettings]);

  const cleanDigits = supportPhone.replace(/[\s\-().]/g, '');
  const phoneValidLocally = !supportPhone.trim() || /^\+?[0-9]{7,15}$/.test(cleanDigits);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (supportEnabled && !supportPhone.trim()) {
      setNotice({ type: 'err', text: 'Enter a valid Customer Support Phone Number before enabling phone support.' });
      return;
    }
    if (!phoneValidLocally) {
      setNotice({
        type: 'err',
        text: 'Enter a valid phone number (7 to 15 digits, optional leading +, spaces or dashes allowed).',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ supportSettings: SupportCenterSettings }>('/api/admin/support-settings', {
        method: 'PUT',
        token,
        body: {
          supportEnabled,
          supportPhone: supportPhone.trim(),
          supportHours: supportHours.trim(),
          supportNote: supportNote.trim(),
        },
      });
      setLivePreview(res.supportSettings);
      setSupportEnabled(res.supportSettings.supportEnabled);
      setSupportPhone(res.supportSettings.supportPhone);
      setNotice({
        type: 'ok',
        text: res.supportSettings.isCallable
          ? `Support settings saved. Customers can now call ${res.supportSettings.supportPhone}.`
          : 'Support settings saved. Customer Call Support button is currently disabled.',
      });
      if (onRefresh) {
        await onRefresh();
      }
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save support settings.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading && !livePreview) {
    return (
      <div className="p-8 text-center text-xs text-[#6B6862] flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading Support Settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
          <ShieldCheck className="w-4 h-4" />
          <span>Admin Only Control</span>
        </div>
        <h2 className="font-display text-2xl font-semibold mt-0.5">Support Settings</h2>
        <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
          Control the official Customer Support Phone Number shown in the customer Help &amp; Support Center. Changes apply dynamically across the storefront with zero hardcoded numbers.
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

      <form
        onSubmit={handleSave}
        className="p-5 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E8E4DC] dark:border-[#27272C]">
          <div className="flex items-center gap-2.5">
            <Headphones className="w-5 h-5 text-[#8C1D2F]" />
            <div>
              <div className="text-sm font-semibold">Enable/Disable Support</div>
              <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Turn telephone Call Support on or off on customer Help &amp; Support pages.
              </div>
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={supportEnabled}
              onChange={(e) => setSupportEnabled(e.target.checked)}
              className="accent-[#8C1D2F] w-4 h-4"
            />
            <span>{supportEnabled ? 'Support Enabled' : 'Support Disabled'}</span>
          </label>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="admin-support-phone" className="block font-semibold mb-1.5">
              Customer Support Phone Number
            </label>
            <input
              id="admin-support-phone"
              type="tel"
              value={supportPhone}
              onChange={(e) => setSupportPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] focus:outline-none focus:border-[#8C1D2F]"
            />
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1">
              Accepted formats: international or local phone number (7–15 digits, e.g. +91 98765 43210). Leave empty when disabling if preferred.
            </p>
            {!phoneValidLocally && (
              <p className="text-[11px] text-[#DC2626] mt-1">
                Phone number format appears invalid. Use 7 to 15 digits with optional leading +.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="admin-support-hours" className="block font-semibold mb-1.5">
              Support Hours
            </label>
            <input
              id="admin-support-hours"
              type="text"
              maxLength={140}
              value={supportHours}
              onChange={(e) => setSupportHours(e.target.value)}
              placeholder="Monday – Saturday · 10:00 AM to 7:00 PM IST"
              className="w-full px-3.5 py-2.5 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <label htmlFor="admin-support-note" className="block font-semibold mb-1.5">
              Help &amp; Support Center Intro Note
            </label>
            <textarea
              id="admin-support-note"
              rows={2}
              maxLength={400}
              value={supportNote}
              onChange={(e) => setSupportNote(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving Support Settings...' : 'Save Support Settings'}
          </button>
        </div>
      </form>

      {/* Live Storefront Preview */}
      {livePreview && (
        <div className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-2.5 text-xs">
          <div className="font-semibold uppercase tracking-wider text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            Live Customer Help &amp; Support Preview
          </div>
          {livePreview.isCallable ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-medium text-[#141413] dark:text-[#F5F3EE]">
                  Active Support Number: <span className="font-mono-tabular">{livePreview.supportPhone}</span>
                </div>
                <div className="text-[#6B6862] dark:text-[#A39F97]">{livePreview.supportHours}</div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8C1D2F] text-white font-semibold">
                <PhoneCall className="w-3.5 h-3.5" />
                <span>Call Support · tel:{livePreview.dialablePhone}</span>
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 text-[#6B6862] dark:text-[#A39F97]">
              <PhoneOff className="w-4 h-4 shrink-0" />
              <span>Call Support button is hidden/disabled on customer pages.</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
