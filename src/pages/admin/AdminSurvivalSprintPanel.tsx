import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Gift,
  History,
  Layers,
  Play,
  Save,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import {
  formatFailReasonLabel,
  formatSprintClock,
  type SurvivalSprintAdminOverview,
  type SurvivalSprintDifficulty,
  type SurvivalSprintGlobalSettings,
  type SurvivalSprintLevelConfig,
} from '../../shared/survivalSprint';
import type { SSSessionData } from '../../components/survivalSprint/types';
import { UploadStatusIndicator } from '../../components/admin/UploadStatusIndicator';
import { SmartImage } from '../../components/SmartImage';
import { AdminGameRewardsPanel } from './AdminGameRewardsPanel';

interface Props {
  token: string | null;
  onLaunchTestSession: (session: SSSessionData) => void;
}

const DIFFICULTIES: Array<'All' | SurvivalSprintDifficulty> = [
  'All',
  'Hard',
  'Very Hard',
  'Expert',
  'Extreme',
  'Nightmare',
];

const DIFF_BADGE: Record<SurvivalSprintDifficulty, string> = {
  Hard: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700/50',
  'Very Hard': 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-700/50',
  Expert: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-700/50',
  Extreme: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950/40 dark:text-red-300 dark:border-red-700/50',
  Nightmare: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300 dark:bg-fuchsia-950/40 dark:text-fuchsia-300 dark:border-fuchsia-700/50',
};

export function AdminSurvivalSprintPanel({ token, onLaunchTestSession }: Props) {
  const [overview, setOverview] = useState<SurvivalSprintAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [settingsForm, setSettingsForm] = useState<SurvivalSprintGlobalSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingPreview, setUploadingPreview] = useState(false);
  const [previewUploadState, setPreviewUploadState] = useState<UploadProgressState | null>(null);

  const [activeTab, setActiveTab] = useState<'levels' | 'rewards' | 'settings' | 'history'>('levels');
  const [diffFilter, setDiffFilter] = useState<'All' | SurvivalSprintDifficulty>('All');
  const [editingLevelNum, setEditingLevelNum] = useState<number | null>(null);
  const [levelDraft, setLevelDraft] = useState<Partial<SurvivalSprintLevelConfig>>({});
  const [savingLevelNum, setSavingLevelNum] = useState<number | null>(null);
  const [launchingLvl, setLaunchingLvl] = useState<number | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<SurvivalSprintAdminOverview>(
        '/api/admin/survival-sprint/overview',
        { token: token || undefined }
      );
      setOverview(data);
      setSettingsForm(data.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load SURVIVAL SPRINT overview.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm) return;
    setSavingSettings(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ settings: SurvivalSprintGlobalSettings }>(
        '/api/admin/survival-sprint/settings',
        {
          method: 'PUT',
          token: token || undefined,
          body: settingsForm,
        }
      );
      setSettingsForm(res.settings);
      setOverview((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      setFeedback('Saved SURVIVAL SPRINT configuration.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handlePreviewUpload = async (file: File) => {
    setUploadingPreview(true);
    setError(null);
    try {
      const res = await uploadMediaFile({
        file,
        token: token || '',
        endpoint: '/api/admin/upload-image',
        purpose: 'admin_media',
        allowedKind: 'image_or_video',
        onProgress: setPreviewUploadState,
      });
      setSettingsForm((prev) => (prev ? { ...prev, previewImageUrl: res.url } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview image upload failed.');
    } finally {
      setUploadingPreview(false);
    }
  };

  const startEditLevel = (lvl: SurvivalSprintLevelConfig) => {
    setEditingLevelNum(lvl.levelNumber);
    setLevelDraft({
      title: lvl.title,
      difficulty: lvl.difficulty,
      isActive: lvl.isActive,
      timeLimitSec: lvl.timeLimitSec,
      rewardPoints: lvl.rewardPoints,
      obstacleSpeedMult: lvl.obstacleSpeedMult,
      description: lvl.description,
    });
  };

  const saveLevel = async (levelNumber: number) => {
    setSavingLevelNum(levelNumber);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ level: SurvivalSprintLevelConfig }>(
        `/api/admin/survival-sprint/levels/${levelNumber}`,
        {
          method: 'PUT',
          token: token || undefined,
          body: levelDraft,
        }
      );
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              levels: prev.levels.map((l) => (l.levelNumber === levelNumber ? res.level : l)),
            }
          : prev
      );
      setEditingLevelNum(null);
      setFeedback(`Updated Level ${levelNumber} (${res.level.title}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update level.');
    } finally {
      setSavingLevelNum(null);
    }
  };

  const toggleLevelActive = async (lvl: SurvivalSprintLevelConfig) => {
    setSavingLevelNum(lvl.levelNumber);
    setError(null);
    try {
      const res = await apiRequest<{ level: SurvivalSprintLevelConfig }>(
        `/api/admin/survival-sprint/levels/${lvl.levelNumber}`,
        {
          method: 'PUT',
          token: token || undefined,
          body: { isActive: !lvl.isActive },
        }
      );
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              levels: prev.levels.map((l) => (l.levelNumber === lvl.levelNumber ? res.level : l)),
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to toggle level status.');
    } finally {
      setSavingLevelNum(null);
    }
  };

  const launchTestPlay = async (levelNumber: number) => {
    setLaunchingLvl(levelNumber);
    setError(null);
    try {
      const res = await apiRequest<{ session: SSSessionData }>(
        '/api/admin/survival-sprint/test-session',
        {
          method: 'POST',
          token: token || undefined,
          body: { levelNumber },
        }
      );
      onLaunchTestSession(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch test session.');
    } finally {
      setLaunchingLvl(null);
    }
  };

  const filteredLevels = useMemo(() => {
    const all = overview?.levels || [];
    if (diffFilter === 'All') return all;
    return all.filter((l) => l.difficulty === diffFilter);
  }, [overview?.levels, diffFilter]);

  if (loading && !overview) {
    return (
      <div className="h-56 rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#16161A] animate-pulse" />
    );
  }

  const a = overview?.analytics;
  const failReasonEntries = Object.entries(a?.failReasons || {});

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl border border-red-500/40 bg-red-50 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Analytics KPI Cards */}
      {a && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total Attempts', value: String(a.totalAttempts), icon: Activity },
            { label: 'Wins', value: String(a.completedAttempts), icon: CheckCircle2 },
            { label: 'Failures', value: String(a.failedAttempts), icon: AlertTriangle },
            { label: 'Win Rate', value: `${a.winRatePct}%`, icon: Flame },
            {
              label: 'Avg Clear',
              value: a.avgCompletionSec !== null ? formatSprintClock(a.avgCompletionSec) : '—',
              icon: Clock,
            },
            { label: 'Points Awarded', value: String(a.totalRewardPoints), icon: Award },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="p-3.5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A]"
              >
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                  <span>{kpi.label}</span>
                  <Icon className="w-3.5 h-3.5 text-[#C6A769]" />
                </div>
                <p className="font-mono-tabular text-lg font-bold text-[#141413] dark:text-[#F5F3EE] mt-1">
                  {kpi.value}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Failure Reasons Summary */}
      {failReasonEntries.length > 0 && (
        <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] px-4 py-3 flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-[#57544F] dark:text-[#B5B0A8]">Failure Breakdown:</span>
          {failReasonEntries.map(([reason, count]) => (
            <span
              key={reason}
              className="px-2.5 py-1 rounded-md border border-red-300/60 dark:border-red-800/60 bg-red-50 dark:bg-red-950/25 text-red-800 dark:text-red-300 font-mono-tabular"
            >
              {formatFailReasonLabel(reason)}: <strong>{count}</strong>
            </span>
          ))}
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
        {[
          { key: 'levels' as const, label: '50 Levels Manager', icon: Layers },
          { key: 'rewards' as const, label: 'Game Rewards & Rules', icon: Gift },
          { key: 'settings' as const, label: 'Rules & Availability', icon: ShieldCheck },
          { key: 'history' as const, label: 'Player Attempt History', icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                active
                  ? 'bg-[#8C1D2F] text-white border border-[#C6A769]/60'
                  : 'bg-white dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] text-[#3F3D39] dark:text-[#D5D1C8] hover:border-[#C6A769]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB: GAME REWARDS & ELIGIBILITY */}
      {activeTab === 'rewards' && <AdminGameRewardsPanel token={token} />}

      {/* TAB: RULES & AVAILABILITY */}
      {activeTab === 'settings' && settingsForm && (
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Survival Sprint Rules &amp; Availability
              </h3>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Controls whether customers can launch SURVIVAL SPRINT from the Games page and/or Cart.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingSettings || uploadingPreview}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {savingSettings ? 'Saving...' : 'Save Settings'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Game Enabled</span>
              <select
                value={settingsForm.isEnabled ? 'enabled' : 'disabled'}
                onChange={(e) =>
                  setSettingsForm((p) => (p ? { ...p, isEnabled: e.target.value === 'enabled' } : p))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
              >
                <option value="enabled">Enabled for Customers</option>
                <option value="disabled">Disabled (Hidden Everywhere)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold">Availability Mode</span>
              <select
                value={settingsForm.availabilityMode}
                onChange={(e) =>
                  setSettingsForm((p) =>
                    p
                      ? { ...p, availabilityMode: e.target.value === 'cart_only' ? 'cart_only' : 'always' }
                      : p
                  )
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
              >
                <option value="always">Always (Games Page + Cart)</option>
                <option value="cart_only">Cart Unlock Only</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold">Countdown Limit (sec)</span>
              <input
                type="number"
                min={120}
                max={900}
                value={settingsForm.defaultTimeLimitSec}
                onChange={(e) =>
                  setSettingsForm((p) =>
                    p ? { ...p, defaultTimeLimitSec: Number(e.target.value || 420) } : p
                  )
                }
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold">Daily Attempt Limit</span>
              <input
                type="number"
                min={1}
                max={50}
                value={settingsForm.dailyAttemptLimit}
                onChange={(e) =>
                  setSettingsForm((p) =>
                    p ? { ...p, dailyAttemptLimit: Number(e.target.value || 7) } : p
                  )
                }
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
            <div className="h-32 rounded-xl border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#0B0B0D] overflow-hidden flex items-center justify-center">
              {settingsForm.previewImageUrl ? (
                <SmartImage
                  src={settingsForm.previewImageUrl}
                  alt="SURVIVAL SPRINT Preview"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Flame className="w-9 h-9 text-amber-400/60" />
              )}
            </div>
            <div className="md:col-span-2 space-y-2">
              <span className="text-xs font-semibold block">Catalogue Preview Image</span>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] text-xs font-semibold hover:border-[#C6A769] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingPreview ? 'Uploading...' : 'Upload Preview Image'}</span>
                  <input
                    type="file"
                    accept={ALLOWED_MEDIA_ACCEPT}
                    className="hidden"
                    disabled={uploadingPreview}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handlePreviewUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              <input
                type="text"
                value={settingsForm.previewImageUrl}
                onChange={(e) =>
                  setSettingsForm((p) => (p ? { ...p, previewImageUrl: e.target.value } : p))
                }
                placeholder="/uploads/... or https://..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
              />
              {previewUploadState && <UploadStatusIndicator state={previewUploadState} />}
            </div>
          </div>
        </form>
      )}

      {/* TAB: 50 LEVELS MANAGER */}
      {activeTab === 'levels' && overview && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {DIFFICULTIES.map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setDiffFilter(tier)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    diffFilter === tier
                      ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413]'
                      : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8]'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
            <span className="text-xs font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
              Showing {filteredLevels.length} of {overview.levels.length} levels
            </span>
          </div>

          <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
            {filteredLevels.map((lvl) => {
              const isEditing = editingLevelNum === lvl.levelNumber;
              return (
                <div
                  key={lvl.levelNumber}
                  className="rounded-xl border border-[#E8E4DC] dark:border-[#2E2E36] bg-white dark:bg-[#16161A] p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular text-xs font-bold text-[#8C1D2F] dark:text-[#E06D7E]">
                          L{String(lvl.levelNumber).padStart(2, '0')}
                        </span>
                        <span className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border ${DIFF_BADGE[lvl.difficulty]}`}>
                          {lvl.difficulty}
                        </span>
                        <span className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                          {lvl.title}
                        </span>
                        {!lvl.isActive && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-400">
                            Disabled
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] font-mono-tabular">
                        {formatSprintClock(lvl.timeLimitSec)} · {lvl.rewardPoints} pts · {lvl.obstacleSpeedMult}x speed · {lvl.routeSignature}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleLevelActive(lvl)}
                        disabled={savingLevelNum === lvl.levelNumber}
                        className="px-2.5 py-1.5 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] text-[11px] font-semibold cursor-pointer hover:border-[#C6A769]"
                      >
                        {lvl.isActive ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingLevelNum(null) : startEditLevel(lvl))}
                        className="px-2.5 py-1.5 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] text-[11px] font-semibold cursor-pointer hover:border-[#C6A769]"
                      >
                        {isEditing ? 'Close' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void launchTestPlay(lvl.levelNumber)}
                        disabled={launchingLvl === lvl.levelNumber}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B0B0D] text-[#D8BA73] border border-[#C6A769]/60 text-[11px] font-bold cursor-pointer hover:bg-[#1C1A16] disabled:opacity-50"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        {launchingLvl === lvl.levelNumber ? 'Loading...' : 'Test'}
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="pt-3 border-t border-[#E8E4DC] dark:border-[#27272C] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <label className="sm:col-span-2 space-y-1">
                        <span className="text-[11px] font-semibold">Level Title</span>
                        <input
                          type="text"
                          value={levelDraft.title || ''}
                          onChange={(e) => setLevelDraft((p) => ({ ...p, title: e.target.value }))}
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold">Difficulty Tier</span>
                        <select
                          value={levelDraft.difficulty || 'Hard'}
                          onChange={(e) =>
                            setLevelDraft((p) => ({
                              ...p,
                              difficulty: e.target.value as SurvivalSprintDifficulty,
                            }))
                          }
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                        >
                          {(['Hard', 'Very Hard', 'Expert', 'Extreme', 'Nightmare'] as const).map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold">Speed Mult</span>
                        <input
                          type="number"
                          step="0.05"
                          min="0.6"
                          max="2.5"
                          value={levelDraft.obstacleSpeedMult ?? 1}
                          onChange={(e) =>
                            setLevelDraft((p) => ({ ...p, obstacleSpeedMult: Number(e.target.value) }))
                          }
                          className="w-full px-3 py-1.5 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold">Time Limit (sec)</span>
                        <input
                          type="number"
                          min="120"
                          max="900"
                          value={levelDraft.timeLimitSec ?? 420}
                          onChange={(e) =>
                            setLevelDraft((p) => ({ ...p, timeLimitSec: Number(e.target.value) }))
                          }
                          className="w-full px-3 py-1.5 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold">Reward Points</span>
                        <input
                          type="number"
                          min="0"
                          max="10000"
                          value={levelDraft.rewardPoints ?? 100}
                          onChange={(e) =>
                            setLevelDraft((p) => ({ ...p, rewardPoints: Number(e.target.value) }))
                          }
                          className="w-full px-3 py-1.5 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#111115]"
                        />
                      </label>
                      <div className="sm:col-span-2 flex items-end justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingLevelNum(null)}
                          className="px-3 py-1.5 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveLevel(lvl.levelNumber)}
                          disabled={savingLevelNum === lvl.levelNumber}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#8C1D2F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {savingLevelNum === lvl.levelNumber ? 'Saving...' : 'Save Level'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: PLAYER ATTEMPT HISTORY */}
      {activeTab === 'history' && overview && (
        <div className="rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF9F7] dark:bg-[#121216] border-b border-[#E8E4DC] dark:border-[#27272C] text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                <tr>
                  <th className="px-3.5 py-2.5">Player</th>
                  <th className="px-3.5 py-2.5">Level</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5">Stage</th>
                  <th className="px-3.5 py-2.5">Relics</th>
                  <th className="px-3.5 py-2.5">Time</th>
                  <th className="px-3.5 py-2.5">Points</th>
                  <th className="px-3.5 py-2.5">Fail Reason</th>
                  <th className="px-3.5 py-2.5">Started</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EDE6] dark:divide-[#24242B]">
                {overview.recentAttempts.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-[#6B6862] dark:text-[#A39F97]">
                      No player attempts recorded yet.
                    </td>
                  </tr>
                ) : (
                  overview.recentAttempts.map((att) => (
                    <tr key={att.id}>
                      <td className="px-3.5 py-2.5 font-medium">
                        {att.customerName || att.customerEmail || 'Guest'}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-tabular">
                        L{att.levelNumber} · {att.difficulty}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded ${
                            att.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : att.status === 'failed'
                                ? 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                          }`}
                        >
                          {att.status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-tabular">{att.stageReached}/5</td>
                      <td className="px-3.5 py-2.5 font-mono-tabular">{att.collectiblesFound}/5</td>
                      <td className="px-3.5 py-2.5 font-mono-tabular">
                        {att.completionDurationSec !== null
                          ? formatSprintClock(att.completionDurationSec)
                          : '—'}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-tabular font-semibold">
                        {att.rewardPointsEarned}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#6B6862] dark:text-[#A39F97]">
                        {att.failReason ? formatFailReasonLabel(att.failReason) : '—'}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-tabular text-[11px] text-[#6B6862] dark:text-[#A39F97] whitespace-nowrap">
                        {new Date(att.startedAt).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
