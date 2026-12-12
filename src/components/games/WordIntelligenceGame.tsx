import React, { useEffect, useState } from 'react';
import { Delete, Lightbulb, RotateCcw, Sparkles } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { playErrorSound, playMatchSound, playSuccessSound, playTapSound } from '../../lib/challengeAudio';
import type { CustomerProductTaskSession, TaskSubmissionStatus } from '../../shared/types';
import type { GameModuleProps } from './types';

export function WordIntelligenceGame({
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
  const letters = task.publicConfig.scrambledLetters || (task.publicConfig.scrambledWord || '').split('');
  const wordLen = task.publicConfig.wordLength || letters.length || 8;
  const hintsRevealed = task.publicConfig.hintsRevealed || [];
  const currentStep = task.publicConfig.currentStep || 1;
  const totalSteps = task.publicConfig.totalSteps || 4;

  const [pickedIndices, setPickedIndices] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [hintLoading, setHintLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setPickedIndices([]);
    if (currentStep === 1 && task.status === 'Not Started') {
      setFeedback(null);
    }
  }, [task.instanceId, task.publicConfig.scrambledWord, currentStep, task.status]);

  const assembledWord = pickedIndices.map((idx) => letters[idx] || '').join('');
  const attemptsLeft = Math.max(0, task.maxAttempts - task.attemptsUsed);
  const isSolved = task.status === 'Approved';

  const handleToggleTile = (idx: number) => {
    if (isSolved || submitting || attemptsLeft <= 0) return;
    if (pickedIndices.includes(idx)) {
      playTapSound();
      setPickedIndices((prev) => prev.filter((i) => i !== idx));
      return;
    }
    if (pickedIndices.length >= letters.length) return;
    playTapSound();
    setPickedIndices((prev) => [...prev, idx]);
  };

  const handleBackspace = () => {
    if (pickedIndices.length === 0 || isSolved || submitting) return;
    playTapSound();
    setPickedIndices((prev) => prev.slice(0, -1));
  };

  const handleClearTiles = () => {
    if (pickedIndices.length === 0 || isSolved || submitting) return;
    playTapSound();
    setPickedIndices([]);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isSolved || submitting || attemptsLeft <= 0) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        setPickedIndices((prev) => {
          if (prev.length > 0) playTapSound();
          return prev.slice(0, -1);
        });
        return;
      }
      const ch = e.key.toUpperCase();
      if (/^[A-Z]$/.test(ch)) {
        setPickedIndices((prev) => {
          const unusedIdx = letters.findIndex((ltr, i) => ltr.toUpperCase() === ch && !prev.includes(i));
          if (unusedIdx >= 0) {
            playTapSound();
            return [...prev, unusedIdx];
          }
          return prev;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSolved, submitting, attemptsLeft, letters]);

  const handleRevealHint = async () => {
    if (hintLoading || hintsRevealed.length >= 2) return;
    setHintLoading(true);
    playTapSound();
    try {
      const res = await apiRequest<{ hintsRevealed: string[]; session: CustomerProductTaskSession }>(
        `${resolvedTaskApiBase}/${task.taskId}/action`,
        {
          method: 'POST',
          token: customerToken || undefined,
          body: { sessionKey, action: 'hint' },
        }
      );
      if (res.session) onSessionUpdate(res.session);
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Unable to reveal hint.' });
    } finally {
      setHintLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assembledWord || submitting || isSolved) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        submissionStatus: TaskSubmissionStatus;
        roundAdvanced?: boolean;
        feedback: string;
        session: CustomerProductTaskSession;
      }>(`${resolvedTaskApiBase}/${task.taskId}/submit`, {
        method: 'POST',
        token: customerToken || undefined,
        body: { sessionKey, answer: assembledWord },
      });
      onSessionUpdate(res.session);
      const ok = res.submissionStatus === 'Approved' || Boolean(res.roundAdvanced);
      if (res.submissionStatus === 'Approved') playSuccessSound();
      else if (res.roundAdvanced) playMatchSound();
      else playErrorSound();
      setFeedback({ ok, text: res.feedback });
    } catch (err) {
      playErrorSound();
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Verification failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
        <span>
          Word {currentStep} / {totalSteps} · {task.publicConfig.categoryLabel || 'General Knowledge'} · {wordLen} Letters
        </span>
        <span className="font-mono-tabular">
          Attempts {task.attemptsUsed} / {task.maxAttempts}
        </span>
      </div>

      {/* Answer Letter Slots */}
      <div className="p-4 sm:p-5 bg-[#FAF9F7] dark:bg-[#0F0F12] border border-[#E8E4DC] dark:border-[#27272C]">
        <div className="text-[10px] uppercase tracking-[0.2em] text-[#8E8980] mb-3 text-center">
          Assembled Term
        </div>
        <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
          {Array.from({ length: wordLen }).map((_, slotIdx) => {
            const tileIdx = pickedIndices[slotIdx];
            const char = tileIdx !== undefined ? letters[tileIdx] : '';
            return (
              <button
                key={slotIdx}
                type="button"
                disabled={!char || isSolved || submitting}
                onClick={() => tileIdx !== undefined && handleToggleTile(tileIdx)}
                className={`w-8 h-10 sm:w-10 sm:h-12 flex items-center justify-center font-mono-tabular text-base sm:text-lg font-semibold border transition-colors ${
                  char
                    ? 'bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] border-[#141413] dark:border-[#F5F3EE] cursor-pointer'
                    : 'bg-white dark:bg-[#16161A] border-[#D9D4CA] dark:border-[#2C2C33] text-[#A39F97]'
                }`}
              >
                {char || '·'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrambled Letter Tiles */}
      <div className="space-y-2.5">
        <div className="text-[10px] uppercase tracking-[0.18em] text-[#6B6862] text-center">
          Tap Tiles or Use Keyboard
        </div>
        <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
          {letters.map((char, idx) => {
            const isUsed = pickedIndices.includes(idx);
            return (
              <button
                key={`${char}-${idx}`}
                type="button"
                disabled={isUsed || isSolved || submitting || attemptsLeft <= 0}
                onClick={() => handleToggleTile(idx)}
                className={`w-9 h-10 sm:w-11 sm:h-11 flex items-center justify-center font-mono-tabular text-sm sm:text-base font-semibold border transition-all ${
                  isUsed
                    ? 'opacity-25 border-dashed border-[#D9D4CA] dark:border-[#2C2C33] cursor-default'
                    : 'bg-white dark:bg-[#1B1B20] border-[#141413]/30 dark:border-[#3A3A44] text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F] hover:-translate-y-0.5 cursor-pointer'
                }`}
              >
                {char}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 pt-1">
          <button
            type="button"
            onClick={handleBackspace}
            disabled={pickedIndices.length === 0 || isSolved || submitting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-wider border border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8] hover:border-[#141413] disabled:opacity-40 cursor-pointer"
          >
            <Delete className="w-3.5 h-3.5" />
            <span>Undo Letter</span>
          </button>
          <button
            type="button"
            onClick={handleClearTiles}
            disabled={pickedIndices.length === 0 || isSolved || submitting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-wider border border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8] hover:border-[#141413] disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
          <button
            type="button"
            onClick={handleRevealHint}
            disabled={hintLoading || hintsRevealed.length >= 2 || isSolved}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-wider border border-[#B89B5E]/60 text-[#7A6128] dark:text-[#D8BA73] hover:bg-[#B89B5E]/10 disabled:opacity-40 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>{hintsRevealed.length === 0 ? 'Reveal Clue' : hintsRevealed.length === 1 ? 'Edge Letters' : 'All Hints Shown'}</span>
          </button>
        </div>
      </div>

      {/* Hints Box */}
      {hintsRevealed.length > 0 && (
        <div className="p-3.5 bg-[#FAF9F7] dark:bg-[#1B1B20] border-l-2 border-[#B89B5E] space-y-1 text-xs">
          {hintsRevealed.map((h, i) => (
            <p key={i} className="text-[#4B4843] dark:text-[#D5D1C8]">
              <span className="font-semibold text-[#7A6128] dark:text-[#D8BA73] uppercase tracking-wider text-[10px] mr-2">
                Clue {i + 1}
              </span>
              {h}
            </p>
          ))}
        </div>
      )}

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
          disabled={resetting || isSolved}
          className="px-3.5 py-2.5 text-[11px] uppercase tracking-wider border border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8] hover:border-[#141413] disabled:opacity-40 cursor-pointer"
        >
          {resetting ? 'Drawing Word...' : 'New Challenge'}
        </button>

        <button
          type="submit"
          disabled={isSolved || submitting || pickedIndices.length !== wordLen || attemptsLeft <= 0}
          className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white dark:hover:bg-[#8C1D2F] dark:hover:text-white text-xs font-semibold uppercase tracking-[0.14em] transition-colors disabled:opacity-40 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isSolved ? 'Verified' : submitting ? 'Verifying...' : 'Submit Word'}</span>
        </button>
      </div>
    </form>
  );
}
