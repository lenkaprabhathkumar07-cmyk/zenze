import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Crosshair,
  LogOut,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { GrandMeridianEngine } from './engine';
import {
  formatMissionClock,
  GM_ENEMY_COUNT,
  GM_HERO_MAX_HP,
  GM_HERO_STARTING_AMMO,
  GM_MISSION_TIME_LIMIT_SEC,
  GM_TOTAL_MATCH_AMMO,
  loadSavedGMGraphicsQuality,
  loadSavedGMLookSensitivity,
  loadSavedGrandMeridian,
  saveGrandMeridianSnapshot,
  type GMGraphicsQuality,
  type GMHudState,
  type GrandMeridianSnapshot,
} from './types';

import {
  CART_UNLOCK_MAX_REVIVES_PER_SESSION,
  formatRevivesRemaining,
  formatSavedTimesText,
} from '../../shared/cartUnlock';

interface GrandMeridianGameProps {
  onExit: () => void;
  forceFresh?: boolean;
  embeddedMode?: boolean;
  initialExternalSnapshot?: GrandMeridianSnapshot | null;
  serverExpiresAt?: string | null;
  serverNowOffsetMs?: number;
  eligibleProductNames?: string[];
  onPauseSession?: (snap: GrandMeridianSnapshot) => void | Promise<void>;
  onCompleteSession?: (result: {
    enemiesDefeated: number;
    heroHp: number;
    ammoCollected: number;
    snapshot: GrandMeridianSnapshot;
  }) => void | Promise<void>;
  initialReviveCount?: number;
  onReviveSession?: () => Promise<{
    ok: boolean;
    expired?: boolean;
    error?: string;
    expiresAt?: string;
    reviveCount?: number;
  }>;
  onTimerExpire?: () => void | Promise<void>;
  onGameReady?: () => void | Promise<unknown>;
  onLaunchError?: (message: string) => void;
}

const INITIAL_HUD: GMHudState = {
  phase: 'intro',
  introScene: 'news',
  introSubtitle: '',
  introNewsHeadline:
    'BREAKING NEWS: A major emergency has been reported at Grand Meridian Hotel. Security forces have surrounded the building.',
  introProgress: 0,
  heroHp: GM_HERO_MAX_HP,
  heroMaxHp: GM_HERO_MAX_HP,
  heroAmmo: GM_HERO_STARTING_AMMO,
  heroStartingAmmo: GM_HERO_STARTING_AMMO,
  matchAmmoAllocated: GM_TOTAL_MATCH_AMMO,
  matchAmmoRemaining: GM_TOTAL_MATCH_AMMO,
  isReloading: false,
  reloadProgress: 0,
  isAiming: false,
  isCrouching: false,
  isJumping: false,
  dashCooldownRatio: 0,
  enemiesRemaining: GM_ENEMY_COUNT,
  enemiesTotal: GM_ENEMY_COUNT,
  enemyPips: Array(GM_ENEMY_COUNT).fill(true),
  ammoCollected: 0,
  shotsFired: 0,
  hitsLanded: 0,
  elapsedSec: 0,
  remainingSec: GM_MISSION_TIME_LIMIT_SEC,
  nearbyPickupBullets: null,
  nearbyPickupDist: null,
  hitMarkerActive: false,
  hitMarkerKill: false,
  damageFlash: 0,
  statusBanner: null,
  pointerLocked: false,
  gameOverReason: null,
  muted: false,
  graphicsQuality: typeof window !== 'undefined' ? loadSavedGMGraphicsQuality() : 'medium',
  lookSensitivity: typeof window !== 'undefined' ? loadSavedGMLookSensitivity() : 1.0,
  matchStatus: 'active',
  enemyHitFeedback: null,
  pickupCountActive: 0,
};

export const GrandMeridianGame: React.FC<GrandMeridianGameProps> = ({
  onExit,
  forceFresh = false,
  embeddedMode = false,
  initialExternalSnapshot = null,
  serverExpiresAt = null,
  serverNowOffsetMs = 0,
  eligibleProductNames,
  onPauseSession,
  onCompleteSession,
  initialReviveCount = 0,
  onReviveSession,
  onTimerExpire,
  onGameReady,
  onLaunchError,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GrandMeridianEngine | null>(null);
  const [hud, setHud] = useState<GMHudState>(INITIAL_HUD);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [serverRemainingSec, setServerRemainingSec] = useState<number | null>(null);
  const [reviveCount, setReviveCount] = useState<number>(initialReviveCount);
  const [reviving, setReviving] = useState(false);
  const [reviveError, setReviveError] = useState<string | null>(null);
  const [reviveToast, setReviveToast] = useState<{ count: number; remainingText: string } | null>(null);
  const reviveToastTimerRef = useRef<number | null>(null);
  const timerExpiredFiredRef = useRef(false);
  const victoryFiredRef = useRef(false);
  const onPauseSessionRef = useRef(onPauseSession);
  onPauseSessionRef.current = onPauseSession;
  const onCompleteSessionRef = useRef(onCompleteSession);
  onCompleteSessionRef.current = onCompleteSession;
  const onReviveSessionRef = useRef(onReviveSession);
  onReviveSessionRef.current = onReviveSession;
  const onTimerExpireRef = useRef(onTimerExpire);
  onTimerExpireRef.current = onTimerExpire;
  const onGameReadyRef = useRef(onGameReady);
  onGameReadyRef.current = onGameReady;
  const onLaunchErrorRef = useRef(onLaunchError);
  onLaunchErrorRef.current = onLaunchError;
  const initialExternalSnapshotRef = useRef(initialExternalSnapshot);
  initialExternalSnapshotRef.current = initialExternalSnapshot;

  useEffect(() => {
    setReviveCount(initialReviveCount);
  }, [initialReviveCount]);

  // Mobile virtual thumbstick state
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isLandscape, setIsLandscape] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= window.innerHeight : true
  );
  const [rotateHint, setRotateHint] = useState<string | null>(null);
  const rotateHintTimerRef = useRef<number | null>(null);

  // Mobile right-side camera drag state
  const lookPointerId = useRef<number | null>(null);
  const lookLastPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const persistCurrentState = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (embeddedMode) {
      // Grand Meridian embedded runs never pause/save on exit; active runs stay consumed on exit.
      return;
    }
    const snap = engine.getSnapshot();
    if (snap.phase === 'victory' || snap.phase === 'gameover') {
      saveGrandMeridianSnapshot(null);
    } else {
      saveGrandMeridianSnapshot(snap);
    }
  }, [embeddedMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    try {
      const saved = embeddedMode
        ? forceFresh
          ? null
          : initialExternalSnapshotRef.current
        : forceFresh
          ? null
          : loadSavedGrandMeridian();
      if (!embeddedMode && forceFresh) saveGrandMeridianSnapshot(null);

      const engine = new GrandMeridianEngine(
        container,
        (nextHud) => {
          setHud(nextHud);
          if (!embeddedMode && (nextHud.phase === 'victory' || nextHud.phase === 'gameover')) {
            saveGrandMeridianSnapshot(null);
          }
          if (embeddedMode && nextHud.phase === 'victory' && !victoryFiredRef.current) {
            victoryFiredRef.current = true;
            const snap = engineRef.current?.getSnapshot();
            if (snap) {
              void onCompleteSessionRef.current?.({
                enemiesDefeated: snap.enemies.filter((e) => e.hp <= 0).length,
                heroHp: snap.heroHp,
                ammoCollected: snap.ammoCollected,
                snapshot: snap,
              });
            }
          }
        },
        saved
      );
      engineRef.current = engine;
      void onGameReadyRef.current?.();
    } catch {
      const msg =
        '3D WebGL could not initialize on this device. Please try another browser or enable hardware acceleration.';
      setWebglError(msg);
      onLaunchErrorRef.current?.(msg);
    }

    const syncLayoutSize = () => {
      setIsLandscape(window.innerWidth >= window.innerHeight);
      engineRef.current?.resize();
    };
    const handleOrientationChange = () => {
      syncLayoutSize();
      window.setTimeout(syncLayoutSize, 120);
      window.setTimeout(syncLayoutSize, 320);
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => syncLayoutSize())
        : null;
    resizeObserver?.observe(container);

    const handleBeforeUnload = () => persistCurrentState();

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('orientationchange', handleOrientationChange);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('orientationchange', handleOrientationChange);
      if (rotateHintTimerRef.current !== null) {
        window.clearTimeout(rotateHintTimerRef.current);
      }
      if (!embeddedMode) {
        persistCurrentState();
      }
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [forceFresh, embeddedMode, persistCurrentState]);

  // Server-authoritative countdown sync when embedded inside Cart ZENZE UNLOCK
  useEffect(() => {
    if (!embeddedMode || !serverExpiresAt) {
      setServerRemainingSec(null);
      return;
    }
    const expMs = Date.parse(serverExpiresAt);
    if (!Number.isFinite(expMs)) return;
    timerExpiredFiredRef.current = false;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((expMs - (Date.now() + serverNowOffsetMs)) / 1000));
      setServerRemainingSec(rem);
      if (rem <= 0 && !timerExpiredFiredRef.current && hud.phase !== 'victory') {
        timerExpiredFiredRef.current = true;
        engineRef.current?.pause();
        void onTimerExpireRef.current?.();
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [embeddedMode, serverExpiresAt, serverNowOffsetMs, hud.phase]);

  const handleExitClick = () => {
    const engine = engineRef.current;
    const snap = engine?.getSnapshot();
    if (embeddedMode && snap && snap.phase === 'victory') {
      if (!victoryFiredRef.current) {
        victoryFiredRef.current = true;
        void onCompleteSessionRef.current?.({
          enemiesDefeated: snap.enemies.filter((e) => e.hp <= 0).length,
          heroHp: snap.heroHp,
          ammoCollected: snap.ammoCollected,
          snapshot: snap,
        });
      }
      onExit();
      return;
    }
    if (!embeddedMode) {
      persistCurrentState();
    }
    onExit();
  };

  const handleRestartClick = () => {
    if (embeddedMode) {
      onExit();
      return;
    }
    saveGrandMeridianSnapshot(null);
    engineRef.current?.restart();
  };

  const handleReviveClick = async () => {
    if (reviving || !onReviveSessionRef.current) return;
    const currentRemaining = serverRemainingSec !== null ? serverRemainingSec : hud.remainingSec;
    if (reviveCount >= CART_UNLOCK_MAX_REVIVES_PER_SESSION) {
      setReviveError('No revives remaining.');
      return;
    }
    if (currentRemaining <= 0) {
      setReviveError('Time limit expired (5:00). Mission ended.');
      return;
    }
    setReviving(true);
    setReviveError(null);
    try {
      const result = await onReviveSessionRef.current();
      if (!result.ok) {
        if (result.expired) {
          setReviveError(result.error || 'Time limit expired (5:00). Mission ended.');
          if (!timerExpiredFiredRef.current) {
            timerExpiredFiredRef.current = true;
            void onTimerExpireRef.current?.();
          }
        } else {
          setReviveError(result.error || 'Unable to revive right now.');
        }
        return;
      }
      const nextCount = typeof result.reviveCount === 'number' ? result.reviveCount : reviveCount + 1;
      setReviveCount(nextCount);
      setReviveToast({
        count: nextCount,
        remainingText: formatRevivesRemaining(nextCount, CART_UNLOCK_MAX_REVIVES_PER_SESSION),
      });
      if (reviveToastTimerRef.current !== null) {
        window.clearTimeout(reviveToastTimerRef.current);
      }
      reviveToastTimerRef.current = window.setTimeout(() => {
        setReviveToast(null);
        reviveToastTimerRef.current = null;
      }, 2700);
      victoryFiredRef.current = false;
      engineRef.current?.reviveInSession();
    } catch {
      setReviveError('Connection error while reviving. Please try again.');
    } finally {
      setReviving(false);
    }
  };

  const showRotateFallbackHint = (message: string) => {
    setRotateHint(message);
    if (rotateHintTimerRef.current !== null) {
      window.clearTimeout(rotateHintTimerRef.current);
    }
    rotateHintTimerRef.current = window.setTimeout(() => {
      setRotateHint(null);
      rotateHintTimerRef.current = null;
    }, 3500);
  };

  const handleRotateScreen = async () => {
    const target = isLandscape ? 'portrait' : 'landscape';
    try {
      // Request fullscreen on mobile only when needed if orientation lock requires it
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: 'landscape' | 'portrait') => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock(target);
        window.setTimeout(() => {
          setIsLandscape(window.innerWidth >= window.innerHeight);
          engineRef.current?.resize();
        }, 180);
      } else {
        showRotateFallbackHint(
          target === 'landscape'
            ? 'Turn your device sideways for landscape play.'
            : 'Turn your device upright for portrait view.'
        );
      }
    } catch {
      showRotateFallbackHint(
        target === 'landscape'
          ? 'Auto-rotate unavailable — turn your device sideways.'
          : 'Auto-rotate unavailable — turn your device upright.'
      );
    }
  };

  const handleFirePress = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    engineRef.current?.triggerShoot();
  };

  // Virtual thumbstick handlers
  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.38;
    const rawX = clientX - cx;
    const rawY = clientY - cy;
    const dist = Math.hypot(rawX, rawY);
    const clampedDist = Math.min(maxR, dist);
    const angle = Math.atan2(rawY, rawX);
    const kx = dist > 0 ? Math.cos(angle) * clampedDist : 0;
    const ky = dist > 0 ? Math.sin(angle) * clampedDist : 0;
    setJoyKnob({ x: kx, y: ky });
    engineRef.current?.setMobileMove(kx / maxR, ky / maxR);
  };

  const onJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    joyPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  };

  const onJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    updateJoystick(e.clientX, e.clientY);
  };

  const onJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    engineRef.current?.setMobileMove(0, 0);
  };

  // Right-side touch look handlers (isolated from fire/buttons)
  const onLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    lookPointerId.current = e.pointerId;
    lookLastPos.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - lookLastPos.current.x;
    const dy = e.clientY - lookLastPos.current.y;
    lookLastPos.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.addCameraLook(dx * 1.4, dy * 1.4);
  };

  const onLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    lookPointerId.current = null;
  };

  const hpRatio = Math.max(0, Math.min(1, hud.heroHp / hud.heroMaxHp));
  const hpColor = hpRatio > 0.55 ? 'bg-emerald-400' : hpRatio > 0.25 ? 'bg-amber-400' : 'bg-red-500';
  const lowAmmo = hud.heroAmmo <= 15;
  const displayedRemainingSec = serverRemainingSec !== null ? serverRemainingSec : hud.remainingSec;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#0a0e18] text-white select-none">
      {/* Dedicated WebGL canvas container (no React children, no blur over it) */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* WebGL Error Fallback */}
      {webglError && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#0d111a] p-6">
          <div className="max-w-md border border-amber-500/40 bg-[#141a24] p-6 text-center">
            <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-amber-400" />
            <h2 className="text-lg font-bold tracking-wider text-white uppercase">
              3D Renderer Unavailable
            </h2>
            <p className="mt-2 text-sm text-neutral-300">{webglError}</p>
            <button
              onClick={handleExitClick}
              className="mt-5 inline-flex items-center gap-2 bg-amber-500 px-5 py-2.5 text-xs font-bold tracking-widest text-black uppercase hover:bg-amber-400"
            >
              Return to ZENZE
            </button>
          </div>
        </div>
      )}

      {/* Damage screen edge vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="pointer-events-none absolute inset-0 z-10 border-[10px] border-red-600/80 transition-opacity"
          style={{
            opacity: hud.damageFlash * 0.72,
            boxShadow: 'inset 0 0 90px rgba(220,38,38,0.68)',
          }}
        />
      )}

      {/* Mobile touch-drag camera look zone (right side, only while playing; never fires) */}
      {hud.phase === 'playing' && (
        <div
          className="absolute top-16 right-0 bottom-36 left-[42%] z-10 touch-none lg:hidden"
          onPointerDown={onLookDown}
          onPointerMove={onLookMove}
          onPointerUp={onLookUp}
          onPointerCancel={onLookUp}
        />
      )}

      {/* Brief graceful fallback hint if browser blocks orientation lock */}
      {rotateHint && (
        <div className="pointer-events-none absolute top-14 left-1/2 z-40 -translate-x-1/2 border border-amber-400/50 bg-[#0d1118]/95 px-3.5 py-1.5 text-[10px] font-bold tracking-[0.14em] text-amber-200 uppercase">
          {rotateHint}
        </div>
      )}

      {/* ==================== CINEMATIC INTRO OVERLAYS ==================== */}
      {hud.phase === 'intro' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between">
          {/* Subtle top & bottom letterbox bars */}
          <div className="flex items-start justify-between gap-2 bg-[#080a10]/88 px-3 py-2.5 sm:px-6 sm:py-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
              <span className="text-[10px] font-bold tracking-[0.2em] text-amber-300 uppercase sm:text-[11px]">
                Grand Meridian: Solo Survivor
              </span>
            </div>
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
              <button
                onClick={handleRotateScreen}
                className="flex h-8 items-center gap-1.5 border border-white/25 bg-[#12161f]/92 px-2.5 text-[10px] font-bold tracking-[0.14em] text-white uppercase hover:border-amber-400"
                aria-label="Rotate screen"
              >
                <RotateCw className="h-3.5 w-3.5 text-amber-300" />
                <span>Rotate Screen</span>
              </button>
              <button
                onClick={() => engineRef.current?.toggleMute()}
                className="flex h-8 w-8 items-center justify-center border border-white/25 bg-[#12161f]/92 text-white hover:border-amber-400"
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              >
                {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                onClick={() => engineRef.current?.skipIntro()}
                className="border border-amber-400/70 bg-amber-500 px-3 py-1.5 text-[10px] font-bold tracking-[0.16em] text-black uppercase hover:bg-amber-400 sm:px-3.5 sm:text-[11px]"
              >
                Skip Intro
              </button>
            </div>
          </div>

          {/* Center-bottom cinematic captions */}
          <div className="bg-[#07090f]/88 px-4 pt-3 pb-4 sm:px-6">
            {hud.introScene === 'news' && (
              <div className="mx-auto max-w-5xl border-l-4 border-red-600 bg-[#14171f] px-4 py-3">
                <div className="mb-1 flex items-center gap-2.5">
                  <span className="bg-red-600 px-2 py-0.5 text-[10px] font-extrabold tracking-[0.2em] text-white uppercase">
                    Live · Breaking News
                  </span>
                  <span className="text-[10px] font-semibold tracking-[0.18em] text-neutral-300 uppercase">
                    GMN World Desk · Aerial Unit 04
                  </span>
                </div>
                <p className="text-sm font-semibold leading-snug text-white sm:text-base">
                  {hud.introNewsHeadline}
                </p>
              </div>
            )}

            {hud.introScene === 'army' && (
              <div className="mx-auto max-w-3xl text-center">
                <p className="text-[11px] font-bold tracking-[0.26em] text-amber-400 uppercase">
                  Security Formation Deployed
                </p>
                <p className="mt-1 text-sm font-medium text-neutral-200 sm:text-base">
                  Armored units have sealed the perimeter around Grand Meridian Hotel.
                </p>
              </div>
            )}

            {hud.introScene === 'hero' && (
              <div className="mx-auto min-h-[56px] max-w-3xl text-center">
                {hud.introSubtitle ? (
                  <p className="text-xl font-black tracking-[0.14em] text-amber-300 uppercase sm:text-3xl">
                    “{hud.introSubtitle}”
                  </p>
                ) : (
                  <p className="text-xs tracking-[0.28em] text-neutral-400 uppercase">
                    ···
                  </p>
                )}
              </div>
            )}

            {/* Thin cinematic progress bar */}
            <div className="mx-auto mt-3 h-1 max-w-5xl bg-white/15">
              <div
                className="h-full bg-amber-400 transition-[width] duration-100"
                style={{ width: `${Math.round(hud.introProgress * 100)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================== ACTIVE GAMEPLAY HUD ==================== */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
          {/* TOP ROW: Health (left), Timer/Pause (center), Enemies/Exit (right) */}
          <div className="flex items-start justify-between gap-2">
            {/* Top-Left: Hero Health + Mission Objective + Graphics Quality */}
            <div className="pointer-events-auto w-[46%] max-w-[270px] border border-white/20 bg-[#0d1118]/90 px-3 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[10px] font-bold tracking-[0.2em] text-neutral-300 uppercase">
                  Hero HP
                </span>
                <span className="font-mono text-sm font-extrabold text-white sm:text-base">
                  {hud.heroHp} <span className="text-[10px] font-medium text-neutral-400">/ {hud.heroMaxHp}</span>
                </span>
              </div>
              <div className="mt-1.5 h-2.5 w-full bg-white/12">
                <div
                  className={`h-full transition-[width] duration-150 ${hpColor}`}
                  style={{ width: `${hpRatio * 100}%` }}
                />
              </div>
              <p className="mt-1.5 text-[9px] font-semibold tracking-[0.12em] text-amber-300/95 uppercase sm:text-[10px]">
                Mission: Eliminate all 10 hostiles (3 hits each).
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                <span className="mr-0.5 text-[8px] font-bold tracking-[0.14em] text-neutral-400 uppercase">
                  GFX
                </span>
                {(['low', 'medium', 'high'] as GMGraphicsQuality[]).map((q) => (
                  <button
                    key={q}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => engineRef.current?.setGraphicsQuality(q)}
                    className={`border px-1.5 py-0.5 text-[8px] font-bold tracking-[0.12em] uppercase ${
                      hud.graphicsQuality === q
                        ? 'border-amber-400 bg-amber-500 text-black'
                        : 'border-white/15 bg-[#151b26] text-neutral-300 hover:border-white/40'
                    }`}
                  >
                    {q === 'medium' ? 'MED' : q}
                  </button>
                ))}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <span className="mr-0.5 text-[8px] font-bold tracking-[0.14em] text-neutral-400 uppercase">
                  Sens
                </span>
                {[0.7, 1.0, 1.4, 1.8].map((val) => {
                  const active = Math.abs(hud.lookSensitivity - val) < 0.06;
                  return (
                    <button
                      key={val}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => engineRef.current?.setLookSensitivity(val)}
                      className={`border px-1.5 py-0.5 text-[8px] font-mono font-bold ${
                        active
                          ? 'border-emerald-400 bg-emerald-500 text-black'
                          : 'border-white/15 bg-[#151b26] text-neutral-300 hover:border-white/40'
                      }`}
                    >
                      {val.toFixed(1)}×
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Top-Center: Continuous 5:00 Countdown Timer + Rotate Screen (No Pause) */}
            <div className="pointer-events-auto flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-1.5 border border-white/25 bg-[#0d1118]/92 px-3 py-1.5 sm:px-4 sm:py-2">
                <span
                  className={`font-mono text-sm font-bold tracking-wider sm:text-lg ${
                    displayedRemainingSec <= 60 ? 'text-red-400' : 'text-amber-300'
                  }`}
                >
                  {formatMissionClock(displayedRemainingSec)}
                </span>
              </div>
              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleRotateScreen}
                className="flex h-7 items-center gap-1 border border-white/25 bg-[#0d1118]/90 px-2.5 text-[9px] font-bold tracking-[0.14em] text-amber-200 uppercase hover:border-amber-400"
                aria-label="Rotate screen"
              >
                <RotateCw className="h-3 w-3 text-amber-300" />
                <span>Rotate</span>
              </button>
            </div>

            {/* Top-Right: Enemies Remaining 10/10 + Mute + Exit */}
            <div className="pointer-events-auto flex flex-col items-end gap-1.5">
              <div className="border border-white/20 bg-[#0d1118]/88 px-3 py-1.5 text-right sm:py-2">
                <div className="flex items-center justify-end gap-2">
                  <span className="text-[10px] font-bold tracking-[0.16em] text-neutral-300 uppercase">
                    Hostiles
                  </span>
                  <span className="font-mono text-sm font-extrabold text-red-400 sm:text-base">
                    {hud.enemiesRemaining}/{hud.enemiesTotal}
                  </span>
                </div>
                <div className="mt-1 flex gap-1">
                  {hud.enemyPips.map((alive, idx) => (
                    <span
                      key={idx}
                      className={`h-1.5 w-2.5 sm:w-3 ${
                        alive ? 'bg-red-500' : 'bg-white/15'
                      }`}
                    />
                  ))}
                </div>
                <div className="mt-1 text-[9px] font-semibold tracking-[0.12em] text-neutral-300 uppercase">
                  Eliminated: {hud.enemiesTotal - hud.enemiesRemaining}/{hud.enemiesTotal} ·{' '}
                  <span className="text-emerald-300 font-mono">
                    REVIVES: {reviveCount}/{CART_UNLOCK_MAX_REVIVES_PER_SESSION}
                  </span>
                </div>
              </div>
              {reviveToast && (
                <div
                  role="status"
                  aria-live="polite"
                  className="zenze-revive-pop pointer-events-none fixed top-24 left-1/2 z-50 rounded-xl border border-emerald-400/70 bg-[#081711]/95 px-6 py-3 text-center shadow-lg"
                >
                  <p className="text-sm font-extrabold tracking-[0.14em] uppercase text-emerald-300">
                    YOU SAVED YOURSELF!
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-white">
                    {formatSavedTimesText(reviveToast.count)}
                  </p>
                  <p className="mt-0.5 text-[11px] font-mono text-emerald-200/90">
                    REVIVES: {reviveToast.count}/{CART_UNLOCK_MAX_REVIVES_PER_SESSION} — {reviveToast.remainingText}
                  </p>
                </div>
              )}
              <div className="flex gap-1.5">
                <button
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => engineRef.current?.toggleMute()}
                  className="flex h-8 w-8 items-center justify-center border border-white/20 bg-[#0d1118]/92 text-white hover:border-amber-400"
                  aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                >
                  {hud.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={handleExitClick}
                  className="flex h-8 items-center gap-1.5 border border-red-400/70 bg-red-950/90 px-2.5 text-[10px] font-extrabold tracking-[0.14em] text-red-100 uppercase hover:bg-red-800"
                  aria-label="Exit game"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>EXIT GAME</span>
                </button>
              </div>
            </div>
          </div>

          {/* CENTER: Crosshair, hitmarker, transient banner & ammo pickup prompt */}
          <div className="relative flex flex-1 flex-col items-center justify-center">
            {hud.statusBanner && (
              <div className="absolute top-2 border border-amber-400/50 bg-[#0d1118]/90 px-4 py-1.5 text-[11px] font-bold tracking-[0.18em] text-amber-300 uppercase">
                {hud.statusBanner}
              </div>
            )}

            {/* Dynamic third-person crosshair */}
            <div className="relative flex h-9 w-9 items-center justify-center">
              <div
                className={`h-1.5 w-1.5 rounded-full ${
                  hud.isAiming ? 'bg-red-400' : 'bg-amber-300'
                }`}
              />
              <span className="absolute top-0 left-1/2 h-2 w-0.5 -translate-x-1/2 bg-white/85" />
              <span className="absolute bottom-0 left-1/2 h-2 w-0.5 -translate-x-1/2 bg-white/85" />
              <span className="absolute left-0 top-1/2 h-0.5 w-2 -translate-y-1/2 bg-white/85" />
              <span className="absolute right-0 top-1/2 h-0.5 w-2 -translate-y-1/2 bg-white/85" />

              {hud.hitMarkerActive && (
                <div
                  className={`absolute inset-0 flex items-center justify-center text-lg font-black ${
                    hud.hitMarkerKill ? 'text-red-500' : 'text-amber-300'
                  }`}
                >
                  ✕
                </div>
              )}
            </div>

            {/* Brief enemy hit feedback (3 hits per enemy) */}
            {hud.enemyHitFeedback && (
              <div className="mt-2 border border-red-500/40 bg-[#0d1118]/90 px-2.5 py-1 text-center">
                <span className="text-[10px] font-bold tracking-[0.16em] text-red-300 uppercase">
                  {hud.enemyHitFeedback.name} ·{' '}
                  {hud.enemyHitFeedback.hp === 0
                    ? `ELIMINATED (${hud.enemyHitFeedback.maxHp}/${hud.enemyHitFeedback.maxHp})`
                    : `HIT ${hud.enemyHitFeedback.maxHp - hud.enemyHitFeedback.hp}/${hud.enemyHitFeedback.maxHp} · ${hud.enemyHitFeedback.hp}/${hud.enemyHitFeedback.maxHp} HP`}
                </span>
              </div>
            )}
          </div>

          {/* BOTTOM ROW: Movement controls (left) & Ammo / Combat actions (right) */}
          <div className="flex items-end justify-between gap-2">
            {/* Bottom-Left: Mobile Virtual Thumbstick OR Desktop Key Hints */}
            <div className="pointer-events-auto">
              {/* Mobile/tablet comfortable virtual joystick */}
              <div
                ref={joyBaseRef}
                onPointerDown={onJoyDown}
                onPointerMove={onJoyMove}
                onPointerUp={onJoyUp}
                onPointerCancel={onJoyUp}
                className="relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-white/30 bg-[#0d1118]/78 touch-none lg:hidden"
              >
                <span className="pointer-events-none absolute top-2 text-[9px] font-bold text-white/40">▲</span>
                <span className="pointer-events-none absolute bottom-2 text-[9px] font-bold text-white/40">▼</span>
                <span className="pointer-events-none absolute left-2.5 text-[9px] font-bold text-white/40">◀</span>
                <span className="pointer-events-none absolute right-2.5 text-[9px] font-bold text-white/40">▶</span>
                <div
                  className="h-12 w-12 rounded-full border-2 border-amber-300 bg-amber-400/80 shadow-md"
                  style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                />
              </div>

              {/* Desktop / laptop key hints */}
              <div className="hidden border border-white/15 bg-[#0d1118]/90 px-3 py-2 text-[10px] font-semibold tracking-[0.12em] text-neutral-300 uppercase lg:flex lg:flex-wrap lg:items-center lg:gap-x-3 lg:gap-y-1">
                <span><strong className="text-amber-300">WASD</strong> Move</span>
                <span><strong className="text-amber-300">Mouse</strong> Look</span>
                <span><strong className="text-red-400">LMB/F</strong> Fire</span>
                <span><strong className="text-amber-300">RMB</strong> Aim</span>
                <span><strong className="text-amber-300">SPACE</strong> Jump</span>
                <span><strong className="text-amber-300">C</strong> Crouch</span>
                <span><strong className="text-amber-300">SHIFT</strong> Dash</span>
                <span><strong className="text-amber-300">R</strong> Check</span>
              </div>
            </div>

            {/* Bottom-Right: Tactical Actions, Large FIRE Trigger & 10/10 Ammo Readout */}
            <div className="pointer-events-auto flex items-end gap-2 sm:gap-2.5">
              {/* Secondary tactical controls stack */}
              <div className="flex flex-col items-end gap-1.5">
                <div className="flex flex-wrap justify-end gap-1.5">
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      engineRef.current?.triggerJump();
                    }}
                    className={`flex h-9 items-center gap-1 border px-2.5 text-[10px] font-bold tracking-wider uppercase touch-none lg:h-8 ${
                      hud.isJumping
                        ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                        : 'border-white/25 bg-[#0d1118]/90 text-neutral-100 hover:border-amber-400'
                    }`}
                    aria-label="Jump"
                  >
                    <ArrowUp className="h-3.5 w-3.5 text-amber-300" />
                    Jump
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      engineRef.current?.toggleCrouch();
                    }}
                    className={`flex h-9 items-center gap-1 border px-2.5 text-[10px] font-bold tracking-wider uppercase touch-none lg:h-8 ${
                      hud.isCrouching
                        ? 'border-amber-400 bg-amber-500 text-black'
                        : 'border-white/25 bg-[#0d1118]/90 text-neutral-100 hover:border-amber-400'
                    }`}
                    aria-label="Crouch"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                    Crouch
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      engineRef.current?.triggerDash();
                    }}
                    className={`flex h-9 items-center gap-1 border px-2.5 text-[10px] font-bold tracking-wider uppercase touch-none lg:h-8 ${
                      hud.dashCooldownRatio > 0
                        ? 'border-white/15 bg-[#0d1118]/75 text-neutral-400'
                        : 'border-white/25 bg-[#0d1118]/90 text-neutral-100 hover:border-amber-400'
                    }`}
                    aria-label="Dash"
                  >
                    <Zap className="h-3.5 w-3.5 text-amber-300" />
                    Dash
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      engineRef.current?.setAiming(!hud.isAiming);
                    }}
                    className={`flex h-9 items-center gap-1 border px-2.5 text-[10px] font-bold tracking-wider uppercase touch-none lg:hidden ${
                      hud.isAiming
                        ? 'border-red-400 bg-red-600/85 text-white'
                        : 'border-white/25 bg-[#0d1118]/90 text-neutral-100'
                    }`}
                    aria-label="Toggle aim"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    Aim
                  </button>
                  <button
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      engineRef.current?.triggerReload();
                    }}
                    className="flex h-9 items-center gap-1 border border-white/25 bg-[#0d1118]/90 px-2.5 text-[10px] font-bold tracking-wider text-neutral-100 uppercase hover:border-amber-400 touch-none lg:h-8"
                    aria-label="Check magazine"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
                    Check
                  </button>
                </div>

                {/* Ammunition readout panel: 100/100 auto-loaded, no dead-body drops */}
                <div className="min-w-[172px] border border-white/20 bg-[#0d1118]/92 px-3.5 py-2 text-right">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[10px] font-bold tracking-[0.2em] text-neutral-400 uppercase">
                      Bullets
                    </span>
                    <span
                      className={`font-mono text-xl font-black leading-none sm:text-2xl ${
                        hud.heroAmmo === 0
                          ? 'text-red-500'
                          : lowAmmo
                          ? 'text-amber-400'
                          : 'text-white'
                      }`}
                    >
                      {hud.heroAmmo}
                      <span className="text-xs font-semibold text-neutral-400">/{hud.heroStartingAmmo}</span>
                    </span>
                  </div>
                  {/* Smooth 100-round ammo bar */}
                  <div className="mt-1.5 h-2 w-full bg-white/12">
                    <div
                      className={`h-full transition-[width] duration-100 ${
                        hud.heroAmmo === 0 ? 'bg-red-500' : lowAmmo ? 'bg-amber-400' : 'bg-emerald-400'
                      }`}
                      style={{
                        width: `${Math.max(0, Math.min(100, (hud.heroAmmo / Math.max(1, hud.heroStartingAmmo)) * 100))}%`,
                      }}
                    />
                  </div>
                  {hud.isReloading ? (
                    <div className="mt-1.5">
                      <div className="h-1 w-full bg-white/15">
                        <div
                          className="h-full bg-amber-400"
                          style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[9px] font-bold tracking-[0.16em] text-amber-300 uppercase">
                        Checking Mag…
                      </p>
                    </div>
                  ) : (
                    <p
                      className={`mt-1 text-[9px] font-semibold tracking-[0.12em] uppercase ${
                        hud.heroAmmo === 0
                          ? 'text-red-400'
                          : lowAmmo
                          ? 'text-amber-300'
                          : 'text-neutral-400'
                      }`}
                    >
                      {hud.heroAmmo === 0
                        ? 'OUT OF AMMO'
                        : lowAmmo
                        ? `LOW AMMO · ${hud.heroAmmo} LEFT`
                        : 'AUTO-LOADED · 3 HITS / KILL'}
                    </p>
                  )}
                </div>
              </div>

              {/* Large unified FIRE button (comfortable thumb trigger on mobile, clickable [F] button on desktop) */}
              <button
                onPointerDown={handleFirePress}
                aria-label="Fire weapon"
                className={`flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 font-black tracking-[0.14em] uppercase transition-transform active:scale-95 touch-none lg:h-16 lg:w-20 lg:rounded-sm ${
                  hud.heroAmmo === 0
                    ? 'border-neutral-600 bg-[#1a1d24]/92 text-neutral-500'
                    : 'border-amber-300 bg-red-600/95 text-white shadow-lg hover:bg-red-500'
                }`}
              >
                <Crosshair className="h-6 w-6 lg:h-5 lg:w-5" />
                <span className="mt-0.5 text-[11px] leading-none">
                  {hud.heroAmmo === 0 ? 'EMPTY' : 'FIRE'}
                </span>
                <span className="mt-0.5 hidden text-[9px] font-bold text-amber-200 lg:inline">[F]</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause menu intentionally removed — players exit directly via EXIT GAME */}

      {/* ==================== GAME OVER MODAL ==================== */}
      {hud.phase === 'gameover' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#120608]/85 p-4">
          <div className="w-full max-w-md border border-red-500/60 bg-[#181014] p-6 text-center">
            <ShieldAlert className="mx-auto h-11 w-11 text-red-500" />
            <h2 className="mt-3 text-2xl font-black tracking-[0.18em] text-red-400 uppercase">
              Game Over
            </h2>
            <p className="mt-1 text-xs font-semibold tracking-[0.14em] text-neutral-300 uppercase">
              {hud.gameOverReason === 'timeout'
                ? 'Mission timer expired before the lobby was secured.'
                : 'Hero health reached 0 HP during the operation.'}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3 border-y border-white/10 py-4 text-left text-xs">
              <div>
                <div className="text-[10px] text-neutral-400 uppercase">Enemies Defeated</div>
                <div className="font-mono text-base font-bold text-white">
                  {hud.enemiesTotal - hud.enemiesRemaining}/{hud.enemiesTotal}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-neutral-400 uppercase">Time Elapsed</div>
                <div className="font-mono text-base font-bold text-white">
                  {formatMissionClock(hud.elapsedSec)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-neutral-400 uppercase">Bullets Left</div>
                <div className="font-mono text-base font-bold text-amber-300">
                  {hud.heroAmmo}/{hud.heroStartingAmmo}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-neutral-400 uppercase">Shots Hit</div>
                <div className="font-mono text-base font-bold text-white">
                  {hud.hitsLanded}/{hud.shotsFired}
                </div>
              </div>
            </div>
            {embeddedMode &&
              hud.gameOverReason === 'health' &&
              onReviveSession &&
              (serverRemainingSec === null || serverRemainingSec > 0) &&
              displayedRemainingSec > 0 && (
                <div className="mt-4 rounded border border-amber-400/40 bg-amber-500/10 p-3 text-left text-[11px] leading-relaxed text-amber-100">
                  <div className="font-bold tracking-[0.12em] text-amber-300 uppercase">
                    REVIVES: {reviveCount}/{CART_UNLOCK_MAX_REVIVES_PER_SESSION} —{' '}
                    {formatRevivesRemaining(reviveCount, CART_UNLOCK_MAX_REVIVES_PER_SESSION)}
                  </div>
                  <p className="mt-1">
                    Time Remaining: <strong className="text-white">{formatMissionClock(displayedRemainingSec)}</strong>.
                    Reviving restores your health (500 HP) and 100/100 bullets inside this same session — no extra daily attempt is used.
                    Your enemy elimination progress resets to <strong className="text-white">0/10</strong> and the{' '}
                    <strong className="text-white">5:00 timer does not reset</strong>.
                  </p>
                  {reviveError && (
                    <p className="mt-1.5 font-semibold text-red-300">{reviveError}</p>
                  )}
                </div>
              )}
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              {embeddedMode &&
                hud.gameOverReason === 'health' &&
                onReviveSession &&
                (serverRemainingSec === null || serverRemainingSec > 0) &&
                displayedRemainingSec > 0 && (
                  <button
                    onClick={() => void handleReviveClick()}
                    disabled={reviving || reviveCount >= CART_UNLOCK_MAX_REVIVES_PER_SESSION}
                    className="flex-1 inline-flex items-center justify-center gap-2 bg-amber-500 px-4 py-2.5 text-xs font-extrabold tracking-[0.14em] text-black uppercase hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <RotateCcw className="h-4 w-4" />
                    {reviveCount >= CART_UNLOCK_MAX_REVIVES_PER_SESSION
                      ? 'No revives remaining.'
                      : reviving
                        ? 'Reviving…'
                        : `Revive (${CART_UNLOCK_MAX_REVIVES_PER_SESSION - reviveCount} left)`}
                  </button>
                )}
              {!embeddedMode && (
                <button
                  onClick={handleRestartClick}
                  className="flex-1 inline-flex items-center justify-center gap-2 bg-red-600 px-4 py-2.5 text-xs font-extrabold tracking-[0.18em] text-white uppercase hover:bg-red-500"
                >
                  <RotateCcw className="h-4 w-4" />
                  Restart
                </button>
              )}
              <button
                onClick={handleExitClick}
                className="flex-1 inline-flex items-center justify-center gap-2 border border-white/25 px-4 py-2.5 text-xs font-bold tracking-[0.18em] text-neutral-200 uppercase hover:border-white"
              >
                {embeddedMode ? 'Return to Cart' : 'Exit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== VICTORY MODAL ==================== */}
      {hud.phase === 'victory' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060d0b]/78 p-4">
          <div className="w-full max-w-md border border-amber-400/70 bg-[#101815] p-6 text-center">
            <Trophy className="mx-auto h-12 w-12 text-amber-400" />
            <h2 className="mt-3 text-2xl font-black tracking-[0.16em] text-amber-300 uppercase">
              Mission Completed!
            </h2>
            <p className="mt-1 text-sm font-medium text-emerald-300">
              Grand Meridian is secure.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3 border-y border-white/10 py-4 text-left text-xs">
              <div>
                <div className="text-[10px] text-neutral-400 uppercase">Total Time</div>
                <div className="font-mono text-base font-bold text-white">
                  {formatMissionClock(hud.elapsedSec)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-neutral-400 uppercase">Enemies Defeated</div>
                <div className="font-mono text-base font-bold text-emerald-400">
                  {hud.enemiesTotal}/{hud.enemiesTotal}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-neutral-400 uppercase">Bullets Left</div>
                <div className="font-mono text-base font-bold text-amber-300">
                  {hud.heroAmmo}/{hud.heroStartingAmmo}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-neutral-400 uppercase">Remaining Hero Health</div>
                <div className="font-mono text-base font-bold text-emerald-300">
                  {hud.heroHp} HP
                </div>
              </div>
            </div>
            {embeddedMode && eligibleProductNames && eligibleProductNames.length > 0 && (
              <p className="mt-3 text-[11px] text-amber-200/90">
                Verifying reward for: {eligibleProductNames.join(', ')}
              </p>
            )}
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <button
                onClick={handleExitClick}
                className="flex-1 bg-amber-500 px-4 py-2.5 text-xs font-extrabold tracking-[0.2em] text-black uppercase hover:bg-amber-400"
              >
                {embeddedMode ? 'View Rewards' : 'Continue'}
              </button>
              {!embeddedMode && (
                <button
                  onClick={handleRestartClick}
                  className="flex-1 border border-white/25 px-4 py-2.5 text-xs font-bold tracking-[0.18em] text-white uppercase hover:border-amber-400"
                >
                  Play Again
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
