import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Gamepad2,
  Play,
  Power,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  Upload,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { DinoRunnerGame } from '../../components/dinoRunner/DinoRunnerGame';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import { DINO_DEFAULT_CART_3PLUS_1500, DINO_DEFAULT_CART_3PLUS_2500, DINO_DEFAULT_CART_3PLUS_700, DINO_DIFFICULTY_BANDS } from '../../shared/dinoRunner';
import type { CartUnlockSettings } from '../../shared/cartUnlock';
import type { GameLibraryRecord } from '../../shared/gameLibrary';

interface Props {
  token: string | null;
  onRefresh?: () => void | Promise<void>;
}

interface DinoGameProductOption {
  id: number;
  name: string;
  slug: string;
  imageUrl: string;
  sellingPrice: number;
  isPublished: boolean;
  isAssigned: boolean;
  tasksEnabled: boolean;
  dinoRewardEnabled: boolean;
  dinoDiscount700: number;
  dinoDiscount1500: number;
  dinoDiscount2500: number;
  dinoMaxDiscount: number | null;
}

interface DinoGameDetail {
  game: GameLibraryRecord;
  products: DinoGameProductOption[];
  stats: {
    totalRuns: number;
    completedRuns: number;
    activeRuns: number;
    abandonedOrExpiredRuns: number;
    rewardsUnlocked: number;
    totalDiscountAmount: number;
  };
}

export function AdminGamesManagement({ token, onRefresh }: Props) {
  const [detail, setDetail] = useState<DinoGameDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [title, setTitle] = useState('ZENZE DINO RUNNER');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'published' | 'draft'>('published');
  const [savingMeta, setSavingMeta] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const [productSearch, setProductSearch] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([]);
  const [savingAssignments, setSavingAssignments] = useState(false);

  const [testPlayOpen, setTestPlayOpen] = useState(false);

  const [cart3Plus700, setCart3Plus700] = useState(String(DINO_DEFAULT_CART_3PLUS_700));
  const [cart3Plus1500, setCart3Plus1500] = useState(String(DINO_DEFAULT_CART_3PLUS_1500));
  const [cart3Plus2500, setCart3Plus2500] = useState(String(DINO_DEFAULT_CART_3PLUS_2500));
  const [savingCart3Plus, setSavingCart3Plus] = useState(false);

  const hydrate = useCallback((d: DinoGameDetail) => {
    setDetail(d);
    setTitle(d.game.title);
    setCoverImageUrl(d.game.coverImageUrl);
    setDescription(d.game.description);
    setStatus(d.game.status);
    setSelectedProductIds(d.products.filter((p) => p.isAssigned).map((p) => p.id));
  }, []);

  const loadDinoGame = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const libRes = await apiRequest<{ games: GameLibraryRecord[] }>('/api/admin/game-library', {
        token: token || undefined,
      });
      const dinoGame =
        (libRes.games || []).find((g) => g.engineKey === 'dino_runner') || libRes.games?.[0];
      if (!dinoGame) {
        setDetail(null);
        setError('ZENZE DINO RUNNER entry was not found. Restart the server to run the migration.');
        return;
      }
      const d = await apiRequest<DinoGameDetail>(
        `/api/admin/game-library/${dinoGame.id}/detail`,
        { token: token || undefined }
      );
      hydrate(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load ZENZE DINO RUNNER.');
    } finally {
      setLoading(false);
    }
  }, [token, hydrate]);

  useEffect(() => {
    void loadDinoGame();
    apiRequest<{ settings: CartUnlockSettings }>('/api/admin/cart-unlock/settings', {
      token: token || undefined,
    })
      .then((res) => {
        if (res.settings) {
          setCart3Plus700(String(res.settings.dinoCart3Plus700 ?? DINO_DEFAULT_CART_3PLUS_700));
          setCart3Plus1500(String(res.settings.dinoCart3Plus1500 ?? DINO_DEFAULT_CART_3PLUS_1500));
          setCart3Plus2500(String(res.settings.dinoCart3Plus2500 ?? DINO_DEFAULT_CART_3PLUS_2500));
        }
      })
      .catch(() => {});
  }, [loadDinoGame, token]);

  const handleSaveCart3Plus = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCart3Plus(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ settings: CartUnlockSettings }>(
        '/api/admin/cart-unlock/settings',
        {
          method: 'PUT',
          token: token || undefined,
          body: {
            dinoCart3Plus700: Math.max(0, Math.round(Number(cart3Plus700 || 0))),
            dinoCart3Plus1500: Math.max(0, Math.round(Number(cart3Plus1500 || 0))),
            dinoCart3Plus2500: Math.max(0, Math.round(Number(cart3Plus2500 || 0))),
          },
        }
      );
      setCart3Plus700(String(res.settings.dinoCart3Plus700));
      setCart3Plus1500(String(res.settings.dinoCart3Plus1500));
      setCart3Plus2500(String(res.settings.dinoCart3Plus2500));
      setFeedback('Saved 3+ Dress Cart Rewards settings.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save 3+ Dress Cart Rewards.');
    } finally {
      setSavingCart3Plus(false);
    }
  };

  const handleCoverUpload = async (file: File) => {
    setUploadingCover(true);
    setError(null);
    try {
      const res = await uploadMediaFile({
        file,
        token: token || '',
        endpoint: '/api/admin/upload-image',
        purpose: 'admin_media',
        allowedKind: 'image_or_video',
        onProgress: (s) => setUploadState(s),
      });
      setCoverImageUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingMeta(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/game-library/${detail.game.id}`, {
        method: 'PUT',
        token: token || undefined,
        body: {
          title: title.trim(),
          coverImageUrl: coverImageUrl.trim(),
          description: description.trim(),
          category: '3D Endless Runner',
          engineKey: 'dino_runner',
          status,
        },
      });
      setFeedback('ZENZE DINO RUNNER details saved.');
      await loadDinoGame();
      await onRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save game settings.');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!detail) return;
    const nextStatus = status === 'published' ? 'draft' : 'published';
    setSavingMeta(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/game-library/${detail.game.id}`, {
        method: 'PUT',
        token: token || undefined,
        body: { status: nextStatus, engineKey: 'dino_runner' },
      });
      setStatus(nextStatus);
      setFeedback(nextStatus === 'published' ? 'ZENZE DINO RUNNER is now Live.' : 'ZENZE DINO RUNNER set to Draft.');
      await loadDinoGame();
      await onRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update game status.');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSaveAssignments = async () => {
    if (!detail) return;
    setSavingAssignments(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ detail: DinoGameDetail }>(
        `/api/admin/game-library/${detail.game.id}/assignments`,
        {
          method: 'PUT',
          token: token || undefined,
          body: { productIds: selectedProductIds },
        }
      );
      if (res.detail) hydrate(res.detail);
      setFeedback('Product assignments saved for ZENZE DINO RUNNER.');
      await onRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product assignments.');
    } finally {
      setSavingAssignments(false);
    }
  };

  const toggleProduct = (productId: number) => {
    setSelectedProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const filteredProducts = useMemo(() => {
    if (!detail) return [];
    const q = productSearch.trim().toLowerCase();
    if (!q) return detail.products;
    return detail.products.filter((p) => p.name.toLowerCase().includes(q));
  }, [detail, productSearch]);

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-[#6B6862] dark:text-[#A39F97]">
        Loading ZENZE DINO RUNNER…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F6B4E]/10 text-[#0F6B4E] dark:text-[#34D399]">
            <Gamepad2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Game Management — ZENZE DINO RUNNER
            </h2>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              Active exclusive game across ZENZE. All previous legacy games have been removed.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTestPlayOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] dark:bg-[#F5F3EE] px-4 py-2 text-xs font-semibold text-white dark:text-[#141413] hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            Test Play 3D Dino Runner
          </button>
          <button
            type="button"
            onClick={handleToggleStatus}
            disabled={savingMeta || !detail}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
              status === 'published'
                ? 'bg-[#0F6B4E] text-white border-[#0F6B4E]'
                : 'bg-[#FAF9F7] dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] border-[#D9D4CA] dark:border-[#32323A]'
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            {status === 'published' ? 'Published (Live)' : 'Draft (Hidden)'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" />
          <span>{feedback}</span>
        </div>
      )}

      {detail && (
        <>
          {/* KPI Stats Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#141417] p-4">
              <p className="text-[11px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                Total Runs
              </p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                {detail.stats.totalRuns}
              </p>
            </div>
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#141417] p-4">
              <p className="text-[11px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                Completed Runs
              </p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-[#0F6B4E] dark:text-[#34D399]">
                {detail.stats.completedRuns}
              </p>
            </div>
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#141417] p-4">
              <p className="text-[11px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                Rewards Issued
              </p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                {detail.stats.rewardsUnlocked}
              </p>
            </div>
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#141417] p-4">
              <p className="text-[11px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                Discounts Unlocked
              </p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-[#B45309] dark:text-[#FBBF24]">
                {formatINR(detail.stats.totalDiscountAmount)}
              </p>
            </div>
          </div>

          {/* Difficulty & Milestone Rules Overview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#141417] p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#141413] dark:text-[#F5F3EE]">
                <Sparkles className="h-4 w-4 text-amber-600" />
                <span>Difficulty Progression</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DINO_DIFFICULTY_BANDS.map((band) => (
                  <div
                    key={band.key}
                    className="flex items-center justify-between rounded-lg border border-[#EFECE6] dark:border-[#27272C] px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
                      {band.label}
                    </span>
                    <span className="font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                      {band.minScore}–{band.maxScore}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#141417] p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#141413] dark:text-[#F5F3EE]">
                <Trophy className="h-4 w-4 text-[#0F6B4E]" />
                <span>Default Reward Milestones</span>
              </div>
              <div className="space-y-2 text-xs text-[#4B5563] dark:text-[#B5B0A8]">
                <div className="flex items-center justify-between rounded-lg bg-[#FAF9F7] dark:bg-[#1C1C21] px-3 py-2">
                  <span className="font-semibold">Score 700+</span>
                  <span className="font-mono-tabular font-bold text-[#0F6B4E] dark:text-[#34D399]">Default ₹70 OFF</span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-[#FAF9F7] dark:bg-[#1C1C21] px-3 py-2">
                  <span className="font-semibold">Score 1500+</span>
                  <span className="font-mono-tabular font-bold text-[#0F6B4E] dark:text-[#34D399]">Default ₹150 OFF (replaces ₹70)</span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-[#FAF9F7] dark:bg-[#1C1C21] px-3 py-2">
                  <span className="font-semibold">Score 2500+</span>
                  <span className="font-mono-tabular font-bold text-[#0F6B4E] dark:text-[#34D399]">Default ₹250 OFF (replaces ₹150)</span>
                </div>
                <p className="text-[11px] flex items-center gap-1.5 text-[#6B6862] dark:text-[#A39F97] pt-1">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0F6B4E]" />
                  Per-dress discounts and caps are edited inside each product under Admin → Products.
                </p>
              </div>
            </div>
          </div>

          {/* Game Details Form */}
          <form
            onSubmit={handleSaveMeta}
            className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#141417] p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Game Profile &amp; Branding
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="space-y-2">
                <div className="aspect-[16/10] w-full overflow-hidden rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]">
                  {coverImageUrl ? (
                    <SmartImage
                      src={coverImageUrl}
                      alt={title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-[#6B6862]">
                      No cover image
                    </div>
                  )}
                </div>
                <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#D9D4CA] dark:border-[#32323A] px-3 py-2 text-xs font-medium hover:bg-[#FAF9F7] dark:hover:bg-[#1C1C21]">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingCover ? 'Uploading…' : 'Upload Cover Image'}</span>
                  <input
                    type="file"
                    accept={ALLOWED_MEDIA_ACCEPT}
                    className="hidden"
                    disabled={uploadingCover}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleCoverUpload(f);
                    }}
                  />
                </label>
                {uploadState && <UploadStatusIndicator state={uploadState} />}
              </div>

              <div className="md:col-span-2 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#4B5563] dark:text-[#B5B0A8] mb-1">
                    Game Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                    className="w-full rounded-lg border border-[#D9D4CA] dark:border-[#32323A] bg-[#FAF9F7] dark:bg-[#0E0E10] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4B5563] dark:text-[#B5B0A8] mb-1">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-lg border border-[#D9D4CA] dark:border-[#32323A] bg-[#FAF9F7] dark:bg-[#0E0E10] px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={savingMeta}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4E] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingMeta ? 'Saving…' : 'Save Settings'}
                  </button>
                </div>
              </div>
            </div>
          </form>

          {/* 3+ Dress Cart-Level Rewards */}
          <form
            onSubmit={handleSaveCart3Plus}
            className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#141417] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-[0.08em] text-[#8C1D2F] dark:text-[#E06D7E]">
                  3+ DRESS CART REWARDS
                </h3>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                  Cart-level discounts applied once when the cart contains 3 or more eligible dress units. Scores 0–699 always grant ₹50 guaranteed; 1 dress uses individual rewards; 2 dresses apply only the higher reward.
                </p>
              </div>
              <button
                type="submit"
                disabled={savingCart3Plus}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#8C1D2F] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {savingCart3Plus ? 'Saving…' : 'Save 3+ Rewards'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#4B5563] dark:text-[#B5B0A8]">
                  700 score reward (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={cart3Plus700}
                  onChange={(e) => setCart3Plus700(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D4CA] dark:border-[#32323A] bg-[#FAF9F7] dark:bg-[#0E0E10] px-3 py-2 text-sm font-mono-tabular"
                />
                <span className="text-[10px] text-[#6B6862] dark:text-[#A39F97] block">Default: ₹150</span>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#4B5563] dark:text-[#B5B0A8]">
                  1500 score reward (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={cart3Plus1500}
                  onChange={(e) => setCart3Plus1500(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D4CA] dark:border-[#32323A] bg-[#FAF9F7] dark:bg-[#0E0E10] px-3 py-2 text-sm font-mono-tabular"
                />
                <span className="text-[10px] text-[#6B6862] dark:text-[#A39F97] block">Default: ₹200</span>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#4B5563] dark:text-[#B5B0A8]">
                  2500 score reward (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={cart3Plus2500}
                  onChange={(e) => setCart3Plus2500(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D4CA] dark:border-[#32323A] bg-[#FAF9F7] dark:bg-[#0E0E10] px-3 py-2 text-sm font-mono-tabular"
                />
                <span className="text-[10px] text-[#6B6862] dark:text-[#A39F97] block">Default: ₹270</span>
              </label>
            </div>
          </form>

          {/* Product Eligibility & Configured Milestone Discounts */}
          <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#141417] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  Eligible Dresses ({selectedProductIds.length} Enabled)
                </h3>
                <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                  Toggle which products participate in ZENZE DINO RUNNER milestone rewards.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#6B6862]" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search dresses…"
                    className="rounded-lg border border-[#D9D4CA] dark:border-[#32323A] bg-[#FAF9F7] dark:bg-[#0E0E10] pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveAssignments}
                  disabled={savingAssignments}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] dark:bg-[#F5F3EE] px-4 py-1.5 text-xs font-semibold text-white dark:text-[#141413] disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingAssignments ? 'Saving…' : 'Save Assignments'}
                </button>
              </div>
            </div>

            <div className="divide-y divide-[#EFECE6] dark:divide-[#27272C] max-h-96 overflow-y-auto rounded-lg border border-[#EFECE6] dark:border-[#27272C]">
              {filteredProducts.length === 0 ? (
                <p className="p-4 text-center text-xs text-[#6B6862]">No matching products found.</p>
              ) : (
                filteredProducts.map((p) => {
                  const checked = selectedProductIds.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-[#FAF9F7] dark:hover:bg-[#1C1C21]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProduct(p.id)}
                          className="h-4 w-4 accent-[#0F6B4E]"
                        />
                        {p.imageUrl && (
                          <SmartImage
                            src={p.imageUrl}
                            alt={p.name}
                            className="h-10 w-10 rounded object-cover border border-[#E8E4DC] dark:border-[#27272C] shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                            {p.name}
                          </p>
                          <p className="text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                            {formatINR(p.sellingPrice)} · 700: ₹{p.dinoDiscount700} · 1500: ₹{p.dinoDiscount1500} · 2500: ₹{p.dinoDiscount2500}
                            {p.dinoMaxDiscount ? ` (Cap ₹${p.dinoMaxDiscount})` : ''}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          checked
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                        }`}
                      >
                        {checked ? 'Enabled' : 'Off'}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}

      {/* Isolated Admin 3D Test Play Overlay */}
      {testPlayOpen && (
        <DinoRunnerGame
          isAdminPreview
          milestonePreview={{ at700: 70, at1500: 150, at2500: 250, dressCount: 1 }}
          onCompleteRun={() => setTestPlayOpen(false)}
          onExitGame={() => setTestPlayOpen(false)}
        />
      )}
    </div>
  );
}
