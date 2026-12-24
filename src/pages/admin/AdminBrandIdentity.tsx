import React, { useCallback, useEffect, useState } from 'react';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { ALLOWED_IMAGE_ACCEPT } from '../../shared/mediaUpload';
import {
  Check,
  Image as ImageIcon,
  Monitor,
  Moon,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { apiRequest } from '../../lib/api';
import { DEFAULT_BRAND_IDENTITY, ZENZE_LOGO_PRESETS } from '../../lib/brand';
import type { BrandIdentityConfig, BrandLogoVariant } from '../../shared/types';

type LogoSlotKey =
  | 'primaryLogoLight'
  | 'primaryLogoDark'
  | 'secondaryLogoLight'
  | 'secondaryLogoDark'
  | 'simplifiedLogoLight'
  | 'simplifiedLogoDark'
  | 'submarkLogoLight'
  | 'submarkLogoDark'
  | 'faviconUrl';

const VARIANT_META: Array<{
  variant: BrandLogoVariant;
  title: string;
  usage: string;
  lightKey: LogoSlotKey;
  darkKey: LogoSlotKey;
}> = [
  {
    variant: 'primary',
    title: '1. Primary Logo',
    usage: 'Footer heritage centerpiece, welcome style screen & official invoice header',
    lightKey: 'primaryLogoLight',
    darkKey: 'primaryLogoDark',
  },
  {
    variant: 'secondary',
    title: '2. Secondary Logo',
    usage: 'Desktop top navigation header, woven garment label & packaging card',
    lightKey: 'secondaryLogoLight',
    darkKey: 'secondaryLogoDark',
  },
  {
    variant: 'simplified',
    title: '3. Simplified Logo',
    usage: 'Mobile header, customer/admin sign-in modals & compact console sidebars',
    lightKey: 'simplifiedLogoLight',
    darkKey: 'simplifiedLogoDark',
  },
  {
    variant: 'submark',
    title: '4. Submark Logo',
    usage: 'Editorial monogram dividers, seal & luxury packaging emblem',
    lightKey: 'submarkLogoLight',
    darkKey: 'submarkLogoDark',
  },
];

export function AdminBrandIdentity({
  adminToken,
  onDataUpdated,
}: {
  adminToken: string;
  onDataUpdated: () => Promise<void> | void;
}) {
  const [draft, setDraft] = useState<BrandIdentityConfig>(DEFAULT_BRAND_IDENTITY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<LogoSlotKey | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [previewSurface, setPreviewSurface] = useState<'light' | 'dark'>('light');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');

  const loadIdentity = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ brandIdentity: BrandIdentityConfig }>(
        '/api/admin/brand-identity',
        { token: adminToken }
      );
      setDraft({ ...DEFAULT_BRAND_IDENTITY, ...res.brandIdentity });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load brand identity configuration.');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    loadIdentity();
  }, [loadIdentity]);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 5000);
  };

  const handleApplyPreset = (presetKey: 'zenze-v1-monochrome' | 'zenze-v1-inverted') => {
    const preset = ZENZE_LOGO_PRESETS[presetKey];
    setDraft((prev) => ({
      ...prev,
      logoVersion: presetKey,
      ...preset,
    }));
    flash(
      presetKey === 'zenze-v1-monochrome'
        ? 'Applied crisp SVG Vector Monochrome ZENZE preset. Click Save to publish.'
        : 'Applied High-Resolution Transparent PNG ZENZE preset. Click Save to publish.'
    );
  };

  const handleResetSlot = (slot: LogoSlotKey) => {
    setDraft((prev) => ({
      ...prev,
      logoVersion: 'custom',
      [slot]: DEFAULT_BRAND_IDENTITY[slot],
    }));
  };

  const handleResetAllDefaults = () => {
    setDraft({ ...DEFAULT_BRAND_IDENTITY });
    flash('Restored factory ZENZE Brand Identity defaults in preview. Click Save to apply.');
  };

  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const handleSlotUpload = async (slot: LogoSlotKey, file?: File) => {
    if (!file) return;
    setErrorMsg(null);
    setUploadingSlot(slot);
    try {
      const res = await uploadMediaFile({
        file,
        token: adminToken,
        endpoint: '/api/admin/upload-image',
        purpose: 'admin_media',
        allowedKind: 'image',
        fileNameOverride: `brand-${slot}-${file.name}`,
        onProgress: (state) => setUploadState(state),
      });
      setDraft((prev) => ({
        ...prev,
        logoVersion: 'custom',
        [slot]: res.url,
      }));
      flash(`Uploaded new artwork for ${slot}. Click Save Brand Identity to publish.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Logo upload failed. Use PNG, JPEG, WebP, or GIF.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ brandIdentity: BrandIdentityConfig }>(
        '/api/admin/brand-identity',
        {
          method: 'PUT',
          token: adminToken,
          body: draft,
        }
      );
      setDraft({ ...DEFAULT_BRAND_IDENTITY, ...res.brandIdentity });
      await onDataUpdated();
      flash('Brand identity saved and synced across storefront, portals, page title & favicon.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save brand identity.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
        Loading ZENZE Brand Identity Studio...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Studio Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8C1D2F] dark:text-[#E06D7E] mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Official Monogram &amp; Identity Studio</span>
          </div>
          <h2 className="font-display text-2xl font-semibold">ZENZE Brand Identity &amp; Logo Assets</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Manage all 4 monochrome ZENZE logo variations (Primary, Secondary, Simplified, Submark), favicons, and editorial taglines in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetAllDefaults}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] rounded-lg hover:border-[#8C1D2F] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Brand Identity'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#BBF7D0] text-xs font-medium flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {uploadState && (
        <UploadStatusIndicator state={uploadState} onDismiss={() => setUploadState(null)} />
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium">
          {errorMsg}
        </div>
      )}

      {/* Interactive Live Storefront Preview Matrix */}
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Live Brand Surface Preview</h3>
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Inspect how your active Header, Footer, and Submark logos render across light/dark surfaces and mobile/desktop viewports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center border border-[#E8E4DC] dark:border-[#27272C] rounded-md overflow-hidden">
              <button
                type="button"
                onClick={() => setPreviewSurface('light')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 cursor-pointer ${
                  previewSurface === 'light'
                    ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                    : 'text-[#6B6862]'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Light Surface</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewSurface('dark')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 cursor-pointer ${
                  previewSurface === 'dark'
                    ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                    : 'text-[#6B6862]'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dark Surface</span>
              </button>
            </div>
            <div className="inline-flex items-center border border-[#E8E4DC] dark:border-[#27272C] rounded-md overflow-hidden">
              <button
                type="button"
                onClick={() => setPreviewViewport('desktop')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 cursor-pointer ${
                  previewViewport === 'desktop'
                    ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                    : 'text-[#6B6862]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport('mobile')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 cursor-pointer ${
                  previewViewport === 'mobile'
                    ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                    : 'text-[#6B6862]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Mobile</span>
              </button>
            </div>
          </div>
        </div>

        <div
          className={`rounded-xl border p-3.5 sm:p-5 transition-colors ${
            previewViewport === 'mobile' ? 'max-w-[390px] mx-auto' : 'w-full'
          } ${
            previewSurface === 'dark'
              ? 'bg-[#141413] text-[#FAF9F7] border-[#2C2C2A]'
              : 'bg-[#FAF9F7] text-[#141413] border-[#E8E4DC]'
          }`}
        >
          {/* Simulated Header Bar */}
          <div
            className={`pb-4 mb-5 border-b flex flex-wrap items-center justify-between gap-3 sm:gap-4 ${
              previewSurface === 'dark' ? 'border-white/10' : 'border-black/10'
            }`}
          >
            <BrandLogo
              variant={previewViewport === 'desktop' ? 'secondary' : 'simplified'}
              tone={previewSurface}
              overrideConfig={draft}
              imgClassName={previewViewport === 'desktop' ? 'h-9' : 'h-7'}
              showTagline
              taglineClassName="mt-0.5 text-[8px] tracking-[0.2em]"
            />
            <div
              className={`text-[10px] uppercase tracking-[0.2em] ${
                previewSurface === 'dark' ? 'text-white/60' : 'text-black/55'
              }`}
            >
              {previewViewport === 'desktop' ? 'Collections · Shop' : 'Menu'}
            </div>
          </div>

          {/* 4-Variation Strip */}
          <div
            className={`grid gap-3 sm:gap-4 ${
              previewViewport === 'desktop'
                ? 'grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-4'
                : 'grid-cols-1 min-[360px]:grid-cols-2'
            }`}
          >
            <div className="p-3 rounded-lg border border-current/10 flex flex-col items-center justify-center gap-2 text-center">
              <BrandLogo
                variant="primary"
                tone={previewSurface}
                overrideConfig={draft}
                imgClassName="h-12"
              />
              <span className="text-[10px] opacity-65">Primary</span>
            </div>
            <div className="p-3 rounded-lg border border-current/10 flex flex-col items-center justify-center gap-2 text-center">
              <BrandLogo
                variant="secondary"
                tone={previewSurface}
                overrideConfig={draft}
                imgClassName="h-12"
              />
              <span className="text-[10px] opacity-65">Secondary</span>
            </div>
            <div className="p-3 rounded-lg border border-current/10 flex flex-col items-center justify-center gap-2 text-center">
              <BrandLogo
                variant="simplified"
                tone={previewSurface}
                overrideConfig={draft}
                imgClassName="h-10"
              />
              <span className="text-[10px] opacity-65">Simplified</span>
            </div>
            <div className="p-3 rounded-lg border border-current/10 flex flex-col items-center justify-center gap-2 text-center">
              <BrandLogo
                variant="submark"
                tone={previewSurface}
                overrideConfig={draft}
                imgClassName="h-10"
              />
              <span className="text-[10px] opacity-65">Submark</span>
            </div>
          </div>

          {/* Simulated Footer Heritage Strip */}
          <div
            className={`mt-5 pt-4 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${
              previewSurface === 'dark' ? 'border-white/10 text-white/70' : 'border-black/10 text-black/65'
            }`}
          >
            <span>{draft.footerHeritageLine || draft.brandName}</span>
            <span>{draft.supportEmail}</span>
          </div>
        </div>
      </div>

      {/* Core Editorial Identity & Preset Selection */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
          <h3 className="text-sm font-semibold">Brand Copy &amp; Storefront Metadata</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-medium mb-1">Brand Name *</label>
              <input
                type="text"
                required
                value={draft.brandName}
                onChange={(e) => setDraft({ ...draft, brandName: e.target.value })}
                placeholder="ZENZE"
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Concierge / Support Email *</label>
              <input
                type="email"
                required
                value={draft.supportEmail}
                onChange={(e) => setDraft({ ...draft, supportEmail: e.target.value })}
                placeholder="concierge@zenze.fashion"
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Brand Tagline</label>
              <input
                type="text"
                value={draft.tagline}
                onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                placeholder="STYLE WITHOUT LIMITS."
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Secondary Editorial Sub-Tagline</label>
              <input
                type="text"
                value={draft.subTagline}
                onChange={(e) => setDraft({ ...draft, subTagline: e.target.value })}
                placeholder="Crafted Couture & Modern Ready-to-Wear"
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">Footer Heritage Signature Line</label>
              <input
                type="text"
                value={draft.footerHeritageLine}
                onChange={(e) => setDraft({ ...draft, footerHeritageLine: e.target.value })}
                placeholder="ZENZE · Modern Black & White Couture"
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
          <h3 className="text-sm font-semibold">Official ZENZE Artwork Presets &amp; Favicon</h3>
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            Switch instantly between razor-sharp monochrome SVG vectors and high-resolution raster PNG assets built from the approved ZENZE identity.
          </p>

          <div className="grid grid-cols-1 gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => handleApplyPreset('zenze-v1-monochrome')}
              className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                draft.logoVersion === 'zenze-v1-monochrome'
                  ? 'border-[#8C1D2F] bg-[#8C1D2F]/6 dark:bg-[#8C1D2F]/15'
                  : 'border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]'
              }`}
            >
              <div className="font-semibold">Monochrome SVG Vector Suite (Recommended)</div>
              <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Lossless black &amp; white transparent vector artwork across all screen DPIs.
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleApplyPreset('zenze-v1-inverted')}
              className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                draft.logoVersion === 'zenze-v1-inverted'
                  ? 'border-[#8C1D2F] bg-[#8C1D2F]/6 dark:bg-[#8C1D2F]/15'
                  : 'border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F]'
              }`}
            >
              <div className="font-semibold">High-Resolution Transparent PNG Suite</div>
              <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                1000px+ rasterized black &amp; white PNG assets with alpha transparency.
              </div>
            </button>
          </div>

          <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-2 text-xs">
            <label className="block font-medium">Browser Tab Favicon</label>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="w-10 h-10 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] flex items-center justify-center shrink-0 overflow-hidden p-1.5">
                <img
                  src={draft.faviconUrl}
                  alt="Favicon preview"
                  className="w-full h-full object-contain"
                />
              </div>
              <input
                type="text"
                value={draft.faviconUrl}
                onChange={(e) =>
                  setDraft({ ...draft, logoVersion: 'custom', faviconUrl: e.target.value })
                }
                className="flex-1 min-w-0 px-2.5 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
              <label className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] hover:border-[#8C1D2F] cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingSlot === 'faviconUrl' ? '...' : 'PNG'}</span>
                <input
                  type="file"
                  accept={ALLOWED_IMAGE_ACCEPT}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    handleSlotUpload('faviconUrl', f);
                  }}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Individual Logo Variations (Light & Dark Ink Pairs) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {VARIANT_META.map((item) => (
          <div
            key={item.variant}
            className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-display text-lg font-semibold">{item.title}</h4>
                <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">{item.usage}</p>
              </div>
              <ImageIcon className="w-4 h-4 text-[#8C1D2F] shrink-0 mt-1" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {/* Light Background Ink (Black Logo) */}
              <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium">
                  <span>Light Background (Black)</span>
                  <button
                    type="button"
                    onClick={() => handleResetSlot(item.lightKey)}
                    className="text-[10px] text-[#8C1D2F] hover:underline cursor-pointer"
                  >
                    Default
                  </button>
                </div>
                <div className="h-16 rounded-md bg-[#FAF9F7] border border-[#E8E4DC] flex items-center justify-center p-2 overflow-hidden">
                  <img
                    src={draft[item.lightKey]}
                    alt={`${item.title} light background`}
                    className="max-h-12 w-auto object-contain"
                  />
                </div>
                <input
                  type="text"
                  value={draft[item.lightKey]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      logoVersion: 'custom',
                      [item.lightKey]: e.target.value,
                    })
                  }
                  className="w-full px-2 py-1.5 text-[11px] rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
                <label className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded hover:border-[#8C1D2F] cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>
                    {uploadingSlot === item.lightKey ? 'Uploading...' : 'Upload PNG / WebP'}
                  </span>
                  <input
                    type="file"
                    accept={ALLOWED_IMAGE_ACCEPT}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      handleSlotUpload(item.lightKey, f);
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Dark Background Ink (White Logo) */}
              <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium">
                  <span>Dark Background (White)</span>
                  <button
                    type="button"
                    onClick={() => handleResetSlot(item.darkKey)}
                    className="text-[10px] text-[#8C1D2F] hover:underline cursor-pointer"
                  >
                    Default
                  </button>
                </div>
                <div className="h-16 rounded-md bg-[#141413] border border-[#2C2C2A] flex items-center justify-center p-2 overflow-hidden">
                  <img
                    src={draft[item.darkKey]}
                    alt={`${item.title} dark background`}
                    className="max-h-12 w-auto object-contain"
                  />
                </div>
                <input
                  type="text"
                  value={draft[item.darkKey]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      logoVersion: 'custom',
                      [item.darkKey]: e.target.value,
                    })
                  }
                  className="w-full px-2 py-1.5 text-[11px] rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
                <label className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded hover:border-[#8C1D2F] cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>
                    {uploadingSlot === item.darkKey ? 'Uploading...' : 'Upload PNG / WebP'}
                  </span>
                  <input
                    type="file"
                    accept={ALLOWED_IMAGE_ACCEPT}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      handleSlotUpload(item.darkKey, f);
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>
        ))}
      </div>
    </form>
  );
}
