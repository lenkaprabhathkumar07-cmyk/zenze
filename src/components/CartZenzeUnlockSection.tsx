import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  Gamepad2,
  Play,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';
import { playSuccessSound, playTapSound } from '../lib/challengeAudio';
import {
  CART_UNLOCK_DAILY_LIMIT,
  CART_UNLOCK_DURATION_SECONDS,
  CART_UNLOCK_LEVEL_COUNT,
  CART_UNLOCK_RULES,
  CART_UNLOCK_UPDATED_EVENT,
  formatCountdownMMSS,
  formatValidityRemaining,
  type CartUnlockRunSummary,
  type CartUnlockSavedGameState,
  type CartUnlockSnapshotItem,
  type CartUnlockStatusResponse,
} from '../shared/cartUnlock';
import type {
  CustomerMysterySession,
  CustomerMysterySlotItem,
  Mystery3DSceneConfig,
} from '../shared/types';
import { Mystery3DViewport } from './mystery3d/Mystery3DViewport';
import { prewarmLevelPbrBitmaps } from './mystery3d/textures';

const SESSION_STORAGE_KEY = 'zenze_task_session_id';

export function getOrCreateCartUnlockSessionKey(): string {
  try {
    const existing = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const randomPart = Array.from(window.crypto.getRandomValues(new Uint8Array(8)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const nextKey = `zk_ts_${randomPart}`;
    window.localStorage.setItem(SESSION_STORAGE_KEY, nextKey);
    return nextKey;
  } catch {
    return `zk_ts_${Math.random().toString(36).slice(2, 12)}`;
  }
}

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
    // ignore prewarm failures on restricted environments
  }
}

interface Props {
  productIds: number[];
  cartSnapshot?: CartUnlockSnapshotItem[];
  onRewardsUpdated?: () => void;
}

export function CartZenzeUnlockSection({ productIds, cartSnapshot, onRewardsUpdated }: Props) {
  const { customerToken, pushOverlayState, popOverlayState, setPopInterceptor, showToast } = useStore();
  const [sessionKey] = useState<string>(() => getOrCreateCartUnlockSessionKey());
  const [status, setStatus] = useState<CartUnlockStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const [activeRun, setActiveRun] = useState<CartUnlockRunSummary | null>(null);
  const [pausedRun, setPausedRun] = useState<CartUnlockRunSummary | null>(null);
  const [mysterySession, setMysterySession] = useState<CustomerMysterySession | null>(null);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const [serverNowOffsetMs, setServerNowOffsetMs] = useState<number>(0);
  const [liveRemainingSec, setLiveRemainingSec] = useState<number>(0);
  const [exitConfirmSignal, setExitConfirmSignal] = useState<number>(0);

  const [resultRun, setResultRun] = useState<CartUnlockRunSummary | null>(null);
  const completingRef = useRef(false);
  const activeSlotIndexRef = useRef<number | null>(null);
  activeSlotIndexRef.current = activeSlotIndex;

  const productIdsKey = useMemo(
    () => Array.from(new Set(productIds.filter((n) => n > 0))).sort((a, b) => a - b).join(','),
    [productIds]
  );

  const snapshotKey = useMemo(() => {
    if (cartSnapshot && cartSnapshot.length > 0) {
      return JSON.stringify(
        cartSnapshot.map((item) => ({
          productId: item.productId,
          variantId: item.variantId ?? null,
          sizeCode: item.sizeCode || '',
          colorName: item.colorName || '',
          quantity: Math.max(1, item.quantity || 1),
        }))
      );
    }
    return '';
  }, [cartSnapshot]);

  const fetchStatus = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      qs.set('sessionKey', sessionKey);
      if (productIdsKey) qs.set('productIds', productIdsKey);
      if (snapshotKey) qs.set('cartSnapshot', snapshotKey);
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
      setStatus(res);
      if (res.activeRun && res.activeRun.status === 'active' && res.activeRun.remainingSec > 0) {
        setActiveRun(res.activeRun);
        setPausedRun(null);
      } else if (res.pausedRun && res.pausedRun.status === 'paused' && res.pausedRun.remainingSec > 0) {
        setPausedRun(res.pausedRun);
        if (!activeSlotIndexRef.current) setActiveRun(null);
      } else if (!activeSlotIndexRef.current) {
        setActiveRun(null);
        setPausedRun(null);
      }
    } catch {
      // Keep last known status on transient network failure
    } finally {
      setLoadingStatus(false);
    }
  }, [sessionKey, productIdsKey, snapshotKey, customerToken]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ source?: string }>).detail;
      if (detail?.source === 'cart-unlock-section') return;
      void fetchStatus();
    };
    window.addEventListener(CART_UNLOCK_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(CART_UNLOCK_UPDATED_EVENT, onUpdated);
  }, [fetchStatus]);

  // Keep compact remaining timer synced for active runs (frozen for paused runs)
  useEffect(() => {
    if (pausedRun && pausedRun.status === 'paused') {
      setLiveRemainingSec(pausedRun.pausedRemainingSec ?? pausedRun.remainingSec);
      return;
    }
    if (!activeRun || activeRun.status !== 'active') {
      setLiveRemainingSec(0);
      return;
    }
    const expMs = Date.parse(activeRun.expiresAt);
    if (!Number.isFinite(expMs)) return;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((expMs - (Date.now() + serverNowOffsetMs)) / 1000));
      setLiveRemainingSec(rem);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeRun, pausedRun, serverNowOffsetMs]);

  const closeActiveViewport = useCallback(() => {
    setActiveSlotIndex(null);
    setExitConfirmSignal(0);
    popOverlayState();
  }, [popOverlayState]);

  const finalizeRun = useCallback(
    async (runToFinalize: CartUnlockRunSummary) => {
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
          },
        });
        if (activeSlotIndexRef.current !== null) {
          closeActiveViewport();
        }
        setStatus(res.status);
        setActiveRun(null);
        setPausedRun(null);
        setMysterySession(null);
        setResultRun(res.run);
        if (res.run.status === 'completed') {
          playSuccessSound();
        }
        window.dispatchEvent(
          new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
            detail: { source: 'cart-unlock-section', viewportOpen: false, pausedRun: null },
          })
        );
        onRewardsUpdated?.();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to finalize challenge.');
      } finally {
        completingRef.current = false;
      }
    },
    [customerToken, sessionKey, closeActiveViewport, onRewardsUpdated, showToast]
  );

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
          const data = (await resp.json()) as {
            run?: CartUnlockRunSummary;
            status?: CartUnlockStatusResponse;
          };
          if (data?.status) setStatus(data.status);
          if (data?.run?.status === 'paused') {
            setPausedRun(data.run);
            setActiveRun(null);
            window.dispatchEvent(
              new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
                detail: { source: 'cart-unlock-section', viewportOpen: false, pausedRun: data.run },
              })
            );
          }
        }
      } catch {
        // Never block exit
      }
    },
    [activeRun, sessionKey, customerToken]
  );

  useEffect(() => {
    if (activeSlotIndex === null) {
      setPopInterceptor(null);
      return;
    }
    const interceptor = () => {
      const currentSlot = mysterySession?.slots.find(
        (s) => s.slotIndex === activeSlotIndexRef.current
      );
      if (!currentSlot || currentSlot.status === 'Completed') {
        closeActiveViewport();
        void fetchStatus();
        return true;
      }
      pushOverlayState('mystery-3d');
      setExitConfirmSignal((n) => n + 1);
      return true;
    };
    setPopInterceptor(interceptor);
    return () => setPopInterceptor(null);
  }, [activeSlotIndex, mysterySession, setPopInterceptor, pushOverlayState, closeActiveViewport, fetchStatus]);

  const handleOpenRules = () => {
    playTapSound();
    setStartError(null);
    setRulesOpen(true);
    void fetchStatus();
  };

  const handleCancelRules = () => {
    playTapSound();
    setStartError(null);
    setRulesOpen(false);
  };

  const handleStartOrResumeGame = async () => {
    playTapSound();
    setStartError(null);
    setStarting(true);
    try {
      const targetPaused = pausedRun && pausedRun.status === 'paused' ? pausedRun : null;
      let runOut: CartUnlockRunSummary;
      let sessionOut: CustomerMysterySession;
      let statusOut: CartUnlockStatusResponse;

      if (targetPaused) {
        const res = await apiRequest<{
          run: CartUnlockRunSummary;
          session: CustomerMysterySession;
          status: CartUnlockStatusResponse;
        }>('/api/cart-unlock/resume', {
          method: 'POST',
          token: customerToken || undefined,
          headers: { 'X-Zenze-Task-Session': sessionKey },
          body: {
            runToken: targetPaused.runToken,
            sessionKey,
          },
        });
        runOut = res.run;
        sessionOut = res.session;
        statusOut = res.status;
      } else {
        const ids = productIdsKey
          ? productIdsKey
              .split(',')
              .map((v) => Number(v))
              .filter((n) => Number.isInteger(n) && n > 0)
          : [];
        const res = await apiRequest<{
          resumed: boolean;
          run: CartUnlockRunSummary;
          session: CustomerMysterySession;
          status: CartUnlockStatusResponse;
        }>('/api/cart-unlock/start', {
          method: 'POST',
          token: customerToken || undefined,
          headers: { 'X-Zenze-Task-Session': sessionKey },
          body: {
            sessionKey,
            productIds: ids,
            cartSnapshot: cartSnapshot && cartSnapshot.length > 0 ? cartSnapshot : undefined,
          },
        });
        runOut = res.run;
        sessionOut = res.session;
        statusOut = res.status;
      }

      if (statusOut?.serverNow) {
        const serverMs = Date.parse(statusOut.serverNow);
        if (Number.isFinite(serverMs)) {
          setServerNowOffsetMs(serverMs - Date.now());
        }
      }
      setStatus(statusOut);
      setPausedRun(null);
      setActiveRun(runOut);
      setMysterySession(sessionOut);
      setRulesOpen(false);

      const ordered = getOrderedSlots(sessionOut.slots);
      const savedSlot = targetPaused
        ? ordered.find((s) => s.slotIndex === runOut.currentSlotIndex)
        : undefined;
      const fallbackSlot =
        ordered.find((s, i) => {
          const prevDone = i === 0 || ordered[i - 1]?.status === 'Completed';
          return s.status !== 'Completed' && prevDone;
        }) || ordered[0];
      const nextSlot = savedSlot && savedSlot.status !== 'Completed' ? savedSlot : fallbackSlot;

      if (nextSlot) {
        warmSlotTextures(nextSlot);
        setExitConfirmSignal(0);
        pushOverlayState('mystery-3d');
        setActiveSlotIndex(nextSlot.slotIndex);
        window.dispatchEvent(
          new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
            detail: { source: 'cart-unlock-section', viewportOpen: true, pausedRun: null },
          })
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start ZENZE UNLOCK.';
      setStartError(msg);
      void fetchStatus();
    } finally {
      setStarting(false);
    }
  };

  const handleSessionUpdate = useCallback(
    (nextSession: CustomerMysterySession) => {
      setMysterySession(nextSession);
      if (
        nextSession.completedCount >= CART_UNLOCK_LEVEL_COUNT &&
        activeRun &&
        activeRun.status === 'active'
      ) {
        // Auto-finalize when player reaches all 5 completed chapters
        // Result screen opens immediately when player clicks View Rewards or exits final banner
      }
    },
    [activeRun]
  );

  const dailyLimit = status?.dailyLimit ?? CART_UNLOCK_DAILY_LIMIT;
  const usedToday = status?.usedToday ?? 0;
  const remainingToday = status?.remainingToday ?? dailyLimit;
  const hasPausedRun = Boolean(pausedRun && pausedRun.status === 'paused' && (pausedRun.pausedRemainingSec ?? pausedRun.remainingSec) > 0);
  const hasActiveRun = hasPausedRun || Boolean(activeRun && activeRun.status === 'active' && liveRemainingSec > 0);
  const canLaunchAction = hasActiveRun || Boolean(status?.canStartNewRun);
  const orderedSlots = mysterySession ? getOrderedSlots(mysterySession.slots) : [];
  const activeSlot =
    activeSlotIndex !== null
      ? orderedSlots.find((s) => s.slotIndex === activeSlotIndex) || null
      : null;
  const activeOrderedIdx = activeSlot
    ? orderedSlots.findIndex((s) => s.slotIndex === activeSlot.slotIndex)
    : -1;

  return (
    <div className="w-full">
      {/* Primary Game-Start Button + Compact Daily Limit Line */}
      <div className="flex flex-col items-center sm:items-stretch gap-2">
        <button
          type="button"
          onClick={handleOpenRules}
          data-testid="play-zenze-unlock-btn"
          className="group relative w-full min-h-[60px] px-6 py-4 rounded-xl bg-gradient-to-r from-[#0B0B0D] via-[#1C1814] to-[#0B0B0D] hover:from-[#161310] hover:via-[#2A2218] hover:to-[#161310] text-white border-2 border-[#C6A769] hover:border-[#E2C98A] shadow-[0_14px_30px_-14px_rgba(198,167,105,0.55)] flex items-center justify-center gap-3 transition-all duration-200 active:scale-[0.99] cursor-pointer"
        >
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#C6A769] text-[#0B0B0D] shrink-0 shadow-sm group-hover:scale-105 transition-transform">
            {hasActiveRun ? (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            ) : (
              <Gamepad2 className="w-5 h-5" />
            )}
          </span>
          <span className="font-display text-base sm:text-lg font-semibold uppercase tracking-[0.16em] text-[#FBF7EE]">
            {hasActiveRun
              ? `RESUME ZENZE UNLOCK · ${formatCountdownMMSS(liveRemainingSec)}`
              : 'PLAY ZENZE UNLOCK'}
          </span>
          <Sparkles className="w-4 h-4 text-[#D8BA73] shrink-0" aria-hidden="true" />
        </button>

        <p
          data-testid="zenze-unlock-daily-stats"
          className="text-center text-[11px] font-mono-tabular tracking-wide text-[#6B6862] dark:text-[#A39F97]"
        >
          {loadingStatus
            ? `Daily Attempts: ${dailyLimit} | Used: — | Remaining: —`
            : `Daily Attempts: ${dailyLimit} | Used: ${usedToday} | Remaining: ${remainingToday}`}
        </p>
        {!loadingStatus && remainingToday <= 0 && status?.exhaustedMessage && (
          <p
            role="alert"
            className="text-center text-xs font-medium text-[#8C1D2F] dark:text-[#FCA5A5] px-3 py-2 rounded-lg bg-[#FEF2F2] dark:bg-[#2A1416] border border-[#DC2626]/30"
          >
            {status.exhaustedMessage}
          </p>
        )}
      </div>

      {/* Rules Popup / Full-Screen Game Introduction */}
      {rulesOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="zenze-unlock-rules-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border-2 border-[#C6A769] bg-[#FAF9F7] dark:bg-[#111114] text-[#141413] dark:text-[#F5F3EE] shadow-2xl">
            {/* Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 sm:px-7 py-4 bg-[#0B0B0D] text-white border-b border-[#C6A769]/40">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-full bg-[#C6A769]/20 border border-[#C6A769] flex items-center justify-center text-[#D8BA73] shrink-0">
                  <Gamepad2 className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h2
                    id="zenze-unlock-rules-title"
                    className="font-display text-lg sm:text-xl font-semibold tracking-[0.12em] uppercase text-[#FAF7F0] truncate"
                  >
                    ZENZE UNLOCK – GAME RULES
                  </h2>
                  <p className="text-[11px] font-mono-tabular text-[#D8BA73]">
                    {CART_UNLOCK_LEVEL_COUNT} 3D Levels · {Math.floor(CART_UNLOCK_DURATION_SECONDS / 60)}:00 Continuous Timer
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelRules}
                aria-label="Close game rules"
                className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-7 space-y-5">
              {/* Attempts Summary */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[#C6A769]/45 bg-[#FFFFFF] dark:bg-[#18181D]">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-medium">
                  <ShieldCheck className="w-4 h-4 text-[#C6A769] shrink-0" />
                  <span>
                    Daily Attempts: <strong className="font-mono-tabular">{dailyLimit}</strong>{' '}
                    <span className="text-[#8E8980]">|</span> Used:{' '}
                    <strong className="font-mono-tabular">{usedToday}</strong>{' '}
                    <span className="text-[#8E8980]">|</span> Remaining:{' '}
                    <strong
                      className={`font-mono-tabular ${
                        remainingToday > 0
                          ? 'text-[#15803D] dark:text-[#86EFAC]'
                          : 'text-[#DC2626] dark:text-[#FCA5A5]'
                      }`}
                    >
                      {remainingToday}
                    </strong>
                  </span>
                </div>
                {hasActiveRun && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                    <Clock className="w-3.5 h-3.5" />
                    {hasPausedRun && pausedRun
                      ? `Paused at Level ${pausedRun.currentLevel}: ${formatCountdownMMSS(pausedRun.pausedRemainingSec ?? pausedRun.remainingSec)} left`
                      : `Active Run: ${formatCountdownMMSS(liveRemainingSec)} left`}
                  </span>
                )}
              </div>

              {/* Exact 11 Rules List */}
              <ul className="space-y-2.5 text-xs sm:text-sm text-[#2E2C29] dark:text-[#E5E2DB]">
                {CART_UNLOCK_RULES.map((rule, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 p-2.5 rounded-lg bg-[#FFFFFF] dark:bg-[#18181D] border border-[#E8E4DC] dark:border-[#27272C]"
                  >
                    <span className="w-5 h-5 rounded-full bg-[#0B0B0D] dark:bg-[#C6A769] text-[#D8BA73] dark:text-[#0B0B0D] text-[10px] font-mono-tabular font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="leading-snug">{rule}</span>
                  </li>
                ))}
              </ul>

              {/* Inline eligibility / error message */}
              {(startError || (!hasActiveRun && status?.startDisabledReason)) && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 rounded-lg border border-[#DC2626]/35 bg-[#FEF2F2] dark:bg-[#2A1416] text-xs text-[#991B1B] dark:text-[#FCA5A5]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{startError || status?.startDisabledReason}</span>
                </div>
              )}

              {/* Actions: START GAME & CANCEL */}
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
                <button
                  type="button"
                  onClick={handleCancelRules}
                  disabled={starting}
                  data-testid="zenze-unlock-cancel-btn"
                  className="min-h-[48px] px-6 py-3 rounded-lg border border-[#D4CFC5] dark:border-[#34343B] bg-[#FFFFFF] dark:bg-[#18181D] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#F3F0EA] dark:hover:bg-[#222229] text-xs font-semibold uppercase tracking-[0.16em] transition-colors cursor-pointer"
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartOrResumeGame()}
                  disabled={starting || !canLaunchAction}
                  data-testid="zenze-unlock-start-btn"
                  className="min-h-[48px] px-7 py-3 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white border border-[#C6A769]/60 shadow-lg text-xs font-bold uppercase tracking-[0.18em] inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>
                    {starting
                      ? 'Starting 3D Game...'
                      : hasActiveRun
                        ? 'RESUME GAME'
                        : 'START GAME'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Result Screen Modal */}
      {resultRun && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="zenze-unlock-result-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border-2 border-[#C6A769] bg-[#FAF9F7] dark:bg-[#111114] text-[#141413] dark:text-[#F5F3EE] shadow-2xl">
            <div className="px-6 py-5 bg-[#0B0B0D] text-white border-b border-[#C6A769]/40 flex items-center gap-3">
              {resultRun.status === 'completed' ? (
                <Award className="w-7 h-7 text-[#D8BA73] shrink-0" />
              ) : (
                <Clock className="w-7 h-7 text-[#F87171] shrink-0" />
              )}
              <div>
                <h2
                  id="zenze-unlock-result-title"
                  className="font-display text-xl font-semibold tracking-[0.1em] uppercase"
                >
                  {resultRun.status === 'completed'
                    ? 'ZENZE UNLOCK COMPLETED'
                    : 'TIME LIMIT EXPIRED'}
                </h2>
                <p className="text-xs font-mono-tabular text-[#D8BA73]">
                  {resultRun.status === 'completed'
                    ? `Completed in ${formatCountdownMMSS(resultRun.completionDurationSec ?? 0)} · ${resultRun.discountTier}`
                    : 'The 7:00 timer ended. Previously earned valid product offers remain saved.'}
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              {resultRun.rewards.length > 0 ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6B6862] dark:text-[#A39F97]">
                      Product-Specific Rewards Unlocked
                    </p>
                    <span className="text-xs font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                      Total Saved: {formatINR(resultRun.rewards.reduce((s, r) => s + r.discountAmount, 0))}
                    </span>
                  </div>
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
                            Saved {formatINR(reward.discountAmount)}
                            {reward.quantityAllocated > 1 ? ` (${reward.quantityAllocated} units)` : ''}
                            {' · '}
                            {formatValidityRemaining(reward.expiresAt)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono-tabular">
                        <span className="block text-[11px] line-through text-[#8E8980]">
                          {formatINR(reward.normalPrice)}
                        </span>
                        <span className="block text-sm font-bold text-emerald-700 dark:text-emerald-400">
                          {formatINR(reward.unlockedPrice)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#57544F] dark:text-[#B5B0A8]">
                  {resultRun.status === 'completed'
                    ? 'All 5 levels cleared! Any eligible unrewarded products with discounts configured will receive offers automatically. Previously earned valid offers remain saved.'
                    : 'No new rewards were added from this attempt. Previously earned valid offers in your cart remain saved.'}
                </p>
              )}

              <p className="text-center text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97]">
                Daily Attempts: {dailyLimit} | Used: {usedToday} | Remaining: {remainingToday}
              </p>

              <button
                type="button"
                onClick={() => {
                  playTapSound();
                  setResultRun(null);
                  onRewardsUpdated?.();
                }}
                className="w-full min-h-[48px] px-6 py-3 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white text-xs font-bold uppercase tracking-[0.16em] cursor-pointer"
              >
                APPLY DISCOUNT &amp; CONTINUE SHOPPING
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Existing First-Person 3D Mystery Viewport (Unchanged Gameplay, Continuous 7:00 Timer) */}
      {activeRun && mysterySession && activeSlot && (() => {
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
            completedLevelSlots={orderedSlots.filter((s) => s.status === 'Completed').map((s) => s.slotIndex)}
            onPauseRequest={sendPauseRequest}
            onSessionUpdate={handleSessionUpdate}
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
                  detail: { source: 'cart-unlock-section', viewportOpen: false },
                })
              );
              if (mysterySession.completedCount >= CART_UNLOCK_LEVEL_COUNT) {
                void finalizeRun(activeRun);
              } else {
                void fetchStatus();
              }
            }}
          />
        );
      })()}
    </div>
  );
}
