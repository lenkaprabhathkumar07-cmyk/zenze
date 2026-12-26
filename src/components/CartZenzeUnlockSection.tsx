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
  CART_UNLOCK_EXHAUSTED_MESSAGE,
  CART_UNLOCK_LEVEL_COUNT,
  CART_UNLOCK_RULES,
  CART_UNLOCK_UPDATED_EVENT,
  GRAND_MERIDIAN_UNLOCK_RULES,
  SURVIVAL_SPRINT_UNLOCK_RULES,
  formatCountdownMMSS,
  formatDailyBonusMessage,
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
import type { CartAssignedGameOption } from '../shared/gameLibrary';
import { SmartImage } from './SmartImage';
import { GrandMeridianGame } from './grandMeridian/GrandMeridianGame';
import type { GrandMeridianSnapshot } from './grandMeridian/types';
import { SurvivalSprintGame } from './survivalSprint/SurvivalSprintGame';
import type { SSSessionData } from './survivalSprint/types';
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
  cartId?: string;
  productIds: number[];
  cartSnapshot?: CartUnlockSnapshotItem[];
  onRewardsUpdated?: () => void;
}

export function CartZenzeUnlockSection({ cartId, productIds, cartSnapshot, onRewardsUpdated }: Props) {
  const { customerToken, pushOverlayState, popOverlayState, setPopInterceptor, showToast } = useStore();
  const [sessionKey] = useState<string>(() => getOrCreateCartUnlockSessionKey());
  const [status, setStatus] = useState<CartUnlockStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [selectedGameId, setSelectedGameId] = useState<number | null>(null);

  const [activeRun, setActiveRun] = useState<CartUnlockRunSummary | null>(null);
  const [pausedRun, setPausedRun] = useState<CartUnlockRunSummary | null>(null);
  const [mysterySession, setMysterySession] = useState<CustomerMysterySession | null>(null);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const [gmViewportOpen, setGmViewportOpen] = useState(false);
  const [ssSession, setSsSession] = useState<SSSessionData | null>(null);
  const [serverNowOffsetMs, setServerNowOffsetMs] = useState<number>(0);
  const [liveRemainingSec, setLiveRemainingSec] = useState<number>(0);
  const [exitConfirmSignal, setExitConfirmSignal] = useState<number>(0);

  const [resultRun, setResultRun] = useState<CartUnlockRunSummary | null>(null);
  const completingRef = useRef(false);
  const dailyBonusNotifiedRef = useRef(false);
  const onRewardsUpdatedRef = useRef(onRewardsUpdated);
  onRewardsUpdatedRef.current = onRewardsUpdated;
  const activeSlotIndexRef = useRef<number | null>(null);
  activeSlotIndexRef.current = activeSlotIndex;
  const gmViewportOpenRef = useRef(false);
  gmViewportOpenRef.current = gmViewportOpen;
  const ssViewportOpenRef = useRef(false);
  ssViewportOpenRef.current = Boolean(ssSession);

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
      if (res.dailyBonusUnlocked && !dailyBonusNotifiedRef.current) {
        dailyBonusNotifiedRef.current = true;
        onRewardsUpdatedRef.current?.();
      } else if (!res.dailyBonusUnlocked) {
        dailyBonusNotifiedRef.current = false;
      }
      const gamesList = res.availableGames || [];
      if (gamesList.length > 0) {
        setSelectedGameId((prev) =>
          prev && gamesList.some((g) => g.gameId === prev) ? prev : gamesList[0].gameId
        );
      } else {
        setSelectedGameId(null);
      }
      if (res.activeRun && res.activeRun.status === 'active' && res.activeRun.remainingSec > 0) {
        setActiveRun(res.activeRun);
        setPausedRun(null);
      } else if (res.pausedRun && res.pausedRun.status === 'paused' && res.pausedRun.remainingSec > 0) {
        setPausedRun(res.pausedRun);
        if (!activeSlotIndexRef.current && !gmViewportOpenRef.current && !ssViewportOpenRef.current) setActiveRun(null);
      } else if (!activeSlotIndexRef.current && !gmViewportOpenRef.current && !ssViewportOpenRef.current) {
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
    setGmViewportOpen(false);
    setSsSession(null);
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
        if (activeSlotIndexRef.current !== null || gmViewportOpenRef.current || ssViewportOpenRef.current) {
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
      if (data.status) {
        setStatus(data.status);
        if (data.status.serverNow) {
          const serverMs = Date.parse(data.status.serverNow);
          if (Number.isFinite(serverMs)) {
            setServerNowOffsetMs(serverMs - Date.now());
          }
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
      let sessionOut: CustomerMysterySession | undefined;
      let statusOut: CartUnlockStatusResponse;

      if (targetPaused) {
        const res = await apiRequest<{
          run: CartUnlockRunSummary;
          session?: CustomerMysterySession;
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
        const chosenGameId =
          selectedGameId || (status?.availableGames && status.availableGames[0]?.gameId) || undefined;
        const res = await apiRequest<{
          resumed: boolean;
          run: CartUnlockRunSummary;
          session?: CustomerMysterySession;
          status: CartUnlockStatusResponse;
        }>('/api/cart-unlock/start', {
          method: 'POST',
          token: customerToken || undefined,
          headers: { 'X-Zenze-Task-Session': sessionKey },
          body: {
            sessionKey,
            cartId: cartId || sessionKey,
            gameId: chosenGameId,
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
      setRulesOpen(false);

      // Launch internal Grand Meridian 3D game directly inside ZENZE Cart
      if (runOut.selectedGameEngineKey === 'grand_meridian') {
        setMysterySession(null);
        setActiveSlotIndex(null);
        pushOverlayState('mystery-3d');
        setGmViewportOpen(true);
        window.dispatchEvent(
          new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
            detail: { source: 'cart-unlock-section', viewportOpen: true, pausedRun: null },
          })
        );
        return;
      }

      // Launch SURVIVAL SPRINT (Hardcore 3D, one-life, no pause) directly inside ZENZE Cart
      if (runOut.selectedGameEngineKey === 'survival_sprint') {
        const ssRes = await apiRequest<{ session: SSSessionData }>('/api/survival-sprint/start', {
          method: 'POST',
          token: customerToken || undefined,
          headers: { 'X-Zenze-Task-Session': sessionKey },
          body: {
            cartId: cartId || sessionKey,
            runToken: runOut.runToken,
            levelNumber: 1,
          },
        });
        setMysterySession(null);
        setActiveSlotIndex(null);
        setGmViewportOpen(false);
        pushOverlayState('mystery-3d');
        setSsSession(ssRes.session);
        window.dispatchEvent(
          new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
            detail: { source: 'cart-unlock-section', viewportOpen: true, pausedRun: null },
          })
        );
        return;
      }

      if (sessionOut) {
        setMysterySession(sessionOut);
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
  const availableGames: CartAssignedGameOption[] = status?.availableGames || [];
  const selectedGame =
    availableGames.find((g) => g.gameId === selectedGameId) || availableGames[0] || null;
  const canLaunchAction = hasActiveRun || Boolean(status?.canStartNewRun);
  const orderedSlots = mysterySession ? getOrderedSlots(mysterySession.slots) : [];
  const activeSlot =
    activeSlotIndex !== null
      ? orderedSlots.find((s) => s.slotIndex === activeSlotIndex) || null
      : null;
  const activeOrderedIdx = activeSlot
    ? orderedSlots.findIndex((s) => s.slotIndex === activeSlot.slotIndex)
    : -1;

  // Hide ZENZE UNLOCK completely when no assigned products are in the cart and no run is active/paused
  if (!loadingStatus && !hasActiveRun && availableGames.length === 0) {
    return null;
  }
  if (loadingStatus && !hasActiveRun) {
    return null;
  }

  return (
    <div className="w-full space-y-2.5" data-testid="zenze-unlock-section">
      {/* Clean Premium Cart Game Trigger — hides game names, level numbers, and technical details on Cart */}
      <div className="rounded-xl border border-[#C6A769]/45 bg-[#FFFFFF] dark:bg-[#16161B] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3.5">
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Unlock a Checkout Offer
          </p>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Play once to earn an instant discount on eligible items in your cart.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenRules}
          data-testid="play-zenze-unlock-btn"
          className="group relative shrink-0 min-h-[48px] px-6 py-3 rounded-lg bg-[#0B0B0D] hover:bg-[#1C1814] dark:bg-[#C6A769] dark:hover:bg-[#D8BA73] text-[#FBF7EE] dark:text-[#0B0B0D] border border-[#C6A769] shadow-sm inline-flex items-center justify-center gap-2.5 transition-all duration-200 active:scale-[0.99] cursor-pointer"
        >
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#C6A769] dark:bg-[#0B0B0D] text-[#0B0B0D] dark:text-[#D8BA73] shrink-0">
            {hasActiveRun ? (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            ) : (
              <Gamepad2 className="w-3.5 h-3.5" />
            )}
          </span>
          <span className="text-xs sm:text-sm font-semibold uppercase tracking-[0.14em]">
            {hasActiveRun
              ? `Resume Game · ${formatCountdownMMSS(liveRemainingSec)}`
              : 'Play Game'}
          </span>
        </button>
      </div>

      {!loadingStatus && remainingToday <= 0 && (
        <div
          className="space-y-2"
          data-testid="daily-attempts-exhausted-panel"
        >
          <p className="text-center text-xs font-mono-tabular font-semibold text-[#6B6862] dark:text-[#C8C3B8] px-3 py-1.5 rounded-lg bg-[#F7F4EE] dark:bg-[#1B1B21] border border-[#C6A769]/35">
            Daily Attempts: {remainingToday}/{dailyLimit} · Used: {usedToday}
          </p>
          {(status?.dailyBonusUnlocked || status?.dailyBonusMessage) ? (
            <div
              role="status"
              data-testid="daily-bonus-unlocked-banner"
              className="flex items-center justify-center gap-2 text-center text-xs sm:text-sm font-semibold text-[#0F5132] dark:text-[#86EFAC] px-4 py-2.5 rounded-lg bg-[#ECFDF5] dark:bg-[#0D2A1F] border border-[#10B981]/45"
            >
              <Sparkles className="w-4 h-4 shrink-0 text-[#059669] dark:text-[#6EE7B7]" />
              <span>
                {status?.dailyBonusMessage ||
                  formatDailyBonusMessage(
                    status?.dailyBonusAmount ?? status?.minGuaranteedRewardAfter7m ?? 50
                  )}
              </span>
            </div>
          ) : (
            <p
              role="alert"
              className="text-center text-xs font-medium text-[#8C1D2F] dark:text-[#FCA5A5] px-3 py-2 rounded-lg bg-[#FEF2F2] dark:bg-[#2A1416] border border-[#DC2626]/30"
            >
              {status?.exhaustedMessage || CART_UNLOCK_EXHAUSTED_MESSAGE}
            </p>
          )}
        </div>
      )}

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
                    {selectedGame?.engineKey === 'survival_sprint'
                      ? 'SURVIVAL SPRINT'
                      : selectedGame?.title || 'ZENZE UNLOCK'}
                  </h2>
                  <p className="text-[11px] font-mono-tabular text-[#D8BA73]">
                    {selectedGame?.engineKey === 'survival_sprint'
                      ? `7:00 Continuous Timer · Guaranteed min. ₹${status?.minGuaranteedRewardAfter7m ?? 50} on full timer`
                      : `${Math.floor(CART_UNLOCK_DURATION_SECONDS / 60)}:00 Continuous Timer`}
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
              {/* If cart spans multiple games, allow selection cleanly inside the modal */}
              {availableGames.length > 1 && !hasActiveRun && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {availableGames.map((game) => {
                    const isSelected = selectedGame?.gameId === game.gameId;
                    return (
                      <button
                        key={game.gameId}
                        type="button"
                        onClick={() => {
                          playTapSound();
                          setSelectedGameId(game.gameId);
                        }}
                        className={`text-left px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#C6A769] bg-[#FAF7EE] dark:bg-[#211E17] font-semibold'
                            : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#18181D]'
                        }`}
                      >
                        <p className="truncate">{game.engineKey === 'survival_sprint' ? 'SURVIVAL SPRINT' : game.title}</p>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Selected Game Summary */}
              {selectedGame && !hasActiveRun && (
                <div className="flex items-center gap-3.5 p-3.5 rounded-xl border border-[#C6A769]/45 bg-[#0D111A] text-white">
                  {selectedGame.coverImageUrl ? (
                    <SmartImage
                      src={selectedGame.coverImageUrl}
                      alt={selectedGame.title}
                      className="w-16 h-14 rounded-lg object-cover shrink-0 border border-[#C6A769]/40"
                    />
                  ) : (
                    <div className="w-16 h-14 rounded-lg bg-[#1A202D] border border-[#C6A769]/40 flex items-center justify-center shrink-0">
                      <Gamepad2 className="w-6 h-6 text-[#D8BA73]" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-bold truncate">
                      {selectedGame.engineKey === 'survival_sprint' ? 'SURVIVAL SPRINT' : selectedGame.title}
                    </p>
                    <p className="text-[11px] text-neutral-300 truncate">
                      Eligible items: {(selectedGame.unrewardedProductNames.length > 0 ? selectedGame.unrewardedProductNames : selectedGame.productNames).join(', ')}
                    </p>
                  </div>
                </div>
              )}

              {/* Attempts Summary */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[#C6A769]/45 bg-[#FFFFFF] dark:bg-[#18181D]">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-medium">
                  <ShieldCheck className="w-4 h-4 text-[#C6A769] shrink-0" />
                  <span>
                    Daily Attempts:{' '}
                    <strong
                      className={`font-mono-tabular ${
                        remainingToday > 0
                          ? 'text-[#15803D] dark:text-[#86EFAC]'
                          : 'text-[#DC2626] dark:text-[#FCA5A5]'
                      }`}
                    >
                      {remainingToday}/{dailyLimit}
                    </strong>{' '}
                    <span className="text-[#8E8980]">·</span>{' '}
                    <span className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                      Used: <strong className="font-mono-tabular">{usedToday}</strong>
                    </span>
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

              {/* Rules List */}
              <ul className="space-y-2.5 text-xs sm:text-sm text-[#2E2C29] dark:text-[#E5E2DB]">
                {(selectedGame?.engineKey === 'survival_sprint'
                  ? SURVIVAL_SPRINT_UNLOCK_RULES
                  : selectedGame?.engineKey === 'grand_meridian'
                    ? GRAND_MERIDIAN_UNLOCK_RULES
                    : CART_UNLOCK_RULES
                ).map((rule, idx) => (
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

      {/* Animated Discount Reward Note Modal */}
      {resultRun && (() => {
        const isTimedOutWithReward =
          resultRun.status === 'expired' &&
          resultRun.rewards.some((r) => r.rewardSource === 'after_7m');
        const guaranteedAmount = status?.minGuaranteedRewardAfter7m ?? 50;
        const totalSavings = resultRun.rewards.reduce((s, r) => s + r.discountAmount, 0);
        const actualDurationSec =
          resultRun.completionDurationSec ??
          (resultRun.status === 'expired' ? resultRun.durationLimitSec : 0);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="zenze-unlock-result-title"
            data-testid="zenze-reward-note-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-[2px]"
          >
            <style>{`
              @keyframes zenzeNoteEnter {
                0% { opacity: 0; transform: translateY(18px) scale(0.96); }
                100% { opacity: 1; transform: translateY(0) scale(1); }
              }
              .zenze-note-enter {
                animation: zenzeNoteEnter 320ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
              }
              @media (prefers-reduced-motion: reduce) {
                .zenze-note-enter { animation: none; opacity: 1; transform: none; }
              }
            `}</style>
            <div className="zenze-note-enter w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border-2 border-[#C6A769] bg-[#FAF9F7] dark:bg-[#111114] text-[#141413] dark:text-[#F5F3EE] shadow-2xl">
              <div className="px-6 py-5 bg-[#0B0B0D] text-white border-b border-[#C6A769]/40 flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-full bg-[#C6A769]/20 border border-[#C6A769] flex items-center justify-center shrink-0 mt-0.5">
                  {resultRun.status === 'completed' || isTimedOutWithReward ? (
                    <Award className="w-6 h-6 text-[#D8BA73]" />
                  ) : (
                    <Clock className="w-6 h-6 text-[#F87171]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <h2
                    id="zenze-unlock-result-title"
                    className="font-display text-lg sm:text-xl font-semibold tracking-[0.06em] uppercase text-[#FAF7F0]"
                  >
                    {isTimedOutWithReward
                      ? 'YOUR GAME TIME IS COMPLETE!'
                      : resultRun.status === 'completed'
                        ? 'MISSION COMPLETE — REWARD UNLOCKED'
                        : 'TIME LIMIT COMPLETE'}
                  </h2>
                  {isTimedOutWithReward ? (
                    <div className="space-y-0.5 text-xs sm:text-sm">
                      <p className="font-semibold text-[#E8C97A]">
                        Congratulations! You have unlocked a guaranteed ₹{guaranteedAmount} OFF offer.
                      </p>
                      <p className="text-neutral-300 text-xs">
                        Your effort deserves a reward. Apply your offer at checkout.
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs font-mono-tabular text-[#D8BA73]">
                      {resultRun.status === 'completed'
                        ? `Time taken: ${formatCountdownMMSS(actualDurationSec)} · ${resultRun.discountTier}`
                        : `Time taken: ${formatCountdownMMSS(actualDurationSec)}`}
                    </p>
                  )}
                </div>
              </div>

              <div className="p-5 sm:p-6 space-y-4">
                {/* Run Summary Strip */}
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="p-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#18181D] border border-[#E8E4DC] dark:border-[#27272C]">
                    <span className="block text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                      Result
                    </span>
                    <span className="text-xs font-bold text-[#141413] dark:text-[#F5F3EE]">
                      {resultRun.status === 'completed'
                        ? 'Cleared'
                        : isTimedOutWithReward
                          ? '7:00 Complete'
                          : 'Ended'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#18181D] border border-[#E8E4DC] dark:border-[#27272C]">
                    <span className="block text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                      Time Taken
                    </span>
                    <span className="text-xs font-mono-tabular font-bold text-[#141413] dark:text-[#F5F3EE]">
                      {formatCountdownMMSS(actualDurationSec)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#18181D] border border-[#E8E4DC] dark:border-[#27272C]">
                    <span className="block text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                      Total Off
                    </span>
                    <span className="text-xs font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                      {formatINR(totalSavings)}
                    </span>
                  </div>
                </div>

                {/* Per-Dress Breakdown */}
                {resultRun.rewards.length > 0 ? (
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B6862] dark:text-[#A39F97]">
                      Eligible Dress Rewards
                    </p>
                    {resultRun.rewards.map((reward) => (
                      <div
                        key={reward.id}
                        className="p-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#18181D] border border-emerald-600/35 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <p className="text-sm font-semibold truncate">{reward.productName}</p>
                          </div>
                          <span className="text-[10px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97] shrink-0">
                            {formatValidityRemaining(reward.expiresAt)}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F0EDE6] dark:border-[#24242B] text-xs font-mono-tabular">
                          <div>
                            <span className="block text-[10px] uppercase text-[#6B6862] dark:text-[#A39F97]">
                              Original Price
                            </span>
                            <span className="font-semibold text-[#57544F] dark:text-[#B5B0A8]">
                              {formatINR(reward.normalPrice)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase text-[#6B6862] dark:text-[#A39F97]">
                              Discount
                            </span>
                            <span className="font-bold text-emerald-700 dark:text-emerald-400">
                              -{formatINR(reward.discountPerUnit)}
                              {reward.quantityAllocated > 1 ? ` ×${reward.quantityAllocated}` : ''}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="block text-[10px] uppercase text-[#6B6862] dark:text-[#A39F97]">
                              Final Price
                            </span>
                            <span className="font-bold text-[#141413] dark:text-[#F5F3EE]">
                              {formatINR(reward.unlockedPrice)}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-[#57544F] dark:text-[#B5B0A8]">
                    {resultRun.status === 'completed'
                      ? 'Your run is complete. Any eligible unrewarded products with configured discounts receive offers automatically.'
                      : 'No new rewards were added from this attempt. Previously earned valid offers in your cart remain saved.'}
                  </p>
                )}

                <button
                  type="button"
                  data-testid="apply-offer-btn"
                  onClick={() => {
                    playTapSound();
                    setResultRun(null);
                    onRewardsUpdated?.();
                    window.dispatchEvent(
                      new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
                        detail: { source: 'cart-unlock-section', viewportOpen: false },
                      })
                    );
                  }}
                  className="w-full min-h-[48px] px-6 py-3 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white border border-[#C6A769]/60 text-xs sm:text-sm font-bold uppercase tracking-[0.16em] transition-colors cursor-pointer"
                >
                  APPLY OFFER
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Embedded Full 3D Action Game: Grand Meridian: Solo Survivor */}
      {gmViewportOpen && activeRun && activeRun.selectedGameEngineKey === 'grand_meridian' && (
        <GrandMeridianGame
          embeddedMode
          initialExternalSnapshot={
            (activeRun.savedState?.grandMeridianState as unknown as GrandMeridianSnapshot | null) || null
          }
          serverExpiresAt={activeRun.expiresAt}
          serverNowOffsetMs={serverNowOffsetMs}
          eligibleProductNames={selectedGame?.unrewardedProductNames || selectedGame?.productNames || []}
          onPauseSession={(snap) =>
            void sendPauseRequest({
              currentLevel: 1,
              currentSlotIndex: 1,
              completedLevels: [],
              savedState: { grandMeridianState: snap as unknown as Record<string, unknown> },
            })
          }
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
            closeActiveViewport();
            window.dispatchEvent(
              new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
                detail: { source: 'cart-unlock-section', viewportOpen: false },
              })
            );
            void fetchStatus();
          }}
        />
      )}

      {/* Embedded Full 3D Hardcore Game: SURVIVAL SPRINT */}
      {ssSession && activeRun && activeRun.selectedGameEngineKey === 'survival_sprint' && (
        <SurvivalSprintGame
          session={ssSession}
          embeddedMode="cart"
          serverNowOffsetMs={serverNowOffsetMs}
          onCompleteSession={async (sess, meta) => {
            try {
              const comp = await apiRequest<{
                ok?: boolean;
                rewardPointsEarned?: number;
                alreadyCompleted?: boolean;
              }>('/api/survival-sprint/complete', {
                method: 'POST',
                token: customerToken || undefined,
                headers: { 'X-Zenze-Task-Session': sessionKey },
                body: {
                  sessionId: sess.sessionId,
                  collectiblesFound: meta.collectiblesFound,
                  puzzleSolved: meta.puzzleSolved,
                  doorCodeEntered: sess.doorCode,
                  stageReached: meta.stageReached,
                  proofToken: sess.completionNonce,
                },
              });
              await finalizeRun(activeRun);
              return {
                ok: true,
                rewardPointsEarned: comp.rewardPointsEarned ?? sess.level.rewardPoints,
                message: 'Rewards unlocked and saved to your cart.',
              };
            } catch (err) {
              return {
                ok: false,
                message: err instanceof Error ? err.message : 'Unable to validate completion.',
              };
            }
          }}
          onFailSession={async (sess, reason, meta) => {
            if (reason === 'timeout') {
              try {
                const failRes = await apiRequest<{
                  timedOutVerified?: boolean;
                  cartUnlockRun?: CartUnlockRunSummary | null;
                  cartUnlockStatus?: CartUnlockStatusResponse | null;
                }>('/api/survival-sprint/fail', {
                  method: 'POST',
                  token: customerToken || undefined,
                  headers: { 'X-Zenze-Task-Session': sessionKey },
                  body: {
                    sessionId: sess.sessionId,
                    failReason: 'timeout',
                    stageReached: meta.stageReached,
                    collectiblesFound: meta.collectiblesFound,
                  },
                });
                if (failRes.cartUnlockStatus) {
                  setStatus(failRes.cartUnlockStatus);
                }
                if (failRes.timedOutVerified && failRes.cartUnlockRun) {
                  closeActiveViewport();
                  setActiveRun(null);
                  setResultRun(failRes.cartUnlockRun);
                  onRewardsUpdated?.();
                  window.dispatchEvent(
                    new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
                      detail: { source: 'cart-unlock-section', viewportOpen: false },
                    })
                  );
                  return;
                }
                await finalizeRun(activeRun);
                return;
              } catch {
                await finalizeRun(activeRun);
                return;
              }
            }
            try {
              await apiRequest('/api/survival-sprint/fail', {
                method: 'POST',
                token: customerToken || undefined,
                headers: { 'X-Zenze-Task-Session': sessionKey },
                body: {
                  sessionId: sess.sessionId,
                  failReason: reason,
                  stageReached: meta.stageReached,
                  collectiblesFound: meta.collectiblesFound,
                },
              });
            } catch {
              // ignore
            }
            if (reason === 'abandoned') {
              try {
                await apiRequest('/api/cart-unlock/abandon', {
                  method: 'POST',
                  token: customerToken || undefined,
                  headers: { 'X-Zenze-Task-Session': sessionKey },
                  body: { runToken: activeRun.runToken, sessionKey },
                });
              } catch {
                // ignore
              }
            }
          }}
          onReviveSession={async (sess) => {
            const headers: Record<string, string> = {
              'Content-Type': 'application/json',
              'X-Zenze-Task-Session': sessionKey,
            };
            if (customerToken) {
              headers.Authorization = `Bearer ${customerToken}`;
            }
            try {
              const resp = await fetch('/api/survival-sprint/revive', {
                method: 'POST',
                headers,
                body: JSON.stringify({ sessionId: sess.sessionId }),
              });
              const data = (await resp.json().catch(() => ({}))) as {
                ok?: boolean;
                error?: string;
                expired?: boolean;
                reviveLimitReached?: boolean;
                reviveCount?: number;
                maxRevives?: number;
                revivesRemaining?: number;
              };
              if (!resp.ok) {
                return {
                  ok: false,
                  expired: Boolean(data.expired),
                  reviveLimitReached: Boolean(data.reviveLimitReached),
                  error: data.error || 'Unable to revive right now.',
                  reviveCount: data.reviveCount,
                  maxRevives: data.maxRevives,
                  revivesRemaining: data.revivesRemaining,
                };
              }
              const nextRevives = data.reviveCount ?? (sess.reviveCount ?? 0) + 1;
              const nextMax = data.maxRevives ?? sess.maxRevives ?? 5;
              const nextRem = data.revivesRemaining ?? Math.max(0, nextMax - nextRevives);
              setSsSession((prev) =>
                prev && prev.sessionId === sess.sessionId
                  ? {
                      ...prev,
                      reviveCount: nextRevives,
                      maxRevives: nextMax,
                      revivesRemaining: nextRem,
                    }
                  : prev
              );
              setActiveRun((prev) =>
                prev && prev.runToken === activeRun.runToken
                  ? {
                      ...prev,
                      reviveCount: nextRevives,
                      maxRevives: nextMax,
                      revivesRemaining: nextRem,
                    }
                  : prev
              );
              return {
                ok: true,
                reviveCount: nextRevives,
                maxRevives: nextMax,
                revivesRemaining: nextRem,
              };
            } catch {
              return {
                ok: false,
                error: 'Network error while attempting revive.',
              };
            }
          }}
          onRetry={async () => {
            closeActiveViewport();
            setActiveRun(null);
            await handleStartOrResumeGame();
          }}
          onExit={(ctx) => {
            const runToAbandon =
              ctx?.phase === 'failed' && ctx.failReason !== 'timeout' ? activeRun : null;
            closeActiveViewport();
            setActiveRun(null);
            const finishExit = () => {
              window.dispatchEvent(
                new CustomEvent(CART_UNLOCK_UPDATED_EVENT, {
                  detail: { source: 'cart-unlock-section', viewportOpen: false },
                })
              );
              void fetchStatus();
            };
            if (runToAbandon) {
              void apiRequest('/api/cart-unlock/abandon', {
                method: 'POST',
                token: customerToken || undefined,
                headers: { 'X-Zenze-Task-Session': sessionKey },
                body: { runToken: runToAbandon.runToken, sessionKey },
              })
                .catch(() => {})
                .finally(finishExit);
              return;
            }
            finishExit();
          }}
        />
      )}

      {/* Existing First-Person 3D Mystery Viewport (Unchanged Gameplay, Continuous 7:00 Timer) */}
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
