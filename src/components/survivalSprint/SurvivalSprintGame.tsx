import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Compass,
  Delete,
  Flame,
  Heart,
  KeyRound,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatFailReasonLabel,
  formatSprintClock,
  SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION,
  SURVIVAL_SPRINT_STAGES,
  type SurvivalSprintFailReason,
} from '../../shared/survivalSprint';
import { formatRevivesRemaining, formatSavedTimesText } from '../../shared/cartUnlock';
import { SurvivalSprintEngine } from './engine';
import type { SSGamePhase, SSHudState, SSSessionData } from './types';

export interface SurvivalSprintCompletePayload {
  collectiblesFound: number;
  stageReached: number;
  puzzleSolved: boolean;
  elapsedSec: number;
  rewardPointsEarned?: number;
}

interface SurvivalSprintGameProps {
  session: SSSessionData;
  embeddedMode?: 'cart' | 'catalog' | 'admin_preview';
  serverNowOffsetMs?: number;
  onCompleteSession: (
    session: SSSessionData,
    meta: SurvivalSprintCompletePayload
  ) => Promise<{ ok: boolean; rewardPointsEarned?: number; message?: string } | void>;
  onFailSession: (
    session: SSSessionData,
    reason: SurvivalSprintFailReason,
    meta: { collectiblesFound: number; stageReached: number; puzzleSolved: boolean; elapsedSec: number }
  ) => Promise<void> | void;
  onReviveSession?: (session: SSSessionData) => Promise<{
    ok: boolean;
    expired?: boolean;
    reviveLimitReached?: boolean;
    error?: string;
    reviveCount?: number;
    maxRevives?: number;
    revivesRemaining?: number;
  }>;
  onRetry?: () => void;
  onNextLevel?: (nextLevelNumber: number) => void;
  onExit: (context?: { phase: SSGamePhase; failReason: SurvivalSprintFailReason | null }) => void;
  onGameReady?: () => void | Promise<unknown>;
  onLaunchError?: (message: string) => void;
}

const INITIAL_HUD = (session: SSSessionData): SSHudState => ({
  phase: 'intro',
  introProgress: 0,
  levelNumber: session.level.levelNumber,
  levelTitle: session.level.title,
  difficulty: session.level.difficulty,
  stage: 1,
  stageName: SURVIVAL_SPRINT_STAGES[0].name,
  objectiveText: SURVIVAL_SPRINT_STAGES[0].objective,
  hp: 100,
  maxHp: 100,
  remainingSec: session.timeLimitSec,
  elapsedSec: 0,
  collectibles: [false, false, false, false, false],
  collectiblesCount: 0,
  hasHiddenKey: false,
  trapConsoleActivated: false,
  trapTimerSec: 0,
  doorUnlocked: false,
  checkpointReached: 1,
  completionPct: 0,
  interactPrompt: null,
  statusBanner: null,
  damageFlash: 0,
  failReason: null,
  isSprinting: false,
  isGrounded: true,
  muted: false,
  playerZ: 0,
  exitZ: -170,
  discoveredDigits: [null, null, null, null],
});

const DIFFICULTY_TONE: Record<string, string> = {
  Hard: 'text-amber-300 border-amber-400/40 bg-amber-500/15',
  'Very Hard': 'text-orange-300 border-orange-400/40 bg-orange-500/15',
  Expert: 'text-rose-300 border-rose-400/40 bg-rose-500/15',
  Extreme: 'text-red-300 border-red-400/40 bg-red-500/15',
  Nightmare: 'text-fuchsia-300 border-fuchsia-400/40 bg-fuchsia-500/15',
};

export const SurvivalSprintGame: React.FC<SurvivalSprintGameProps> = ({
  session,
  embeddedMode = 'catalog',
  serverNowOffsetMs = 0,
  onCompleteSession,
  onFailSession,
  onReviveSession,
  onRetry,
  onNextLevel,
  onExit,
  onGameReady,
  onLaunchError,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SurvivalSprintEngine | null>(null);
  const settledRef = useRef(false);
  const reviveToastTimerRef = useRef<number | null>(null);
  const onGameReadyRef = useRef(onGameReady);
  onGameReadyRef.current = onGameReady;
  const onLaunchErrorRef = useRef(onLaunchError);
  onLaunchErrorRef.current = onLaunchError;
  const [launchError, setLaunchError] = useState<string | null>(null);

  const [hud, setHud] = useState<SSHudState>(() => INITIAL_HUD(session));
  const [phase, setPhase] = useState<SSGamePhase>('intro');
  const [keypadValue, setKeypadValue] = useState('');
  const [keypadError, setKeypadError] = useState<string | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [winSaving, setWinSaving] = useState(false);
  const [winPoints, setWinPoints] = useState<number>(session.level.rewardPoints);
  const [winMessage, setWinMessage] = useState<string | null>(null);
  const maxRevives = session.maxRevives ?? SURVIVAL_SPRINT_MAX_REVIVES_PER_SESSION;
  const [reviveCount, setReviveCount] = useState<number>(session.reviveCount ?? 0);
  const [reviving, setReviving] = useState(false);
  const [reviveError, setReviveError] = useState<string | null>(null);
  const [reviveToast, setReviveToast] = useState<{ count: number; remainingText: string } | null>(null);

  // Mobile joystick state
  const joyOriginRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const camTouchRef = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    setIsTouchDevice(
      typeof window !== 'undefined' &&
        ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 900)
    );
  }, []);

  useEffect(() => {
    settledRef.current = false;
    setHud(INITIAL_HUD(session));
    setPhase('intro');
    setKeypadValue('');
    setKeypadError(null);
    setConfirmExit(false);
    setWinSaving(false);
    setWinPoints(session.level.rewardPoints);
    setWinMessage(null);
    setLaunchError(null);

    const el = containerRef.current;
    if (!el) return;

    let engine: SurvivalSprintEngine;
    try {
      engine = new SurvivalSprintEngine(el, session, serverNowOffsetMs, {
        onHudUpdate: (nextHud) => setHud(nextHud),
        onPhaseChange: (nextPhase) => setPhase(nextPhase),
        onWin: (meta) => {
          if (settledRef.current) return;
          settledRef.current = true;
          setWinSaving(true);
          Promise.resolve(onCompleteSession(session, meta))
            .then((res) => {
              if (res && typeof res.rewardPointsEarned === 'number') {
                setWinPoints(res.rewardPointsEarned);
              }
              if (res && res.message) {
                setWinMessage(res.message);
              }
            })
            .catch(() => {
              setWinMessage('Mission completed. Return to refresh your reward status.');
            })
            .finally(() => setWinSaving(false));
        },
        onFail: (reason, meta) => {
          if (settledRef.current) return;
          settledRef.current = true;
          Promise.resolve(onFailSession(session, reason, meta)).catch(() => {});
        },
        onCodeResult: (ok, msg) => {
          if (!ok) {
            setKeypadError(msg);
            setKeypadValue('');
          } else {
            setKeypadError(null);
            setKeypadValue('');
          }
        },
      });
    } catch {
      const msg =
        '3D WebGL could not initialize on this device. Please try another browser or enable hardware acceleration.';
      setLaunchError(msg);
      onLaunchErrorRef.current?.(msg);
      return;
    }

    engineRef.current = engine;
    void onGameReadyRef.current?.();
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [session.sessionId, serverNowOffsetMs]);

  useEffect(() => {
    if (session.expiresAt) {
      engineRef.current?.syncServerExpiresAt(session.expiresAt);
    }
  }, [session.expiresAt]);

  useEffect(() => {
    setReviveCount(session.reviveCount ?? 0);
    setReviveError(null);
  }, [session.sessionId, session.reviveCount]);

  useEffect(() => {
    return () => {
      if (reviveToastTimerRef.current !== null) {
        window.clearTimeout(reviveToastTimerRef.current);
      }
    };
  }, []);

  const handleReviveClick = async () => {
    if (!onReviveSession || reviving) return;
    if (reviveCount >= maxRevives) {
      setReviveError('No revives remaining.');
      return;
    }
    if (hud.remainingSec <= 0) {
      setReviveError('Time limit expired (7:00).');
      return;
    }
    setReviving(true);
    setReviveError(null);
    try {
      const res = await onReviveSession(session);
      if (!res.ok) {
        if (typeof res.reviveCount === 'number') {
          setReviveCount(res.reviveCount);
        }
        setReviveError(res.error || 'Unable to revive right now.');
        return;
      }
      const nextCount = typeof res.reviveCount === 'number' ? res.reviveCount : reviveCount + 1;
      setReviveCount(nextCount);
      settledRef.current = false;
      setReviveToast({
        count: nextCount,
        remainingText: formatRevivesRemaining(nextCount, maxRevives),
      });
      if (reviveToastTimerRef.current !== null) {
        window.clearTimeout(reviveToastTimerRef.current);
      }
      reviveToastTimerRef.current = window.setTimeout(() => {
        setReviveToast(null);
        reviveToastTimerRef.current = null;
      }, 2700);
      engineRef.current?.reviveInSession();
    } catch {
      setReviveError('Connection error while reviving. Please try again.');
    } finally {
      setReviving(false);
    }
  };

  const handleExitClick = () => {
    if (phase === 'won' || phase === 'failed' || embeddedMode === 'admin_preview') {
      onExit({ phase, failReason: hud.failReason });
      return;
    }
    setConfirmExit(true);
  };

  const handleConfirmAbandon = () => {
    if (!settledRef.current && engineRef.current) {
      settledRef.current = true;
      const snap = engineRef.current.getProgressSnapshot();
      Promise.resolve(onFailSession(session, 'abandoned', snap)).catch(() => {});
    }
    onExit({ phase: 'failed', failReason: 'abandoned' });
  };

  const handleDigit = (d: string) => {
    setKeypadError(null);
    setKeypadValue((prev) => (prev.length >= 4 ? prev : prev + d));
  };

  const handleSubmitKeypad = () => {
    if (keypadValue.length !== 4) {
      setKeypadError('Enter all 4 digits from the lit wall plaques.');
      return;
    }
    engineRef.current?.submitDoorCode(keypadValue);
  };

  // Virtual joystick touch handlers
  const onJoyStart = (e: React.TouchEvent) => {
    const t = e.changedTouches[0];
    if (!t) return;
    joyOriginRef.current = { id: t.identifier, x: t.clientX, y: t.clientY };
    setJoyKnob({ x: 0, y: 0 });
  };
  const onJoyMove = (e: React.TouchEvent) => {
    const o = joyOriginRef.current;
    if (!o) return;
    const t = Array.from(e.changedTouches).find((x) => x.identifier === o.id);
    if (!t) return;
    const maxR = 42;
    let dx = t.clientX - o.x;
    let dy = t.clientY - o.y;
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    engineRef.current?.setInputState({ moveX: dx / maxR, moveY: -dy / maxR });
  };
  const onJoyEnd = () => {
    joyOriginRef.current = null;
    setJoyKnob({ x: 0, y: 0 });
    engineRef.current?.setInputState({ moveX: 0, moveY: 0 });
  };

  // Camera drag touch handlers
  const onCamTouchStart = (e: React.TouchEvent) => {
    const t = e.changedTouches[0];
    if (!t) return;
    camTouchRef.current = { id: t.identifier, x: t.clientX, y: t.clientY };
  };
  const onCamTouchMove = (e: React.TouchEvent) => {
    const prev = camTouchRef.current;
    if (!prev) return;
    const t = Array.from(e.changedTouches).find((x) => x.identifier === prev.id);
    if (!t) return;
    const dx = t.clientX - prev.x;
    const dy = t.clientY - prev.y;
    camTouchRef.current = { id: t.identifier, x: t.clientX, y: t.clientY };
    engineRef.current?.rotateCameraByDelta(dx, dy);
  };
  const onCamTouchEnd = () => {
    camTouchRef.current = null;
  };

  const lowTime = hud.remainingSec <= 60;
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const diffTone = DIFFICULTY_TONE[hud.difficulty] || DIFFICULTY_TONE.Hard;

  if (launchError) {
    return (
      <div className="fixed inset-0 z-[100] bg-[#0a0c10] text-stone-100 flex items-center justify-center p-6">
        <div className="max-w-md border border-stone-700 bg-[#12151c] rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-semibold">3D Game Unavailable</h2>
          <p className="text-xs text-stone-300 leading-relaxed">{launchError}</p>
          <button
            type="button"
            onClick={() => onExit({ phase: 'failed', failReason: null })}
            className="px-4 py-2 rounded-lg bg-[#8C1D2F] text-white text-xs font-semibold uppercase tracking-wider cursor-pointer"
          >
            Back to Cart
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[100] bg-[#0a0c10] text-stone-100 select-none overflow-hidden"
      style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
    >
      {/* Isolated WebGL viewport */}
      <div ref={containerRef} className="absolute inset-0 w-full h-full" />

      {/* Subtle red hit vignette (no backdrop blur over WebGL) */}
      {hud.damageFlash > 0.02 && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            boxShadow: `inset 0 0 110px rgba(239,68,68,${(hud.damageFlash * 0.65).toFixed(2)})`,
          }}
        />
      )}

      {/* Touch camera drag surface when playing on mobile */}
      {isTouchDevice && phase === 'playing' && (
        <div
          className="absolute right-0 top-16 bottom-36 w-1/2 z-10 touch-none"
          onTouchStart={onCamTouchStart}
          onTouchMove={onCamTouchMove}
          onTouchEnd={onCamTouchEnd}
          onTouchCancel={onCamTouchEnd}
        />
      )}

      {/* TOP HUD BAR (visible during play/keypad) */}
      {(phase === 'playing' || phase === 'keypad') && (
        <div className="pointer-events-none absolute top-0 left-0 right-0 z-20 p-3 sm:p-4 flex flex-wrap items-start justify-between gap-2">
          {/* Left: Stage + Level + HP */}
          <div className="pointer-events-auto flex flex-col gap-1.5 bg-[#0c0f15]/90 border border-stone-700/80 rounded-lg px-3 py-2 min-w-[210px] sm:min-w-[250px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                <Flame className="w-3.5 h-3.5" />
                <span>LVL {hud.levelNumber}</span>
                <span className="text-stone-500">·</span>
                <span className="text-stone-200 truncate max-w-[125px]">{hud.levelTitle}</span>
              </div>
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${diffTone}`}>
                {hud.difficulty}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Heart className={`w-3.5 h-3.5 shrink-0 ${hpPct > 35 ? 'text-emerald-400' : 'text-red-400'}`} />
              <div className="flex-1 h-2 bg-stone-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${hpPct > 35 ? 'bg-emerald-500' : 'bg-red-500'}`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <span className="text-[11px] font-mono tabular-nums text-stone-200 w-9 text-right">
                {hud.hp}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] text-stone-400">
              <span className="flex items-center gap-1">
                <Compass className="w-3 h-3 text-amber-400" />
                Stage {hud.stage}/5 · <span className="text-stone-200">{hud.stageName}</span>
              </span>
              <span className="font-mono tabular-nums text-stone-300">{hud.completionPct}%</span>
            </div>
          </div>

          {/* Center: Exact Server-Synced Countdown Clock */}
          <div
            className={`pointer-events-auto flex items-center gap-2 rounded-lg border px-4 py-2 ${
              lowTime
                ? 'bg-red-950/90 border-red-500/80 text-red-200'
                : 'bg-[#0c0f15]/90 border-amber-500/40 text-amber-200'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <div className="flex flex-col leading-none">
              <span className="text-[9px] uppercase tracking-widest opacity-80">
                REVIVES: {reviveCount}/{maxRevives}
              </span>
              <span className="text-xl sm:text-2xl font-mono font-bold tabular-nums tracking-wider">
                {formatSprintClock(hud.remainingSec)}
              </span>
            </div>
          </div>

          {/* Right: 5 Relics + CP + Audio/Exit */}
          <div className="pointer-events-auto flex items-center gap-2 bg-[#0c0f15]/90 border border-stone-700/80 rounded-lg px-3 py-2">
            <div className="flex flex-col gap-1 mr-1">
              <div className="flex items-center gap-1">
                {hud.collectibles.map((got, idx) => (
                  <span
                    key={idx}
                    title={`Relic ${idx + 1}`}
                    className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center text-[9px] ${
                      got
                        ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                        : 'bg-stone-900 border-stone-600 text-stone-600'
                    }`}
                  >
                    {got ? '✓' : ''}
                  </span>
                ))}
              </div>
              <div className="flex items-center justify-between text-[10px] text-stone-400 font-mono tabular-nums">
                <span>RELICS {hud.collectiblesCount}/5</span>
                <span>CP {hud.checkpointReached}</span>
              </div>
            </div>

            {hud.hasHiddenKey && (
              <div
                className="flex items-center gap-1 px-1.5 py-1 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[10px] font-semibold"
                title="Vault Key collected"
              >
                <KeyRound className="w-3 h-3" />
              </div>
            )}

            <button
              type="button"
              onClick={() => engineRef.current?.setMuted(!hud.muted)}
              className="p-1.5 rounded border border-stone-700 hover:border-stone-500 bg-stone-900/90 text-stone-200 cursor-pointer"
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleExitClick}
              className="p-1.5 rounded border border-stone-700 hover:border-red-500/70 bg-stone-900/90 text-stone-200 hover:text-red-300 cursor-pointer"
              aria-label="Exit mission"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Stage 4 Trap Console Timer Badge */}
      {phase === 'playing' && hud.trapTimerSec > 0.1 && (
        <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-20 bg-amber-500/90 text-stone-950 font-mono font-bold text-xs px-3 py-1 rounded-full tracking-wide">
          TRAP GATE OPEN · {Math.ceil(hud.trapTimerSec)}s
        </div>
      )}

      {/* Status Event Banner */}
      {phase === 'playing' && hud.statusBanner && !reviveToast && (
        <div className="pointer-events-none absolute top-32 sm:top-24 left-1/2 -translate-x-1/2 z-20 bg-[#0c0f15]/92 border border-amber-400/50 text-amber-200 text-xs sm:text-sm font-medium px-4 py-1.5 rounded-md whitespace-nowrap">
          {hud.statusBanner}
        </div>
      )}

      {/* Animated Revive Celebration Toast */}
      {phase === 'playing' && reviveToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="revive-saved-toast"
          className="zenze-revive-pop pointer-events-none absolute top-28 sm:top-24 left-1/2 z-30 rounded-xl border border-emerald-400/70 bg-[#081711]/95 px-6 py-3 text-center shadow-lg"
        >
          <p className="text-sm sm:text-base font-extrabold tracking-[0.14em] uppercase text-emerald-300">
            YOU SAVED YOURSELF!
          </p>
          <p className="mt-0.5 text-xs sm:text-sm font-semibold text-white">
            {formatSavedTimesText(reviveToast.count)}
          </p>
          <p className="mt-0.5 text-[11px] font-mono text-emerald-200/90">
            REVIVES: {reviveToast.count}/{maxRevives} — {reviveToast.remainingText}
          </p>
        </div>
      )}

      {/* Bottom Objective + Interact Prompt (Desktop) */}
      {phase === 'playing' && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 max-w-[92vw]">
          {hud.interactPrompt && (
            <button
              type="button"
              onClick={() => engineRef.current?.triggerInteract()}
              className="pointer-events-auto flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-400 text-stone-950 font-semibold text-xs sm:text-sm shadow-lg cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{hud.interactPrompt}</span>
            </button>
          )}
          <div className="bg-[#0c0f15]/88 border border-stone-700/75 rounded-lg px-3.5 py-1.5 text-center">
            <p className="text-[11px] sm:text-xs text-stone-200">{hud.objectiveText}</p>
            {!isTouchDevice && (
              <p className="text-[10px] text-stone-400 mt-0.5 font-mono">
                WASD Move · Shift Sprint · Space Jump · E Interact · Drag Mouse Look
              </p>
            )}
          </div>
        </div>
      )}

      {/* MOBILE TOUCH CONTROLS */}
      {isTouchDevice && phase === 'playing' && (
        <>
          <div
            className="absolute bottom-6 left-5 z-30 w-28 h-28 rounded-full border border-stone-500/70 bg-stone-900/55 flex items-center justify-center touch-none"
            onTouchStart={onJoyStart}
            onTouchMove={onJoyMove}
            onTouchEnd={onJoyEnd}
            onTouchCancel={onJoyEnd}
          >
            <div
              className="w-11 h-11 rounded-full bg-amber-400/90 border border-amber-200"
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
            />
          </div>

          <div className="absolute bottom-6 right-5 z-30 flex flex-col gap-2.5 items-end">
            <div className="flex gap-2.5">
              <button
                type="button"
                onTouchStart={(e) => {
                  e.preventDefault();
                  engineRef.current?.setInputState({ sprint: true });
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  engineRef.current?.setInputState({ sprint: false });
                }}
                className="w-14 h-14 rounded-full bg-stone-900/80 border border-stone-500 text-stone-100 text-[10px] font-bold uppercase tracking-wider active:bg-amber-500 active:text-stone-950"
              >
                Sprint
              </button>
              <button
                type="button"
                onTouchStart={(e) => {
                  e.preventDefault();
                  engineRef.current?.setInputState({ interact: true });
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  engineRef.current?.setInputState({ interact: false });
                }}
                className="w-14 h-14 rounded-full bg-stone-900/80 border border-amber-400/70 text-amber-200 text-[10px] font-bold uppercase tracking-wider active:bg-amber-400 active:text-stone-950"
              >
                Use
              </button>
            </div>
            <button
              type="button"
              onTouchStart={(e) => {
                e.preventDefault();
                engineRef.current?.setInputState({ jump: true });
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                engineRef.current?.setInputState({ jump: false });
              }}
              className="w-20 h-20 rounded-full bg-amber-400/90 border-2 border-amber-200 text-stone-950 text-xs font-extrabold uppercase tracking-wider active:scale-95"
            >
              Jump
            </button>
          </div>
        </>
      )}

      {/* CINEMATIC INTRO OVERLAY */}
      {phase === 'intro' && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-end pb-12 px-4 bg-gradient-to-t from-[#090b0f]/95 via-transparent to-[#090b0f]/60">
          <div className="max-w-xl w-full bg-[#0e1118]/92 border border-amber-500/40 rounded-xl p-5 sm:p-6 text-center">
            <div className="flex items-center justify-center gap-2 text-xs uppercase tracking-[0.2em] text-amber-300 font-semibold">
              <Flame className="w-4 h-4" />
              <span>Survival Sprint · Level {session.level.levelNumber}</span>
            </div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-stone-50">
              {session.level.title}
            </h1>
            <div className="mt-2 flex items-center justify-center gap-2 flex-wrap">
              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${diffTone}`}>
                {session.level.difficulty}
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded border border-stone-600 bg-stone-800/80 text-stone-200 font-mono tabular-nums">
                {formatSprintClock(session.timeLimitSec)} Countdown
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded border border-red-500/40 bg-red-500/10 text-red-300 font-semibold">
                1 Life · No Pause
              </span>
              {session.isAdminPreview && (
                <span className="text-[11px] px-2 py-0.5 rounded border border-sky-500/40 bg-sky-500/10 text-sky-300 font-semibold">
                  Admin Test Preview
                </span>
              )}
            </div>
            <p className="mt-3 text-xs sm:text-sm text-stone-300 leading-relaxed">
              Clear all 5 stages: Extreme Run, Precision Parkour, collect 5 hidden relics, disarm the
              timed Trap Console, and crack the 4-digit Escape Door code before time runs out.
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.skipIntro()}
                className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Run</span>
              </button>
              <button
                type="button"
                onClick={() => onExit({ phase: hud.phase, failReason: hud.failReason })}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-stone-600 hover:border-stone-400 text-stone-200 text-sm cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Exit</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STAGE 5 DOOR CODE KEYPAD MODAL */}
      {phase === 'keypad' && (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-black/65">
          <div className="w-full max-w-xs bg-[#0f131b] border border-amber-500/45 rounded-xl p-5 text-center">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs uppercase tracking-widest text-amber-300 font-semibold">
                Escape Door Code
              </span>
              <button
                type="button"
                onClick={() => engineRef.current?.closeKeypad()}
                className="p-1 text-stone-400 hover:text-stone-100 cursor-pointer"
                aria-label="Close keypad"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-stone-400 mb-3">
              Inspect the 4 glowing wall plaques in the Stage 5 lobby to read digits 1–4.
            </p>
            <div className="flex items-center justify-center gap-2 mb-3">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="w-12 h-14 rounded-lg bg-stone-950 border border-stone-600 flex flex-col items-center justify-center"
                >
                  <span className="text-2xl font-mono font-bold text-amber-300">
                    {keypadValue[idx] ?? '·'}
                  </span>
                  {hud.discoveredDigits[idx] && (
                    <span className="text-[9px] text-emerald-400 font-mono">
                      seen: {hud.discoveredDigits[idx]}
                    </span>
                  )}
                </div>
              ))}
            </div>
            {keypadError && <p className="text-xs text-red-400 mb-2">{keypadError}</p>}
            <div className="grid grid-cols-3 gap-2 mb-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleDigit(d)}
                  className="h-11 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-100 font-mono font-bold text-lg cursor-pointer"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setKeypadError(null);
                  setKeypadValue('');
                }}
                className="h-11 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer"
              >
                CLR
              </button>
              <button
                type="button"
                onClick={() => handleDigit('0')}
                className="h-11 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-100 font-mono font-bold text-lg cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => setKeypadValue((v) => v.slice(0, -1))}
                className="h-11 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 flex items-center justify-center cursor-pointer"
                aria-label="Backspace"
              >
                <Delete className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={handleSubmitKeypad}
              className="w-full py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-bold text-sm cursor-pointer"
            >
              Unlock Blast Door
            </button>
          </div>
        </div>
      )}

      {/* CONFIRM EXIT DIALOG (since leaving ends your single life) */}
      {confirmExit && (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="w-full max-w-sm bg-[#0f131b] border border-red-500/45 rounded-xl p-5 text-center">
            <ShieldAlert className="w-8 h-8 text-red-400 mx-auto mb-2" />
            <h2 className="text-lg font-bold text-stone-100">Abandon Active Sprint?</h2>
            <p className="mt-2 text-xs text-stone-300">
              Survival Sprint is one-life with no pause. Exiting now marks this attempt as failed and
              awards no rewards.
            </p>
            <div className="mt-5 flex gap-2.5 justify-center">
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="px-4 py-2 rounded-lg bg-amber-400 text-stone-950 font-semibold text-xs cursor-pointer"
              >
                Keep Running
              </button>
              <button
                type="button"
                onClick={handleConfirmAbandon}
                className="px-4 py-2 rounded-lg border border-red-500/60 text-red-300 hover:bg-red-500/15 font-semibold text-xs cursor-pointer"
              >
                Abandon Run
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CINEMATIC FAILURE / TIMEOUT SCREEN */}
      {phase === 'failed' && (() => {
        const isCartTimeout = embeddedMode === 'cart' && hud.failReason === 'timeout';
        const isRevivableReason =
          hud.failReason === 'fell_into_void' ||
          hud.failReason === 'death_zone' ||
          hud.failReason === 'health_zero';
        const canShowRevive =
          Boolean(onReviveSession) &&
          embeddedMode !== 'admin_preview' &&
          !isCartTimeout &&
          isRevivableReason &&
          hud.remainingSec > 0;
        const revivesExhausted = reviveCount >= maxRevives;
        return (
          <div className={`absolute inset-0 z-40 flex items-center justify-center p-4 ${isCartTimeout ? 'bg-[#0f0c06]/88' : 'bg-[#120708]/88'}`}>
            <div
              className={`w-full max-w-md rounded-xl p-6 text-center border ${
                isCartTimeout
                  ? 'bg-[#14110b] border-amber-400/60'
                  : 'bg-[#120c0e] border-red-500/50'
              }`}
            >
              {isCartTimeout ? (
                <Award className="w-11 h-11 text-amber-300 mx-auto mb-2" />
              ) : (
                <ShieldAlert className="w-11 h-11 text-red-400 mx-auto mb-2" />
              )}
              <p
                className={`text-[11px] uppercase tracking-[0.22em] font-semibold ${
                  isCartTimeout ? 'text-amber-300' : 'text-red-400'
                }`}
              >
                {isCartTimeout
                  ? 'SURVIVAL SPRINT · 7:00 Complete'
                  : `REVIVES: ${reviveCount}/${maxRevives} · ${formatRevivesRemaining(reviveCount, maxRevives)}`}
              </p>
              <h2 className="mt-1 text-2xl font-bold text-stone-50">
                {isCartTimeout ? 'YOUR GAME TIME IS COMPLETE!' : formatFailReasonLabel(hud.failReason)}
              </h2>
              <p className="mt-1.5 text-xs text-stone-300">
                {isCartTimeout
                  ? 'Your effort deserves a reward. Open your reward note to apply your offer at checkout.'
                  : `Level ${hud.levelNumber} — ${hud.levelTitle} (${hud.difficulty})`}
              </p>

              <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                <div className="bg-stone-950/75 border border-stone-800 rounded-lg p-2.5">
                  <span className="block text-[10px] uppercase text-stone-400">Stage</span>
                  <span className="text-lg font-mono font-bold text-stone-100">{hud.checkpointReached}/5</span>
                </div>
                <div className="bg-stone-950/75 border border-stone-800 rounded-lg p-2.5">
                  <span className="block text-[10px] uppercase text-stone-400">Relics</span>
                  <span className="text-lg font-mono font-bold text-amber-300">{hud.collectiblesCount}/5</span>
                </div>
                <div className="bg-stone-950/75 border border-stone-800 rounded-lg p-2.5">
                  <span className="block text-[10px] uppercase text-stone-400">Time</span>
                  <span className="text-lg font-mono font-bold text-stone-100">
                    {formatSprintClock(hud.elapsedSec)}
                  </span>
                </div>
              </div>

              {reviveError && (
                <p className="mt-3 text-xs font-semibold text-red-300">{reviveError}</p>
              )}

              {canShowRevive && (
                <p className="mt-3 text-[11px] text-amber-200/90">
                  Reviving inside this session uses 1 revive (no extra daily attempt) and keeps the live 7:00 timer running.
                </p>
              )}

              <div className="mt-5 flex flex-col sm:flex-row gap-2.5 justify-center">
                {canShowRevive && (
                  <button
                    type="button"
                    data-testid="ss-revive-btn"
                    onClick={() => void handleReviveClick()}
                    disabled={reviving || revivesExhausted}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-bold text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>
                      {revivesExhausted
                        ? 'No revives remaining.'
                        : reviving
                          ? 'Reviving…'
                          : `Revive (${maxRevives - reviveCount} left)`}
                    </span>
                  </button>
                )}
                {!isCartTimeout && !canShowRevive && onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-sm cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Retry (Fresh 7:00)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onExit({ phase: 'failed', failReason: hud.failReason })}
                  className={`flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-bold text-sm cursor-pointer ${
                    isCartTimeout
                      ? 'bg-amber-400 hover:bg-amber-300 text-stone-950'
                      : 'border border-stone-600 hover:border-stone-400 text-stone-200'
                  }`}
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{isCartTimeout ? 'View Reward Offer' : embeddedMode === 'cart' ? 'Return to Cart' : 'Exit'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* CINEMATIC VICTORY SCREEN */}
      {phase === 'won' && (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-[#07110d]/88">
          <div className="w-full max-w-md bg-[#0b1411] border border-emerald-500/50 rounded-xl p-6 text-center">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-2" />
            <p className="text-[11px] uppercase tracking-[0.22em] text-emerald-400 font-semibold">
              Mission Cleared
            </p>
            <h2 className="mt-1 text-2xl font-bold text-stone-50">
              Level {hud.levelNumber} Complete
            </h2>
            <p className="mt-1 text-xs text-stone-400">
              {hud.levelTitle} · {hud.difficulty}
            </p>

            <div className="mt-5 grid grid-cols-3 gap-2 text-center">
              <div className="bg-stone-950/75 border border-emerald-900/60 rounded-lg p-2.5">
                <span className="block text-[10px] uppercase text-stone-400">Clear Time</span>
                <span className="text-lg font-mono font-bold text-emerald-300">
                  {formatSprintClock(hud.elapsedSec)}
                </span>
              </div>
              <div className="bg-stone-950/75 border border-emerald-900/60 rounded-lg p-2.5">
                <span className="block text-[10px] uppercase text-stone-400">Relics</span>
                <span className="text-lg font-mono font-bold text-amber-300">
                  {hud.collectiblesCount}/5
                </span>
              </div>
              <div className="bg-stone-950/75 border border-emerald-900/60 rounded-lg p-2.5">
                <span className="block text-[10px] uppercase text-stone-400">Points</span>
                <span className="text-lg font-mono font-bold text-stone-100 flex items-center justify-center gap-1">
                  <Award className="w-4 h-4 text-amber-400" />
                  {winPoints}
                </span>
              </div>
            </div>

            {winSaving && (
              <p className="mt-3 text-xs text-emerald-300">Validating mission completion…</p>
            )}
            {winMessage && !winSaving && (
              <p className="mt-3 text-xs text-emerald-200">{winMessage}</p>
            )}

            <div className="mt-5 flex flex-col sm:flex-row gap-2.5 justify-center">
              {embeddedMode !== 'cart' && onNextLevel && hud.levelNumber < 50 && (
                <button
                  type="button"
                  onClick={() => onNextLevel(hud.levelNumber + 1)}
                  className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-sm cursor-pointer"
                >
                  <span>Next Level ({hud.levelNumber + 1})</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onExit({ phase: hud.phase, failReason: hud.failReason })}
                className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-bold text-sm cursor-pointer"
              >
                <span>{embeddedMode === 'cart' ? 'Return to Cart & Rewards' : 'Done'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
