import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Eye,
  Lightbulb,
  Loader2,
  RotateCcw,
  Save,
  Search,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { UNIQUE_GAMES_CATALOG, getUniqueGameBlueprint } from '../../shared/uniqueGames/catalog';
import {
  DEFAULT_UNIQUE_GAME_SETTINGS,
  getEffectiveLevelDifficulty,
  getEffectiveThreeStageHints,
  getLevelDifficultyHintNote,
  getSettingsOverrideKey,
  sanitizeUniqueGameSettings,
  UNIQUE_DIFFICULTY_OPTIONS,
  type UniqueDifficultyLabel,
  type UniqueGameSettingsBundle,
} from '../../shared/uniqueGames/hints';

interface Props {
  token: string;
}

export function AdminUniqueGameHintsTab({ token }: Props) {
  const [settings, setSettings] = useState<UniqueGameSettingsBundle>(DEFAULT_UNIQUE_GAME_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [savingLevel, setSavingLevel] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Global form drafts
  const [hintsEnabled, setHintsEnabled] = useState(true);
  const [tutorialEnabled, setTutorialEnabled] = useState(true);
  const [hintsPerLevel, setHintsPerLevel] = useState<1 | 2 | 3>(3);
  const [hintAffectsReward, setHintAffectsReward] = useState(false);

  // Per-game/level editor state
  const [gameSearch, setGameSearch] = useState('');
  const [selectedGameId, setSelectedGameId] = useState<number>(1);
  const [selectedLevel, setSelectedLevel] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [levelHintsEnabled, setLevelHintsEnabled] = useState(true);
  const [levelDifficulty, setLevelDifficulty] = useState<UniqueDifficultyLabel>('Very Easy');
  const [hintDrafts, setHintDrafts] = useState<[string, string, string]>(['', '', '']);
  const [showPreview, setShowPreview] = useState(true);

  const hydrateGlobal = (bundle: UniqueGameSettingsBundle) => {
    setHintsEnabled(bundle.global.hintsEnabled);
    setTutorialEnabled(bundle.global.tutorialEnabled);
    setHintsPerLevel(bundle.global.hintsPerLevel);
    setHintAffectsReward(bundle.global.hintAffectsReward);
  };

  const hydrateLevel = useCallback(
    (bundle: UniqueGameSettingsBundle, gameId: number, level: 1 | 2 | 3 | 4 | 5) => {
      const bp = getUniqueGameBlueprint(gameId);
      const ov = bundle.overrides[getSettingsOverrideKey(gameId, level)];
      setLevelHintsEnabled(ov?.hintsEnabled !== false);
      setLevelDifficulty(getEffectiveLevelDifficulty(level, ov));
      setHintDrafts(getEffectiveThreeStageHints(bp, level, ov));
    },
    []
  );

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ settings: UniqueGameSettingsBundle }>(
        '/api/admin/unique-games/settings',
        { token }
      );
      const clean = sanitizeUniqueGameSettings(res.settings);
      setSettings(clean);
      hydrateGlobal(clean);
      hydrateLevel(clean, selectedGameId, selectedLevel);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load Hint & Tutorial settings.',
      });
    } finally {
      setLoading(false);
    }
  }, [token, hydrateLevel, selectedGameId, selectedLevel]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSelectGameOrLevel = (gameId: number, level: 1 | 2 | 3 | 4 | 5) => {
    setSelectedGameId(gameId);
    setSelectedLevel(level);
    hydrateLevel(settings, gameId, level);
  };

  const filteredCatalog = useMemo(() => {
    const q = gameSearch.trim().toLowerCase();
    if (!q) return UNIQUE_GAMES_CATALOG;
    return UNIQUE_GAMES_CATALOG.filter((g) =>
      `${g.gameId} ${g.name} ${g.category} ${g.mechanicLabel}`.toLowerCase().includes(q)
    );
  }, [gameSearch]);

  const selectedBlueprint = useMemo(
    () => getUniqueGameBlueprint(selectedGameId),
    [selectedGameId]
  );
  const hasCustomOverride = Boolean(
    settings.overrides[getSettingsOverrideKey(selectedGameId, selectedLevel)]
  );

  const handleSaveGlobal = async () => {
    setSavingGlobal(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ settings: UniqueGameSettingsBundle }>(
        '/api/admin/unique-games/settings/global',
        {
          method: 'PUT',
          token,
          body: {
            hintsEnabled,
            tutorialEnabled,
            hintsPerLevel,
            hintAffectsReward,
          },
        }
      );
      const clean = sanitizeUniqueGameSettings(res.settings);
      setSettings(clean);
      hydrateGlobal(clean);
      setNotice({ type: 'ok', text: 'Global Hint, Tutorial & Difficulty settings saved.' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save global settings.',
      });
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleSaveLevel = async () => {
    setSavingLevel(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ settings: UniqueGameSettingsBundle }>(
        `/api/admin/unique-games/settings/${selectedGameId}/${selectedLevel}`,
        {
          method: 'PUT',
          token,
          body: {
            hintsEnabled: levelHintsEnabled,
            difficultyLabel: levelDifficulty,
            hints: hintDrafts,
          },
        }
      );
      const clean = sanitizeUniqueGameSettings(res.settings);
      setSettings(clean);
      hydrateLevel(clean, selectedGameId, selectedLevel);
      setNotice({
        type: 'ok',
        text: `Saved hints & difficulty for ${selectedBlueprint.name} · Level ${selectedLevel}.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save level hints.',
      });
    } finally {
      setSavingLevel(false);
    }
  };

  const handleResetLevel = async () => {
    setSavingLevel(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ settings: UniqueGameSettingsBundle }>(
        `/api/admin/unique-games/settings/${selectedGameId}/${selectedLevel}`,
        {
          method: 'DELETE',
          token,
        }
      );
      const clean = sanitizeUniqueGameSettings(res.settings);
      setSettings(clean);
      hydrateLevel(clean, selectedGameId, selectedLevel);
      setNotice({
        type: 'ok',
        text: `Reset ${selectedBlueprint.name} · Level ${selectedLevel} back to default hints & difficulty.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to reset level hints.',
      });
    } finally {
      setSavingLevel(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] flex items-center gap-2 text-xs text-[#6B6862]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading Hint & Tutorial settings…</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`px-4 py-3 border text-xs flex items-center justify-between gap-2 ${
            notice.type === 'ok'
              ? 'border-[#166534]/40 bg-[#DCFCE7]/60 text-[#166534] dark:bg-[#14532D]/30 dark:text-[#86EFAC]'
              : 'border-[#8C1D2F]/40 bg-[#FEE2E2]/60 text-[#8C1D2F] dark:bg-[#3A151B]/50 dark:text-[#FCA5A5]'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[11px] font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. Global Hint & Tutorial Controls */}
      <div className="p-5 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-[#B45309]" />
              <span>Global Hint & Tutorial Settings</span>
            </h3>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97] mt-0.5">
              Applies to all 50 ZENZE UNLOCK games immediately without changing saved customer progress.
            </p>
          </div>
          <button
            type="button"
            disabled={savingGlobal}
            onClick={handleSaveGlobal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F6B4E] hover:bg-[#0B5A40] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {savingGlobal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Global Settings</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="p-3 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={hintsEnabled}
              onChange={(e) => setHintsEnabled(e.target.checked)}
              className="mt-0.5 accent-[#0F6B4E]"
            />
            <div>
              <div className="font-semibold">Enable HINT Button</div>
              <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Show the visible 💡 HINT button in every level.
              </div>
            </div>
          </label>

          <label className="p-3 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={tutorialEnabled}
              onChange={(e) => setTutorialEnabled(e.target.checked)}
              className="mt-0.5 accent-[#0F6B4E]"
            />
            <div>
              <div className="font-semibold">Enable Beginner Tutorial</div>
              <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Show optional 3-step guide for first-time players.
              </div>
            </div>
          </label>

          <div className="p-3 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-1.5">
            <div className="font-semibold">Hints Per Level</div>
            <select
              value={hintsPerLevel}
              onChange={(e) => setHintsPerLevel(Number(e.target.value) as 1 | 2 | 3)}
              className="w-full px-2.5 py-1.5 border border-[#E8E4DC] dark:border-[#2E2E36] bg-white dark:bg-[#16161A]"
            >
              <option value={3}>3 Hints (Clue → Guide → Steps)</option>
              <option value={2}>2 Hints (Clue → Guide)</option>
              <option value={1}>1 Hint (Small Clue Only)</option>
            </select>
          </div>

          <label className="p-3 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={hintAffectsReward}
              onChange={(e) => setHintAffectsReward(e.target.checked)}
              className="mt-0.5 accent-[#0F6B4E]"
            />
            <div>
              <div className="font-semibold">Hint Reward Impact</div>
              <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                Off by default — hints stay free and never penalize progress.
              </div>
            </div>
          </label>
        </div>
      </div>

      {/* 2. Per-Game & Per-Level Hints, Difficulty & Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Game Selector */}
        <div className="lg:col-span-4 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-4 space-y-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8E8980] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={gameSearch}
              onChange={(e) => setGameSearch(e.target.value)}
              placeholder="Search any of 50 games..."
              className="w-full pl-8 pr-3 py-2 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] text-xs"
            />
          </div>
          <div className="max-h-[420px] overflow-y-auto space-y-1 pr-1">
            {filteredCatalog.map((g) => {
              const active = g.gameId === selectedGameId;
              const customCount = ([1, 2, 3, 4, 5] as const).filter(
                (lv) => settings.overrides[getSettingsOverrideKey(g.gameId, lv)]
              ).length;
              return (
                <button
                  key={g.gameId}
                  type="button"
                  onClick={() => handleSelectGameOrLevel(g.gameId, selectedLevel)}
                  className={`w-full text-left px-3 py-2 border text-xs flex items-center justify-between gap-2 cursor-pointer ${
                    active
                      ? 'bg-[#0F6B4E] text-white border-[#0F6B4E]'
                      : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] hover:border-[#0F6B4E]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">
                      #{g.gameId} {g.name}
                    </div>
                    <div className={`text-[10px] truncate ${active ? 'text-[#A7F3D0]' : 'text-[#6B6862]'}`}>
                      {g.mechanicLabel}
                    </div>
                  </div>
                  {customCount > 0 && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 shrink-0 ${
                        active ? 'bg-white/20 text-white' : 'bg-[#DCFCE7] text-[#166534]'
                      }`}
                    >
                      {customCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Level Editor & Live Hint Preview */}
        <div className="lg:col-span-8 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
            <div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#0F6B4E] font-bold">
                #{selectedBlueprint.gameId} · {selectedBlueprint.category} · {selectedBlueprint.mechanicLabel}
              </div>
              <h4 className="font-display text-xl font-semibold">
                {selectedBlueprint.name}
              </h4>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {([1, 2, 3, 4, 5] as const).map((lv) => {
                const isActive = lv === selectedLevel;
                const isCustom = Boolean(settings.overrides[getSettingsOverrideKey(selectedGameId, lv)]);
                return (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => handleSelectGameOrLevel(selectedGameId, lv)}
                    className={`px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                      isActive
                        ? 'bg-[#0F6B4E] text-white border-[#0F6B4E]'
                        : 'border-[#E8E4DC] dark:border-[#27272C] hover:border-[#0F6B4E]'
                    }`}
                  >
                    L{lv}
                    {isCustom ? ' •' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <label className="font-semibold block">Level {selectedLevel} Difficulty</label>
              <select
                value={levelDifficulty}
                onChange={(e) => setLevelDifficulty(e.target.value as UniqueDifficultyLabel)}
                className="w-full px-3 py-2 border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#121216]"
              >
                {UNIQUE_DIFFICULTY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt} — {getLevelDifficultyHintNote(opt)}
                  </option>
                ))}
              </select>
            </div>
            <label className="p-3 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] flex items-center gap-2.5 self-end cursor-pointer">
              <input
                type="checkbox"
                checked={levelHintsEnabled}
                onChange={(e) => setLevelHintsEnabled(e.target.checked)}
                className="accent-[#0F6B4E]"
              />
              <span className="font-semibold">Allow hints on Level {selectedLevel}</span>
            </label>
          </div>

          <div className="space-y-3 text-xs">
            {(
              [
                { idx: 0, title: 'Hint 1 — Small Clue', placeholder: 'Give a gentle clue on what to observe first.' },
                { idx: 1, title: 'Hint 2 — Specific Guidance', placeholder: 'Explain the mechanic with a simple example.' },
                { idx: 2, title: 'Hint 3 — Step-by-Step Guidance', placeholder: 'Walk through the steps without spoiling a raw code.' },
              ] as const
            ).map(({ idx, title, placeholder }) => (
              <div key={idx} className="space-y-1">
                <label className="font-semibold block">{title}</label>
                <textarea
                  rows={2}
                  value={hintDrafts[idx]}
                  onChange={(e) => {
                    const next: [string, string, string] = [...hintDrafts];
                    next[idx] = e.target.value;
                    setHintDrafts(next);
                  }}
                  placeholder={placeholder}
                  className="w-full px-3 py-2 border border-[#E8E4DC] dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#121216] leading-relaxed"
                />
              </div>
            ))}
          </div>

          {/* Preview Before Publishing */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowPreview((p) => !p)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F6B4E] cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showPreview ? 'Hide Customer Hint Preview' : 'Preview Hints Before Publishing'}</span>
              </button>
              {hasCustomOverride && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#B45309]">
                  Custom Override Active
                </span>
              )}
            </div>

            {showPreview && (
              <div
                className="p-4 rounded-lg border-2 space-y-2.5"
                style={{
                  backgroundColor: selectedBlueprint.theme.bg,
                  borderColor: '#FACC15',
                  color: selectedBlueprint.theme.text,
                }}
              >
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#FDE047]">
                  <Lightbulb className="w-3.5 h-3.5" />
                  <span>
                    {selectedBlueprint.name} — Level {selectedLevel} ({levelDifficulty})
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
                  {(['Hint 1 · Small Clue', 'Hint 2 · Specific Guidance', 'Hint 3 · Step-by-Step'] as const).map(
                    (label, i) => (
                      <div
                        key={label}
                        className="p-2.5 rounded border space-y-1"
                        style={{
                          borderColor: '#FACC1566',
                          backgroundColor: 'rgba(250,204,21,0.08)',
                        }}
                      >
                        <div className="font-bold text-[10px] uppercase tracking-wider text-[#FDE047]">
                          {label}
                        </div>
                        <p className="leading-relaxed opacity-95">{hintDrafts[i]}</p>
                      </div>
                    )
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
            {hasCustomOverride && (
              <button
                type="button"
                disabled={savingLevel}
                onClick={handleResetLevel}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#E8E4DC] dark:border-[#2E2E36] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Default</span>
              </button>
            )}
            <button
              type="button"
              disabled={savingLevel}
              onClick={handleSaveLevel}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#0F6B4E] hover:bg-[#0B5A40] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingLevel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>Save Level {selectedLevel} Hints</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
