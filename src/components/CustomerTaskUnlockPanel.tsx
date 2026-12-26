import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Gamepad2,
  Lock,
  Sparkles,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';
import { playSuccessSound, playTapSound } from '../lib/challengeAudio';
import type {
  CustomerMysterySession,
  CustomerMysterySlotItem,
  Mystery3DSceneConfig,
} from '../shared/types';
import { getUniqueGameBlueprint } from '../shared/uniqueGames/catalog';
import { DEFAULT_LEVEL_DIFFICULTIES } from '../shared/uniqueGames/hints';
import { UniqueGameViewport } from './uniqueGames/UniqueGameViewport';
import { prewarmLevelPbrBitmaps } from './mystery3d/textures';

const SEQUENTIAL_LOCK_MESSAGE = 'Complete the previous level to unlock this level.';

function getOrderedSlots(slots: CustomerMysterySlotItem[]): CustomerMysterySlotItem[] {
  return [...slots].sort((a, b) => a.slotIndex - b.slotIndex).slice(0, 5);
}

function isSlotSequentiallyUnlocked(ordered: CustomerMysterySlotItem[], idx: number): boolean {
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
  const resolvedMysteryBase = apiBasePath || `/api/products/${encodeURIComponent(slug)}/mystery`;
  const [sessionKey, setSessionKey] = useState<string>(() => getOrCreateTaskSessionKey());
  const [justRevealed, setJustRevealed] = useState(false);

  const onUnlockStateChangeRef = useRef(onUnlockStateChange);
  onUnlockStateChangeRef.current = onUnlockStateChange;

  const [mysterySession, setMysterySession] = useState<CustomerMysterySession | null>(null);
  const mysterySessionRef = useRef<CustomerMysterySession | null>(null);
  mysterySessionRef.current = mysterySession;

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

  const syncMysterySession = useCallback(
    (nextSession: CustomerMysterySession) => {
      if (nextSession.sessionKey && nextSession.sessionKey !== sessionKey) {
        try {
          window.localStorage.setItem(SESSION_STORAGE_KEY, nextSession.sessionKey);
        } catch {
          // ignore
        }
        setSessionKey(nextSession.sessionKey);
      }
      setMysterySession((prev) => {
        if (prev && !prev.unlockedSpecialPrice && nextSession.unlockedSpecialPrice) {
          playSuccessSound();
          setJustRevealed(true);
        }
        return nextSession;
      });
      const hasStarted =
        nextSession.completedCount > 0 ||
        nextSession.slots.some((s) => s.status !== 'Not Started');
      onUnlockStateChangeRef.current(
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
    [sessionKey]
  );

  const loadMysterySession = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoadError(null);
      try {
        const mRes = await apiRequest<{ session: CustomerMysterySession }>(
          `${resolvedMysteryBase}?sessionKey=${encodeURIComponent(sessionKey)}`,
          { token: customerToken || undefined }
        );
        syncMysterySession(mRes.session);
      } catch (err) {
        if (!mysterySessionRef.current && !opts?.silent) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load right now.');
          onUnlockStateChangeRef.current(false, sessionKey, null);
        }
      } finally {
        setLoading(false);
      }
    },
    [resolvedMysteryBase, sessionKey, customerToken, syncMysterySession]
  );

  useEffect(() => {
    setIsExpanded(false);
    setJustRevealed(false);
    setLoading(true);
    void loadMysterySession();
  }, [loadMysterySession, productId]);

  useEffect(() => {
    const onFocus = () => {
      if (activeSlotIndexRef.current !== null) return;
      void loadMysterySession({ silent: true });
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
    void loadMysterySession({ silent: true });
  }, [popOverlayState, loadMysterySession]);

  useEffect(() => {
    if (activeSlotIndex === null) {
      setPopInterceptor(null);
      return;
    }
    const interceptor = () => {
      const currentSlot = mysterySessionRef.current?.slots.find(
        (s) => s.slotIndex === activeSlotIndexRef.current
      );
      if (!currentSlot || currentSlot.status === 'Completed') {
        handleCloseActiveSlot();
        return true;
      }
      pushOverlayState('mystery-3d');
      setExitConfirmSignal((n) => n + 1);
      return true;
    };
    setPopInterceptor(interceptor);
    return () => setPopInterceptor(null);
  }, [activeSlotIndex, setPopInterceptor, pushOverlayState, handleCloseActiveSlot]);

  useEffect(() => {
    if (!autoLaunchKey || autoLaunchKey <= lastHandledLaunchRef.current) return;
    if (loading) return;
    if (mysterySession && mysterySession.tasksEnabled && mysterySession.slots.length > 0) {
      lastHandledLaunchRef.current = autoLaunchKey;
      if (!mysterySession.unlockedSpecialPrice) {
        setIsExpanded(true);
        const ordered = getOrderedSlots(mysterySession.slots);
        const nextPendingIdx = ordered.findIndex(
          (s, i) => s.status !== 'Completed' && isSlotSequentiallyUnlocked(ordered, i)
        );
        const target = nextPendingIdx >= 0 ? ordered[nextPendingIdx] : ordered[0];
        if (target) handleOpenSlot(target, true);
      }
    }
  }, [autoLaunchKey, loading, mysterySession, handleOpenSlot]);

  if (loading) {
    return (
      <section aria-label="ZENZE UNLOCK">
        <div className="h-[68px] w-full bg-[#ECFDF5] border border-[#0F6B4E]/25 animate-pulse" />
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
            void loadMysterySession();
          }}
          className="w-full min-h-[60px] px-6 py-4 bg-[#0F6B4E] text-white border border-[#10B981] flex items-center justify-center text-xs font-semibold uppercase tracking-[0.18em] cursor-pointer"
        >
          Retry ZENZE UNLOCK
        </button>
      </section>
    );
  }

  if (!mysterySession || !mysterySession.tasksEnabled || !mysterySession.hasSpecialOffer) {
    return null;
  }

  const orderedSlots = getOrderedSlots(mysterySession.slots);
  const activeSlot =
    activeSlotIndex !== null
      ? mysterySession.slots.find((s) => s.slotIndex === activeSlotIndex) || null
      : null;
  const activeOrderedIdx = activeSlot
    ? orderedSlots.findIndex((s) => s.slotIndex === activeSlot.slotIndex)
    : -1;

  return (
    <section aria-label="ZENZE UNLOCK" className="w-full space-y-2">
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
              window.setTimeout(() => warmSlotTextures(nextUnlocked || orderedSlots[0]), 60);
            } else {
              setLockedNotice(null);
            }
            return next;
          });
        }}
        aria-expanded={isExpanded}
        className="group relative w-full min-h-[62px] px-4 sm:px-6 py-4 gap-2 bg-[#0F6B4E] hover:bg-[#0B5A40] text-white border-2 border-[#10B981]/60 shadow-lg flex items-center justify-between transition-all duration-300 cursor-pointer"
      >
        <span className="w-5 shrink-0 flex items-center justify-center">
          {mysterySession.unlockedSpecialPrice ? (
            <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
          ) : (
            <Gamepad2 className="w-4 h-4 text-[#A7F3D0]" aria-hidden="true" />
          )}
        </span>
        <span className="font-display text-base min-[360px]:text-lg sm:text-xl font-semibold tracking-[0.14em] sm:tracking-[0.2em] text-white min-w-0 truncate">
          ZENZE UNLOCK {mysterySession.specialPrice ? `· ${formatINR(mysterySession.specialPrice)}` : ''}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#D4AF37] shrink-0 transition-transform duration-300 ${
            isExpanded ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {mysterySession.unlockedSpecialPrice && (
        <div
          className={`p-3.5 border-2 border-[#10B981] bg-[#ECFDF5] flex items-center justify-between gap-2 ${
            justRevealed ? 'animate-pulse' : ''
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[#064E3B]">
            <Sparkles className="w-4 h-4 text-[#0F6B4E]" />
            <span>Special Price Unlocked!</span>
          </div>
          {mysterySession.specialPrice != null && (
            <span className="font-mono-tabular font-bold text-[#0F6B4E]">
              {formatINR(mysterySession.specialPrice)}
            </span>
          )}
        </div>
      )}

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
          isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
        aria-hidden={!isExpanded}
      >
        <div className="overflow-hidden">
          <div className="border-x-2 border-b-2 border-[#0F6B4E]/25 bg-white p-3 sm:p-4 space-y-2.5">
            {lockedNotice && (
              <div
                role="alert"
                className="flex items-center gap-2 px-3.5 py-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{lockedNotice}</span>
              </div>
            )}

            {orderedSlots.map((slot, idx) => {
              const levelNumber = idx + 1;
              const isCompleted = slot.status === 'Completed';
              const isUnlocked = isSlotSequentiallyUnlocked(orderedSlots, idx);
              const bp = getUniqueGameBlueprint(slot.gameId);
              const levelMeta = bp.levels[Math.max(0, Math.min(4, idx))];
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
                      ? 'bg-[#ECFDF5] border-[#10B981]/50'
                      : isUnlocked
                        ? 'bg-white border-[#0F6B4E]/40 hover:border-[#0F6B4E]'
                        : 'bg-gray-50 border-gray-200 opacity-80 cursor-pointer'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-display text-sm sm:text-base font-semibold tracking-[0.14em] shrink-0 ${
                          isUnlocked || isCompleted ? 'text-[#0B2E22]' : 'text-gray-500'
                        }`}
                      >
                        LEVEL {levelNumber}
                      </span>
                      {isCompleted ? (
                        <CheckCircle2
                          className="w-4 h-4 text-[#10B981] shrink-0"
                          aria-label="Completed"
                        />
                      ) : !isUnlocked ? (
                        <Lock className="w-3.5 h-3.5 text-gray-400 shrink-0" aria-label="Locked" />
                      ) : null}
                      <span className="text-[11px] font-medium text-[#047857] truncate">
                        {DEFAULT_LEVEL_DIFFICULTIES[Math.max(1, Math.min(5, levelNumber)) as 1 | 2 | 3 | 4 | 5]}
                      </span>
                    </div>
                    <div
                      className={`text-[11px] truncate ${
                        isUnlocked || isCompleted ? 'text-[#0F6B4E]/90' : 'text-gray-500'
                      }`}
                    >
                      {bp.name} · {bp.mechanicLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    tabIndex={isExpanded ? 0 : -1}
                    aria-disabled={!isUnlocked}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenSlot(slot, isUnlocked);
                    }}
                    className={`shrink-0 min-h-[40px] px-5 sm:px-6 text-[11px] font-semibold uppercase tracking-[0.16em] transition-colors duration-200 flex items-center gap-1.5 cursor-pointer ${
                      isCompleted
                        ? 'bg-[#10B981] text-white'
                        : isUnlocked
                          ? 'bg-[#0F6B4E] text-white hover:bg-[#0B5A40]'
                          : 'bg-gray-200 text-gray-500'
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

      {activeSlot &&
        (() => {
          const isCurrentCompleted = activeSlot.status === 'Completed';
          const nextSequentialSlot =
            isCurrentCompleted && activeOrderedIdx >= 0 && activeOrderedIdx + 1 < orderedSlots.length
              ? orderedSlots[activeOrderedIdx + 1]
              : null;
          const nextSequentialLevel = nextSequentialSlot ? activeOrderedIdx + 2 : null;
          return (
            <UniqueGameViewport
              apiBasePath={resolvedMysteryBase}
              sessionKey={mysterySession.sessionKey}
              customerToken={customerToken}
              slot={activeSlot}
              onSessionUpdate={syncMysterySession}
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
                totalRequired: mysterySession.totalRequired,
              }}
              exitConfirmSignal={exitConfirmSignal}
              onClose={handleCloseActiveSlot}
            />
          );
        })()}
    </section>
  );
}
