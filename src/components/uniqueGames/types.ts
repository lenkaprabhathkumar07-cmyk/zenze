import type { UniqueGameBlueprint, UniqueLevelBlueprint } from '../../shared/uniqueGames/catalog';

export interface UniqueChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface UniqueGameEngineProps {
  blueprint: UniqueGameBlueprint;
  level: 1 | 2 | 3 | 4 | 5;
  levelMeta: UniqueLevelBlueprint;
  muted: boolean;
  resetCounter: number;
  hintCounter: number;
  /** Current revealed hint stage: 0 = hidden, 1 = small clue, 2 = guidance, 3 = step-by-step */
  hintStage?: 0 | 1 | 2 | 3;
  /** True while the player has opened the Pause menu */
  paused?: boolean;
  onStatusChange?: (status: string) => void;
  onFeedback?: (message: string, tone?: 'info' | 'error' | 'success') => void;
  onChecklistChange?: (items: UniqueChecklistItem[]) => void;
  onWin: (stats?: { moves?: number; note?: string }) => void;
}
