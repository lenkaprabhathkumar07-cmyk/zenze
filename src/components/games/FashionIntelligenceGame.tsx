import React, { useEffect, useState } from 'react';
import { Check, Lightbulb, Sparkles } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { playErrorSound, playMatchSound, playSuccessSound, playTapSound } from '../../lib/challengeAudio';
import type { CustomerProductTaskSession, TaskSubmissionStatus } from '../../shared/types';
import type { GameModuleProps } from './types';

export function FashionIntelligenceGame({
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
  const options = task.publicConfig.options || [];
  const hintsRevealed = task.publicConfig.hintsRevealed || [];
  const currentStep = task.publicConfig.currentStep || 1;
  const totalSteps = task.publicConfig.totalSteps || 5;

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [hintLoading, setHintLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setSelectedIndex(null);
    if (currentStep === 1 && task.status === 'Not Started') {
      setFeedback(null);
    }
  }, [task.instanceId, task.publicConfig.question, currentStep, task.status]);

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
    if (selectedIndex === null || submitting || isSolved) return;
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
        body: { sessionKey, selectedOptionIndex: selectedIndex },
      });
      onSessionUpdate(res.session);
      const ok = res.submissionStatus === 'Approved' || Boolean(res.roundAdvanced);
      if (res.submissionStatus === 'Approved') playSuccessSound();
      else if (res.roundAdvanced) playMatchSound();
      else playErrorSound();
      setFeedback({ ok, text: res.feedback });
    } catch (err) {
      playErrorSound();
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Unable to submit answer.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
        <span>
          Question {currentStep} / {totalSteps} · {task.publicConfig.categoryLabel || 'General Knowledge'}
        </span>
        <span className="font-mono-tabular">
          Attempts {task.attemptsUsed} / {task.maxAttempts}
        </span>
      </div>

      <h4 className="font-display text-xl sm:text-2xl leading-snug text-[#141413] dark:text-[#F5F3EE]">
        {task.publicConfig.question || task.description}
      </h4>

      <div className="space-y-2.5">
        {options.map((opt, idx) => {
          const active = selectedIndex === idx;
          const letter = String.fromCharCode(65 + idx);
          return (
            <button
              key={`${opt}-${idx}`}
              type="button"
              disabled={isSolved || submitting || attemptsLeft <= 0}
              onClick={() => {
                playTapSound();
                setSelectedIndex(idx);
              }}
              className={`w-full text-left px-4 py-3.5 border flex items-center justify-between gap-3 transition-colors ${
                active
                  ? 'border-[#8C1D2F] bg-[#8C1D2F]/6 dark:bg-[#8C1D2F]/20 text-[#141413] dark:text-[#F5F3EE]'
                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#18181D] text-[#3B3935] dark:text-[#D5D1C8] hover:border-[#141413]'
              } ${isSolved || attemptsLeft <= 0 ? 'cursor-default opacity-80' : 'cursor-pointer'}`}
            >
              <div className="flex items-start gap-3">
                <span className="font-mono-tabular text-xs font-semibold text-[#8C1D2F] dark:text-[#E06D7E] mt-0.5">
                  {letter}.
                </span>
                <span className="text-sm leading-relaxed">{opt}</span>
              </div>
              {active && <Check className="w-4 h-4 text-[#8C1D2F] shrink-0" />}
            </button>
          );
        })}
      </div>

      {task.publicConfig.hint && hintsRevealed.length === 0 && !isSolved && (
        <div>
          <button
            type="button"
            onClick={handleRevealHint}
            disabled={hintLoading}
            className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#7A6128] dark:text-[#D8BA73] hover:underline cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>Need a clue? Reveal hint</span>
          </button>
        </div>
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
          {resetting ? 'Drawing Question...' : 'New Challenge'}
        </button>

        <button
          type="submit"
          disabled={selectedIndex === null || isSolved || submitting || attemptsLeft <= 0}
          className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white text-xs font-semibold uppercase tracking-[0.14em] transition-colors disabled:opacity-40 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isSolved ? 'Verified' : submitting ? 'Checking...' : 'Confirm Answer'}</span>
        </button>
      </div>
    </form>
  );
}
