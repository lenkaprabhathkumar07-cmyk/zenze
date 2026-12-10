import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { apiRequest } from '../../lib/api';
import { playErrorSound, playMatchSound, playSuccessSound, playTapSound } from '../../lib/challengeAudio';
import type { CustomerProductTaskSession } from '../../shared/types';
import type { GameModuleProps } from './types';

interface RevealedCard {
  index: number;
  pairId: string;
  label: string;
  subtitle: string;
  imageUrl: string;
  toneHex: string;
}

interface FlipActionResponse {
  phase: 'first' | 'second';
  firstIndex?: number;
  card: RevealedCard;
  movesUsed: number;
  maxMoves: number;
  matchedPairs: number;
  isMatch: boolean;
  gameWon: boolean;
  gameOver: boolean;
  tooFast?: boolean;
  session?: CustomerProductTaskSession;
}

export function MemoryIntelligenceGame({
  slug,
  taskApiBase,
  sessionKey,
  customerToken,
  task,
  onSessionUpdate,
  onResetChallenge,
  resetting,
}: GameModuleProps) {
  const resolvedTaskApiBase = taskApiBase || `/api/products/${encodeURIComponent(slug)}/tasks`;
  const totalCards = task.publicConfig.totalCards || 20;
  const totalPairs = task.publicConfig.totalPairs || 10;
  const maxMoves = task.publicConfig.maxMoves || 30;

  const [matchedMap, setMatchedMap] = useState<Map<number, RevealedCard>>(() => {
    const map = new Map<number, RevealedCard>();
    for (const c of task.publicConfig.matchedCards || []) {
      map.set(c.index, c);
    }
    return map;
  });
  const [openCards, setOpenCards] = useState<RevealedCard[]>([]);
  const [movesUsed, setMovesUsed] = useState<number>(task.publicConfig.movesUsed || 0);
  const [matchedPairs, setMatchedPairs] = useState<number>(task.publicConfig.matchedPairs || 0);
  const [busyFlip, setBusyFlip] = useState(false);
  const [lockedMismatch, setLockedMismatch] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const mismatchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const map = new Map<number, RevealedCard>();
    for (const c of task.publicConfig.matchedCards || []) {
      map.set(c.index, c);
    }
    setMatchedMap(map);
    setOpenCards([]);
    setMovesUsed(task.publicConfig.movesUsed || 0);
    setMatchedPairs(task.publicConfig.matchedPairs || 0);
    setStatusNotice(null);
    setLockedMismatch(false);
  }, [task.instanceId, task.publicConfig.matchedCards, task.publicConfig.movesUsed, task.publicConfig.matchedPairs]);

  useEffect(() => {
    return () => {
      if (mismatchTimerRef.current) window.clearTimeout(mismatchTimerRef.current);
    };
  }, []);

  const isSolved = task.status === 'Approved' || matchedPairs >= totalPairs;
  const isOutOfMoves = !isSolved && movesUsed >= maxMoves;

  const handleCardClick = async (idx: number) => {
    if (isSolved || isOutOfMoves || busyFlip || lockedMismatch) return;
    if (matchedMap.has(idx) || openCards.some((c) => c.index === idx)) return;

    setBusyFlip(true);
    setStatusNotice(null);
    playTapSound();

    try {
      const res = await apiRequest<FlipActionResponse>(
        `${resolvedTaskApiBase}/${task.taskId}/action`,
        {
          method: 'POST',
          token: customerToken || undefined,
          body: { sessionKey, action: 'flip', index: idx },
        }
      );

      setMovesUsed(res.movesUsed);
      setMatchedPairs(res.matchedPairs);

      if (res.phase === 'first') {
        setOpenCards([res.card]);
        setBusyFlip(false);
        return;
      }

      // Second card flipped
      const prevFirst = openCards[0];
      const pairCards = prevFirst ? [prevFirst, res.card] : [res.card];
      setOpenCards(pairCards);

      if (res.isMatch) {
        setMatchedMap((prev) => {
          const next = new Map(prev);
          if (prevFirst) next.set(prevFirst.index, prevFirst);
          next.set(res.card.index, res.card);
          return next;
        });
        setOpenCards([]);
        if (res.gameWon) {
          playSuccessSound();
          setStatusNotice(`Matrix completed — all ${totalPairs} knowledge pairs matched in ${res.movesUsed} moves.`);
        } else if (res.tooFast) {
          playErrorSound();
          setStatusNotice('Completed too rapidly to verify — reset and play carefully.');
        } else {
          playMatchSound();
        }
        if (res.session) onSessionUpdate(res.session);
        setBusyFlip(false);
      } else {
        playErrorSound();
        setLockedMismatch(true);
        if (res.gameOver && res.session) {
          onSessionUpdate(res.session);
          setStatusNotice(`Move allowance reached (${res.movesUsed}/${res.maxMoves}). Reset board for a fresh matrix.`);
        }
        mismatchTimerRef.current = window.setTimeout(() => {
          setOpenCards([]);
          setLockedMismatch(false);
          setBusyFlip(false);
        }, 760);
      }
    } catch (err) {
      playErrorSound();
      setStatusNotice(err instanceof Error ? err.message : 'Unable to flip card.');
      setBusyFlip(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
        <span>4×5 Knowledge Matrix · {totalPairs} Pairs</span>
        <span className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
          Matched {matchedPairs}/{totalPairs} · Moves {movesUsed}/{maxMoves}
        </span>
      </div>

      {/* Responsive 4x5 Matrix */}
      <div className="grid grid-cols-5 gap-2 max-w-[440px] mx-auto">
        {Array.from({ length: totalCards }).map((_, idx) => {
          const matchedCard = matchedMap.get(idx);
          const openCard = openCards.find((c) => c.index === idx);
          const revealed = matchedCard || openCard;
          const isMatched = Boolean(matchedCard);

          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleCardClick(idx)}
              disabled={isSolved || isOutOfMoves || Boolean(revealed) || lockedMismatch}
              aria-label={revealed ? `${revealed.label}` : `Matrix card ${idx + 1}`}
              className={`aspect-square w-full relative overflow-hidden border transition-all duration-200 select-none ${
                revealed
                  ? isMatched
                    ? 'border-[#B89B5E] bg-white dark:bg-[#1B1B20]'
                    : 'border-[#8C1D2F] bg-white dark:bg-[#1B1B20]'
                  : 'border-[#2D2C2A] bg-[#141413] hover:border-[#B89B5E] cursor-pointer'
              }`}
            >
              {revealed ? (
                <div className="w-full h-full relative">
                  <SmartImage
                    src={revealed.imageUrl}
                    alt={revealed.label}
                    className="w-full h-full object-cover"
                  />
                  <div
                    className="absolute inset-x-0 bottom-0 px-1 py-0.5 text-[8px] sm:text-[9px] font-medium tracking-wider uppercase truncate text-white"
                    style={{ backgroundColor: `${revealed.toneHex}E6` }}
                  >
                    {revealed.label}
                  </div>
                  {isMatched && (
                    <div className="absolute top-0.5 right-0.5 w-2 h-2 bg-[#B89B5E]" />
                  )}
                </div>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-1">
                  <div className="w-full h-full border border-[#B89B5E]/25 flex items-center justify-center">
                    <span className="font-display text-xs sm:text-sm tracking-[0.2em] text-[#D8C7A0]/80">
                      ZZ
                    </span>
                  </div>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {statusNotice && (
        <div
          className={`p-3 border text-xs ${
            isSolved
              ? 'border-[#166534]/40 bg-[#ECFDF5] text-[#065F46] dark:bg-[#122B20] dark:text-[#6EE7B7]'
              : 'border-[#8C1D2F]/40 bg-[#FEF2F2] text-[#991B1B] dark:bg-[#3A161A] dark:text-[#FCA5A5]'
          }`}
        >
          {statusNotice}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
        <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
          Match all {totalPairs} pairs within {maxMoves} moves.
        </span>
        <button
          type="button"
          onClick={() => onResetChallenge()}
          disabled={resetting || isSolved}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[11px] uppercase tracking-wider border border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8] hover:border-[#141413] disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{resetting ? 'Shuffling...' : 'Reset Board'}</span>
        </button>
      </div>
    </div>
  );
}
