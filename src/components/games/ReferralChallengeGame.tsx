import React, { useState } from 'react';
import { Check, Copy, RefreshCw, Share2, ShieldAlert, Users } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { playSuccessSound, playTapSound } from '../../lib/challengeAudio';
import type { CustomerProductTaskSession, TaskSubmissionStatus } from '../../shared/types';
import type { GameModuleProps } from './types';

export function ReferralChallengeGame({
  slug,
  taskApiBase,
  shareFallbackPath,
  sessionKey,
  customerToken,
  task,
  onSessionUpdate,
}: GameModuleProps) {
  const resolvedTaskApiBase = taskApiBase || `/api/products/${encodeURIComponent(slug)}/tasks`;
  const referralCode = task.publicConfig.referralCode || '';
  const fallbackBasePath = shareFallbackPath || `/product/${slug}`;
  const relativeReferralUrl =
    task.publicConfig.referralUrl ||
    `${fallbackBasePath}${fallbackBasePath.includes('?') ? '&' : '?'}ref=${referralCode}`;
  const fullReferralUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${relativeReferralUrl}`
      : relativeReferralUrl;
  const requiredCount = task.publicConfig.requiredQualifiedCount || 1;
  const qualifiedCount = task.publicConfig.qualifiedCount || 0;
  const visitCount = task.publicConfig.visitCount || 0;

  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const isApproved = task.status === 'Approved';

  const handleCopyInvite = async () => {
    playTapSound();
    try {
      await navigator.clipboard.writeText(fullReferralUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  const handleShareInvite = async () => {
    playTapSound();
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Private ZENZE Style Invitation',
          text: `Explore ZENZE with my private invitation code ${referralCode}:`,
          url: fullReferralUrl,
        });
        return;
      } catch {
        // user dismissed
      }
    }
    handleCopyInvite();
  };

  const handleCheckVerification = async () => {
    setChecking(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        submissionStatus: TaskSubmissionStatus;
        feedback: string;
        session: CustomerProductTaskSession;
      }>(`${resolvedTaskApiBase}/${task.taskId}/submit`, {
        method: 'POST',
        token: customerToken || undefined,
        body: { sessionKey },
      });
      onSessionUpdate(res.session);
      const ok = res.submissionStatus === 'Approved';
      if (ok) playSuccessSound();
      else playTapSound();
      setFeedback({ ok, text: res.feedback });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Unable to refresh referral status.' });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E8E4DC] dark:border-[#27272C] text-[11px] uppercase tracking-[0.14em] text-[#6B6862] dark:text-[#A39F97]">
        <span>Private Client Circle</span>
        <span className="font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
          {qualifiedCount} / {requiredCount} Verified · {visitCount} Visits
        </span>
      </div>

      {/* Private Invitation Code Block */}
      <div className="p-4 sm:p-5 bg-[#141413] text-[#FAF9F7] space-y-3 border border-[#2D2C2A]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] uppercase tracking-[0.2em] text-[#B89B5E]">
            Your Invitation Code
          </span>
          <Users className="w-4 h-4 text-[#B89B5E]" />
        </div>
        <div className="font-mono-tabular text-xl sm:text-2xl font-bold tracking-[0.16em]">
          {referralCode || 'ZENZE-INVITE'}
        </div>
        <div className="text-[11px] text-[#B5B0A8] break-all font-mono-tabular">
          {fullReferralUrl}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-[#FAF9F7] text-[#141413] hover:bg-[#E8E4DC] text-[11px] uppercase tracking-wider font-semibold cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#166534]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Invitation Link Copied' : 'Copy Invitation Link'}</span>
          </button>
          <button
            type="button"
            onClick={handleShareInvite}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 border border-[#B89B5E]/60 text-[#FAF9F7] hover:bg-[#B89B5E]/15 text-[11px] uppercase tracking-wider font-semibold cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share Invitation</span>
          </button>
        </div>
      </div>

      <div className="p-3 bg-[#FAF9F7] dark:bg-[#1B1B20] border-l-2 border-[#B89B5E] flex items-start gap-2.5 text-xs text-[#4B4843] dark:text-[#D5D1C8]">
        <ShieldAlert className="w-4 h-4 text-[#8C1D2F] shrink-0 mt-0.5" />
        <span>
          {task.publicConfig.ruleDescription ||
            'Invite a friend via your private link. Self-clicks do not qualify — verification triggers when a distinct friend signs up or engages.'}
        </span>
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
          {isApproved ? 'Friend verification completed.' : 'Waiting for distinct friend verification.'}
        </span>
        <button
          type="button"
          onClick={handleCheckVerification}
          disabled={checking || isApproved}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] hover:text-white text-xs font-semibold uppercase tracking-[0.14em] disabled:opacity-40 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          <span>{isApproved ? 'Verified' : checking ? 'Checking...' : 'Verify Status'}</span>
        </button>
      </div>
    </div>
  );
}
