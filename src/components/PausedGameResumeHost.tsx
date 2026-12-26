import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Gamepad2,
  PauseCircle,
  Play,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';
import { playSuccessSound, playTapSound } from '../lib/challengeAudio';
import {
  CART_UNLOCK_LEVEL_COUNT,
  CART_UNLOCK_UPDATED_EVENT,
  formatCountdownMMSS,
  formatValidityRemaining,
  type CartUnlockRunSummary,
  type CartUnlockSavedGameState,
  type CartUnlockStatusResponse,
} from '../shared/cartUnlock';
import type {
  CustomerMysterySession,
  CustomerMysterySlotItem,
  Mystery3DSceneConfig,
} from '../shared/types';
import { getOrCreateCartUnlockSessionKey } from './CartZenzeUnlockSection';
import { GrandMeridianGame } from './grandMeridian/GrandMeridianGame';
import type { GrandMeridianSnapshot } from './grandMeridian/types';
import { Mystery3DViewport } from './mystery3d/Mystery3DViewport';
import { prewarmLevelPbrBitmaps } from './mystery3d/textures';

function getOrderedSlots(slots: CustomerMysterySlotItem[]): CustomerMysterySlotItem[] {
  return [...slots].sort((a, b) => a.slotIndex - b.slotIndex).slice(0, CART_UNLOCK_LEVEL_COUNT);
}

function warmSlotTextures(slot: CustomerMysterySlotItem | undefined): void {
  if (!slot) return;
  const scene3d = slot.publicConfig?.scene3d as Mystery3DSceneConfig | undefined;
  if (!scene3d?.theme) return;
  try {
    prewarmLevelPbrBitmaps({
      floorPattern: scene3d.theme.floorPattern,
      floorHex: scene3d.theme.floorHex,
      wallHex: scene3d.theme.wallHex,
      accentHex: scene3d.theme.accentHex,
      biome: scene3d.biome,
      targetSize: 512,
    });
  } catch {
    // ignore prewarm failures
  }
}

export function PausedGameResumeHost({ offsetBottomNav = false }: { offsetBottomNav?: boolean }) {
  const { customerToken, pushOverlayState, popOverlayState, setPopInterceptor, showToast, navigate } = useStore();
  const [sessionKey] = useState<string>(() => getOrCreateCartUnlockSessionKey());
  const [pausedRun, setPausedRun] = useState<CartUnlockRunSummary | null>(null);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [confirmAbandonOpen, setConfirmAbandonOpen] = useState(false);
  const [abandoning, setAbandoning] = useState(false);
  const [externalViewportOpen, setExternalViewportOpen] = useState(false);

  const [resuming, setResuming] = useState(false);
  const [activeRun, setActiveRun] = useState<CartUnlockRunSummary | null>(null);
  const [mysterySession, setMysterySession] = useState<CustomerMysterySession | null>(null);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const [gmViewportOpen, setGmViewportOpen] = useState(false);
  const [serverNowOffsetMs, setServerNowOffsetMs] = useState(0);
  const [exitConfirmSignal, setExitConfirmSignal] = useState(0);
  const [resultRun, setResultRun] = useState<CartUnlockRunSummary | null>(null);

  const activeSlotIndexRef = useRef<number | null>(null);
  activeSlotIndexRef.current = activeSlotIndex;
  const gmViewportOpenRef = useRef(false);
  gmViewportOpenRef.current = gmViewportOpen;
  const completingRef = useRef(false);
  const externalViewportRef = useRef(false);
  externalViewportRef.current = externalViewportOpen;

  const checkPausedStatus = useCallback(async () => {
    if (activeSlotIndexRef.current !== null || gmViewportOpenRef.current || externalViewportRef.current) return;
    try {
      const qs = new URLSearchParams();
      qs.set('sessionKey', sessionKey);
      const res = await apiRequest<CartUnlockStatusResponse & { sessionKey: string }>(
        `/api/cart-unlock/status?${qs.toString()}`,
        {
          token: customerToken || undefined,
          headers: { 'X-Zenze-Task-Session': sessionKey },
        }
      );
      if (res.serverNow) {
        const serverMs = Date.parse(res.serverNow);
        if (Number.isFinite(serverMs)) {
          setServerNowOffsetMs(serverMs - Date.now());
        }
      }
      if (res.pausedRun && res.pausedRun.status === 'paused' && res.pausedRun.remainingSec > 0) {
        setPausedRun(res.pausedRun);
      } else {
        setPausedRun(null);
        setManualModalOpen(false);
        setConfirmAbandonOpen(false);
      }
    } catch {
      // ignore transient network errors
    }
  }, [sessionKey, customerToken]);

  useEffect(() => {
    void checkPausedStatus();
  }, [checkPausedStatus]);

  useEffect(() => {
    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        viewportOpen?: boolean;
        source?: string;
        pausedRun?: CartUnlockRunSummary | null;
      }>).detail;
      if (detail?.source === 'global-resume-host') return;
      if (typeof detail?.viewportOpen === 'boolean') {
        setExternalViewportOpen(detail.viewportOpen);
        if (detail.viewportOpen) {
          setPausedRun(null);
          setManualModalOpen(false);
          setConfirmAbandonOpen(false);
        }
      }
      if (detail && 'pausedRun' in detail) {
        setPausedRun(detail.pausedRun ?? null);
        if (!detail.pausedRun) {
          setManualModalOpen(false);
          setConfirmAbandonOpen(false);
        }
      } else if (!detail?.viewportOpen) {
        void checkPausedStatus();
      }
    };
    const onVisibility = () => {
      if (!document.hidden) {
        void checkPausedStatus();
      }
    };
    window.addEventListener(CART_UNLOCK_UPDATED_EVENT, onUpdated);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener(CART_UNLOCK_UPDATED_EVENT, onUpdated);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [checkPausedStatus]);

  const sendPauseRequest = useCallback(
    async (
      snapshot: {
        currentLevel: number;
        currentSlotIndex: number;
        completedLevels: number[];
        savedState: CartUnlockSavedGameState;
      },
      options?: { keepalive?: boolean; silent?: boolean }
    ) => {
      if (!activeRun) return;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Zenze-Task-Session': sessionKey,
      };
      if (customerToken) {
        headers.Authorization = `Bearer ${customerToken}`;
      }
      try {
        const resp = await fetch('/api/cart-unlock/pause', {
          method: 'POST',
          headers,
          keepalive: Boolean(options?.keepalive),
          body: JSON.stringify({
            runToken: activeRun.runToken,
            sessionKey,
            currentLevel: snapshot.currentLevel,
            currentSlotIndex: snapshot.currentSlotIndex,
            completedLevels: snapshot.completedLevels,
            savedState: snapshot.savedState,
          }),
        });
        if (resp.ok && !options?.silent) {
          const data = (await resp.json()) as { run?: CartUnlockRunSummary };
          if (data?.run?.status === 'paused') {
            setPausedRun(data.run);
            setManualModalOpen(false);
            setConfirmAbandonOpen(false);
            window.dispatchEvent(
              new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
                detail: { source: 'global-resume-host', viewportOpen: false, pausedRun: data.run },
              })
            );
          }
        }
      } catch {
        // Silent failure on unload must not break exit
      }
    },
    [activeRun, sessionKey, customerToken]
  );

  const closeActiveViewport = useCallback(() => {
    setActiveSlotIndex(null);
    setGmViewportOpen(false);
    setExitConfirmSignal(0);
    popOverlayState();
  }, [popOverlayState]);

  const finalizeRun = useCallback(
    async (
      runToFinalize: CartUnlockRunSummary,
      grandMeridianResult?: { enemiesDefeated: number; heroHp: number; ammoCollected: number }
    ) => {
      if (completingRef.current) return;
      completingRef.current = true;
      try {
        const res = await apiRequest<{
          run: CartUnlockRunSummary;
          status: CartUnlockStatusResponse;
        }>('/api/cart-unlock/complete', {
          method: 'POST',
          token: customerToken || undefined,
          headers: { 'X-Zenze-Task-Session': sessionKey },
          body: {
            runToken: runToFinalize.runToken,
            sessionKey,
            grandMeridianResult: grandMeridianResult || undefined,
          },
        });
        if (activeSlotIndexRef.current !== null || gmViewportOpenRef.current) {
          closeActiveViewport();
        }
        setActiveRun(null);
        setPausedRun(null);
        setManualModalOpen(false);
        setConfirmAbandonOpen(false);
        setMysterySession(null);
        setResultRun(res.run);
        if (res.run.status === 'completed') {
          playSuccessSound();
        }
        window.dispatchEvent(
          new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
            detail: { source: 'global-resume-host', viewportOpen: false, pausedRun: null },
          })
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to finalize challenge.');
      } finally {
        completingRef.current = false;
      }
    },
    [customerToken, sessionKey, closeActiveViewport, showToast]
  );

  const handleReviveGrandMeridian = useCallback(
    async (): Promise<{
      ok: boolean;
      expired?: boolean;
      error?: string;
      expiresAt?: string;
      reviveCount?: number;
    }> => {
      if (!activeRun) {
        return { ok: false, error: 'No active game session.' };
      }
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Zenze-Task-Session': sessionKey,
      };
      if (customerToken) {
        headers.Authorization = `Bearer ${customerToken}`;
      }
      const resp = await fetch('/api/cart-unlock/revive', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          runToken: activeRun.runToken,
          sessionKey,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        error?: string;
        expired?: boolean;
        run?: CartUnlockRunSummary;
        status?: CartUnlockStatusResponse;
      };
      if (data.status?.serverNow) {
        const serverMs = Date.parse(data.status.serverNow);
        if (Number.isFinite(serverMs)) {
          setServerNowOffsetMs(serverMs - Date.now());
        }
      }
      if (!resp.ok) {
        if (data.expired && data.run) {
          setActiveRun(null);
          setPausedRun(null);
          setResultRun(data.run);
        }
        return {
          ok: false,
          expired: Boolean(data.expired),
          error: data.error || 'Unable to revive right now.',
        };
      }
      if (data.run) {
        setActiveRun(data.run);
      }
      return {
        ok: true,
        expiresAt: data.run?.expiresAt,
        reviveCount: data.run?.reviveCount,
      };
    },
    [activeRun, customerToken, sessionKey]
  );

  useEffect(() => {
    if (activeSlotIndex === null) return;
    const interceptor = () => {
      const currentSlot = mysterySession?.slots.find(
        (s) => s.slotIndex === activeSlotIndexRef.current
      );
      if (!currentSlot || currentSlot.status === 'Completed') {
        closeActiveViewport();
        void checkPausedStatus();
        return true;
      }
      pushOverlayState('mystery-3d');
      setExitConfirmSignal((n) => n + 1);
      return true;
    };
    setPopInterceptor(interceptor);
    return () => setPopInterceptor(null);
  }, [activeSlotIndex, mysterySession, setPopInterceptor, pushOverlayState, closeActiveViewport, checkPausedStatus]);

  const handleResumeGame = async () => {
    if (!pausedRun || resuming) return;
    playTapSound();
    setResuming(true);
    try {
      const res = await apiRequest<{
        run: CartUnlockRunSummary;
        session: CustomerMysterySession;
        status: CartUnlockStatusResponse;
      }>('/api/cart-unlock/resume', {
        method: 'POST',
        token: customerToken || undefined,
        headers: { 'X-Zenze-Task-Session': sessionKey },
        body: {
          runToken: pausedRun.runToken,
          sessionKey,
        },
      });
      if (res.status?.serverNow) {
        const serverMs = Date.parse(res.status.serverNow);
        if (Number.isFinite(serverMs)) {
          setServerNowOffsetMs(serverMs - Date.now());
        }
      }
      setPausedRun(null);
      setManualModalOpen(false);
      setConfirmAbandonOpen(false);
      setActiveRun(res.run);

      if (res.run.selectedGameEngineKey === 'grand_meridian') {
        setMysterySession(null);
        setActiveSlotIndex(null);
        pushOverlayState('mystery-3d');
        setGmViewportOpen(true);
        window.dispatchEvent(
          new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
            detail: { source: 'global-resume-host', viewportOpen: true, pausedRun: null },
          })
        );
        return;
      }

      if (!res.session || !Array.isArray(res.session.slots) || res.session.slots.length === 0) {
        setActiveRun(null);
        showToast('Game levels could not be loaded for this session. Please try again.');
        void checkPausedStatus();
        return;
      }

      setMysterySession(res.session);

      const ordered = getOrderedSlots(res.session.slots);
      const savedSlot = ordered.find((s) => s.slotIndex === res.run.currentSlotIndex);
      const fallbackSlot =
        ordered.find((s, i) => {
          const prevDone = i === 0 || ordered[i - 1]?.status === 'Completed';
          return s.status !== 'Completed' && prevDone;
        }) || ordered[0];
      const targetSlot = savedSlot && savedSlot.status !== 'Completed' ? savedSlot : fallbackSlot;

      if (targetSlot) {
        warmSlotTextures(targetSlot);
        setExitConfirmSignal(0);
        pushOverlayState('mystery-3d');
        setActiveSlotIndex(targetSlot.slotIndex);
        window.dispatchEvent(
          new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
            detail: { source: 'global-resume-host', viewportOpen: true, pausedRun: null },
          })
        );
      } else {
        setActiveRun(null);
        showToast('No playable game level was found. Please try again.');
        void checkPausedStatus();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to resume paused game.');
      void checkPausedStatus();
    } finally {
      setResuming(false);
    }
  };

  const handleConfirmAbandonGame = async () => {
    if (!pausedRun || abandoning) return;
    playTapSound();
    setAbandoning(true);
    try {
      await apiRequest<{ run: CartUnlockRunSummary; status: CartUnlockStatusResponse }>(
        '/api/cart-unlock/abandon',
        {
          method: 'POST',
          token: customerToken || undefined,
          headers: { 'X-Zenze-Task-Session': sessionKey },
          body: {
            runToken: pausedRun.runToken,
            sessionKey,
          },
        }
      );
      setPausedRun(null);
      setManualModalOpen(false);
      setConfirmAbandonOpen(false);
      window.dispatchEvent(
        new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
          detail: { source: 'global-resume-host', viewportOpen: false, pausedRun: null },
        })
      );
      showToast('Paused game session exited.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to exit paused game.');
    } finally {
      setAbandoning(false);
    }
  };

  const showFloatingChip =
    Boolean(pausedRun) &&
    !manualModalOpen &&
    activeSlotIndex === null &&
    !gmViewportOpen &&
    !externalViewportOpen &&
    !resultRun;

  const showPausedModal =
    Boolean(pausedRun) &&
    manualModalOpen &&
    activeSlotIndex === null &&
    !gmViewportOpen &&
    !externalViewportOpen &&
    !resultRun;

  const orderedSlots = mysterySession ? getOrderedSlots(mysterySession.slots) : [];
  const activeSlot =
    activeSlotIndex !== null
      ? orderedSlots.find((s) => s.slotIndex === activeSlotIndex) || null
      : null;
  const activeOrderedIdx = activeSlot
    ? orderedSlots.findIndex((s) => s.slotIndex === activeSlot.slotIndex)
    : -1;
  const completedSlotNumbers = orderedSlots
    .filter((s) => s.status === 'Completed')
    .map((s) => s.slotIndex);

  return (
    <>
      {/* Persistent, non-blocking RESUME GAME button across all customer pages (never auto-opens popup) */}
      {showFloatingChip && pausedRun && (
        <button
          type="button"
          onClick={() => {
            playTapSound();
            setConfirmAbandonOpen(false);
            setManualModalOpen(true);
          }}
          data-testid="global-resume-game-chip"
          aria-label={`Resume paused ZENZE UNLOCK game at Level ${pausedRun.currentLevel}, ${formatCountdownMMSS(pausedRun.pausedRemainingSec ?? pausedRun.remainingSec)} remaining`}
          className={`fixed left-3 sm:left-5 z-40 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-[#0B0B0D]/95 hover:bg-[#1A1714] text-[#FAF7F0] border border-[#C6A769] shadow-[0_10px_28px_-8px_rgba(0,0,0,0.6)] transition-all duration-200 cursor-pointer ${
            offsetBottomNav
              ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]'
              : 'bottom-[max(1rem,env(safe-area-inset-bottom))]'
          }`}
        >
          <span className="w-6 h-6 rounded-full bg-[#C6A769] text-[#0B0B0D] flex items-center justify-center shrink-0">
            <Play className="w-3 h-3 fill-current ml-0.5" />
          </span>
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] whitespace-nowrap">
            RESUME GAME
          </span>
          <span className="text-[11px] font-mono-tabular text-[#D8BA73] pl-1 border-l border-white/15 whitespace-nowrap">
            {formatCountdownMMSS(pausedRun.pausedRemainingSec ?? pausedRun.remainingSec)}
          </span>
        </button>
      )}

      {/* Paused Game Screen — opens ONLY when customer manually clicks RESUME GAME */}
      {showPausedModal && pausedRun && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="zenze-paused-game-title"
          data-testid="paused-game-modal"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-2xl border-2 border-[#C6A769] bg-[#FAF9F7] dark:bg-[#111114] text-[#141413] dark:text-[#F5F3EE] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0B0B0D] text-white border-b border-[#C6A769]/40 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-full bg-[#C6A769]/20 border border-[#C6A769] flex items-center justify-center text-[#D8BA73] shrink-0">
                  <PauseCircle className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h2
                    id="zenze-paused-game-title"
                    className="font-display text-lg sm:text-xl font-semibold tracking-[0.12em] uppercase text-[#FAF7F0] truncate"
                  >
                    YOUR GAME IS PAUSED!
                  </h2>
                  <p className="text-[11px] font-mono-tabular text-[#D8BA73]">
                    Timer stopped — progress saved safely
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close paused game screen"
                onClick={() => {
                  setConfirmAbandonOpen(false);
                  setManualModalOpen(false);
                }}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!confirmAbandonOpen ? (
              <div className="p-6 space-y-5">
                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#18181D] border border-[#E8E4DC] dark:border-[#27272C]">
                    <span className="text-[#6B6862] dark:text-[#A39F97]">Current level</span>
                    <span className="font-mono-tabular font-semibold" data-testid="paused-current-level">
                      Level {pausedRun.currentLevel} of {CART_UNLOCK_LEVEL_COUNT}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#18181D] border border-[#E8E4DC] dark:border-[#27272C]">
                    <span className="text-[#6B6862] dark:text-[#A39F97] inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-[#C6A769]" />
                      Time remaining
                    </span>
                    <span
                      className="font-mono-tabular font-bold text-[#8C1D2F] dark:text-[#F09BA8]"
                      data-testid="paused-time-remaining"
                    >
                      {formatCountdownMMSS(pausedRun.pausedRemainingSec ?? pausedRun.remainingSec)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#18181D] border border-[#E8E4DC] dark:border-[#27272C]">
                    <span className="text-[#6B6862] dark:text-[#A39F97] inline-flex items-center gap-1.5">
                      <Gamepad2 className="w-4 h-4 text-[#C6A769]" />
                      Completed levels
                    </span>
                    <span className="font-mono-tabular font-semibold" data-testid="paused-completed-levels">
                      {pausedRun.completedLevels.length} / {CART_UNLOCK_LEVEL_COUNT}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col-reverse sm:flex-row gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      playTapSound();
                      setConfirmAbandonOpen(true);
                    }}
                    disabled={resuming}
                    data-testid="paused-exit-game-btn"
                    className="flex-1 min-h-[48px] px-5 py-3 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] bg-[#FFFFFF] dark:bg-[#18181D] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#FEF2F2] hover:border-[#DC2626]/40 hover:text-[#991B1B] dark:hover:bg-[#2A1416] dark:hover:text-[#FCA5A5] text-xs font-semibold uppercase tracking-[0.16em] transition-colors cursor-pointer"
                  >
                    EXIT GAME
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleResumeGame()}
                    disabled={resuming}
                    data-testid="paused-resume-game-btn"
                    className="flex-1 min-h-[48px] px-5 py-3 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white border border-[#C6A769]/60 shadow-lg text-xs font-bold uppercase tracking-[0.18em] inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>{resuming ? 'RESUMING...' : 'RESUME GAME'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-6 space-y-5" data-testid="paused-abandon-confirm">
                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FEF2F2] dark:bg-[#2A1416] border border-[#DC2626]/30 text-sm text-[#7F1D1D] dark:text-[#FCA5A5]">
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Are you sure you want to permanently exit this paused game? Your current progress in this run will be abandoned, and this attempt will still count toward your daily limit.
                  </p>
                </div>
                <div className="flex flex-col-reverse sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmAbandonOpen(false)}
                    disabled={abandoning}
                    className="flex-1 min-h-[46px] px-4 py-2.5 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] bg-[#FFFFFF] dark:bg-[#18181D] text-xs font-semibold uppercase tracking-[0.14em] cursor-pointer"
                  >
                    Keep Paused
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmAbandonGame()}
                    disabled={abandoning}
                    data-testid="paused-confirm-abandon-btn"
                    className="flex-1 min-h-[46px] px-4 py-2.5 rounded-lg bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-xs font-bold uppercase tracking-[0.14em] disabled:opacity-60 cursor-pointer"
                  >
                    {abandoning ? 'Exiting...' : 'Confirm Exit'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {resultRun && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border-2 border-[#C6A769] bg-[#FAF9F7] dark:bg-[#111114] text-[#141413] dark:text-[#F5F3EE] shadow-2xl">
            <div className="px-6 py-5 bg-[#0B0B0D] text-white border-b border-[#C6A769]/40 flex items-center gap-3">
              {resultRun.status === 'completed' ? (
                <Award className="w-7 h-7 text-[#D8BA73] shrink-0" />
              ) : (
                <Clock className="w-7 h-7 text-[#F87171] shrink-0" />
              )}
              <div>
                <h2 className="font-display text-xl font-semibold tracking-[0.1em] uppercase">
                  {resultRun.status === 'completed' ? 'ZENZE UNLOCK COMPLETED' : 'TIME LIMIT EXPIRED'}
                </h2>
                <p className="text-xs font-mono-tabular text-[#D8BA73]">
                  {resultRun.status === 'completed'
                    ? `Completed in ${formatCountdownMMSS(resultRun.completionDurationSec ?? 0)} · ${resultRun.discountTier}`
                    : 'The 5:00 timer ended. Previously earned valid product offers remain saved.'}
                </p>
              </div>
            </div>
            <div className="p-6 space-y-4">
              {resultRun.rewards.length > 0 ? (
                <div className="space-y-2.5">
                  {resultRun.rewards.map((reward) => (
                    <div
                      key={reward.id}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#18181D] border border-emerald-600/40"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{reward.productName}</p>
                          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                            Saved {formatINR(reward.discountAmount)} · {formatValidityRemaining(reward.expiresAt)}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono-tabular text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {formatINR(reward.unlockedPrice)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#57544F] dark:text-[#B5B0A8]">
                  Your previously earned valid offers in your cart remain saved.
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setResultRun(null);
                  navigate('/cart');
                }}
                className="w-full min-h-[48px] px-6 py-3 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white text-xs font-bold uppercase tracking-[0.16em] cursor-pointer"
              >
                VIEW CART &amp; DISCOUNTS
              </button>
            </div>
          </div>
        </div>
      )}

      {gmViewportOpen && activeRun && activeRun.selectedGameEngineKey === 'grand_meridian' && (
        <GrandMeridianGame
          embeddedMode
          initialExternalSnapshot={
            (activeRun.savedState?.grandMeridianState as unknown as GrandMeridianSnapshot | null) || null
          }
          serverExpiresAt={activeRun.expiresAt}
          serverNowOffsetMs={serverNowOffsetMs}
          onCompleteSession={(res) =>
            void finalizeRun(activeRun, {
              enemiesDefeated: res.enemiesDefeated,
              heroHp: res.heroHp,
              ammoCollected: res.ammoCollected,
            })
          }
          initialReviveCount={activeRun.reviveCount || 0}
          onReviveSession={handleReviveGrandMeridian}
          onTimerExpire={() => void finalizeRun(activeRun)}
          onExit={() => {
            const exitingRun = activeRun;
            closeActiveViewport();
            const finishExit = () => {
              window.dispatchEvent(
                new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
                  detail: { source: 'global-resume-host', viewportOpen: false },
                })
              );
              void checkPausedStatus();
              navigate('/cart');
            };
            if (exitingRun && exitingRun.status === 'active') {
              void apiRequest('/api/cart-unlock/abandon', {
                method: 'POST',
                token: customerToken || undefined,
                headers: { 'X-Zenze-Task-Session': sessionKey },
                body: { runToken: exitingRun.runToken, sessionKey },
              })
                .catch(() => {})
                .finally(finishExit);
              return;
            }
            finishExit();
          }}
        />
      )}

      {activeRun && mysterySession && activeSlot && activeRun.selectedGameEngineKey !== 'grand_meridian' && activeRun.selectedGameEngineKey !== 'survival_sprint' && (() => {
        const isCurrentCompleted = activeSlot.status === 'Completed';
        const nextSequentialSlot =
          isCurrentCompleted && activeOrderedIdx >= 0 && activeOrderedIdx + 1 < orderedSlots.length
            ? orderedSlots[activeOrderedIdx + 1]
            : null;
        const nextSequentialLevel = nextSequentialSlot ? activeOrderedIdx + 2 : null;
        return (
          <Mystery3DViewport
            apiBasePath={`/api/products/${encodeURIComponent(activeRun.primaryProductSlug)}/mystery`}
            sessionKey={activeRun.mysterySessionKey}
            customerToken={customerToken}
            slot={activeSlot}
            initialSavedState={activeRun.savedState}
            completedLevelSlots={completedSlotNumbers}
            onPauseRequest={sendPauseRequest}
            onSessionUpdate={(next) => setMysterySession(next)}
            nextSlotTitle={nextSequentialLevel ? `LEVEL ${nextSequentialLevel}` : null}
            onNextSlot={
              nextSequentialSlot
                ? () => {
                    playTapSound();
                    warmSlotTextures(nextSequentialSlot);
                    setActiveSlotIndex(nextSequentialSlot.slotIndex);
                  }
                : undefined
            }
            sessionProgress={{
              completedCount: mysterySession.completedCount,
              totalRequired: CART_UNLOCK_LEVEL_COUNT,
            }}
            challengeTimer={{
              expiresAt: activeRun.expiresAt,
              serverNowOffsetMs,
            }}
            onChallengeTimerExpire={() => void finalizeRun(activeRun)}
            completionActionLabel="View Rewards"
            onAllLevelsComplete={() => void finalizeRun(activeRun)}
            exitConfirmSignal={exitConfirmSignal}
            onClose={() => {
              closeActiveViewport();
              window.dispatchEvent(
                new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
                  detail: { source: 'global-resume-host', viewportOpen: false },
                })
              );
              if (mysterySession.completedCount >= CART_UNLOCK_LEVEL_COUNT) {
                void finalizeRun(activeRun);
              } else {
                void checkPausedStatus();
              }
            }}
          />
        );
      })()}
    </>
  );
}
