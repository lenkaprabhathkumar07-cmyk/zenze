import React, { useEffect, useRef, useState } from 'react';
import { Star } from 'lucide-react';

export const STAR_RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Loved It',
  5: 'Exceptional',
};

interface AnimatedStarRatingProps {
  value: number;
  onChange: (rating: number) => void;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  showLabel?: boolean;
  compact?: boolean;
  ariaLabel?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { button: string; icon: string; ring: string }> = {
  sm: { button: 'min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px]', icon: 'w-5 h-5', ring: 'w-7 h-7' },
  md: { button: 'min-w-[44px] min-h-[44px]', icon: 'w-7 h-7', ring: 'w-9 h-9' },
  lg: { button: 'min-w-[48px] min-h-[48px]', icon: 'w-8 h-8', ring: 'w-11 h-11' },
};

export function AnimatedStarRating({
  value,
  onChange,
  size = 'md',
  disabled = false,
  showLabel = true,
  compact = false,
  ariaLabel = 'Select a star rating from 1 to 5',
}: AnimatedStarRatingProps) {
  const [hoverRating, setHoverRating] = useState(0);
  const [burstKey, setBurstKey] = useState(0);
  const [burstTarget, setBurstTarget] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const displayRating = hoverRating > 0 ? hoverRating : value;
  const sizing = SIZE_CLASSES[size];

  const handleSelect = (star: number) => {
    if (disabled) return;
    onChange(star);
    setBurstTarget(star);
    setBurstKey((prev) => prev + 1);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setBurstTarget(0);
    }, 900);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, star: number) => {
    if (disabled) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      handleSelect(Math.min(5, (value || star) + 1));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      handleSelect(Math.max(1, (value || star) - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      handleSelect(1);
    } else if (e.key === 'End') {
      e.preventDefault();
      handleSelect(5);
    }
  };

  const labelText =
    displayRating >= 1 && displayRating <= 5
      ? `${displayRating} / 5 · ${STAR_RATING_LABELS[displayRating]}`
      : 'Tap a star to rate';

  return (
    <div className={`inline-flex flex-wrap items-center ${compact ? 'gap-2' : 'gap-3'}`}>
      <div
        role="radiogroup"
        aria-label={ariaLabel}
        onMouseLeave={() => setHoverRating(0)}
        className="inline-flex items-center gap-0.5 sm:gap-1"
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const isActive = star <= displayRating;
          const isSelected = star <= value;
          const isBursting = burstTarget > 0 && star <= burstTarget;
          const delayMs = isBursting ? (star - 1) * 48 : 0;

          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`Rate ${star} out of 5 stars (${STAR_RATING_LABELS[star]})`}
              disabled={disabled}
              tabIndex={value === star || (value === 0 && star === 1) ? 0 : -1}
              onMouseEnter={() => !disabled && setHoverRating(star)}
              onFocus={() => !disabled && setHoverRating(star)}
              onBlur={() => setHoverRating(0)}
              onClick={() => handleSelect(star)}
              onKeyDown={(e) => handleKeyDown(e, star)}
              className={`relative inline-flex items-center justify-center rounded-full select-none touch-manipulation transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D97706] focus-visible:ring-offset-1 ${
                sizing.button
              } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer active:scale-90 hover:scale-105'}`}
            >
              {isBursting && (
                <span
                  key={`ring-${burstKey}-${star}`}
                  aria-hidden="true"
                  className={`zenze-star-glow-ring pointer-events-none absolute rounded-full border-2 border-[#F59E0B]/80 bg-[#FEF3C7]/35 dark:bg-[#F59E0B]/20 ${sizing.ring}`}
                  style={{ animationDelay: `${delayMs}ms` }}
                />
              )}
              {isBursting && (
                <span
                  key={`spark-${burstKey}-${star}`}
                  aria-hidden="true"
                  className="zenze-star-sparkle pointer-events-none absolute -top-0.5 right-1 w-1.5 h-1.5 rounded-full bg-[#FBBF24]"
                  style={{ animationDelay: `${delayMs + 40}ms` }}
                />
              )}
              <Star
                key={isBursting ? `star-${burstKey}-${star}` : `star-idle-${star}`}
                style={{ animationDelay: `${delayMs}ms` }}
                className={`${sizing.icon} transition-colors duration-200 ${
                  isActive
                    ? `text-[#D97706] dark:text-[#F59E0B] fill-current ${
                        isSelected ? 'zenze-star-selected-shadow' : ''
                      }`
                    : 'text-[#CFCAC0] dark:text-[#3A3A42] fill-transparent'
                } ${isBursting ? 'zenze-star-pop' : ''}`}
              />
            </button>
          );
        })}
      </div>

      {showLabel && (
        <span
          className={`text-xs font-medium tracking-wide transition-colors duration-150 ${
            displayRating > 0
              ? 'text-[#B45309] dark:text-[#FBBF24]'
              : 'text-[#7A766F] dark:text-[#9A968F]'
          }`}
        >
          {labelText}
        </span>
      )}
    </div>
  );
}

interface StarRatingDisplayProps {
  rating: number;
  size?: 'xs' | 'sm' | 'md';
  showNumeric?: boolean;
  className?: string;
}

const DISPLAY_SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-3 h-3',
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
};

export function StarRatingDisplay({
  rating,
  size = 'sm',
  showNumeric = false,
  className = '',
}: StarRatingDisplayProps) {
  const clamped = Math.max(0, Math.min(5, Number(rating) || 0));
  const iconCls = DISPLAY_SIZE_CLASSES[size];

  return (
    <span
      className={`inline-flex items-center gap-1 ${className}`}
      aria-label={`${clamped.toFixed(1)} out of 5 stars`}
    >
      <span className="inline-flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((star) => {
          const fillPercent = Math.max(0, Math.min(100, (clamped - (star - 1)) * 100));
          return (
            <span key={star} className={`relative inline-flex ${iconCls}`}>
              <Star
                className={`${iconCls} text-[#D4CFC5] dark:text-[#3A3A42]`}
                aria-hidden="true"
              />
              {fillPercent > 0 && (
                <span
                  className="absolute inset-0 overflow-hidden"
                  style={{ width: `${fillPercent}%` }}
                  aria-hidden="true"
                >
                  <Star
                    className={`${iconCls} text-[#D97706] dark:text-[#F59E0B] fill-current`}
                  />
                </span>
              )}
            </span>
          );
        })}
      </span>
      {showNumeric && (
        <span className="font-mono-tabular text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
          {clamped.toFixed(1)}
        </span>
      )}
    </span>
  );
}
