import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, Volume2, VolumeX, X } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import {
  isChallengeAudioMuted,
  playTapSound,
  setChallengeAudioMuted,
} from '../../lib/challengeAudio';
import type { CustomerProductTaskItem, CustomerProductTaskSession } from '../../shared/types';
import { ColourPrecisionGame } from './ColourPrecisionGame';
import { FashionIntelligenceGame } from './FashionIntelligenceGame';
import { ImageReconstructionGame } from './ImageReconstructionGame';
import { MemoryIntelligenceGame } from './MemoryIntelligenceGame';
import { NumberIntelligenceGame } from './NumberIntelligenceGame';
import { ReferralChallengeGame } from './ReferralChallengeGame';
import { SocialShareGame } from './SocialShareGame';
import { StyleOpinionGame } from './StyleOpinionGame';
import { WordIntelligenceGame } from './WordIntelligenceGame';

interface ChallengeArenaModalProps {
  slug: string;
  taskApiBase?: string;
  shareFallbackPath?: string;
  sessionKey: string;
  customerToken?: string | null;
  task: CustomerProductTaskItem;
  onSessionUpdate: (session: CustomerProductTaskSession) => void;
  onNextChallenge?: () => void;
  nextChallengeTitle?: string | null;
  sessionProgress?: { approvedCount: number; totalRequired: number };
  onClose: () => void;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDifficultyLabel(_diff: string): string {
  return 'Medium';
}

export function ChallengeArenaModal({
  slug,
  taskApiBase,
  shareFallbackPath,
  sessionKey,
  customerToken,
  task,
  onSessionUpdate,
  onNextChallenge,
  nextChallengeTitle,
  sessionProgress,
  onClose,
}: ChallengeArenaModalProps) {
  const resolvedTaskApiBase = taskApiBase || `/api/products/${encodeURIComponent(slug)}/tasks`;
  const [stage, setStage] = useState<'intro' | 'play'>(() =>
    task.status === 'Not Started' && !task.startedAt ? 'intro' : 'play'
  );
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => isChallengeAudioMuted());
  const [remainingSec, setRemainingSec] = useState<number | null>(null);

  useEffect(() => {
    setStartError(null);
    setStage(task.status === 'Not Started' && !task.startedAt ? 'intro' : 'play');
  }, [task.taskId, task.instanceId]);

  useEffect(() => {
    if (task.timeLimitSec <= 0 || !task.startedAt || task.status === 'Approved') {
      setRemainingSec(task.timeLimitSec > 0 ? task.timeLimitSec : null);
      return;
    }

    const computeRemaining = () => {
      const normalized = String(task.startedAt).endsWith('Z')
        ? String(task.startedAt)
        : `${String(task.startedAt)}Z`;
      const startedMs = Date.parse(normalized);
      if (!Number.isFinite(startedMs)) return task.timeLimitSec;
      const elapsed = Math.floor((Date.now() - startedMs) / 1000);
      return Math.max(0, task.timeLimitSec - elapsed);
    };

    setRemainingSec(computeRemaining());
    const id = window.setInterval(() => {
      setRemainingSec(computeRemaining());
    }, 1000);
    return () => window.clearInterval(id);
  }, [task.startedAt, task.timeLimitSec, task.status]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    setChallengeAudioMuted(next);
  };

  const handleStartChallenge = async () => {
    setStarting(true);
    setStartError(null);
    playTapSound();
    try {
      const res = await apiRequest<{ session: CustomerProductTaskSession }>(
        `${resolvedTaskApiBase}/${task.taskId}/start`,
        {
          method: 'POST',
          token: customerToken || undefined,
          body: { sessionKey },
        }
      );
      if (res.session) onSessionUpdate(res.session);
      setStage('play');
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Unable to start challenge right now.');
    } finally {
      setStarting(false);
    }
  };

  const handleResetChallenge = async () => {
    setResetting(true);
    playTapSound();
    try {
      const res = await apiRequest<{ reset: boolean; session: CustomerProductTaskSession }>(
        `${resolvedTaskApiBase}/${task.taskId}/action`,
        {
          method: 'POST',
          token: customerToken || undefined,
          body: { sessionKey, action: 'reset_challenge' },
        }
      );
      if (res.session) onSessionUpdate(res.session);
    } finally {
      setResetting(false);
    }
  };

  const gameProps = {
    slug,
    taskApiBase: resolvedTaskApiBase,
    shareFallbackPath,
    sessionKey,
    customerToken,
    task,
    onSessionUpdate,
    onResetChallenge: handleResetChallenge,
    resetting,
  };

  const renderGame = () => {
    switch (task.coreType) {
      case 'word_intelligence':
        return <WordIntelligenceGame {...gameProps} />;
      case 'memory_intelligence':
        return <MemoryIntelligenceGame {...gameProps} />;
      case 'image_reconstruction':
        return <ImageReconstructionGame {...gameProps} />;
      case 'fashion_intelligence':
        return <FashionIntelligenceGame {...gameProps} />;
      case 'number_intelligence':
        return <NumberIntelligenceGame {...gameProps} />;
      case 'colour_precision':
        return <ColourPrecisionGame {...gameProps} />;
      case 'social_share':
        return <SocialShareGame {...gameProps} />;
      case 'style_opinion':
        return <StyleOpinionGame {...gameProps} />;
      case 'referral_challenge':
        return <ReferralChallengeGame {...gameProps} />;
      default:
        return <FashionIntelligenceGame {...gameProps} />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`ZENZE UNLOCK — ${task.title}`}
    >
      <div className="w-full sm:max-w-2xl bg-[#FFFFFF] dark:bg-[#141418] border border-[#E8E4DC] dark:border-[#27272C] shadow-2xl min-h-[100dvh] sm:min-h-0 sm:max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Luxury Atelier Challenge Header */}
        <div className="px-3.5 sm:px-6 py-3 sm:py-4 border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] sm:tracking-[0.22em] text-[#8C1D2F] dark:text-[#E06D7E] truncate">
              ZENZE UNLOCK · MEDIUM
              {task.publicConfig?.totalSteps && task.publicConfig.totalSteps > 1
                ? ` · STEP ${task.publicConfig.currentStep || 1}/${task.publicConfig.totalSteps}`
                : ''}
            </div>
            <h3 className="font-display text-lg sm:text-2xl font-semibold truncate text-[#141413] dark:text-[#F5F3EE]">
              {task.title}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {stage === 'play' && remainingSec !== null && task.timeLimitSec > 0 && task.status !== 'Approved' && (
              <div
                className={`inline-flex items-center gap-1 px-2 py-1.5 border font-mono-tabular text-xs font-semibold ${
                  remainingSec <= 15
                    ? 'border-[#8C1D2F] text-[#8C1D2F] bg-[#8C1D2F]/8'
                    : 'border-[#E8E4DC] dark:border-[#27272C] text-[#141413] dark:text-[#F5F3EE]'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{formatDuration(remainingSec)}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute subtle audio' : 'Mute subtle audio'}
              className="w-9 h-9 border border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-center text-[#57544F] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close challenge arena"
              className="w-9 h-9 border border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-center text-[#57544F] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-7">
          {stage === 'intro' ? (
            <div className="py-8 sm:py-12 max-w-md mx-auto text-center space-y-6">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.26em] text-[#B89B5E]">
                  ZENZE UNLOCK
                </div>
                <h4 className="font-display text-3xl sm:text-4xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
                  {task.title}
                </h4>
                <p className="text-sm italic font-display text-[#57544F] dark:text-[#B5B0A8]">
                  Complete this ZENZE UNLOCK challenge to progress toward your special price.
                </p>
              </div>

              <p className="text-xs sm:text-sm leading-relaxed text-[#4B4843] dark:text-[#C5C1B9]">
                {task.instructions || task.description}
              </p>

              {/* Zero-pill minimal editorial metadata strip */}
              <div className="py-3 border-y border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-[0.16em] text-[#6B6862] dark:text-[#A39F97] font-mono-tabular">
                {formatDifficultyLabel(task.difficulty)} · ~{task.estimatedTimeSec}s ·{' '}
                {task.timeLimitSec > 0 ? `${formatDuration(task.timeLimitSec)} Limit · ` : ''}
                {task.maxAttempts} {task.maxAttempts === 1 ? 'Attempt' : 'Attempts'}
              </div>

              {startError && (
                <div className="p-3 border border-[#8C1D2F]/40 bg-[#FFF8F8] dark:bg-[#231518] text-xs text-[#8C1D2F] dark:text-[#E06D7E]">
                  {startError}
                </div>
              )}

              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleStartChallenge}
                  disabled={starting}
                  className="w-full sm:w-auto px-8 py-3.5 bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white text-xs font-semibold uppercase tracking-[0.18em] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {starting ? 'Preparing Arena...' : 'START CHALLENGE'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {renderGame()}

              {task.status === 'Approved' && (
                <div className="pt-5 border-t border-[#E8E4DC] dark:border-[#27272C] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#166534] dark:text-[#6EE7B7] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#166534] dark:text-[#6EE7B7]">
                        {sessionProgress && sessionProgress.approvedCount >= sessionProgress.totalRequired
                          ? `ZENZE UNLOCK Verified (${sessionProgress.totalRequired}/${sessionProgress.totalRequired}) — Special Price Unlocked.`
                          : sessionProgress
                            ? `Verified (${sessionProgress.approvedCount}/${sessionProgress.totalRequired} Completed)`
                            : 'Challenge Verified'}
                      </div>
                      <p className="text-xs text-[#57544F] dark:text-[#A39F97]">
                        {sessionProgress && sessionProgress.approvedCount < sessionProgress.totalRequired && onNextChallenge
                          ? 'Continue straight to your next assigned ZENZE UNLOCK challenge.'
                          : 'Your unlocked special price is now active on this product and in checkout.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0 w-full sm:w-auto">
                    {sessionProgress &&
                    sessionProgress.approvedCount < sessionProgress.totalRequired &&
                    onNextChallenge ? (
                      <>
                        <button
                          type="button"
                          onClick={onClose}
                          className="flex-1 sm:flex-initial px-4 py-2.5 border border-[#E8E4DC] dark:border-[#27272C] text-[11px] font-semibold uppercase tracking-[0.14em] text-[#57544F] dark:text-[#A39F97] hover:text-[#141413] dark:hover:text-[#F5F3EE] cursor-pointer"
                        >
                          Back to Product
                        </button>
                        <button
                          type="button"
                          onClick={onNextChallenge}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer text-center"
                        >
                          <span className="break-words">Next Challenge{nextChallengeTitle ? `: ${nextChallengeTitle}` : ''}</span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={onClose}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#141413] text-[#FAF9F7] dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#166534] hover:text-white text-[11px] font-semibold uppercase tracking-[0.14em] transition-colors cursor-pointer"
                      >
                        <span>View Unlocked Price &amp; Order</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
