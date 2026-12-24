import React, { useEffect, useState } from 'react';
import { sanitizeImageUrl } from '../lib/format';
import { isVideoMediaUrl } from '../shared/mediaUpload';

interface SmartImageProps {
  src?: string;
  alt: string;
  className?: string;
}

export function SmartImage({ src, alt, className = '' }: SmartImageProps) {
  const [failed, setFailed] = useState(false);
  const cleanSrc = sanitizeImageUrl(src);
  const isVideo = isVideoMediaUrl(cleanSrc);

  useEffect(() => {
    setFailed(false);
  }, [cleanSrc]);

  if (!cleanSrc || failed) {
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
        key={cleanSrc}
        src={cleanSrc}
        controls
        playsInline
        preload="metadata"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  return (
    <img
      key={cleanSrc}
      src={cleanSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
