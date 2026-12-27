import React, { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Video } from 'lucide-react';
import { useGpsTutorialVideo } from '../hooks/useGpsTutorialVideo';

const TUTORIAL_STEPS = [
  'Open Google Maps on your mobile phone.',
  'Find your exact delivery location.',
  'Long-press the exact location on the map to drop a pin.',
  'Find the latitude and longitude coordinates.',
  'Tap the coordinates to copy them.',
  'Return to the ZENZE website.',
  'Paste the copied coordinates into the Latitude & Longitude field.',
];

export function GpsCoordinatesTutorialBox({ compact = false }: { compact?: boolean }) {
  const status = useGpsTutorialVideo();
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoEnded, setVideoEnded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setLoadFailed(false);
    setVideoPlaying(false);
    setVideoEnded(false);
  }, [status.videoUrl]);

  return (
    <div
      className={`rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] ${
        compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <div
          className={`shrink-0 rounded-lg bg-[#8C1D2F]/10 dark:bg-[#8C1D2F]/20 text-[#8C1D2F] dark:text-[#E06D7E] flex items-center justify-center ${
            compact ? 'w-7 h-7' : 'w-8 h-8'
          }`}
        >
          <Video className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        </div>
        <div className="min-w-0 space-y-0.5">
          <h4
            className={`font-semibold text-[#141413] dark:text-[#F5F3EE] ${
              compact ? 'text-xs' : 'text-sm'
            }`}
          >
            How to Find &amp; Copy Your Latitude and Longitude?
          </h4>
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97] leading-relaxed">
            Example format:{' '}
            <span className="font-mono-tabular font-semibold text-[#141413] dark:text-[#F5F3EE]">
              17.484706, 78.590394
            </span>
          </p>
        </div>
      </div>

      {/* Responsive Video Player immediately below heading */}
      {!status.checked ? (
        <div className="rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] px-3 py-4 text-center text-[11px] text-[#6B6862] dark:text-[#A39F97]">
          Checking tutorial video availability...
        </div>
      ) : status.available && status.videoUrl && !loadFailed ? (
        <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-black">
          <video
            ref={videoRef}
            key={status.videoUrl}
            src={status.videoUrl}
            controls
            playsInline
            preload="metadata"
            onPlay={() => {
              setVideoPlaying(true);
              setVideoEnded(false);
            }}
            onPause={() => setVideoPlaying(false)}
            onEnded={() => {
              setVideoPlaying(false);
              setVideoEnded(true);
            }}
            onError={() => {
              setLoadFailed(true);
              setVideoPlaying(false);
            }}
            className="w-full h-full object-contain"
          />
          {!videoPlaying && (
            <button
              type="button"
              onClick={() => {
                const vid = videoRef.current;
                if (!vid) return;
                if (videoEnded) vid.currentTime = 0;
                vid.play().catch(() => {});
              }}
              aria-label={
                videoEnded
                  ? 'Replay GPS coordinates tutorial video'
                  : 'Play GPS coordinates tutorial video'
              }
              className="absolute inset-0 flex items-center justify-center bg-black/35 hover:bg-black/45 transition-colors cursor-pointer"
            >
              <span
                className={`inline-flex items-center gap-2 rounded-full bg-[#8C1D2F] text-white font-semibold shadow-lg ${
                  compact ? 'px-3.5 py-2 text-[11px]' : 'px-4 py-2.5 text-xs'
                }`}
              >
                {videoEnded ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Replay Video</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play Tutorial Video</span>
                  </>
                )}
              </span>
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-[#D8D1C5] dark:border-[#303038] bg-white dark:bg-[#16161A] px-3 py-3.5 text-center text-[11px] font-medium text-[#57544F] dark:text-[#B5B0A8]">
          {loadFailed
            ? 'Unable to load the tutorial video right now. Follow the steps below to copy your coordinates.'
            : 'Tutorial video will be available soon. Follow the steps below to copy your coordinates from Google Maps.'}
        </div>
      )}

      {/* Step-by-step instructions */}
      <ol className="space-y-1 pl-4 list-decimal text-[11px] text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
        {TUTORIAL_STEPS.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
    </div>
  );
}
