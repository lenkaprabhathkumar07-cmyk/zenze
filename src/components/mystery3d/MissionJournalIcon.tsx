import React from 'react';

interface MissionJournalIconProps {
  open: boolean;
  completedCount: number;
  totalCount: number;
  pulseKey: number;
  onClick: () => void;
}

/**
 * Unique floating ZENZE Mission Journal emblem combining a golden compass rose
 * and a mission checklist sheet inside a dark antique-brass medallion with an
 * outer completion progress arc.
 */
export function MissionJournalIcon({
  open,
  completedCount,
  totalCount,
  pulseKey,
  onClick,
}: MissionJournalIconProps) {
  const ratio = totalCount > 0 ? Math.min(1, Math.max(0, completedCount / totalCount)) : 0;
  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);
  const allDone = totalCount > 0 && completedCount >= totalCount;

  return (
    <button
      key={pulseKey > 0 ? `mission-btn-${pulseKey}` : 'mission-btn-init'}
      type="button"
      onClick={onClick}
      aria-label={open ? 'Close Mission Journal' : 'Open Mission Journal'}
      aria-expanded={open}
      aria-controls="zenze-mission-panel"
      title={
        open
          ? 'Close Mission Journal [J]'
          : `Mission Journal (${completedCount}/${totalCount}) [J]`
      }
      className={`pointer-events-auto group relative w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-full flex items-center justify-center cursor-pointer transition-transform duration-150 hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F2D27C] ${
        pulseKey > 0 ? 'zenze-mission-pulse' : ''
      }`}
    >
      {/* Subtle one-shot outer gold ring ripple only when a new mission becomes available */}
      {pulseKey > 0 && (
        <span
          aria-hidden="true"
          className="zenze-mission-ring pointer-events-none absolute inset-0 rounded-full border-2 border-[#F2D27C]"
        />
      )}

      {/* Medallion body + outer progress ring */}
      <svg
        viewBox="0 0 48 48"
        className="w-full h-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.65)]"
        aria-hidden="true"
      >
        {/* Dark slate-obsidian core matching ZENZE theme */}
        <circle
          cx="24"
          cy="24"
          r="22.5"
          fill="#111015"
          fillOpacity="0.95"
          stroke={open ? '#F2D27C' : '#D8BA73'}
          strokeOpacity={open ? '0.95' : '0.45'}
          strokeWidth="1.25"
        />

        {/* Track circle */}
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="2.2"
        />

        {/* Verified progress arc */}
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          stroke={allDone ? '#34D399' : '#F2D27C'}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 24 24)"
          className="transition-[stroke-dashoffset,stroke] duration-500 ease-out"
        />

        {/* Inner decorative hairline ring */}
        <circle
          cx="24"
          cy="24"
          r="16.8"
          fill="none"
          stroke="#D8BA73"
          strokeOpacity="0.22"
          strokeWidth="0.75"
        />

        {/* Checklist journal sheet tucked neatly on the left */}
        <g transform="translate(11.5, 13.5)">
          <rect
            x="0"
            y="1"
            width="14.5"
            height="19"
            rx="1.8"
            fill="#1D1B22"
            stroke="#D8BA73"
            strokeWidth="1.2"
          />
          {/* Top binding clip */}
          <rect x="4.5" y="-0.6" width="5.5" height="2.4" rx="0.9" fill="#F2D27C" />
          {/* Check tick 1 */}
          <path
            d="M2.6 6.7L3.8 7.9L6 5.5"
            fill="none"
            stroke="#34D399"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line
            x1="7.5"
            y1="6.7"
            x2="12"
            y2="6.7"
            stroke="#FDE68A"
            strokeOpacity="0.78"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          {/* Active line 2 */}
          <circle cx="4.2" cy="11.4" r="1.25" fill="#F2D27C" />
          <line
            x1="7.5"
            y1="11.4"
            x2="12"
            y2="11.4"
            stroke="#FFFFFF"
            strokeOpacity="0.7"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          {/* Upcoming line 3 */}
          <circle
            cx="4.2"
            cy="15.7"
            r="1.15"
            fill="none"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1"
          />
          <line
            x1="7.5"
            y1="15.7"
            x2="11.2"
            y2="15.7"
            stroke="rgba(255,255,255,0.38)"
            strokeWidth="1.15"
            strokeLinecap="round"
          />
        </g>

        {/* Compass rose emblem overlapping lower-right corner */}
        <g transform="translate(30.5, 29.5)">
          <circle
            cx="0"
            cy="0"
            r="7.4"
            fill="#141219"
            stroke="#F2D27C"
            strokeWidth="1.25"
          />
          {/* Cardinal notches */}
          <line x1="0" y1="-6.3" x2="0" y2="-4.9" stroke="#D8BA73" strokeWidth="0.9" />
          <line x1="0" y1="4.9" x2="0" y2="6.3" stroke="#D8BA73" strokeWidth="0.9" />
          <line x1="-6.3" y1="0" x2="-4.9" y2="0" stroke="#D8BA73" strokeWidth="0.9" />
          <line x1="4.9" y1="0" x2="6.3" y2="0" stroke="#D8BA73" strokeWidth="0.9" />
          {/* North (gold) & South (ivory-muted) compass needle */}
          <polygon points="0,-5 1.85,0 0,0.8 -1.85,0" fill="#F2D27C" />
          <polygon points="0,5 1.85,0 0,-0.8 -1.85,0" fill="#A1A1AA" fillOpacity="0.7" />
          <circle cx="0" cy="0" r="1.05" fill="#141219" stroke="#FDE68A" strokeWidth="0.7" />
        </g>
      </svg>

      {/* Compact counter badge on bottom edge */}
      <span
        className={`absolute -bottom-1.5 px-1.5 py-[1px] text-[9px] font-mono-tabular font-bold leading-tight border shadow-md ${
          allDone
            ? 'bg-emerald-950 text-emerald-300 border-emerald-400/70'
            : open
              ? 'bg-[#F2D27C] text-black border-[#F2D27C]'
              : 'bg-[#121116] text-[#FDE68A] border-[#D8BA73]/60 group-hover:border-[#F2D27C]'
        }`}
      >
        {completedCount}/{totalCount}
      </span>
    </button>
  );
}
