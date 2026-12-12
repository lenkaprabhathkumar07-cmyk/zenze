import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { playErrorSound, playMatchSound, playSuccessSound, playTapSound } from '../../lib/challengeAudio';
import type { CustomerProductTaskSession } from '../../shared/types';
import type { GameModuleProps } from './types';

interface PickRoundResponse {
  correct: boolean;
  exhausted?: boolean;
  timedOut?: boolean;
  tooFast?: boolean;
  attemptsUsed: number;
  attemptsRemaining: number;
  completedAll: boolean;
  session: CustomerProductTaskSession;
}

export function ColourPrecisionGame({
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
  const currentRound = task.publicConfig.currentRound || 1;
  const totalRounds = task.publicConfig.totalRounds || 6;
  const targetHex = task.publicConfig.targetHex || '#8C1D2F';
  const targetDescriptor = task.publicConfig.targetDescriptor || 'World Shade';
  const swatches = task.publicConfig.roundSwatches || [];

  const [pickingIdx, setPickingIdx] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setPickingIdx(null);
  }, [currentRound, task.instanceId]);

  const isSolved = task.status === 'Approved';
  const attemptsLeft = Math.max(0, task.maxAttempts - task.attemptsUsed);

  const handlePickSwatch = async (chosenIndex: number) => {
    if (isSolved || pickingIdx !== null || attemptsLeft <= 0) return;
    setPickingIdx(chosenIndex);
    setFeedback(null);
    playTapSound();
    try {
      const res = await apiRequest<PickRoundResponse>(
        `${resolvedTaskApiBase}/${task.taskId}/action`,
        {
          method: 'POST',
          token: customerToken || undefined,
          body: { sessionKey, action: 'pick_round', chosenIndex },
        }
      );
      if (res.session) onSessionUpdate(res.session);

      if (res.completedAll) {
        playSuccessSound();
        setFeedback({ ok: true, text: 'All colour precision rounds verified!' });
      } else if (res.tooFast) {
        playErrorSound();
        setFeedback({
          ok: false,
          text: 'Completed too rapidly to verify — tap Reset Swatches and match carefully.',
        });
      } else if (res.correct) {
        playMatchSound();
        setFeedback({ ok: true, text: `Round ${currentRound} matched. Advancing to next shade.` });
      } else {
        playErrorSound();
        setFeedback({
          ok: false,
          text: res.timedOut
            ? 'Time limit exceeded. Reset to match a fresh palette.'
            : res.exhausted
              ? 'Attempt allowance reached. Reset to generate a new shade sequence.'
              : `Subtle tone mismatch (${res.attemptsRemaining} attempt${res.attemptsRemaining === 1 ? '' : 's'} remaining).`,
        });
      }
    } catch (err) {
      playErrorSound();
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Unable to evaluate swatch.' });
    } finally {
      setPickingIdx(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
        <span>
          Round {Math.min(currentRound, totalRounds)} / {totalRounds} · Colour Matching
        </span>
        <span className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
          Mistakes {task.attemptsUsed} / {task.maxAttempts}
        </span>
      </div>

      {/* Reference World Colour Target */}
      <div className="p-4 bg-[#FAF9F7] dark:bg-[#0F0F12] border border-[#E8E4DC] dark:border-[#27272C] flex flex-col sm:flex-row items-center gap-4">
        <div
          className="w-24 h-24 sm:w-28 sm:h-28 shrink-0 border border-[#141413]/20 dark:border-white/20 shadow-inner"
          style={{ backgroundColor: targetHex }}
          aria-label={`Target reference colour ${targetDescriptor}`}
        />
        <div className="text-center sm:text-left space-y-1">
          <div className="text-[10px] uppercase tracking-[0.18em] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
            World Palette Reference
          </div>
          <h4 className="font-display text-xl text-[#141413] dark:text-[#F5F3EE]">{targetDescriptor}</h4>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Inspect brightness and hue closely, then select the exact matching colour sample below.
          </p>
        </div>
      </div>

      {/* 4 Calibration Candidates */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {swatches.map((swatch) => {
          const isBusy = pickingIdx === swatch.index;
          return (
            <button
              key={`${currentRound}-${swatch.index}`}
              type="button"
              onClick={() => handlePickSwatch(swatch.index)}
              disabled={isSolved || pickingIdx !== null || attemptsLeft <= 0}
              aria-label={swatch.descriptor}
              className="group border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#18181D] hover:border-[#141413] dark:hover:border-[#F5F3EE] transition-all p-2 text-left disabled:opacity-50 cursor-pointer"
            >
              <div
                className="w-full aspect-square border border-black/10 dark:border-white/10 transition-transform group-hover:scale-[0.98]"
                style={{ backgroundColor: swatch.hex }}
              />
              <div className="pt-2 flex items-center justify-between text-[11px] font-medium text-[#141413] dark:text-[#F5F3EE]">
                <span>{swatch.descriptor}</span>
                {isBusy && <span className="text-[10px] text-[#8C1D2F]">Checking</span>}
              </div>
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
        <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
          Match all {totalRounds} progressive world palette shades.
        </span>
        <button
          type="button"
          onClick={() => onResetChallenge()}
          disabled={resetting || isSolved}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[11px] uppercase tracking-wider border border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8] hover:border-[#141413] disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{resetting ? 'Calibrating...' : 'Reset Swatches'}</span>
        </button>
      </div>
    </div>
  );
}
