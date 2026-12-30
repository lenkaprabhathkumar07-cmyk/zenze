import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Mail, PhoneCall, ShieldCheck } from 'lucide-react';
import { isSupabaseConfigured } from '../../config/supabaseConfig';
import { apiRequest } from '../../lib/api';
import {
  fetchSupportSettingsFromSupabase,
  saveSupportSettingsToSupabase,
} from '../../lib/supabaseAdmin';
import type { SupportCenterSettings } from '../../shared/types';

interface Props {
  token: string;
  onRefresh?: () => Promise<void> | void;
}

export function AdminSupportSettings({ token, onRefresh }: Props) {
  const [supportPhone, setSupportPhone] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [livePreview, setLivePreview] = useState<SupportCenterSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      if (isSupabaseConfigured()) {
        const cfg = await fetchSupportSettingsFromSupabase();
        const phone = cfg.supportPhone || '';
        const email = cfg.supportEmail || '';
        const dialable = phone.replace(/[^\d+]/g, '');
        setSupportPhone(phone);
        setSupportEmail(email);
        setLivePreview({
          supportPhone: phone,
          supportEmail: email,
          supportEnabled: Boolean(phone || email),
          supportHours: '',
          supportNote: '',
          isCallable: /^\+?[0-9]{7,15}$/.test(dialable),
          dialablePhone: dialable,
        });
        return;
      }
      const res = await apiRequest<{ supportSettings: SupportCenterSettings }>('/api/admin/support-settings', {
        token,
      });
      const cfg = res.supportSettings;
      setSupportPhone(cfg.supportPhone || '');
      setSupportEmail(cfg.supportEmail || '');
      setLivePreview(cfg);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load Customer Care Settings.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadSettings().catch(() => {});
  }, [loadSettings]);

  const trimmedPhone = supportPhone.trim();
  const trimmedEmail = supportEmail.trim();
  const cleanDigits = trimmedPhone.replace(/[\s\-().]/g, '');
  const phoneValidLocally = !trimmedPhone || /^\+?[0-9]{7,15}$/.test(cleanDigits);
  const emailValidLocally = !trimmedEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    if (!phoneValidLocally) {
      setNotice({
        type: 'err',
        text: 'Enter a valid Customer Care Phone Number (7 to 15 digits, optional leading +, spaces or dashes allowed).',
      });
      return;
    }

    if (!emailValidLocally) {
      setNotice({
        type: 'err',
        text: 'Enter a valid Customer Care Email address.',
      });
      return;
    }

    setSaving(true);
    try {
      let saved: SupportCenterSettings;
      if (isSupabaseConfigured()) {
        const res = await saveSupportSettingsToSupabase({
          supportPhone: trimmedPhone,
          supportEmail: trimmedEmail,
        });
        const dialable = res.supportPhone.replace(/[^\d+]/g, '');
        saved = {
          supportPhone: res.supportPhone,
          supportEmail: res.supportEmail,
          supportEnabled: Boolean(res.supportPhone || res.supportEmail),
          supportHours: '',
          supportNote: '',
          isCallable: /^\+?[0-9]{7,15}$/.test(dialable),
          dialablePhone: dialable,
        };
      } else {
        const res = await apiRequest<{ supportSettings: SupportCenterSettings }>('/api/admin/support-settings', {
          method: 'PUT',
          token,
          body: {
            supportPhone: trimmedPhone,
            supportEmail: trimmedEmail,
          },
        });
        saved = res.supportSettings;
      }
      setLivePreview(saved);
      setSupportPhone(saved.supportPhone || '');
      setSupportEmail(saved.supportEmail || '');
      setNotice({
        type: 'ok',
        text: 'Customer Care Settings saved and updated live on the Help & Support Center.',
      });
      if (onRefresh) {
        await onRefresh();
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save Customer Care Settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading && !livePreview) {
    return (
      <div className="p-8 text-center text-xs text-[#6B6862] flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading Customer Care Settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
          <ShieldCheck className="w-4 h-4" />
          <span>Admin Only</span>
        </div>
        <h2 className="font-display text-2xl font-semibold mt-0.5">Customer Care Settings</h2>
        <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
          Enter or update the official ZENZE Customer Care phone number and email address shown on the Help &amp; Support Center page.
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
        <div className="space-y-4">
          <div>
            <label htmlFor="admin-customer-care-phone" className="block font-semibold mb-1.5">
              Customer Care Phone Number
            </label>
            <input
              id="admin-customer-care-phone"
              type="tel"
              value={supportPhone}
              onChange={(e) => setSupportPhone(e.target.value)}
              placeholder="Enter customer care phone number"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] focus:outline-none focus:border-[#D4B475]"
            />
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1">
              Use 7 to 15 digits (optional leading +, spaces, or dashes). Leave blank to hide the phone number.
            </p>
            {!phoneValidLocally && (
              <p className="text-[11px] text-[#DC2626] mt-1">
                Phone number format appears invalid. Use 7 to 15 digits with optional leading +.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="admin-customer-care-email" className="block font-semibold mb-1.5">
              Customer Care Email
            </label>
            <input
              id="admin-customer-care-email"
              type="email"
              maxLength={160}
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              placeholder="Enter customer care email address"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] focus:outline-none focus:border-[#D4B475]"
            />
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-1">
              Customers will see a clickable Email Us option using this exact saved address. Leave blank to hide the email.
            </p>
            {!emailValidLocally && (
              <p className="text-[11px] text-[#DC2626] mt-1">
                Email address format appears invalid.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-[#141413] hover:bg-[#8C1D2F] text-white dark:bg-[#F5F3EE] dark:text-[#141413] dark:hover:bg-[#D4B475] dark:hover:text-[#141413] font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving Changes...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Live Preview */}
      {livePreview && (
        <div className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-3 text-xs">
          <div className="font-semibold uppercase tracking-wider text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            Live Customer Care Preview
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6B6862] dark:text-[#A39F97]">
                <PhoneCall className="w-3.5 h-3.5 text-[#D4B475]" />
                <span>Customer Care Phone Number</span>
              </div>
              <div className="text-sm font-mono-tabular font-medium text-[#141413] dark:text-[#FAF9F7]">
                {livePreview.isCallable && livePreview.supportPhone ? livePreview.supportPhone : 'Not set yet'}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6B6862] dark:text-[#A39F97]">
                <Mail className="w-3.5 h-3.5 text-[#D4B475]" />
                <span>Customer Care Email</span>
              </div>
              <div className="text-sm font-medium text-[#141413] dark:text-[#FAF9F7] break-all">
                {livePreview.supportEmail || 'Not set yet'}
              </div>
            </div>
          </div>
          {livePreview.updatedAt && (
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Last updated: {new Date(livePreview.updatedAt).toLocaleString()}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
