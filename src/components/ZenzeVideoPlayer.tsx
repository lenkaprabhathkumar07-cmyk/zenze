import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatVideoTime } from '../shared/videos';

interface ZenzeVideoPlayerProps {
  src: string;
  poster?: string | null;
  title?: string;
  className?: string;
  /** When false, video source is only attached after the user clicks Play (lazy-load). */
  autoActivate?: boolean;
}

export function ZenzeVideoPlayer({
  src,
  poster,
  title,
  className = '',
  autoActivate = false,
}: ZenzeVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [activated, setActivated] = useState(autoActivate);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [hasEnded, setHasEnded] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setActivated(autoActivate);
    setIsPlaying(false);
    setIsBuffering(false);
    setHasError(false);
    setErrorMessage('');
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setHasEnded(false);
  }, [src, autoActivate]);

  useEffect(() => {
    const onFsChange = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement;
      setIsFullscreen(Boolean(fsEl && containerRef.current?.contains(fsEl)));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = isMuted ? 0 : volume;
    v.muted = isMuted;
  }, [volume, isMuted, activated]);

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setShowControls(true);
    if (isPlaying) {
      hideTimerRef.current = window.setTimeout(() => {
        setShowControls(false);
      }, 2800);
    }
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const togglePlay = async () => {
    if (!activated) {
      setActivated(true);
      setIsBuffering(true);
      setHasError(false);
      window.setTimeout(() => {
        const v = videoRef.current;
        if (!v) return;
        v.play().catch(() => {
          setIsBuffering(false);
        });
      }, 40);
      return;
    }

    const v = videoRef.current;
    if (!v) return;
    if (hasError) {
      setHasError(false);
      setErrorMessage('');
      setIsBuffering(true);
      v.load();
      v.play().catch(() => setIsBuffering(false));
      return;
    }
    if (v.paused || v.ended) {
      if (v.ended) {
        v.currentTime = 0;
        setHasEnded(false);
      }
      setIsBuffering(true);
      try {
        await v.play();
      } catch {
        setIsBuffering(false);
      }
    } else {
      v.pause();
    }
    scheduleHideControls();
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = videoRef.current;
    const next = Number(e.target.value);
    if (!v || !Number.isFinite(next)) return;
    v.currentTime = next;
    setCurrentTime(next);
    if (hasEnded) setHasEnded(false);
    scheduleHideControls();
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    if (!Number.isFinite(next)) return;
    setVolume(next);
    setIsMuted(next === 0);
    scheduleHideControls();
  };

  const toggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      if (!next && volume === 0) setVolume(0.7);
      return next;
    });
    scheduleHideControls();
  };

  const toggleFullscreen = async () => {
    const container = containerRef.current;
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!container) return;

    const fsEl =
      document.fullscreenElement ||
      (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement;

    if (fsEl) {
      if (document.exitFullscreen) await document.exitFullscreen().catch(() => {});
      return;
    }

    if (container.requestFullscreen) {
      await container.requestFullscreen().catch(() => {
        if (v?.webkitEnterFullscreen) v.webkitEnterFullscreen();
      });
    } else if (v?.webkitEnterFullscreen) {
      v.webkitEnterFullscreen();
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      onMouseMove={scheduleHideControls}
      onMouseLeave={() => {
        if (isPlaying) setShowControls(false);
      }}
      className={`group relative w-full aspect-video bg-[#0B0B0D] rounded-xl overflow-hidden border border-[#E8E4DC]/20 dark:border-[#27272C] select-none ${className}`}
    >
      {/* Thumbnail poster shown until user activates video (never downloads full video eagerly) */}
      {!activated && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label={title ? `Play video: ${title}` : 'Play video'}
          className="relative w-full h-full flex items-center justify-center bg-[#121215] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4B475]"
        >
          {poster ? (
            <img
              src={poster}
              alt={title || 'Video thumbnail'}
              loading="lazy"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#1B1917] via-[#121114] to-[#261116]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/15 group-hover:via-black/35 transition-colors" />
          <span className="relative z-10 inline-flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#8C1D2F]/95 text-white shadow-2xl border border-[#D4B475]/50 group-hover:scale-105 transition-transform">
            <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-current ml-0.5" />
          </span>
          {title && (
            <span className="absolute left-4 right-4 bottom-4 text-left text-xs sm:text-sm font-medium text-white/95 line-clamp-1 drop-shadow">
              {title}
            </span>
          )}
        </button>
      )}

      {activated && (
        <>
          <video
            ref={videoRef}
            src={src}
            poster={poster || undefined}
            playsInline
            preload="none"
            onClick={togglePlay}
            onLoadStart={() => setIsBuffering(true)}
            onWaiting={() => setIsBuffering(true)}
            onCanPlay={() => setIsBuffering(false)}
            onPlaying={() => {
              setIsPlaying(true);
              setIsBuffering(false);
              setHasEnded(false);
              setHasError(false);
              scheduleHideControls();
            }}
            onPause={() => {
              setIsPlaying(false);
              setIsBuffering(false);
              setShowControls(true);
            }}
            onEnded={() => {
              setIsPlaying(false);
              setHasEnded(true);
              setIsBuffering(false);
              setShowControls(true);
            }}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setDuration(Number.isFinite(v.duration) ? v.duration : 0);
              setIsBuffering(false);
            }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              setCurrentTime(v.currentTime || 0);
              if (v.buffered && v.buffered.length > 0) {
                setBufferedEnd(v.buffered.end(v.buffered.length - 1));
              }
            }}
            onError={() => {
              setIsBuffering(false);
              setIsPlaying(false);
              setHasError(true);
              setErrorMessage('This video could not be played. Please check your connection and try again.');
            }}
            className="w-full h-full object-contain bg-black cursor-pointer"
          />

          {/* Buffering Spinner */}
          {isBuffering && !hasError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
              <Loader2 className="w-9 h-9 text-[#D4B475] animate-spin" />
            </div>
          )}

          {/* Error State */}
          {hasError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 bg-black/85 text-center text-white">
              <AlertCircle className="w-8 h-8 text-[#E06D7E]" />
              <p className="text-xs sm:text-sm max-w-sm text-white/85">{errorMessage}</p>
              <button
                type="button"
                onClick={togglePlay}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8C1D2F] hover:bg-[#701625] text-white text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry Video</span>
              </button>
            </div>
          )}

          {/* Center Replay / Play Overlay when paused or ended */}
          {!isPlaying && !isBuffering && !hasError && (
            <button
              type="button"
              onClick={togglePlay}
              aria-label={hasEnded ? 'Replay video' : 'Play video'}
              className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/35 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#8C1D2F]/95 text-white border border-[#D4B475]/50 shadow-xl">
                {hasEnded ? (
                  <RotateCcw className="w-6 h-6" />
                ) : (
                  <Play className="w-6 h-6 fill-current ml-0.5" />
                )}
              </span>
            </button>
          )}

          {/* Custom Bottom Control Bar */}
          {!hasError && (
            <div
              className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-3 sm:px-4 pt-6 pb-2.5 sm:pb-3 transition-opacity duration-200 ${
                showControls || !isPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              {/* Scrubbing Progress Bar */}
              <div className="relative flex items-center h-4 mb-1.5">
                <div className="w-full h-1 rounded-full bg-white/25 overflow-hidden relative">
                  <div
                    className="h-full bg-white/40 absolute left-0 top-0"
                    style={{ width: `${bufferedPct}%` }}
                  />
                  <div
                    className="h-full bg-[#D4B475] absolute left-0 top-0"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? duration : 0}
                  step={0.1}
                  value={Math.min(currentTime, duration || 0)}
                  onChange={handleSeek}
                  aria-label="Seek video"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>

              {/* Control Buttons Row */}
              <div className="flex items-center justify-between gap-2 text-white">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="p-1.5 rounded-md hover:bg-white/15 cursor-pointer shrink-0"
                  >
                    {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
                      className="p-1.5 rounded-md hover:bg-white/15 cursor-pointer"
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isMuted ? 0 : volume}
                      onChange={handleVolumeChange}
                      aria-label="Volume"
                      className="hidden sm:block w-16 md:w-20 accent-[#D4B475] cursor-pointer"
                    />
                  </div>

                  <span className="font-mono-tabular text-[11px] text-white/90 whitespace-nowrap">
                    {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  className="p-1.5 rounded-md hover:bg-white/15 cursor-pointer shrink-0"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
