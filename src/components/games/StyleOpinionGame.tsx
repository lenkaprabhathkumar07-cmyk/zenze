import React, { useEffect, useState } from 'react';
import { Check, RotateCcw, Sparkles } from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { apiRequest } from '../../lib/api';
import { playErrorSound, playMatchSound, playSuccessSound, playTapSound } from '../../lib/challengeAudio';
import type { CustomerProductTaskSession, TaskSubmissionStatus } from '../../shared/types';
import type { GameModuleProps } from './types';

export function StyleOpinionGame({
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
  const pairingOptions = task.publicConfig.pairingOptions || [];
  const currentStep = task.publicConfig.currentStep || 1;
  const totalSteps = task.publicConfig.totalSteps || 4;
  const [selectedId, setSelectedId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setSelectedId('');
    if (currentStep === 1 && task.status === 'Not Started') {
      setFeedback(null);
    }
  }, [task.instanceId, task.publicConfig.scenarioPrompt, currentStep, task.status]);

  const isApproved = task.status === 'Approved';
  const attemptsLeft = Math.max(0, task.maxAttempts - task.attemptsUsed);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || submitting || isApproved || attemptsLeft <= 0) return;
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
        body: {
          sessionKey,
          selectedOptionId: selectedId,
        },
      });
      onSessionUpdate(res.session);
      const ok = res.submissionStatus === 'Approved' || Boolean(res.roundAdvanced);
      if (res.submissionStatus === 'Approved') playSuccessSound();
      else if (res.roundAdvanced) playMatchSound();
      else playErrorSound();
      setFeedback({ ok, text: res.feedback });
    } catch (err) {
      playErrorSound();
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Unable to verify match.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
        <span>
          Round {currentStep} / {totalSteps} · World Knowledge Match
        </span>
        <span className="font-mono-tabular">
          Mistakes {task.attemptsUsed} / {task.maxAttempts}
        </span>
      </div>

      <h4 className="font-display text-lg sm:text-xl leading-snug text-[#141413] dark:text-[#F5F3EE]">
        {task.publicConfig.scenarioPrompt || task.instructions}
      </h4>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {pairingOptions.map((opt) => {
          const picked = selectedId === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={isApproved || attemptsLeft <= 0}
              onClick={() => {
                playTapSound();
                setSelectedId(opt.id);
              }}
              className={`border text-left transition-all overflow-hidden flex flex-col ${
                picked
                  ? 'border-[#8C1D2F] ring-1 ring-[#8C1D2F] bg-[#8C1D2F]/5'
                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#18181D] hover:border-[#141413]'
              } ${isApproved || attemptsLeft <= 0 ? 'cursor-default opacity-80' : 'cursor-pointer'}`}
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EFECE6]">
                <SmartImage src={opt.imageUrl} alt={opt.title} className="w-full h-full object-cover" />
                {picked && (
                  <div className="absolute top-2 right-2 w-6 h-6 bg-[#8C1D2F] text-white flex items-center justify-center">
                    <Check className="w-3.5 h-3.5" />
                  </div>
                )}
              </div>
              <div className="p-3 space-y-1 flex-1">
                <div className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">{opt.title}</div>
                <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] leading-snug">{opt.subtitle}</div>
                <div className="text-[10px] uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E] pt-1">
                  {opt.fabricNote}
                </div>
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
        <button
          type="button"
          onClick={() => onResetChallenge()}
          disabled={resetting || isApproved}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[11px] uppercase tracking-wider border border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8] hover:border-[#141413] disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{resetting ? 'Drawing Round...' : 'New Challenge'}</span>
        </button>

        <button
          type="submit"
          disabled={!selectedId || isApproved || submitting || attemptsLeft <= 0}
          className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white text-xs font-semibold uppercase tracking-[0.14em] transition-colors disabled:opacity-40 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isApproved ? 'Verified' : submitting ? 'Checking...' : 'Confirm Match'}</span>
        </button>
      </div>
    </form>
  );
}
