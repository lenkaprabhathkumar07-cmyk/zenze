import React, { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { DEFAULT_BRAND_IDENTITY, resolveBrandLogoSrc, ZENZE_MONOGRAM_PATHS } from '../lib/brand';
import type { BrandIdentityConfig, BrandLogoVariant } from '../shared/types';

export interface BrandLogoProps {
  variant?: BrandLogoVariant | 'auto';
  tone?: 'auto' | 'dark' | 'light';
  className?: string;
  imgClassName?: string;
  overrideConfig?: Partial<BrandIdentityConfig>;
  showTagline?: boolean;
  alt?: string;
}

function InlineZenzeFallback({
  variant,
  fill,
  className,
}: {
  variant: BrandLogoVariant;
  fill: string;
  className?: string;
}) {
  if (variant === 'submark') {
    return (
      <svg viewBox="0 0 200 200" fill="none" className={className} aria-hidden="true">
        <g transform="translate(12, 12) scale(1.76)" fill={fill}>
          <path d={ZENZE_MONOGRAM_PATHS.topHalf} />
          <path d={ZENZE_MONOGRAM_PATHS.bottomHalf} />
        </g>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 420 120" fill="none" className={className} aria-hidden="true">
      <g transform="translate(14, 16) scale(0.88)" fill={fill}>
        <path d={ZENZE_MONOGRAM_PATHS.topHalf} />
        <path d={ZENZE_MONOGRAM_PATHS.bottomHalf} />
      </g>
      <text
        x="116"
        y="80"
        fill={fill}
        fontFamily="'Cormorant Garamond', Georgia, serif"
        fontSize="66"
        fontWeight="600"
        letterSpacing="8"
      >
        ZENZE
      </text>
    </svg>
  );
}

function SingleLogoImg({
  src,
  variant,
  surface,
  brandName,
  alt,
  className,
}: {
  src: string;
  variant: BrandLogoVariant;
  surface: 'light' | 'dark';
  brandName: string;
  alt?: string;
  className?: string;
}) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  if (errored || !src) {
    return (
      <InlineZenzeFallback
        variant={variant}
        fill={surface === 'dark' ? '#FAF9F7' : '#141413'}
        className={className}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt || `${brandName} ${variant} logo`}
      className={`object-contain w-auto select-none shrink-0 ${className || ''}`}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
    />
  );
}

export function BrandLogo({
  variant = 'secondary',
  tone = 'auto',
  className = '',
  imgClassName = 'h-10',
  overrideConfig,
  showTagline = false,
  alt,
}: BrandLogoProps) {
  const { brandIdentity, theme } = useStore();
  const merged: BrandIdentityConfig = {
    ...DEFAULT_BRAND_IDENTITY,
    ...brandIdentity,
    ...overrideConfig,
  };

  // Light-mode container uses dark ink (`light` surface); dark container uses crisp white ink (`dark` surface)
  const resolvedSurface: 'light' | 'dark' =
    tone === 'dark' ? 'dark' : tone === 'light' ? 'light' : theme === 'dark' ? 'dark' : 'light';

  if (variant === 'auto') {
    const desktopSrc = resolveBrandLogoSrc(merged, 'secondary', resolvedSurface);
    const mobileSrc = resolveBrandLogoSrc(merged, 'simplified', resolvedSurface);
    return (
      <span className={`inline-flex flex-col items-start justify-center ${className}`}>
        <span className="hidden md:inline-flex items-center">
          <SingleLogoImg
            src={desktopSrc}
            variant="secondary"
            surface={resolvedSurface}
            brandName={merged.brandName}
            alt={alt}
            className={imgClassName}
          />
        </span>
        <span className="inline-flex md:hidden items-center">
          <SingleLogoImg
            src={mobileSrc}
            variant="simplified"
            surface={resolvedSurface}
            brandName={merged.brandName}
            alt={alt}
            className={imgClassName}
          />
        </span>
        {showTagline && merged.tagline && (
          <span className="mt-1 text-[10px] tracking-[0.22em] uppercase text-[#6B6862] dark:text-[#9E9B95]">
            {merged.tagline}
          </span>
        )}
      </span>
    );
  }

  const src = resolveBrandLogoSrc(merged, variant, resolvedSurface);
  return (
    <span className={`inline-flex flex-col items-start justify-center ${className}`}>
      <SingleLogoImg
        src={src}
        variant={variant}
        surface={resolvedSurface}
        brandName={merged.brandName}
        alt={alt}
        className={imgClassName}
      />
      {showTagline && merged.tagline && (
        <span className="mt-1 text-[10px] tracking-[0.22em] uppercase text-[#6B6862] dark:text-[#9E9B95]">
          {merged.tagline}
        </span>
      )}
    </span>
  );
}
