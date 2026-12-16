import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Award, ChevronRight, Lightbulb, RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { playSuccessSound, playTapSound } from '../lib/challengeAudio';
import { formatINR } from '../lib/format';
import type {
  CustomerMysterySession,
  CustomerMysterySlotItem,
  MysteryLevelStatus,
} from '../shared/types';
import { Mystery3DViewport } from './mystery3d/Mystery3DViewport';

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

function tierTextTone(tier: CustomerMysterySlotItem['difficultyTier']): string {
  if (tier === 'Easy') return 'text-[#166534] dark:text-[#86EFAC] font-semibold';
  if (tier === 'Extremely Hard' || tier === 'Brutal' || tier === 'Master Mystery') {
    return 'text-[#8C1D2F] dark:text-[#E06D7E] font-semibold';
  }
  return 'text-[#B45309] dark:text-[#FCD34D] font-semibold';
}

function statusTextTone(status: MysteryLevelStatus): string {
  switch (status) {
    case 'Completed':
      return 'text-[#166534] dark:text-[#6EE7B7] font-semibold';
    case 'In Progress':
      return 'text-[#141413] dark:text-[#F5F3EE] font-semibold';
    default:
      return 'text-[#6B6862] dark:text-[#A39F97]';
  }
}

export function CustomerTaskUnlockPanel({
  slug,
  productId,
  apiBasePath,
  completionMessage,
  customerToken,
  autoLaunchKey,
  hidePriceComparison = false,
  onUnlockStateChange,
}: Props) {
  const resolvedApiBase = apiBasePath || `/api/products/${encodeURIComponent(slug)}/mystery`;
  const [sessionKey, setSessionKey] = useState<string>(() => getOrCreateTaskSessionKey());
  const [session, setSession] = useState<CustomerMysterySession | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const lastHandledLaunchRef = useRef<number>(0);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragPct, setDragPct] = useState(0);
  const [dragging, setDragging] = useState(false);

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

  const loadMysterySession = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await apiRequest<{ session: CustomerMysterySession }>(
        `${resolvedApiBase}?sessionKey=${encodeURIComponent(sessionKey)}`,
        {
          token: customerToken || undefined,
        }
      );
      syncSession(res.session);
    } catch (err) {
      setSession(null);
      setLoadError(err instanceof Error ? err.message : 'Unable to load mystery levels right now.');
      onUnlockStateChange(false, sessionKey, null);
    } finally {
      setLoading(false);
    }
  }, [resolvedApiBase, sessionKey, customerToken, syncSession, onUnlockStateChange]);

  useEffect(() => {
    setLoading(true);
    loadMysterySession();
  }, [loadMysterySession, productId]);

  useEffect(() => {
    const onFocus = () => {
      loadMysterySession();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadMysterySession]);

  const handleOpenSlot = (slot: CustomerMysterySlotItem) => {
    playTapSound();
    setActiveSlotIndex(slot.slotIndex);
  };

  const handleStartNextLevel = useCallback(() => {
    if (!session || session.slots.length === 0) return;
    const nextPending =
      session.slots.find((s) => s.status !== 'Completed') || session.slots[0];
    if (nextPending) {
      playTapSound();
      setActiveSlotIndex(nextPending.slotIndex);
    }
  }, [session]);

  useEffect(() => {
    if (!autoLaunchKey || autoLaunchKey <= lastHandledLaunchRef.current) return;
    if (loading || !session || !session.tasksEnabled || session.slots.length === 0) return;
    lastHandledLaunchRef.current = autoLaunchKey;
    if (!session.unlockedSpecialPrice) {
      handleStartNextLevel();
    }
  }, [autoLaunchKey, loading, session, handleStartNextLevel]);

  const handlePointerMove = (clientX: number) => {
    if (!dragging || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const usableWidth = Math.max(40, rect.width - 52);
    const offset = Math.min(usableWidth, Math.max(0, clientX - rect.left - 26));
    const pct = Math.round((offset / usableWidth) * 100);
    setDragPct(pct);
    if (pct >= 80) {
      setDragging(false);
      setDragPct(0);
      handleStartNextLevel();
    }
  };

  if (loading) {
    return (
      <section
        aria-label="Loading ZENZE UNLOCK"
        className="p-5 sm:p-6 border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#121216] space-y-3 animate-pulse"
      >
        <div className="h-5 w-48 bg-[#E8E4DC] dark:bg-[#27272C]" />
        <div className="h-3 w-64 bg-[#E8E4DC] dark:bg-[#27272C]" />
        <div className="h-12 w-full bg-[#E8E4DC] dark:bg-[#27272C]" />
      </section>
    );
  }

  if (loadError) {
    return (
      <section
        aria-label="Mystery Level Load Error"
        className="p-5 border border-[#8C1D2F]/40 bg-[#FFF8F8] dark:bg-[#1E1417] space-y-3 text-xs"
      >
        <div className="font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
          Unable to load mystery levels
        </div>
        <p className="text-[#57544F] dark:text-[#B5B0A8]">{loadError}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadMysterySession();
          }}
          className="px-4 py-2 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] text-[11px] font-semibold uppercase tracking-[0.14em] cursor-pointer"
        >
          Retry Loading Mystery Levels
        </button>
      </section>
    );
  }

  if (!session || !session.tasksEnabled || !session.hasSpecialOffer || session.specialPrice == null) {
    return null;
  }

  const progressPct =
    session.totalRequired > 0
      ? Math.round((session.completedCount / session.totalRequired) * 100)
      : 0;
  const activeSlot =
    activeSlotIndex !== null
      ? session.slots.find((s) => s.slotIndex === activeSlotIndex) || null
      : null;

  return (
    <section
      aria-label="ZENZE UNLOCK"
      className="p-4 sm:p-6 border border-[#141413]/20 dark:border-[#2E2E36] bg-[#FAF9F7] dark:bg-[#121216] space-y-5"
    >
      {/* Brand Identity & Tagline */}
      <div className="space-y-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-[0.06em] text-[#141413] dark:text-[#F5F3EE]">
              ZENZE 3D MYSTERY UNLOCK
            </h2>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[#8C1D2F] dark:text-[#E06D7E]">
              COMPLETE 5 CONNECTED 3D CHAPTERS. UNLOCK SPECIAL PRICE.
            </p>
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              {session.assignedGameTitle ? (
                <>
                  Assigned World: <strong className="text-[#141413] dark:text-[#F5F3EE]">{session.assignedGameTitle}</strong> ·{' '}
                </>
              ) : null}
              Chapter 1 Easy 3D tutorial, Chapters 2–5 escalating Hard through Brutal / Master Mystery · 3 free hints per level.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              playTapSound();
              loadMysterySession();
            }}
            aria-label="Refresh ZENZE UNLOCK progress"
            title="Refresh ZENZE UNLOCK progress"
            className="w-8 h-8 border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#18181D] text-[#6B6862] hover:text-[#141413] dark:hover:text-[#F5F3EE] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Normal vs Special Price Breakdown */}
        {!hidePriceComparison && (
          <div className="grid grid-cols-2 gap-3 pt-2">
            <div className="p-3 bg-white dark:bg-[#18181D] border border-[#E8E4DC] dark:border-[#27272C]">
              <span className="block text-[10px] uppercase tracking-[0.16em] text-[#6B6862]">
                Normal Price
              </span>
              <span
                className={`font-mono-tabular text-sm sm:text-base font-semibold ${
                  session.unlockedSpecialPrice
                    ? 'line-through text-[#8E8980] font-medium'
                    : 'text-[#141413] dark:text-[#F5F3EE]'
                }`}
              >
                {formatINR(session.normalPrice)}
              </span>
            </div>
            <div
              className={`p-3 bg-white dark:bg-[#18181D] border ${
                session.unlockedSpecialPrice ? 'border-[#166534]/50' : 'border-[#8C1D2F]/40'
              }`}
            >
              <span
                className={`block text-[10px] uppercase tracking-[0.16em] font-semibold ${
                  session.unlockedSpecialPrice
                    ? 'text-[#15803D] dark:text-[#86EFAC]'
                    : 'text-[#8C1D2F] dark:text-[#E06D7E]'
                }`}
              >
                {session.unlockedSpecialPrice ? 'Special Price Unlocked.' : 'Special Price'}
              </span>
              {session.unlockedSpecialPrice ? (
                <span className="font-mono-tabular text-base sm:text-lg font-bold text-[#15803D] dark:text-[#86EFAC]">
                  {formatINR(session.specialPrice)}
                </span>
              ) : (
                <span className="font-mono-tabular text-sm sm:text-base font-bold text-[#141413] dark:text-[#F5F3EE]">
                  Locked
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Deterministic Progress Bar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-[0.1em] sm:tracking-[0.16em]">
          <span className="font-semibold text-[#141413] dark:text-[#F5F3EE] font-mono-tabular min-w-0">
            ZENZE MYSTERY · {session.completedCount} / {session.totalRequired} LEVELS
          </span>
          <span className="font-mono-tabular text-[#6B6862] dark:text-[#A39F97] shrink-0">
            {progressPct}%
          </span>
        </div>
        <div className="h-1.5 bg-[#E8E4DC] dark:bg-[#27272C] overflow-hidden">
          <div
            className="h-full bg-[#141413] dark:bg-[#8C1D2F] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Completion State OR Swipe-to-Begin Gesture Control */}
      {session.unlockedSpecialPrice ? (
        <div className="p-4 bg-[#141413] text-[#FAF9F7] dark:bg-[#1B1B20] border border-[#B89B5E] flex items-start gap-3">
          <Award className="w-5 h-5 text-[#B89B5E] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#D8BA73]">
              ALL 5 MYSTERY LEVELS COMPLETED — SPECIAL PRICE UNLOCKED.
            </div>
            <p className="text-xs text-[#D5D1C8]">
              {completionMessage || (
                <>
                  Select your size above and add to cart at{' '}
                  <strong className="font-mono-tabular text-white">{formatINR(session.specialPrice)}</strong>.
                </>
              )}
            </p>
          </div>
        </div>
      ) : (
        <div
          ref={trackRef}
          onMouseMove={(e) => handlePointerMove(e.clientX)}
          onMouseUp={() => {
            setDragging(false);
            setDragPct(0);
          }}
          onMouseLeave={() => {
            setDragging(false);
            setDragPct(0);
          }}
          onTouchMove={(e) => {
            if (e.touches[0]) handlePointerMove(e.touches[0].clientX);
          }}
          onTouchEnd={() => {
            setDragging(false);
            setDragPct(0);
          }}
          className="relative h-12 bg-[#141413] dark:bg-[#1F1F26] text-[#FAF9F7] border border-[#2D2C2A] overflow-hidden select-none touch-none flex items-center px-1.5"
        >
          <div
            onMouseDown={() => setDragging(true)}
            onTouchStart={() => setDragging(true)}
            onClick={handleStartNextLevel}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') handleStartNextLevel();
            }}
            aria-label="Swipe or press to start ZENZE Mystery Unlock"
            style={{
              transform: `translateX(${Math.round((dragPct / 100) * Math.max(40, (trackRef.current?.clientWidth || 240) - 52))}px)`,
            }}
            className="z-10 w-9 h-9 bg-[#8C1D2F] text-white flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0 transition-transform duration-75"
          >
            <ChevronRight className="w-4 h-4" />
          </div>
          <button
            type="button"
            onClick={handleStartNextLevel}
            className="flex-1 min-w-0 text-center text-[10px] sm:text-[11px] font-semibold tracking-[0.1em] sm:tracking-[0.16em] px-2 truncate cursor-pointer"
          >
            SWIPE TO START NEXT MYSTERY LEVEL
          </button>
        </div>
      )}

      {/* Shuffled 5-Level Mystery Ledger */}
      <div className="divide-y divide-[#E8E4DC] dark:divide-[#27272C] border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161B]">
        {session.slots.map((slot) => {
          const isDone = slot.status === 'Completed';
          const isInProgress = slot.status === 'In Progress';
          return (
            <div
              key={`${slot.slotIndex}-${slot.gameId}-${slot.levelNumber}`}
              className="p-3 sm:px-4 flex items-center justify-between gap-2.5 sm:gap-3 text-xs"
            >
              <div className="min-w-0 space-y-1 flex-1">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="font-mono-tabular text-[11px] text-[#8E8980] shrink-0">
                    {String(slot.slotIndex).padStart(2, '0')}
                  </span>
                  <span className="font-semibold text-sm text-[#141413] dark:text-[#F5F3EE] line-clamp-2 break-words">
                    {slot.gameTitle}
                  </span>
                </div>
                <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] flex flex-wrap items-center gap-x-1.5">
                  <span className="font-mono-tabular">Lvl {slot.levelNumber}/50</span>
                  <span>·</span>
                  <span className={tierTextTone(slot.difficultyTier)}>{slot.difficultyTier}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5 font-mono-tabular">
                    <Lightbulb className="w-3 h-3 text-[#B45309] dark:text-[#FCD34D]" />
                    {3 - slot.hintsUsed}/3 Free Hints
                  </span>
                  <span>·</span>
                  <span className={statusTextTone(slot.status)}>{slot.status}</span>
                </div>
                {slot.feedbackNote && slot.status !== 'Not Started' && (
                  <p className="text-[11px] text-[#57544F] dark:text-[#B5B0A8] line-clamp-1">
                    {slot.feedbackNote}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleOpenSlot(slot)}
                className={`shrink-0 min-h-[40px] px-3 sm:px-3.5 py-2 text-[11px] uppercase tracking-[0.12em] font-semibold transition-colors cursor-pointer ${
                  isDone
                    ? 'border border-[#166534]/40 text-[#166534] dark:text-[#6EE7B7]'
                    : 'bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white'
                }`}
              >
                {isDone ? 'Verified' : isInProgress ? 'Resume 3D' : 'Enter 3D'}
              </button>
            </div>
          );
        })}
      </div>

      {/* First-Person 3D Mystery Viewport */}
      {activeSlot && (() => {
        const nextRemaining =
          session.slots.find(
            (s) => s.slotIndex !== activeSlot.slotIndex && s.status !== 'Completed'
          ) || null;
        return (
          <Mystery3DViewport
            apiBasePath={resolvedApiBase}
            sessionKey={session.sessionKey}
            customerToken={customerToken}
            slot={activeSlot}
            onSessionUpdate={syncSession}
            nextSlotTitle={nextRemaining ? `${nextRemaining.gameTitle} (Lvl ${nextRemaining.levelNumber})` : null}
            onNextSlot={
              nextRemaining
                ? () => {
                    playTapSound();
                    setActiveSlotIndex(nextRemaining.slotIndex);
                  }
                : undefined
            }
            sessionProgress={{
              completedCount: session.completedCount,
              totalRequired: session.totalRequired,
            }}
            onClose={() => setActiveSlotIndex(null)}
          />
        );
      })()}
    </section>
  );
}
