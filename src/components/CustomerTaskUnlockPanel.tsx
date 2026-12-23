import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, Lock } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { playSuccessSound, playTapSound } from '../lib/challengeAudio';
import type {
  CustomerMysterySession,
  CustomerMysterySlotItem,
  Mystery3DSceneConfig,
} from '../shared/types';
import { Mystery3DViewport } from './mystery3d/Mystery3DViewport';
import { prewarmLevelPbrBitmaps } from './mystery3d/textures';

const SEQUENTIAL_LOCK_MESSAGE = 'Complete the previous level to unlock this level.';

function getOrderedSlots(slots: CustomerMysterySlotItem[]): CustomerMysterySlotItem[] {
  return [...slots].sort((a, b) => a.slotIndex - b.slotIndex).slice(0, 5);
}

function isSlotSequentiallyUnlocked(
  ordered: CustomerMysterySlotItem[],
  idx: number
): boolean {
  const slot = ordered[idx];
  if (!slot) return false;
  if (typeof slot.isUnlocked === 'boolean') return slot.isUnlocked;
  return idx === 0 || ordered[idx - 1]?.status === 'Completed';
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
    // ignore prewarm errors on restricted environments
  }
}

export interface TaskSessionProgressMeta {
  approvedCount: number;
  totalRequired: number;
  hasStarted: boolean;
}

interface Props {
  slug: string;
  productId: number;
  apiBasePath?: string;
  shareFallbackPath?: string;
  completionMessage?: string;
  customerToken?: string | null;
  autoLaunchKey?: number;
  hidePriceComparison?: boolean;
  onUnlockStateChange: (
    unlocked: boolean,
    sessionKey: string,
    specialPrice?: number | null,
    progressMeta?: TaskSessionProgressMeta
  ) => void;
}

const SESSION_STORAGE_KEY = 'zenze_task_session_id';

function getOrCreateTaskSessionKey(): string {
  try {
    const existingLocal = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (existingLocal && existingLocal.trim().length >= 8) {
      return existingLocal.trim();
    }
    const existingSession = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existingSession && existingSession.trim().length >= 8) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, existingSession.trim());
      return existingSession.trim();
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

export function CustomerTaskUnlockPanel({
  slug,
  productId,
  apiBasePath,
  customerToken,
  autoLaunchKey,
  onUnlockStateChange,
}: Props) {
  const { pushOverlayState, popOverlayState, setPopInterceptor } = useStore();
  const resolvedApiBase = apiBasePath || `/api/products/${encodeURIComponent(slug)}/mystery`;
  const [sessionKey, setSessionKey] = useState<string>(() => getOrCreateTaskSessionKey());
  const [session, setSession] = useState<CustomerMysterySession | null>(null);
  const sessionRef = useRef<CustomerMysterySession | null>(null);
  sessionRef.current = session;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const activeSlotIndexRef = useRef<number | null>(null);
  activeSlotIndexRef.current = activeSlotIndex;
  const [exitConfirmSignal, setExitConfirmSignal] = useState<number>(0);
  const lastHandledLaunchRef = useRef<number>(0);
  const lockedNoticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (lockedNoticeTimerRef.current !== null) {
        window.clearTimeout(lockedNoticeTimerRef.current);
      }
    };
  }, []);

  const syncSession = useCallback(
    (nextSession: CustomerMysterySession) => {
      if (nextSession.sessionKey && nextSession.sessionKey !== sessionKey) {
        try {
          window.localStorage.setItem(SESSION_STORAGE_KEY, nextSession.sessionKey);
        } catch {
          // ignore
        }
        setSessionKey(nextSession.sessionKey);
      }
      setSession((prev) => {
        if (prev && !prev.unlockedSpecialPrice && nextSession.unlockedSpecialPrice) {
          playSuccessSound();
        }
        return nextSession;
      });
      const hasStarted =
        nextSession.completedCount > 0 ||
        nextSession.slots.some((s) => s.status !== 'Not Started');
      onUnlockStateChange(
        nextSession.unlockedSpecialPrice,
        nextSession.sessionKey,
        nextSession.specialPrice,
        {
          approvedCount: nextSession.completedCount,
          totalRequired: nextSession.totalRequired,
          hasStarted,
        }
      );
    },
    [onUnlockStateChange, sessionKey]
  );

  const loadMysterySession = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoadError(null);
      try {
        const res = await apiRequest<{ session: CustomerMysterySession }>(
          `${resolvedApiBase}?sessionKey=${encodeURIComponent(sessionKey)}`,
          {
            token: customerToken || undefined,
          }
        );
        syncSession(res.session);
      } catch (err) {
        // Never unmount an already-loaded session (or active 3D world) on a transient refetch error
        if (!sessionRef.current && !opts?.silent) {
          setSession(null);
          setLoadError(err instanceof Error ? err.message : 'Unable to load right now.');
          onUnlockStateChange(false, sessionKey, null);
        }
      } finally {
        setLoading(false);
      }
    },
    [resolvedApiBase, sessionKey, customerToken, syncSession, onUnlockStateChange]
  );

  useEffect(() => {
    setIsExpanded(false);
    setLoading(true);
    loadMysterySession();
  }, [loadMysterySession, productId]);

  useEffect(() => {
    const onFocus = () => {
      // Never interrupt or reset an active 3D game level on window focus changes
      if (activeSlotIndexRef.current !== null) return;
      loadMysterySession({ silent: true });
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadMysterySession]);

  const showLockedMessage = useCallback(() => {
    setLockedNotice(SEQUENTIAL_LOCK_MESSAGE);
    if (lockedNoticeTimerRef.current !== null) {
      window.clearTimeout(lockedNoticeTimerRef.current);
    }
    lockedNoticeTimerRef.current = window.setTimeout(() => {
      setLockedNotice(null);
      lockedNoticeTimerRef.current = null;
    }, 4500);
  }, []);

  const handleOpenSlot = useCallback(
    (slot: CustomerMysterySlotItem, unlocked: boolean) => {
      playTapSound();
      if (!unlocked) {
        showLockedMessage();
        return;
      }
      setLockedNotice(null);
      warmSlotTextures(slot);
      setExitConfirmSignal(0);
      pushOverlayState('mystery-3d');
      setActiveSlotIndex(slot.slotIndex);
    },
    [pushOverlayState, showLockedMessage]
  );

  const handleCloseActiveSlot = useCallback(() => {
    setActiveSlotIndex(null);
    setExitConfirmSignal(0);
    popOverlayState();
    loadMysterySession({ silent: true });
  }, [popOverlayState, loadMysterySession]);

  useEffect(() => {
    if (activeSlotIndex === null) {
      setPopInterceptor(null);
      return;
    }
    const interceptor = () => {
      const currentSlot = sessionRef.current?.slots.find(
        (s) => s.slotIndex === activeSlotIndexRef.current
      );
      if (!currentSlot || currentSlot.status === 'Completed') {
        handleCloseActiveSlot();
        return true;
      }
      // Keep the overlay history entry intact while the exit confirmation dialog is shown
      pushOverlayState('mystery-3d');
      setExitConfirmSignal((n) => n + 1);
      return true;
    };
    setPopInterceptor(interceptor);
    return () => {
      setPopInterceptor(null);
    };
  }, [activeSlotIndex, setPopInterceptor, pushOverlayState, handleCloseActiveSlot]);

  const handleStartNextLevel = useCallback(() => {
    if (!session || session.slots.length === 0) return;
    const ordered = getOrderedSlots(session.slots);
    const nextPendingIdx = ordered.findIndex(
      (s, i) => s.status !== 'Completed' && isSlotSequentiallyUnlocked(ordered, i)
    );
    const target = nextPendingIdx >= 0 ? ordered[nextPendingIdx] : ordered[0];
    if (target) {
      playTapSound();
      setLockedNotice(null);
      warmSlotTextures(target);
      setExitConfirmSignal(0);
      pushOverlayState('mystery-3d');
      setActiveSlotIndex(target.slotIndex);
    }
  }, [session, pushOverlayState]);

  useEffect(() => {
    if (!autoLaunchKey || autoLaunchKey <= lastHandledLaunchRef.current) return;
    if (loading || !session || !session.tasksEnabled || session.slots.length === 0) return;
    lastHandledLaunchRef.current = autoLaunchKey;
    if (!session.unlockedSpecialPrice) {
      setIsExpanded(true);
      handleStartNextLevel();
    }
  }, [autoLaunchKey, loading, session, handleStartNextLevel]);

  if (loading) {
    return (
      <section aria-label="ZENZE UNLOCK">
        <div className="h-[60px] w-full bg-[#141413]/10 dark:bg-[#27272C] border border-[#C6A769]/25 animate-pulse" />
      </section>
    );
  }

  if (loadError) {
    return (
      <section aria-label="ZENZE UNLOCK">
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadMysterySession();
          }}
          className="w-full min-h-[60px] px-6 py-4 bg-[#0B0B0D] text-white border border-[#C6A769]/60 hover:border-[#D8BA73] flex items-center justify-center text-xs font-semibold uppercase tracking-[0.2em] transition-colors cursor-pointer"
        >
          Retry ZENZE UNLOCK
        </button>
      </section>
    );
  }

  if (!session || !session.tasksEnabled || !session.hasSpecialOffer || session.specialPrice == null) {
    return null;
  }

  const orderedSlots = getOrderedSlots(session.slots);

  const activeSlot =
    activeSlotIndex !== null
      ? session.slots.find((s) => s.slotIndex === activeSlotIndex) || null
      : null;
  const activeOrderedIdx = activeSlot
    ? orderedSlots.findIndex((s) => s.slotIndex === activeSlot.slotIndex)
    : -1;

  return (
    <section aria-label="ZENZE UNLOCK" className="w-full">
      {/* Primary ZENZE UNLOCK Trigger */}
      <button
        type="button"
        onClick={() => {
          playTapSound();
          setIsExpanded((prev) => {
            const next = !prev;
            if (next) {
              const nextUnlocked = orderedSlots.find(
                (s, i) => s.status !== 'Completed' && isSlotSequentiallyUnlocked(orderedSlots, i)
              );
              // Prewarm only the single next playable level asynchronously after opening panel
              window.setTimeout(() => warmSlotTextures(nextUnlocked || orderedSlots[0]), 60);
            } else {
              setLockedNotice(null);
            }
            return next;
          });
        }}
        aria-expanded={isExpanded}
        className="group relative w-full min-h-[62px] px-4 sm:px-6 py-4 gap-2 bg-[#0B0B0D] hover:bg-[#141418] text-white border border-[#C6A769]/60 hover:border-[#D8BA73] shadow-[0_12px_28px_-16px_rgba(11,11,13,0.65)] flex items-center justify-between transition-all duration-300 cursor-pointer"
      >
        <span className="w-5 shrink-0 flex items-center justify-center">
          {session.unlockedSpecialPrice && (
            <CheckCircle2 className="w-4 h-4 text-emerald-500" aria-hidden="true" />
          )}
        </span>
        <span className="font-display text-base min-[360px]:text-lg sm:text-xl font-semibold tracking-[0.14em] sm:tracking-[0.22em] text-white min-w-0 truncate">
          ZENZE UNLOCK
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#D8BA73] shrink-0 transition-transform duration-300 ${
            isExpanded ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Smoothly Expanding 5-Level Selector */}
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
          isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
        aria-hidden={!isExpanded}
      >
        <div className="overflow-hidden">
          <div className="border-x border-b border-[#C6A769]/45 bg-white dark:bg-[#111114] p-3 sm:p-4 space-y-2.5">
            {lockedNotice && (
              <div
                role="alert"
                className="flex items-center gap-2 px-3.5 py-2.5 bg-[#FEF2F2] dark:bg-[#2A1416] border border-[#DC2626]/40 text-[#991B1B] dark:text-[#FCA5A5] text-xs font-medium"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{lockedNotice}</span>
              </div>
            )}

            {orderedSlots.map((slot, idx) => {
              const levelNumber = idx + 1;
              const isCompleted = slot.status === 'Completed';
              const isUnlocked = isSlotSequentiallyUnlocked(orderedSlots, idx);
              return (
                <div
                  key={`${slot.slotIndex}-${slot.gameId}-${slot.levelNumber}`}
                  onClick={() => {
                    if (!isUnlocked) {
                      playTapSound();
                      showLockedMessage();
                    }
                  }}
                  onMouseEnter={() => {
                    if (isUnlocked) warmSlotTextures(slot);
                  }}
                  className={`flex items-center justify-between gap-2.5 sm:gap-4 px-3.5 py-3.5 sm:px-5 sm:py-4 border transition-colors duration-200 min-w-0 ${
                    isCompleted
                      ? 'bg-[#F0FDF4] dark:bg-[#0F1F16] border-emerald-500/45'
                      : isUnlocked
                        ? 'bg-[#FAF9F7] dark:bg-[#17171B] border-[#C6A769]/65 hover:border-[#D8BA73]'
                        : 'bg-[#F4F3F0] dark:bg-[#141417] border-[#E0DDD6] dark:border-[#242327] opacity-80 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`font-display text-sm sm:text-base font-semibold tracking-[0.18em] ${
                        isUnlocked || isCompleted
                          ? 'text-[#141413] dark:text-[#F5F3EE]'
                          : 'text-[#6F6C65] dark:text-[#8E8B84]'
                      }`}
                    >
                      LEVEL {levelNumber}
                    </span>
                    {isCompleted ? (
                      <CheckCircle2
                        className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0"
                        aria-label="Completed"
                      />
                    ) : !isUnlocked ? (
                      <Lock
                        className="w-4 h-4 text-[#8C8981] dark:text-[#78756E] shrink-0"
                        aria-label="Locked"
                      />
                    ) : null}
                  </div>
                  <button
                    type="button"
                    tabIndex={isExpanded ? 0 : -1}
                    aria-disabled={!isUnlocked}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenSlot(slot, isUnlocked);
                    }}
                    className={`shrink-0 min-h-[40px] px-5 sm:px-6 text-[11px] font-semibold uppercase tracking-[0.18em] transition-colors duration-200 border flex items-center gap-1.5 cursor-pointer ${
                      isCompleted
                        ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                        : isUnlocked
                          ? 'bg-[#0B0B0D] text-white border-[#C6A769]/60 hover:bg-[#C6A769] hover:text-[#0B0B0D] hover:border-[#C6A769] dark:bg-[#F5F3EE] dark:text-[#0B0B0D] dark:border-[#C6A769]/60 dark:hover:bg-[#D8BA73] dark:hover:text-[#0B0B0D]'
                          : 'bg-[#E7E5DF] dark:bg-[#222226] text-[#7A776F] dark:text-[#8C8981] border-[#D5D1C8] dark:border-[#323136]'
                    }`}
                  >
                    {!isUnlocked && <Lock className="w-3 h-3" aria-hidden="true" />}
                    <span>Enter</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* First-Person 3D Mystery Viewport */}
      {activeSlot && (() => {
        const isCurrentCompleted = activeSlot.status === 'Completed';
        const nextSequentialSlot =
          isCurrentCompleted && activeOrderedIdx >= 0 && activeOrderedIdx + 1 < orderedSlots.length
            ? orderedSlots[activeOrderedIdx + 1]
            : null;
        const nextSequentialLevel = nextSequentialSlot ? activeOrderedIdx + 2 : null;
        return (
          <Mystery3DViewport
            apiBasePath={resolvedApiBase}
            sessionKey={session.sessionKey}
            customerToken={customerToken}
            slot={activeSlot}
            onSessionUpdate={syncSession}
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
              completedCount: session.completedCount,
              totalRequired: session.totalRequired,
            }}
            exitConfirmSignal={exitConfirmSignal}
            onClose={handleCloseActiveSlot}
          />
        );
      })()}
    </section>
  );
}
