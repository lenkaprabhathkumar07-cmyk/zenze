import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { sanitizeImageUrl } from '../lib/format';
import { isVideoMediaUrl } from '../shared/mediaUpload';

interface SmartImageProps {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  showLoading?: boolean;
  showErrorMessage?: boolean;
}

function isTiffUrl(url: string): boolean {
  const clean = url.split(/[?#]/)[0].toLowerCase();
  return clean.endsWith('.tif') || clean.endsWith('.tiff');
}

export function SmartImage({
  src,
  fallbackSrc,
  alt,
  className = '',
  showLoading = false,
  showErrorMessage = false,
}: SmartImageProps) {
  const primarySrc = sanitizeImageUrl(src);
  const safeFallback = sanitizeImageUrl(fallbackSrc);
  const [usingFallback, setUsingFallback] = useState(false);
  const [loading, setLoading] = useState(Boolean(primarySrc || safeFallback));
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const activeSrc = usingFallback ? safeFallback : primarySrc || safeFallback;
  const isVideo = isVideoMediaUrl(activeSrc);

  useEffect(() => {
    setUsingFallback(false);
    setFailed(false);
    setLoading(Boolean(primarySrc || safeFallback));
  }, [primarySrc, safeFallback]);

  useEffect(() => {
    if (!activeSrc || isVideo || failed) {
      setLoading(false);
      return;
    }
    const el = imgRef.current;
    if (el && el.complete) {
      if (el.naturalWidth > 0) {
        setLoading(false);
      }
    }
  }, [activeSrc, isVideo, failed]);

  const handleLoadError = () => {
    if (!usingFallback && safeFallback && safeFallback !== primarySrc) {
      setUsingFallback(true);
      setLoading(true);
      return;
    }
    setLoading(false);
    setFailed(true);
  };

  if (!activeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F2EFE9] to-[#E6E0D4] dark:from-[#1B1B20] dark:to-[#131316] text-[#6B6862] dark:text-[#A39F97] px-4 text-center ${className}`}
      >
        <svg
          width="32"
          height="32"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          className="mb-2 opacity-60"
        >
          <path d="M12 3l3 4 4 2-3 12H8L5 9l4-2 3-4z" />
        </svg>
        <span className="font-display text-sm tracking-wide line-clamp-2">{alt || 'ZENZE'}</span>
      </div>
    );
  }

  if (failed) {
    const tiffHint =
      isTiffUrl(primarySrc) || isTiffUrl(safeFallback)
        ? 'TIFF preview is not supported in this browser'
        : 'Failed to load image';

    if (showErrorMessage) {
      return (
        <div
          role="alert"
          className={`flex flex-col items-center justify-center bg-[#FEE2E2]/70 dark:bg-[#451A1A]/70 text-[#991B1B] dark:text-[#FCA5A5] px-2 text-center gap-1 ${className}`}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-medium leading-tight">{tiffHint}</span>
        </div>
      );
    }

    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F2EFE9] to-[#E6E0D4] dark:from-[#1B1B20] dark:to-[#131316] text-[#6B6862] dark:text-[#A39F97] px-4 text-center ${className}`}
      >
        <svg
          width="32"
          height="32"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          className="mb-2 opacity-60"
        >
          <path d="M12 3l3 4 4 2-3 12H8L5 9l4-2 3-4z" />
        </svg>
        <span className="font-display text-sm tracking-wide line-clamp-2">{alt || 'ZENZE'}</span>
      </div>
    );
  }

  if (isVideo) {
    return (
      <video
        key={activeSrc}
        src={activeSrc}
        controls
        playsInline
        preload="metadata"
        onLoadedMetadata={() => setLoading(false)}
        onError={handleLoadError}
        className={className}
      />
    );
  }

  if (showLoading) {
    return (
      <div className="relative w-full h-full">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#EFECE6] dark:bg-[#1E1E24] text-[#6B6862] dark:text-[#A39F97] z-[1]">
            <Loader2 className="w-4 h-4 animate-spin" />
          </div>
        )}
        <img
          ref={imgRef}
          key={activeSrc}
          src={activeSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onLoad={() => setLoading(false)}
          onError={handleLoadError}
          className={`${className} ${loading ? 'opacity-0' : 'opacity-100'} transition-opacity duration-150`}
        />
      </div>
    );
  }

  return (
    <img
      ref={imgRef}
      key={activeSrc}
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={() => setLoading(false)}
      onError={handleLoadError}
      className={className}
    />
  );
}
