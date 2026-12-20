import React from 'react';
import type { Mystery3DDocumentSpec, Mystery3DItemSpec } from '../../shared/types';

interface ItemThumbProps {
  itemType: Mystery3DItemSpec['itemType'];
  colorHex?: string;
  size?: number;
  className?: string;
}

/**
 * Crisp procedural vector thumbnails for every collectible item in the 3D Mystery World.
 * Zero external image dependencies, instant load, sharp on every DPR.
 */
export function LootItemThumbnail({
  itemType,
  colorHex = '#D8BA73',
  size = 52,
  className = '',
}: ItemThumbProps) {
  const c = colorHex || '#D8BA73';
  const isKey =
    itemType === 'brass_key' ||
    itemType === 'silver_key' ||
    itemType === 'emerald_key' ||
    itemType === 'master_key';

  const keyMetal =
    itemType === 'silver_key'
      ? '#BAE6FD'
      : itemType === 'emerald_key'
        ? '#6EE7B7'
        : itemType === 'master_key'
          ? '#FDE047'
          : c;

  return (
    <div
      style={{ width: size, height: size }}
      className={`shrink-0 flex items-center justify-center bg-[#18161C] border border-[#D8BA73]/40 shadow-inner ${className}`}
    >
      <svg viewBox="0 0 64 64" width={size - 6} height={size - 6} aria-hidden="true">
        {isKey && (
          <g transform="rotate(-38 32 32)">
            <circle cx="19" cy="32" r="10.5" fill="none" stroke={keyMetal} strokeWidth="5.2" />
            <circle cx="19" cy="32" r="4" fill="#18161C" stroke={keyMetal} strokeWidth="1.8" />
            <rect x="28" y="29" width="27" height="6" rx="2" fill={keyMetal} />
            <rect x="40" y="34" width="4.5" height="9" rx="1" fill={keyMetal} />
            <rect x="48" y="34" width="4.5" height="11" rx="1" fill={keyMetal} />
            <line x1="30" y1="30.5" x2="53" y2="30.5" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.2" />
          </g>
        )}

        {itemType === 'keycard' && (
          <g>
            <rect x="9" y="17" width="46" height="30" rx="4" fill="#1E293B" stroke={c} strokeWidth="2.5" />
            <rect x="9" y="23" width="46" height="6" fill="#0F172A" />
            <rect x="14" y="34" width="12" height="8" rx="1.5" fill="#FDE047" />
            <line x1="30" y1="36" x2="49" y2="36" stroke="#94A3B8" strokeWidth="2" />
            <line x1="30" y1="41" x2="43" y2="41" stroke="#64748B" strokeWidth="2" />
          </g>
        )}

        {itemType === 'flashlight' && (
          <g transform="rotate(-35 32 32)">
            <rect x="10" y="26" width="28" height="12" rx="3" fill="#2A2D35" stroke={c} strokeWidth="2" />
            <polygon points="38,24 52,19 52,45 38,40" fill={c} />
            <ellipse cx="52" cy="32" rx="3" ry="12" fill="#FEF9C3" stroke="#E2E8F0" strokeWidth="1.5" />
            <rect x="20" y="23.5" width="7" height="3" rx="1" fill={c} />
          </g>
        )}

        {itemType === 'battery' && (
          <g>
            <rect x="24" y="9" width="16" height="5" rx="1.5" fill="#CBD5E1" />
            <rect x="19" y="14" width="26" height="41" rx="3.5" fill="#0F172A" stroke={c} strokeWidth="2.5" />
            <rect x="21" y="20" width="22" height="11" fill="#D97706" />
            <polygon points="34,26 28,38 33,38 30,49 38,35 33,35" fill="#FDE047" />
          </g>
        )}

        {itemType === 'tool_prybar' && (
          <g transform="rotate(-40 32 32)">
            <rect x="10" y="29" width="42" height="6" rx="2" fill="#CBD5E1" stroke="#64748B" strokeWidth="1.2" />
            <path d="M12,32 Q6,20 17,18" fill="none" stroke="#94A3B8" strokeWidth="5.5" strokeLinecap="round" />
            <polygon points="52,29 59,30 58,36 52,35" fill="#E2E8F0" />
          </g>
        )}

        {(itemType === 'puzzle_half_a' || itemType === 'puzzle_half_b') && (
          <g>
            {itemType === 'puzzle_half_a' ? (
              <>
                <path d="M32,10 A22,22 0 0,0 32,54 L32,42 L26,37 L32,32 L26,27 L32,22 Z" fill={c} stroke="#FEF08A" strokeWidth="1.5" />
                <circle cx="21" cy="32" r="5" fill="#2563EB" stroke="#BFDBFE" strokeWidth="1.5" />
              </>
            ) : (
              <>
                <path d="M32,10 A22,22 0 0,1 32,54 L32,42 L38,37 L32,32 L38,27 L32,22 Z" fill={c} stroke="#FEF08A" strokeWidth="1.5" />
                <circle cx="43" cy="32" r="5" fill="#D97706" stroke="#FDE68A" strokeWidth="1.5" />
              </>
            )}
          </g>
        )}

        {itemType === 'crystal' && (
          <g>
            <polygon points="32,7 48,26 40,56 24,56 16,26" fill={c} stroke="#F5F3FF" strokeWidth="1.8" />
            <polygon points="32,7 40,26 32,56" fill="#FFFFFF" fillOpacity="0.22" />
            <line x1="16" y1="26" x2="48" y2="26" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="1.2" />
          </g>
        )}

        {(itemType === 'seal' || itemType === 'medallion') && (
          <g>
            <circle cx="32" cy="32" r="21" fill={c} stroke="#FEF08A" strokeWidth="2.5" />
            <circle cx="32" cy="32" r="14" fill="#1F1C18" stroke={c} strokeWidth="2" />
            <circle cx="32" cy="32" r="7" fill="#8C1D2F" stroke="#FDE68A" strokeWidth="1.5" />
          </g>
        )}

        {itemType === 'gear' && (
          <g>
            <circle cx="32" cy="32" r="15" fill="none" stroke={c} strokeWidth="9" strokeDasharray="7 5" />
            <circle cx="32" cy="32" r="11" fill={c} />
            <circle cx="32" cy="32" r="5.5" fill="#18161C" />
          </g>
        )}

        {itemType === 'note_item' && (
          <g>
            <rect x="14" y="10" width="36" height="44" rx="2" fill="#F3EAD8" stroke={c} strokeWidth="2" />
            <line x1="20" y1="20" x2="44" y2="20" stroke="#4B5563" strokeWidth="2" />
            <line x1="20" y1="28" x2="42" y2="28" stroke="#4B5563" strokeWidth="2" />
            <line x1="20" y1="36" x2="36" y2="36" stroke="#6B7280" strokeWidth="2" />
            <circle cx="41" cy="43" r="5.5" fill="#8C1D2F" stroke="#FCA5A5" strokeWidth="1" />
          </g>
        )}
      </svg>
    </div>
  );
}

interface DocThumbProps {
  docType: Mystery3DDocumentSpec['docType'];
  size?: number;
  className?: string;
}

export function LootDocumentThumbnail({ docType, size = 52, className = '' }: DocThumbProps) {
  const isBlueprint = docType === 'blueprint';
  const isPhoto = docType === 'photo';
  const bg = isBlueprint ? '#0D2642' : isPhoto ? '#1F2937' : '#F3EAD8';
  const line = isBlueprint ? '#7DD3FC' : '#475569';
  const border = isBlueprint ? '#38BDF8' : '#D8BA73';

  return (
    <div
      style={{ width: size, height: size }}
      className={`shrink-0 flex items-center justify-center bg-[#18161C] border border-[#38BDF8]/50 shadow-inner ${className}`}
    >
      <svg viewBox="0 0 64 64" width={size - 6} height={size - 6} aria-hidden="true">
        <rect x="12" y="8" width="40" height="48" rx="2" fill={bg} stroke={border} strokeWidth="2.2" />
        {isPhoto ? (
          <>
            <rect x="17" y="14" width="30" height="26" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1.2" />
            <circle cx="32" cy="23" r="5.5" fill="#94A3B8" />
            <path d="M21,39 Q32,29 43,39" fill="#64748B" />
            <line x1="18" y1="47" x2="46" y2="47" stroke="#E2E8F0" strokeWidth="2" />
          </>
        ) : (
          <>
            <line x1="18" y1="18" x2="46" y2="18" stroke={line} strokeWidth="2.5" />
            <line x1="18" y1="26" x2="44" y2="26" stroke={line} strokeWidth="2" strokeOpacity="0.8" />
            <line x1="18" y1="34" x2="40" y2="34" stroke={line} strokeWidth="2" strokeOpacity="0.7" />
            <line x1="18" y1="42" x2="34" y2="42" stroke={line} strokeWidth="2" strokeOpacity="0.6" />
            {!isBlueprint && <circle cx="42" cy="46" r="4.8" fill="#8C1D2F" />}
          </>
        )}
      </svg>
    </div>
  );
}
