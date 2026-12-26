import React from 'react';

/**
 * Global pause/resume has been completely removed from ZENZE.
 * This host renders nothing so no Resume Game chip, pause overlay, or recovery modal can ever appear.
 */
export function PausedGameResumeHost(_props: { offsetBottomNav?: boolean }) {
  return null;
}
