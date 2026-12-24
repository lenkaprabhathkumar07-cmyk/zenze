import React from 'react';
import { AlertCircle, CheckCircle2, FileImage, FileVideo, Loader2, X } from 'lucide-react';
import { formatUploadFileSize, isVideoMediaUrl } from '../../shared/mediaUpload';
import type { UploadProgressState } from '../../lib/mediaUploadClient';

interface UploadStatusIndicatorProps {
  state: UploadProgressState | null;
  onDismiss?: () => void;
  className?: string;
}

export function UploadStatusIndicator({
  state,
  onDismiss,
  className = '',
}: UploadStatusIndicatorProps) {
  if (!state) return null;

  const isVideo = isVideoMediaUrl(state.fileName);
  const Icon = isVideo ? FileVideo : FileImage;

  if (state.phase === 'error') {
    return (
      <div
        role="alert"
        className={`flex items-start gap-2.5 p-2.5 rounded-lg border border-[#DC2626]/35 bg-[#FEE2E2]/80 dark:bg-[#451A1A]/70 text-[#991B1B] dark:text-[#FCA5A5] text-xs ${className}`}
      >
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold truncate">{state.fileName}</div>
          <div className="text-[11px] font-mono-tabular opacity-85">
            {formatUploadFileSize(state.fileSize)}
          </div>
          <div className="mt-0.5">{state.error || 'Upload failed.'}</div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss upload message"
            className="p-0.5 rounded hover:bg-black/10 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  }

  if (state.phase === 'completed') {
    return (
      <div
        role="status"
        className={`flex items-center gap-2.5 p-2.5 rounded-lg border border-[#16A34A]/35 bg-[#DCFCE7]/80 dark:bg-[#14532D]/70 text-[#166534] dark:text-[#BBF7D0] text-xs ${className}`}
      >
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <span className="font-semibold truncate block">{state.fileName}</span>
          <span className="text-[11px] font-mono-tabular">
            Uploaded successfully · {formatUploadFileSize(state.fileSize)}
          </span>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss upload notice"
            className="p-0.5 rounded hover:bg-black/10 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  }

  const isProcessing = state.phase === 'processing';
  const chunkInfo =
    state.totalChunks && state.totalChunks > 1
      ? ` · Part ${Math.min(state.currentChunk || 1, state.totalChunks)}/${state.totalChunks}`
      : '';

  return (
    <div
      role="status"
      className={`p-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs space-y-1.5 ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {isProcessing || state.phase === 'uploading' ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8C1D2F] dark:text-[#E06D7E] shrink-0" />
        ) : (
          <Icon className="w-3.5 h-3.5 text-[#6B6862] dark:text-[#A39F97] shrink-0" />
        )}
        <span className="font-medium text-[#141413] dark:text-[#F5F3EE] truncate flex-1">
          {state.fileName}
        </span>
        <span className="text-[11px] font-mono-tabular text-[#6B6862] dark:text-[#A39F97] shrink-0">
          {formatUploadFileSize(state.fileSize)}
        </span>
      </div>
      {(state.phase === 'uploading' || isProcessing) && (
        <>
          <div className="w-full h-1.5 rounded-full bg-[#EFECE6] dark:bg-[#27272C] overflow-hidden">
            <div
              className="h-full bg-[#8C1D2F] transition-all duration-150"
              style={{ width: `${Math.max(2, Math.min(100, state.percent))}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] text-[#6B6862] dark:text-[#A39F97] font-mono-tabular">
            <span>
              {isProcessing
                ? 'Validating and saving file...'
                : `Uploading ${formatUploadFileSize(state.loadedBytes)} / ${formatUploadFileSize(state.fileSize)}${chunkInfo}`}
            </span>
            <span>{state.percent}%</span>
          </div>
        </>
      )}
    </div>
  );
}
