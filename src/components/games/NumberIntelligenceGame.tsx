import React, { useEffect, useState } from 'react';
import { Lightbulb, Sparkles } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { playErrorSound, playMatchSound, playSuccessSound, playTapSound } from '../../lib/challengeAudio';
import type { CustomerProductTaskSession, TaskSubmissionStatus } from '../../shared/types';
import type { GameModuleProps } from './types';

export function NumberIntelligenceGame({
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
  const sequence = task.publicConfig.sequence || [];
  const hintsRevealed = task.publicConfig.hintsRevealed || [];
  const currentStep = task.publicConfig.currentStep || 1;
  const totalSteps = task.publicConfig.totalSteps || 3;
  const [answer, setAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [hintLoading, setHintLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setAnswer('');
    if (currentStep === 1 && task.status === 'Not Started') {
      setFeedback(null);
    }
  }, [task.instanceId, task.publicConfig.puzzlePrompt, currentStep, task.status]);

  const isSolved = task.status === 'Approved';
  const attemptsLeft = Math.max(0, task.maxAttempts - task.attemptsUsed);

  const handleRevealHint = async () => {
    if (hintLoading || hintsRevealed.length > 0) return;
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
    } finally {
      setHintLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answer.trim() || submitting || isSolved) return;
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
        body: { sessionKey, answer: answer.trim() },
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
          Puzzle {currentStep} / {totalSteps} · Logical & Number Reasoning
        </span>
        <span className="font-mono-tabular">
          Attempts {task.attemptsUsed} / {task.maxAttempts}
        </span>
      </div>

      <p className="text-sm leading-relaxed text-[#3B3935] dark:text-[#D5D1C8]">
        {task.publicConfig.puzzlePrompt || task.instructions}
      </p>

      {/* Sequence Ledger */}
      {sequence.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 p-4 bg-[#FAF9F7] dark:bg-[#0F0F12] border border-[#E8E4DC] dark:border-[#27272C]">
          {sequence.map((item, idx) => {
            const isUnknown = String(item).trim() === '?';
            return (
              <div
                key={idx}
                className={`min-w-[48px] px-3 py-2.5 text-center font-mono-tabular text-sm sm:text-base font-semibold border ${
                  isUnknown
                    ? 'border-[#8C1D2F] bg-[#8C1D2F]/10 text-[#8C1D2F] dark:text-[#E06D7E]'
                    : 'border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#18181D] text-[#141413] dark:text-[#F5F3EE]'
                }`}
              >
                {String(item)}
              </div>
            );
          })}
        </div>
      )}

      <div>
        <label className="block text-[11px] uppercase tracking-[0.16em] text-[#6B6862] mb-1.5">
          Calculated Next Value {task.publicConfig.unitLabel ? `(${task.publicConfig.unitLabel})` : ''}
        </label>
        <input
          type="text"
          inputMode="decimal"
          required
          disabled={isSolved || attemptsLeft <= 0}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Enter exact numerical value"
          className="w-full px-4 py-3 font-mono-tabular text-base border border-[#E8E4DC] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] focus:outline-none focus:border-[#8C1D2F]"
        />
      </div>

      {task.publicConfig.hint && hintsRevealed.length === 0 && !isSolved && (
        <button
          type="button"
          onClick={handleRevealHint}
          disabled={hintLoading}
          className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#7A6128] dark:text-[#D8BA73] hover:underline cursor-pointer"
        >
          <Lightbulb className="w-3.5 h-3.5" />
          <span>Show Pattern Logic Hint</span>
        </button>
      )}

      {hintsRevealed.length > 0 && (
        <div className="p-3 bg-[#FAF9F7] dark:bg-[#1B1B20] border-l-2 border-[#B89B5E] text-xs text-[#4B4843] dark:text-[#D5D1C8]">
          {hintsRevealed[0]}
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
          {resetting ? 'Drawing Sequence...' : 'New Challenge'}
        </button>

        <button
          type="submit"
          disabled={!answer.trim() || isSolved || submitting || attemptsLeft <= 0}
          className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white text-xs font-semibold uppercase tracking-[0.14em] transition-colors disabled:opacity-40 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isSolved ? 'Verified' : submitting ? 'Checking...' : 'Verify Value'}</span>
        </button>
      </div>
    </form>
  );
}
