import React, { useEffect, useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { apiRequest } from '../../lib/api';
import { playErrorSound, playSuccessSound, playTapSound } from '../../lib/challengeAudio';
import type { CustomerProductTaskSession, TaskSubmissionStatus } from '../../shared/types';
import type { GameModuleProps } from './types';

export function StyleOpinionGame({
  slug,
  sessionKey,
  customerToken,
  task,
  onSessionUpdate,
}: GameModuleProps) {
  const pairingOptions = task.publicConfig.pairingOptions || [];
  const [selectedId, setSelectedId] = useState<string>('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setSelectedId('');
    setNote('');
    setFeedback(null);
  }, [task.instanceId]);

  const isApproved = task.status === 'Approved';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || submitting || isApproved) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        submissionStatus: TaskSubmissionStatus;
        feedback: string;
        session: CustomerProductTaskSession;
      }>(`/api/products/${encodeURIComponent(slug)}/tasks/${task.taskId}/submit`, {
        method: 'POST',
        token: customerToken || undefined,
        body: {
          sessionKey,
          selectedOptionId: selectedId,
          opinionNote: note.trim(),
        },
      });
      onSessionUpdate(res.session);
      playSuccessSound();
      setFeedback({ ok: true, text: res.feedback });
    } catch (err) {
      playErrorSound();
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Unable to save styling note.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="pb-2.5 border-b border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
        Editorial Direction · Personal Curation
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
              disabled={isApproved}
              onClick={() => {
                playTapSound();
                setSelectedId(opt.id);
              }}
              className={`border text-left transition-all overflow-hidden flex flex-col ${
                picked
                  ? 'border-[#8C1D2F] ring-1 ring-[#8C1D2F] bg-[#8C1D2F]/5'
                  : 'border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#18181D] hover:border-[#141413]'
              } ${isApproved ? 'cursor-default' : 'cursor-pointer'}`}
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

      <div>
        <label className="block text-[11px] uppercase tracking-[0.14em] text-[#6B6862] mb-1">
          {task.publicConfig.followUpQuestion || 'Share a brief styling preference (optional)'}
        </label>
        <input
          type="text"
          disabled={isApproved}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Drawn to structured matte tailoring for evening versatility"
          className="w-full px-3.5 py-2.5 text-xs border border-[#E8E4DC] dark:border-[#2C2C33] bg-[#FAF9F7] dark:bg-[#0E0E10]"
        />
      </div>

      {feedback && (
        <div className="p-3 border border-[#166534]/40 bg-[#ECFDF5] text-[#065F46] dark:bg-[#122B20] dark:text-[#6EE7B7] text-xs">
          {feedback.text}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
        <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
          All authentic styling perspectives are accepted.
        </span>
        <button
          type="submit"
          disabled={!selectedId || isApproved || submitting}
          className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white text-xs font-semibold uppercase tracking-[0.14em] transition-colors disabled:opacity-40 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isApproved ? 'Recorded' : submitting ? 'Saving...' : 'Submit Direction'}</span>
        </button>
      </div>
    </form>
  );
}
