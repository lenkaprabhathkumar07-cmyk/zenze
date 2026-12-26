import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Lightbulb,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import {
  getUniqueGameBlueprint,
  type UniqueEngineFamily,
  type UniqueGameBlueprint,
} from '../../shared/uniqueGames/catalog';
import {
  DEFAULT_UNIQUE_GAME_SETTINGS,
  getEffectiveLevelDifficulty,
  getEffectiveThreeStageHints,
  getEngineHintProfile,
  getLevelDifficultyHintNote,
  getSettingsOverrideKey,
  sanitizeUniqueGameSettings,
  type UniqueGameSettingsBundle,
} from '../../shared/uniqueGames/hints';
import { getLevelInstructionSheet } from '../../shared/uniqueGames/instructions';
import { computeStageCompletionToken } from '../../shared/uniqueGames/proof';
import type { CustomerMysterySession, CustomerMysterySlotItem } from '../../shared/types';
import { Mystery3DViewport } from '../mystery3d/Mystery3DViewport';
import { playClick, playWinFanfare } from './audio';
import type { UniqueChecklistItem, UniqueGameEngineProps } from './types';
import { ExplorerVaultEngine } from './engines/ExplorerVaultEngine';
import { DeductionPinboardEngine } from './engines/DeductionPinboardEngine';
import { StealthGridEngine } from './engines/StealthGridEngine';
import { ChalkAndRubEngine } from './engines/ChalkAndRubEngine';
import { ShelfAndMusicEngine } from './engines/ShelfAndMusicEngine';
import { ConsoleLabEngine } from './engines/ConsoleLabEngine';
import { PowerCircuitEngine } from './engines/PowerCircuitEngine';
import { GearAndRingEngine } from './engines/GearAndRingEngine';
import { MinesAndSpatialEngine } from './engines/MinesAndSpatialEngine';
import { TrackOpticsRhythmEngine } from './engines/TrackOpticsRhythmEngine';

const TUTORIAL_SEEN_PREFIX = 'zenze_unlock_tutorial_seen_';

function hasSeenTutorial(engine: string): boolean {
  try {
    return window.localStorage.getItem(`${TUTORIAL_SEEN_PREFIX}${engine}`) === '1';
  } catch {
    return false;
  }
}

function markTutorialSeen(engine: string): void {
  try {
    window.localStorage.setItem(`${TUTORIAL_SEEN_PREFIX}${engine}`, '1');
  } catch {
    // ignore storage limits
  }
}

function renderEngineForFamily(
  engine: UniqueEngineFamily,
  props: UniqueGameEngineProps
): React.ReactElement {
  switch (engine) {
    case 'mansion_vault':
    case 'hotel_keys':
    case 'island_craft':
      return <ExplorerVaultEngine {...props} />;

    case 'hospital_board':
    case 'airport_radar':
    case 'ghost_timeline':
    case 'colony_windows':
    case 'museum_spotter':
      return <DeductionPinboardEngine {...props} />;

    case 'prison_stealth':
    case 'forest_trail':
    case 'swamp_lily':
    case 'tunnel_flashlight':
    case 'catacomb_torch':
      return <StealthGridEngine {...props} />;

    case 'school_chalk':
    case 'graveyard_rub':
    case 'camp_morse':
    case 'village_vanes':
      return <ChalkAndRubEngine {...props} />;

    case 'library_sort':
    case 'orphanage_musicbox':
    case 'facility_dna':
      return <ShelfAndMusicEngine {...props} />;

    case 'lab_console':
    case 'deepsea_ballast':
    case 'dam_hydro':
    case 'power_oscilloscope':
      return <ConsoleLabEngine {...props} />;

    case 'mall_breaker':
    case 'city_lightsout':
    case 'complex_wires':
      return <PowerCircuitEngine {...props} />;

    case 'factory_gears':
    case 'garage_engine':
    case 'temple_rings':
    case 'jungle_totem':
      return <GearAndRingEngine {...props} />;

    case 'cave_sonar':
    case 'military_radar':
    case 'snow_iceslide':
    case 'mine_rail_sokoban':
    case 'warehouse_forklift':
    case 'parking_unblock':
      return <MinesAndSpatialEngine {...props} />;

    case 'railway_switches':
    case 'bunker_pipes':
    case 'water_aqueduct':
    case 'metro_flow':
    case 'circus_mirrors':
    case 'lighthouse_fresnel':
    case 'theatre_rigging':
    case 'waterfall_chime':
    case 'chapel_organ':
    case 'crane_balance':
    case 'church_pendulum':
    case 'ship_helm':
    case 'underground_city_finale':
      return <TrackOpticsRhythmEngine {...props} />;
  }
}

export interface UniqueGameViewportProps {
  apiBasePath?: string;
  sessionKey?: string;
  customerToken?: string | null;
  slot?: CustomerMysterySlotItem;
  sessionProgress?: {
    completedCount: number;
    totalRequired: number;
  };
  nextSlotTitle?: string | null;
  onSessionUpdate?: (nextSession: CustomerMysterySession) => void;
  onNextSlot?: () => void;
  exitConfirmSignal?: number;
  onClose: () => void;
  previewOnly?: boolean;
  previewGameId?: number;
  previewInitialLevel?: 1 | 2 | 3 | 4 | 5;
}

export function UniqueGameViewport({
  apiBasePath,
  sessionKey,
  customerToken,
  slot,
  sessionProgress,
  nextSlotTitle,
  onSessionUpdate,
  onNextSlot,
  exitConfirmSignal,
  onClose,
  previewOnly = false,
  previewGameId,
  previewInitialLevel = 1,
}: UniqueGameViewportProps) {
  const [previewLevel, setPreviewLevel] = useState<1 | 2 | 3 | 4 | 5>(previewInitialLevel);
  const resolvedGameId = previewOnly ? previewGameId ?? 1 : slot?.gameId ?? 1;
  const resolvedLevel = (
    previewOnly
      ? previewLevel
      : Math.max(1, Math.min(5, slot?.slotIndex ?? slot?.levelNumber ?? 1))
  ) as 1 | 2 | 3 | 4 | 5;

  const blueprint: UniqueGameBlueprint = useMemo(
    () => getUniqueGameBlueprint(resolvedGameId),
    [resolvedGameId]
  );
  const levelMeta = blueprint.levels[resolvedLevel - 1];
  const engineProfile = useMemo(
    () => getEngineHintProfile(blueprint.engine),
    [blueprint.engine]
  );

  // Live Admin-configurable hint, tutorial, and difficulty settings
  const [settings, setSettings] = useState<UniqueGameSettingsBundle>(
    DEFAULT_UNIQUE_GAME_SETTINGS
  );
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<{ settings: UniqueGameSettingsBundle }>('/api/unique-games/settings')
      .then((res) => {
        if (!active) return;
        setSettings(sanitizeUniqueGameSettings(res?.settings));
      })
      .catch(() => {
        // Fallback to friendly defaults gracefully
      })
      .finally(() => {
        if (active) setSettingsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const levelOverride =
    settings.overrides[getSettingsOverrideKey(resolvedGameId, resolvedLevel)];
  const hintsAllowed =
    settings.global.hintsEnabled && levelOverride?.hintsEnabled !== false;
  const maxHints = settings.global.hintsPerLevel;
  const tutorialAllowed = settings.global.tutorialEnabled;
  const difficultyLabel = getEffectiveLevelDifficulty(resolvedLevel, levelOverride);
  const difficultyNote = getLevelDifficultyHintNote(difficultyLabel);
  const threeHints = useMemo(
    () => getEffectiveThreeStageHints(blueprint, resolvedLevel, levelOverride),
    [blueprint, resolvedLevel, levelOverride]
  );
  const instructionSheet = useMemo(
    () => getLevelInstructionSheet(blueprint, resolvedLevel, difficultyLabel),
    [blueprint, resolvedLevel, difficultyLabel]
  );

  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [showHintDrawer, setShowHintDrawer] = useState(false);
  const [mobileInstructionsOpen, setMobileInstructionsOpen] = useState(true);
  const [hintStage, setHintStage] = useState<0 | 1 | 2 | 3>(0);
  const [hintCounter, setHintCounter] = useState(0);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showMechanicIntro, setShowMechanicIntro] = useState(true);
  const [resetCounter, setResetCounter] = useState(0);
  const [statusText, setStatusText] = useState<string>('');
  const [feedback, setFeedback] = useState<{
    message: string;
    tone: 'info' | 'error' | 'success';
  } | null>(null);
  const [checklist, setChecklist] = useState<UniqueChecklistItem[]>([]);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [mode3D, setMode3D] = useState(false);

  const [wonStats, setWonStats] = useState<{ moves?: number; note?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [unlockedSpecial, setUnlockedSpecial] = useState(false);
  const [latestCompletedCount, setLatestCompletedCount] = useState<number>(
    sessionProgress?.completedCount ?? 0
  );

  const totalRequired = sessionProgress?.totalRequired ?? 5;
  const submittedForSlotRef = useRef<string>('');
  const lastExitSignalRef = useRef<number>(exitConfirmSignal ?? 0);

  const slotIdentity = `${resolvedGameId}:${slot?.slotIndex ?? 0}:${resolvedLevel}:${previewOnly ? 'p' : 'r'}`;

  useEffect(() => {
    setWonStats(null);
    setSaving(false);
    setSaveError(null);
    setSaveFeedback(null);
    setShowHintDrawer(false);
    setHintStage(0);
    setPaused(false);
    setShowExitConfirm(false);
    setMode3D(false);
    setStatusText('');
    setFeedback(null);
    setChecklist([]);
    setShowMechanicIntro(resolvedLevel === 1);
    setUnlockedSpecial(false);
    submittedForSlotRef.current = '';
  }, [slotIdentity, resolvedLevel]);

  // Show optional beginner tutorial once for first-time players on Level 1
  useEffect(() => {
    if (!settingsLoaded) return;
    if (
      tutorialAllowed &&
      resolvedLevel === 1 &&
      !hasSeenTutorial(blueprint.engine) &&
      !wonStats
    ) {
      setShowTutorial(true);
    }
  }, [settingsLoaded, tutorialAllowed, resolvedLevel, blueprint.engine, wonStats]);

  useEffect(() => {
    if (typeof sessionProgress?.completedCount === 'number') {
      setLatestCompletedCount(sessionProgress.completedCount);
    }
  }, [sessionProgress?.completedCount]);

  // Lock page scroll while game overlay is mounted
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Respond to parent back-button exit signals
  useEffect(() => {
    if (
      typeof exitConfirmSignal === 'number' &&
      exitConfirmSignal > lastExitSignalRef.current
    ) {
      lastExitSignalRef.current = exitConfirmSignal;
      if (wonStats || saveFeedback || previewOnly || slot?.status === 'Completed') {
        onClose();
      } else {
        setShowExitConfirm(true);
      }
    }
  }, [exitConfirmSignal, wonStats, saveFeedback, previewOnly, slot?.status, onClose]);

  const submitCompletion = useCallback(
    async (stats?: { moves?: number; note?: string }) => {
      if (previewOnly || !slot || !apiBasePath || !sessionKey) return;
      setSaving(true);
      setSaveError(null);
      try {
        const proof = computeStageCompletionToken(
          slot.gameId,
          slot.slotIndex,
          slot.levelNumber
        );
        const res = await apiRequest<{
          passed: boolean;
          feedback: string;
          session: CustomerMysterySession;
        }>(`${apiBasePath}/${slot.slotIndex}/complete-stage`, {
          method: 'POST',
          token: customerToken || undefined,
          body: {
            sessionKey,
            proof,
            engine: blueprint.engine,
            moves: stats?.moves,
            note: stats?.note,
          },
        });
        setSaveFeedback(res.feedback);
        setLatestCompletedCount(res.session.completedCount);
        setUnlockedSpecial(Boolean(res.session.unlockedSpecialPrice));
        onSessionUpdate?.(res.session);
      } catch (err) {
        setSaveError(
          err instanceof Error
            ? err.message
            : 'Could not save your level completion. Please tap Retry Save.'
        );
      } finally {
        setSaving(false);
      }
    },
    [previewOnly, slot, apiBasePath, sessionKey, customerToken, blueprint.engine, onSessionUpdate]
  );

  const handleEngineWin = useCallback(
    (stats?: { moves?: number; note?: string }) => {
      if (submittedForSlotRef.current === slotIdentity) return;
      submittedForSlotRef.current = slotIdentity;
      playWinFanfare(muted);
      setPaused(false);
      setWonStats(stats || {});
      if (!previewOnly && slot?.status !== 'Completed') {
        void submitCompletion(stats);
      } else if (!previewOnly && slot?.status === 'Completed') {
        setSaveFeedback(`Re-cleared ${blueprint.name} — Level ${resolvedLevel}/5!`);
      }
    },
    [slotIdentity, muted, previewOnly, slot?.status, submitCompletion, blueprint.name, resolvedLevel]
  );

  const handleFeedback = useCallback(
    (message: string, tone: 'info' | 'error' | 'success' = 'info') => {
      setFeedback({ message, tone });
    },
    []
  );

  const handleRequestExit = useCallback(() => {
    playClick(muted);
    if (previewOnly || wonStats || saveFeedback || slot?.status === 'Completed') {
      onClose();
      return;
    }
    setShowExitConfirm(true);
  }, [muted, previewOnly, wonStats, saveFeedback, slot?.status, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showExitConfirm) {
          setShowExitConfirm(false);
        } else if (showTutorial) {
          markTutorialSeen(blueprint.engine);
          setShowTutorial(false);
        } else if (paused) {
          setPaused(false);
        } else if (showHintDrawer) {
          setShowHintDrawer(false);
        } else if (!mode3D) {
          handleRequestExit();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showExitConfirm,
    showTutorial,
    paused,
    showHintDrawer,
    mode3D,
    blueprint.engine,
    handleRequestExit,
  ]);

  const handleReset = useCallback(() => {
    playClick(muted);
    setWonStats(null);
    setSaveError(null);
    setSaveFeedback(null);
    setPaused(false);
    setFeedback({ message: 'Level reset — try again with a fresh board!', tone: 'info' });
    submittedForSlotRef.current = '';
    setResetCounter((c) => c + 1);
  }, [muted]);

  // Progressive 3-stage Hint button handler
  const handleHintClick = useCallback(() => {
    if (!hintsAllowed) return;
    playClick(muted);
    if (!showHintDrawer) {
      setShowHintDrawer(true);
      if (hintStage === 0) {
        setHintStage(1);
        setHintCounter((c) => c + 1);
      }
      return;
    }
    if (hintStage < maxHints) {
      const next = (hintStage + 1) as 1 | 2 | 3;
      setHintStage(next);
      setHintCounter((c) => c + 1);
    } else {
      // Allow highlighting again inside the board without exceeding hint cap
      setHintCounter((c) => c + 1);
    }
  }, [hintsAllowed, muted, showHintDrawer, hintStage, maxHints]);

  const handleCloseTutorial = useCallback(() => {
    playClick(muted);
    markTutorialSeen(blueprint.engine);
    setShowTutorial(false);
  }, [muted, blueprint.engine]);

  const handleNextLevelClick = useCallback(() => {
    playClick(muted);
    if (previewOnly) {
      if (previewLevel < 5) {
        setPreviewLevel((lv) => (lv < 5 ? ((lv + 1) as 1 | 2 | 3 | 4 | 5) : lv));
      } else {
        setPreviewLevel(1);
      }
      return;
    }
    if (onNextSlot) {
      onNextSlot();
    } else {
      onClose();
    }
  }, [muted, previewOnly, previewLevel, onNextSlot, onClose]);

  const effectiveChecklist: UniqueChecklistItem[] = useMemo(() => {
    if (checklist.length > 0) return checklist;
    const isWon = wonStats !== null || (!previewOnly && slot?.status === 'Completed');
    return [
      { id: 'intro', label: 'Read the goal above', done: !showMechanicIntro || hintStage > 0 || isWon },
      { id: 'solve', label: levelMeta.title, done: isWon },
      {
        id: 'clear',
        label: `Clear Level ${resolvedLevel}/5`,
        done: isWon,
      },
    ];
  }, [checklist, wonStats, previewOnly, slot?.status, showMechanicIntro, hintStage, levelMeta.title, resolvedLevel]);

  if (mode3D && !previewOnly && slot && apiBasePath && sessionKey) {
    return (
      <div className="fixed inset-0 z-[120]">
        <Mystery3DViewport
          apiBasePath={apiBasePath}
          sessionKey={sessionKey}
          customerToken={customerToken}
          slot={slot}
          sessionProgress={{
            completedCount: latestCompletedCount,
            totalRequired,
          }}
          nextSlotTitle={nextSlotTitle}
          onSessionUpdate={(next) => {
            setLatestCompletedCount(next.completedCount);
            setUnlockedSpecial(Boolean(next.unlockedSpecialPrice));
            onSessionUpdate?.(next);
          }}
          onNextSlot={onNextSlot}
          exitConfirmSignal={exitConfirmSignal}
          onClose={() => setMode3D(false)}
        />
      </div>
    );
  }

  const theme = blueprint.theme;
  const isAlreadyCompleted = !previewOnly && slot?.status === 'Completed';
  const showVictory = wonStats !== null && (!saving || previewOnly);
  const hintsRemaining = Math.max(0, maxHints - hintStage);

  const stageNames: Record<1 | 2 | 3, string> = {
    1: 'Hint 1 · Small Clue',
    2: 'Hint 2 · Specific Guidance',
    3: 'Hint 3 · Step-by-Step',
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${blueprint.name} — Level ${resolvedLevel}`}
      className="fixed inset-0 z-[110] flex flex-col min-h-dvh max-h-dvh w-full overflow-hidden"
      style={{
        backgroundColor: theme.bg,
        color: theme.text,
      }}
    >
      {/* Top Location Header */}
      <header
        className="shrink-0 border-b px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2"
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
        }}
      >
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={handleRequestExit}
            aria-label="Exit game"
            className="min-h-[40px] min-w-[40px] px-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold border transition-opacity hover:opacity-85 cursor-pointer shrink-0"
            style={{
              borderColor: theme.border,
              color: theme.text,
              backgroundColor: 'rgba(0,0,0,0.22)',
            }}
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Exit</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-sm sm:text-base font-semibold tracking-wide truncate">
                {blueprint.name}
              </h2>
              <span
                className="text-[10px] font-bold uppercase tracking-[0.12em] px-1.5 py-0.5 border shrink-0"
                style={{
                  borderColor:
                    difficultyLabel === 'Very Easy' || difficultyLabel === 'Easy'
                      ? '#34D399'
                      : theme.accent,
                  color:
                    difficultyLabel === 'Very Easy' || difficultyLabel === 'Easy'
                      ? '#34D399'
                      : theme.accent,
                  backgroundColor: 'rgba(0,0,0,0.25)',
                }}
              >
                L{resolvedLevel}/5 · {difficultyLabel}
              </span>
              {previewOnly && (
                <span
                  className="text-[10px] font-semibold uppercase tracking-[0.1em] px-1.5 py-0.5 border shrink-0"
                  style={{ borderColor: theme.accentAlt, color: theme.accentAlt }}
                >
                  Practice
                </span>
              )}
            </div>
            <div
              className="text-[11px] truncate flex items-center gap-2"
              style={{ color: theme.muted }}
            >
              <span>{blueprint.mechanicLabel}</span>
              {statusText && (
                <>
                  <span aria-hidden="true">·</span>
                  <span style={{ color: theme.text }} className="font-medium truncate">
                    {statusText}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Action Bar */}
        <div className="flex items-center gap-1.5 shrink-0">
          {hintsAllowed && (
            <button
              type="button"
              onClick={handleHintClick}
              aria-label={`Hint (${hintsRemaining} left)`}
              aria-expanded={showHintDrawer}
              className="min-h-[40px] px-3 flex items-center gap-1.5 text-xs font-bold border-2 cursor-pointer transition-all"
              style={{
                borderColor: '#FACC15',
                color: showHintDrawer ? '#14110E' : '#FDE047',
                backgroundColor: showHintDrawer ? '#FACC15' : 'rgba(250,204,21,0.14)',
              }}
            >
              <Lightbulb className="w-4 h-4 shrink-0" />
              <span>HINT</span>
              <span className="font-mono-tabular text-[10px] opacity-90">
                {hintStage}/{maxHints}
              </span>
            </button>
          )}

          {tutorialAllowed && (
            <button
              type="button"
              onClick={() => {
                playClick(muted);
                setShowTutorial(true);
              }}
              aria-label="Open tutorial"
              className="min-h-[40px] px-2.5 flex items-center gap-1 text-xs font-semibold border cursor-pointer"
              style={{
                borderColor: theme.border,
                color: theme.text,
                backgroundColor: 'rgba(0,0,0,0.18)',
              }}
            >
              <BookOpen className="w-4 h-4" />
              <span className="hidden lg:inline">Guide</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              playClick(muted);
              setPaused((p) => !p);
            }}
            aria-label={paused ? 'Resume game' : 'Pause game'}
            className="min-h-[40px] px-2.5 flex items-center gap-1 text-xs font-semibold border cursor-pointer"
            style={{
              borderColor: paused ? theme.accent : theme.border,
              color: paused ? theme.accent : theme.text,
              backgroundColor: 'rgba(0,0,0,0.18)',
            }}
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            <span className="hidden md:inline">{paused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            aria-label="Retry / reset level"
            className="min-h-[40px] px-2.5 flex items-center gap-1 text-xs font-semibold border cursor-pointer"
            style={{
              borderColor: theme.border,
              color: theme.text,
              backgroundColor: 'rgba(0,0,0,0.18)',
            }}
          >
            <RotateCcw className="w-4 h-4" />
            <span className="hidden lg:inline">Retry</span>
          </button>

          {!previewOnly && slot && apiBasePath && sessionKey && (
            <button
              type="button"
              onClick={() => {
                playClick(muted);
                setMode3D(true);
              }}
              aria-label="Open 3D Room"
              className="hidden sm:flex min-h-[40px] px-2.5 items-center gap-1 text-xs font-semibold border cursor-pointer"
              style={{
                borderColor: theme.border,
                color: theme.accentAlt,
                backgroundColor: 'rgba(0,0,0,0.18)',
              }}
            >
              <Box className="w-4 h-4" />
              <span className="hidden md:inline">3D</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center border cursor-pointer"
            style={{
              borderColor: theme.border,
              color: theme.text,
              backgroundColor: 'rgba(0,0,0,0.18)',
            }}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Objective + Mission Checklist Strip */}
      <div
        className="shrink-0 border-b px-3 sm:px-5 py-2 flex flex-col gap-1.5 text-xs"
        style={{
          backgroundColor: 'rgba(0,0,0,0.22)',
          borderColor: theme.border,
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
          <div className="min-w-0">
            <span className="font-bold uppercase tracking-wider mr-2" style={{ color: theme.accent }}>
              {levelMeta.title}:
            </span>
            <span style={{ color: theme.text }}>{levelMeta.objective}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {previewOnly ? (
              ([1, 2, 3, 4, 5] as const).map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => {
                    playClick(muted);
                    setPreviewLevel(lv);
                  }}
                  className="min-h-[28px] px-2 text-[11px] font-bold border cursor-pointer"
                  style={{
                    borderColor: previewLevel === lv ? theme.accent : theme.border,
                    backgroundColor: previewLevel === lv ? theme.accent : 'transparent',
                    color: previewLevel === lv ? '#0A0F0D' : theme.muted,
                  }}
                >
                  L{lv}
                </button>
              ))
            ) : (
              <span
                className="text-[11px] font-mono-tabular font-semibold"
                style={{ color: theme.accentAlt }}
              >
                Progress: {latestCompletedCount}/{totalRequired} Levels
                {isAlreadyCompleted ? ' · Cleared' : ''}
              </span>
            )}
          </div>
        </div>

        {/* Live Mission Checklist */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          <span className="uppercase tracking-wider font-bold opacity-75">Mission:</span>
          {effectiveChecklist.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1 font-medium"
              style={{ color: item.done ? '#4ADE80' : theme.muted }}
            >
              {item.done ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
              ) : (
                <Circle className="w-3 h-3 shrink-0 opacity-70" />
              )}
              <span className={item.done ? 'line-through opacity-90' : ''}>{item.label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Progressive 3-Stage Hint Drawer */}
      {hintsAllowed && showHintDrawer && hintStage > 0 && (
        <div
          className="shrink-0 border-b-2 px-3 sm:px-5 py-3 space-y-2.5 text-xs"
          style={{
            backgroundColor: theme.surface,
            borderColor: '#FACC15',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[#FDE047]">
                  <Lightbulb className="w-3.5 h-3.5" />
                  {blueprint.name} — Level {resolvedLevel} Hints ({hintStage}/{maxHints})
                </span>
                <span className="text-[10px] px-1.5 py-0.5 border border-[#FACC15]/50 text-[#FDE047]">
                  Target Highlight Active
                </span>
                {!settings.global.hintAffectsReward && (
                  <span className="text-[10px] opacity-80" style={{ color: '#86EFAC' }}>
                    Free · No progress lost
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                {([1, 2, 3] as const)
                  .slice(0, maxHints)
                  .map((stage) => {
                    const unlocked = stage <= hintStage;
                    return (
                      <div
                        key={stage}
                        className="p-2.5 rounded-lg border text-xs space-y-1"
                        style={{
                          borderColor: unlocked ? '#FACC15' : theme.border,
                          backgroundColor: unlocked ? 'rgba(250,204,21,0.09)' : 'rgba(0,0,0,0.2)',
                          opacity: unlocked ? 1 : 0.65,
                        }}
                      >
                        <div className="font-bold text-[10px] uppercase tracking-wider text-[#FDE047]">
                          {stageNames[stage]}
                        </div>
                        {unlocked ? (
                          <p className="leading-relaxed" style={{ color: theme.text }}>
                            {threeHints[stage - 1]}
                          </p>
                        ) : (
                          <p className="italic" style={{ color: theme.muted }}>
                            Tap &ldquo;Next Hint&rdquo; if you still need help.
                          </p>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>

            <div className="flex flex-col gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowHintDrawer(false)}
                aria-label="Hide hints"
                className="p-1.5 border cursor-pointer"
                style={{ borderColor: theme.border, color: theme.muted }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px]" style={{ color: theme.muted }}>
              Controls: {blueprint.controlsSummary}
            </span>
            <div className="flex items-center gap-2">
              {hintStage < maxHints && (
                <button
                  type="button"
                  onClick={handleHintClick}
                  className="min-h-[34px] px-3 bg-[#FACC15] text-[#14110E] text-[11px] font-bold cursor-pointer"
                >
                  Reveal Hint {hintStage + 1} of {maxHints}
                </button>
              )}
              <button
                type="button"
                onClick={() => setHintCounter((c) => c + 1)}
                className="min-h-[34px] px-3 border border-[#FACC15]/60 text-[#FDE047] text-[11px] font-semibold cursor-pointer"
              >
                Re-Highlight Object
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Short New-Mechanic Beginner Intro Banner */}
      {showMechanicIntro && !showHintDrawer && (
        <div
          className="shrink-0 border-b px-3 sm:px-5 py-2 flex items-center justify-between gap-3 text-xs"
          style={{
            backgroundColor: 'rgba(16,185,129,0.12)',
            borderColor: 'rgba(52,211,153,0.45)',
          }}
        >
          <div className="min-w-0">
            <span className="font-bold text-[#6EE7B7] mr-1.5">
              {resolvedLevel === 1 ? 'Beginner Tip:' : 'Goal Tip:'}
            </span>
            <span>{engineProfile.mechanicIntro}</span>
            <span className="hidden sm:inline opacity-75 ml-2">({difficultyNote})</span>
          </div>
          <button
            type="button"
            onClick={() => setShowMechanicIntro(false)}
            aria-label="Dismiss tip"
            className="text-[#6EE7B7] text-[11px] font-semibold shrink-0 cursor-pointer"
          >
            Got it
          </button>
        </div>
      )}

      {/* Clear Feedback Banner + Retry on Mistakes */}
      {feedback && (
        <div
          className="shrink-0 border-b px-3 sm:px-5 py-2 flex items-center justify-between gap-3 text-xs"
          style={{
            backgroundColor:
              feedback.tone === 'error'
                ? 'rgba(225,29,72,0.18)'
                : feedback.tone === 'success'
                  ? 'rgba(16,185,129,0.16)'
                  : 'rgba(255,255,255,0.06)',
            borderColor:
              feedback.tone === 'error'
                ? 'rgba(251,113,133,0.5)'
                : feedback.tone === 'success'
                  ? 'rgba(52,211,153,0.5)'
                  : theme.border,
          }}
        >
          <span className="min-w-0">{feedback.message}</span>
          <div className="flex items-center gap-2 shrink-0">
            {feedback.tone === 'error' && (
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[30px] px-2.5 bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
              >
                Retry Level
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss feedback"
              className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Split Area: Simple English Instructions on LEFT (collapsible above on mobile) + Playable Game on RIGHT */}
      <main
        className={`relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 sm:px-5 sm:py-5 ${
          paused ? 'pointer-events-none select-none opacity-45' : ''
        }`}
      >
        <div className="w-full max-w-7xl mx-auto flex flex-col lg:flex-row gap-4 lg:gap-6 items-stretch lg:items-start">
          {/* LEFT SIDE: Level Instructions Panel */}
          <aside
            aria-label="Level instructions"
            className="w-full lg:w-[320px] xl:w-[345px] shrink-0 rounded-xl border-2 overflow-hidden shadow-lg"
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
            }}
          >
            {/* Panel Header (also mobile collapse toggle) */}
            <button
              type="button"
              onClick={() => setMobileInstructionsOpen((open) => !open)}
              aria-expanded={mobileInstructionsOpen}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left border-b lg:pointer-events-none cursor-pointer lg:cursor-default"
              style={{
                borderColor: theme.border,
                backgroundColor: 'rgba(0,0,0,0.22)',
              }}
            >
              <div className="min-w-0">
                <div
                  className="text-[10px] font-bold uppercase tracking-[0.14em]"
                  style={{
                    color:
                      difficultyLabel === 'Very Easy' || difficultyLabel === 'Easy'
                        ? '#34D399'
                        : theme.accent,
                  }}
                >
                  Level Instructions · {difficultyLabel}
                </div>
                <h3 className="font-display text-sm sm:text-base font-semibold leading-snug">
                  {instructionSheet.heading}
                </h3>
              </div>
              <ChevronDown
                className={`w-4 h-4 shrink-0 lg:hidden transition-transform duration-200 ${
                  mobileInstructionsOpen ? 'rotate-180' : ''
                }`}
                style={{ color: theme.accent }}
              />
            </button>

            {/* Panel Body (collapsible on mobile, always visible on desktop) */}
            <div
              className={`${mobileInstructionsOpen ? 'block' : 'hidden'} lg:block p-4 space-y-4 text-xs leading-relaxed`}
            >
              <div className="space-y-1">
                <div
                  className="text-[10px] font-bold uppercase tracking-wider"
                  style={{ color: theme.accent }}
                >
                  What You Need To Do
                </div>
                <p style={{ color: theme.text }}>{instructionSheet.whatToDo}</p>
              </div>

              <div className="space-y-1.5">
                <div
                  className="text-[10px] font-bold uppercase tracking-wider"
                  style={{ color: theme.accent }}
                >
                  How To Play
                </div>
                <ol className="space-y-1.5 list-decimal list-inside" style={{ color: theme.text }}>
                  {instructionSheet.steps.map((step, i) => (
                    <li key={i} className="leading-relaxed">
                      {step}
                    </li>
                  ))}
                </ol>
              </div>

              <div
                className="p-3 rounded-lg border space-y-1"
                style={{
                  borderColor: 'rgba(52,211,153,0.45)',
                  backgroundColor: 'rgba(16,185,129,0.10)',
                }}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#6EE7B7]">
                  Mission
                </div>
                <p className="font-medium" style={{ color: theme.text }}>
                  {instructionSheet.mission}
                </p>
              </div>

              <div className="space-y-1">
                <div
                  className="text-[10px] font-bold uppercase tracking-wider"
                  style={{ color: theme.accentAlt }}
                >
                  How To Complete
                </div>
                <p style={{ color: theme.muted }}>{instructionSheet.howToComplete}</p>
              </div>

              <div
                className="pt-2 border-t text-[11px] space-y-2.5"
                style={{ borderColor: theme.border }}
              >
                <div style={{ color: theme.muted }}>
                  <span className="font-semibold" style={{ color: theme.text }}>
                    Controls:{' '}
                  </span>
                  {instructionSheet.controlsNote}
                </div>

                {hintsAllowed && (
                  <button
                    type="button"
                    onClick={handleHintClick}
                    className="w-full min-h-[42px] px-3 flex items-center justify-center gap-2 text-xs font-bold border-2 rounded-lg cursor-pointer transition-all hover:opacity-95"
                    style={{
                      borderColor: '#FACC15',
                      color: showHintDrawer ? '#14110E' : '#FDE047',
                      backgroundColor: showHintDrawer ? '#FACC15' : 'rgba(250,204,21,0.14)',
                    }}
                  >
                    <Lightbulb className="w-4 h-4 shrink-0" />
                    <span>
                      {hintStage === 0
                        ? 'Need Help? Get HINT'
                        : hintStage < maxHints
                          ? `Show Next HINT (${hintStage}/${maxHints})`
                          : `Re-Highlight Object (${hintStage}/${maxHints})`}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </aside>

          {/* RIGHT SIDE: Actual Playable Game */}
          <div className="min-w-0 flex-1 w-full">
            <div className="w-full max-w-4xl mx-auto">
              {renderEngineForFamily(blueprint.engine, {
                blueprint,
                level: resolvedLevel,
                levelMeta,
                muted,
                resetCounter,
                hintCounter,
                hintStage,
                paused,
                onStatusChange: setStatusText,
                onFeedback: handleFeedback,
                onChecklistChange: setChecklist,
                onWin: handleEngineWin,
              })}
            </div>
          </div>
        </div>
      </main>

      {/* Optional First-Time Beginner Tutorial Modal */}
      {showTutorial && (
        <div className="fixed inset-0 z-[135] bg-black/80 flex items-center justify-center p-4">
          <div
            className="w-full max-w-md border-2 p-5 sm:p-6 space-y-4 shadow-2xl"
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.accent,
              color: theme.text,
            }}
          >
            <div className="space-y-1">
              <div
                className="text-[11px] font-bold uppercase tracking-[0.16em]"
                style={{ color: '#6EE7B7' }}
              >
                Quick Tutorial · {difficultyLabel}
              </div>
              <h3 className="font-display text-xl font-semibold">
                How to Play {blueprint.name}
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: theme.muted }}>
                {engineProfile.mechanicIntro}
              </p>
            </div>

            <div className="space-y-2.5">
              {engineProfile.tutorialSteps.map((step) => (
                <div
                  key={step.title}
                  className="p-3 rounded-lg border text-xs space-y-0.5"
                  style={{ borderColor: theme.border, backgroundColor: 'rgba(0,0,0,0.22)' }}
                >
                  <div className="font-bold" style={{ color: theme.accent }}>
                    {step.title}
                  </div>
                  <div className="leading-relaxed opacity-90">{step.body}</div>
                </div>
              ))}
            </div>

            <div className="text-[11px]" style={{ color: theme.muted }}>
              Stuck anytime? Tap the glowing <strong className="text-[#FDE047]">💡 HINT</strong> button for up to {maxHints} free step-by-step clues!
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleCloseTutorial}
                className="min-h-[42px] px-4 text-xs font-semibold border cursor-pointer"
                style={{ borderColor: theme.border, color: theme.text }}
              >
                Skip Tutorial
              </button>
              <button
                type="button"
                onClick={handleCloseTutorial}
                className="min-h-[42px] px-5 text-xs font-bold uppercase tracking-wider cursor-pointer"
                style={{ backgroundColor: theme.accent, color: '#0A0F0D' }}
              >
                Start Playing
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {paused && !showVictory && (
        <div className="fixed inset-0 z-[130] bg-black/75 flex items-center justify-center p-4">
          <div
            className="w-full max-w-sm border-2 p-6 space-y-4 shadow-2xl text-center"
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.accent,
              color: theme.text,
            }}
          >
            <Pause className="w-9 h-9 mx-auto" style={{ color: theme.accent }} />
            <div className="space-y-1">
              <h3 className="font-display text-2xl font-semibold">Game Paused</h3>
              <p className="text-xs" style={{ color: theme.muted }}>
                {blueprint.name} · Level {resolvedLevel}/5 ({difficultyLabel})
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  playClick(muted);
                  setPaused(false);
                }}
                className="w-full min-h-[44px] text-xs font-bold uppercase tracking-wider cursor-pointer"
                style={{ backgroundColor: theme.accent, color: '#0A0F0D' }}
              >
                Resume Level
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="w-full min-h-[42px] text-xs font-semibold border cursor-pointer"
                style={{ borderColor: theme.border, color: theme.text }}
              >
                Restart Level
              </button>
              {tutorialAllowed && (
                <button
                  type="button"
                  onClick={() => {
                    setPaused(false);
                    setShowTutorial(true);
                  }}
                  className="w-full min-h-[42px] text-xs font-semibold border cursor-pointer"
                  style={{ borderColor: theme.border, color: theme.accentAlt }}
                >
                  Open Tutorial
                </button>
              )}
              <button
                type="button"
                onClick={handleRequestExit}
                className="w-full min-h-[42px] text-xs font-semibold border cursor-pointer"
                style={{ borderColor: theme.border, color: theme.muted }}
              >
                Exit to Dress
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exit Confirmation Overlay */}
      {showExitConfirm && (
        <div className="fixed inset-0 z-[140] bg-black/75 flex items-center justify-center p-4">
          <div
            className="w-full max-w-sm border p-5 space-y-4 shadow-2xl"
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
              color: theme.text,
            }}
          >
            <div className="space-y-1.5">
              <h3 className="font-display text-lg font-semibold">Leave Level {resolvedLevel}?</h3>
              <p className="text-xs leading-relaxed" style={{ color: theme.muted }}>
                This level is not completed yet. Your already cleared levels and special unlock progress stay saved.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="min-h-[42px] px-4 text-xs font-semibold border cursor-pointer"
                style={{ borderColor: theme.border, color: theme.text }}
              >
                Keep Playing
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExitConfirm(false);
                  onClose();
                }}
                className="min-h-[42px] px-4 text-xs font-bold cursor-pointer"
                style={{ backgroundColor: theme.accent, color: '#0A0F0D' }}
              >
                Leave Level
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Saving Overlay */}
      {wonStats !== null && saving && (
        <div className="fixed inset-0 z-[140] bg-black/70 flex items-center justify-center p-4">
          <div
            className="w-full max-w-xs border p-5 flex flex-col items-center gap-3 text-center"
            style={{ backgroundColor: theme.surface, borderColor: theme.accent }}
          >
            <Loader2 className="w-7 h-7 animate-spin" style={{ color: theme.accent }} />
            <div className="font-display text-base font-semibold">Saving Level Victory…</div>
          </div>
        </div>
      )}

      {/* Victory / Level Cleared Overlay */}
      {showVictory && (
        <div className="fixed inset-0 z-[140] bg-black/75 flex items-center justify-center p-4">
          <div
            className="w-full max-w-md border-2 p-6 space-y-5 shadow-2xl text-center"
            style={{
              backgroundColor: theme.surface,
              borderColor: unlockedSpecial ? '#D4AF37' : theme.accent,
              color: theme.text,
            }}
          >
            <div className="flex flex-col items-center gap-2">
              {unlockedSpecial ? (
                <Sparkles className="w-10 h-10 text-[#D4AF37]" />
              ) : (
                <CheckCircle2 className="w-10 h-10" style={{ color: theme.accent }} />
              )}
              <div
                className="text-[11px] font-bold uppercase tracking-[0.18em]"
                style={{ color: unlockedSpecial ? '#D4AF37' : theme.accentAlt }}
              >
                {unlockedSpecial
                  ? 'All 5 Levels Complete'
                  : previewOnly
                    ? `Practice Level ${resolvedLevel} Cleared`
                    : `Level ${resolvedLevel}/5 Cleared`}
              </div>
              <h3 className="font-display text-2xl font-semibold">
                {unlockedSpecial ? 'Special Price Unlocked!' : levelMeta.title}
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: theme.muted }}>
                {saveFeedback ||
                  (wonStats?.note
                    ? wonStats.note
                    : `You solved ${blueprint.name} using ${blueprint.mechanicLabel}.`)}
              </p>
              {typeof wonStats?.moves === 'number' && (
                <div className="text-xs font-mono-tabular" style={{ color: theme.accentAlt }}>
                  Moves: {wonStats.moves}
                </div>
              )}
            </div>

            {saveError && (
              <div className="p-3 border border-rose-400/60 bg-rose-950/60 text-rose-100 text-xs space-y-2">
                <div>{saveError}</div>
                <button
                  type="button"
                  onClick={() => void submitCompletion(wonStats || {})}
                  className="min-h-[38px] px-4 bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Retry Save
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[44px] px-4 text-xs font-semibold border cursor-pointer"
                style={{ borderColor: theme.border, color: theme.text }}
              >
                Replay
              </button>

              {previewOnly ? (
                <button
                  type="button"
                  onClick={handleNextLevelClick}
                  className="min-h-[44px] px-5 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: theme.accent, color: '#0A0F0D' }}
                >
                  <span>{previewLevel < 5 ? `Next: Level ${previewLevel + 1}` : 'Back to Level 1'}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : unlockedSpecial || (!onNextSlot && resolvedLevel >= 5) ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-5 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: '#D4AF37', color: '#0A0F0D' }}
                >
                  <span>{unlockedSpecial ? 'Claim Special Price' : 'Back to Dress'}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : onNextSlot && !saveError ? (
                <button
                  type="button"
                  onClick={handleNextLevelClick}
                  className="min-h-[44px] px-5 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: theme.accent, color: '#0A0F0D' }}
                >
                  <span>{nextSlotTitle ? `Enter ${nextSlotTitle}` : 'Next Level'}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-5 text-xs font-bold uppercase tracking-wider cursor-pointer"
                  style={{ backgroundColor: theme.accent, color: '#0A0F0D' }}
                >
                  Done
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
