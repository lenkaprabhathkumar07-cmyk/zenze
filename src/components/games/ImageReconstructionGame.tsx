import React, { useEffect, useState } from 'react';
import { Eye, Hash, RotateCcw, Sparkles } from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { apiRequest } from '../../lib/api';
import { playErrorSound, playSuccessSound, playTapSound } from '../../lib/challengeAudio';
import type { CustomerProductTaskSession, TaskSubmissionStatus } from '../../shared/types';
import type { GameModuleProps } from './types';

function isBoardSolved(board: number[]): boolean {
  if (board.length !== 16) return false;
  for (let i = 0; i < 16; i++) {
    if (board[i] !== i) return false;
  }
  return true;
}

export function ImageReconstructionGame({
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
  const gridSize = 4;
  const blankValue = 15;
  const imageUrl = task.publicConfig.imageUrl || '/challenge-art/taj-mahal.svg';
  const initialBoard =
    Array.isArray(task.publicConfig.initialBoard) && task.publicConfig.initialBoard.length === 16
      ? task.publicConfig.initialBoard
      : Array.from({ length: 16 }, (_, i) => i);
  const restoredBoard =
    Array.isArray(task.publicConfig.currentBoard) && task.publicConfig.currentBoard.length === 16
      ? task.publicConfig.currentBoard
      : initialBoard;
  const restoredMoves = Array.isArray(task.publicConfig.movesHistory)
    ? task.publicConfig.movesHistory
    : [];

  const [board, setBoard] = useState<number[]>(restoredBoard);
  const [moves, setMoves] = useState<number[]>(restoredMoves);
  const [showNumbers, setShowNumbers] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setBoard(restoredBoard);
    setMoves(restoredMoves);
    setFeedback(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.instanceId]);

  const isApproved = task.status === 'Approved';
  const maxMoves = task.publicConfig.maxMoves || 140;

  const submitMoves = async (moveHistory: number[]) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        submissionStatus: TaskSubmissionStatus;
        feedback: string;
        session: CustomerProductTaskSession;
      }>(`${resolvedTaskApiBase}/${task.taskId}/submit`, {
        method: 'POST',
        token: customerToken || undefined,
        body: { sessionKey, moves: moveHistory },
      });
      onSessionUpdate(res.session);
      const ok = res.submissionStatus === 'Approved';
      if (ok) playSuccessSound();
      else playErrorSound();
      setFeedback({ ok, text: res.feedback });
    } catch (err) {
      playErrorSound();
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Unable to verify puzzle.' });
    } finally {
      setSubmitting(false);
    }
  };

  const persistProgress = (moveHistory: number[]) => {
    apiRequest<{ saved: boolean }>(
      `${resolvedTaskApiBase}/${task.taskId}/action`,
      {
        method: 'POST',
        token: customerToken || undefined,
        body: { sessionKey, action: 'save_board', moves: moveHistory },
      }
    ).catch(() => {});
  };

  const handleTileSlide = (posIndex: number) => {
    if (isApproved || submitting) return;
    if (moves.length >= maxMoves) {
      setFeedback({ ok: false, text: `Move allowance (${maxMoves}) reached. Reset scramble for a fresh puzzle.` });
      return;
    }

    const blankIdx = board.indexOf(blankValue);
    if (blankIdx < 0) return;

    const r1 = Math.floor(posIndex / gridSize);
    const c1 = posIndex % gridSize;
    const r2 = Math.floor(blankIdx / gridSize);
    const c2 = blankIdx % gridSize;
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return;

    playTapSound();
    const nextBoard = [...board];
    nextBoard[blankIdx] = nextBoard[posIndex];
    nextBoard[posIndex] = blankValue;
    const nextMoves = [...moves, posIndex];
    setBoard(nextBoard);
    setMoves(nextMoves);

    if (isBoardSolved(nextBoard)) {
      submitMoves(nextMoves);
    } else {
      persistProgress(nextMoves);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
        <span>4×4 Picture Puzzle Reconstruction</span>
        <span className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
          Moves {moves.length} / {maxMoves}
        </span>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNumbers((p) => !p)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 border uppercase tracking-wider cursor-pointer ${
              showNumbers
                ? 'border-[#141413] bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                : 'border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]'
            }`}
          >
            <Hash className="w-3 h-3" />
            <span>Indices</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPreview((p) => !p)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 border uppercase tracking-wider cursor-pointer ${
              showPreview
                ? 'border-[#8C1D2F] bg-[#8C1D2F] text-white'
                : 'border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>Reference</span>
          </button>
        </div>
        <span className="text-[#6B6862] dark:text-[#A39F97]">Tap adjacent tile to slide</span>
      </div>

      {/* Optional Reference Frame */}
      {showPreview && (
        <div className="max-w-[180px] mx-auto border border-[#B89B5E]/60 p-1 bg-white dark:bg-[#141413]">
          <SmartImage src={imageUrl} alt="Target reference image" className="w-full aspect-square object-cover" />
          <div className="text-[9px] uppercase tracking-[0.18em] text-center py-1 text-[#6B6862]">
            Completed Picture
          </div>
        </div>
      )}

      {/* 4x4 Sliding Board */}
      <div className="w-full max-w-[360px] sm:max-w-[390px] aspect-square mx-auto grid grid-cols-4 gap-1 p-1.5 bg-[#141413] border border-[#2D2C2A]">
        {board.map((tileId, posIdx) => {
          const isBlank = tileId === blankValue;
          const blankIdx = board.indexOf(blankValue);
          const isAdjacent =
            !isBlank &&
            blankIdx >= 0 &&
            Math.abs(Math.floor(posIdx / gridSize) - Math.floor(blankIdx / gridSize)) +
              Math.abs((posIdx % gridSize) - (blankIdx % gridSize)) ===
              1;

          const tileRow = Math.floor(tileId / gridSize);
          const tileCol = tileId % gridSize;
          const bgPosX = `${(tileCol / (gridSize - 1)) * 100}%`;
          const bgPosY = `${(tileRow / (gridSize - 1)) * 100}%`;
          const inCorrectSpot = tileId === posIdx;

          if (isBlank && !isApproved) {
            return (
              <div
                key={`blank-${posIdx}`}
                className="w-full h-full bg-[#1C1B1A] border border-dashed border-[#B89B5E]/30 flex items-center justify-center"
              >
                <span className="font-display text-[10px] tracking-[0.2em] text-[#B89B5E]/50">ZZ</span>
              </div>
            );
          }

          return (
            <button
              key={`tile-${posIdx}`}
              type="button"
              onClick={() => handleTileSlide(posIdx)}
              disabled={!isAdjacent || isApproved || submitting}
              aria-label={`Tile ${tileId + 1}`}
              style={{
                backgroundImage: `url("${imageUrl}")`,
                backgroundSize: '400% 400%',
                backgroundPosition: `${bgPosX} ${bgPosY}`,
              }}
              className={`w-full h-full relative transition-transform duration-150 ${
                isAdjacent && !isApproved
                  ? 'cursor-pointer ring-1 ring-inset ring-[#B89B5E]/70 hover:scale-[0.97]'
                  : 'cursor-default'
              } ${inCorrectSpot ? 'opacity-100' : 'opacity-95'}`}
            >
              {showNumbers && (
                <span
                  className={`absolute top-0.5 left-0.5 px-1 text-[9px] font-mono-tabular leading-tight ${
                    inCorrectSpot
                      ? 'bg-[#B89B5E] text-[#141413] font-bold'
                      : 'bg-black/65 text-white'
                  }`}
                >
                  {tileId + 1}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`p-3 border text-xs ${
            feedback.ok
              ? 'border-[#166534]/40 bg-[#ECFDF5] text-[#065F46] dark:bg-[#122B20] dark:text-[#6EE7B7]'
              : 'border-[#8C1D2F]/40 bg-[#FEF2F2] text-[#991B1B] dark:bg-[#3A161A] dark:text-[#FCA5A5]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
        <button
          type="button"
          onClick={() => onResetChallenge()}
          disabled={resetting || isApproved}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[11px] uppercase tracking-wider border border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8] hover:border-[#141413] disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{resetting ? 'Scrambling...' : 'New Scramble'}</span>
        </button>

        {isBoardSolved(board) && !isApproved && (
          <button
            type="button"
            onClick={() => submitMoves(moves)}
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#8C1D2F] text-white text-xs font-semibold uppercase tracking-[0.14em] cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{submitting ? 'Verifying...' : 'Verify Solution'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
