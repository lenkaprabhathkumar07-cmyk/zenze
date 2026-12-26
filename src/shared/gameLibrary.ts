export type GameLibraryStatus = 'draft' | 'published';

export type GameEngineKey =
  | 'mystery_mission'
  | 'grand_meridian'
  | 'survival_sprint'
  | 'mystery_shuffled'
  | 'mystery_world';

export const GAME_LIBRARY_CATEGORIES = [
  '3D Mystery Mission',
  '3D Action Survival',
  '3D Hardcore Survival',
  '3D Mystery Adventure',
  '3D Puzzle Vault',
  '3D Escape Room',
  '3D Tactical Mission',
  '3D Investigation',
] as const;

export interface GameEngineOption {
  key: GameEngineKey;
  label: string;
  description: string;
  requiresRef: boolean;
  defaultCategory: string;
}

export const AVAILABLE_GAME_ENGINES: readonly GameEngineOption[] = [
  {
    key: 'mystery_mission',
    label: 'ZENZE MYSTERY MISSION (5-Level Story Campaign)',
    description:
      'Consolidated 5-level 3D mystery campaign (EASY → MEDIUM → HARD → VERY HARD → EXTREME) uniting environments and puzzles from all 50 worlds.',
    requiresRef: false,
    defaultCategory: '3D Mystery Mission',
  },
  {
    key: 'grand_meridian',
    label: 'Grand Meridian: Solo Survivor (3D Action Survival)',
    description:
      'Playable 3D hotel emergency survival mission with cinematic intro, 10 cover-using enemies, 500 HP, 10 starting rounds, and +10 ammo crate drops.',
    requiresRef: false,
    defaultCategory: '3D Action Survival',
  },
  {
    key: 'survival_sprint',
    label: 'SURVIVAL SPRINT (Hardcore 3D 50-Level Runner)',
    description:
      'One-life, no-pause 7-minute hardcore 3D third-person obstacle gauntlet across 50 levels and 5 stages with precision parkour, 5 hidden relics, traps, and door-code escape.',
    requiresRef: false,
    defaultCategory: '3D Hardcore Survival',
  },
  {
    key: 'mystery_shuffled',
    label: 'ZENZE 3D Mystery Vault (5-Level Random Shuffle)',
    description:
      'Existing 50-world first-person 3D mystery engine that shuffles 5 connected chapters per attempt.',
    requiresRef: false,
    defaultCategory: '3D Mystery Adventure',
  },
  {
    key: 'mystery_world',
    label: 'Specific 3D Mystery World (Select World 1–50)',
    description:
      'Connects to one of the existing 50 playable 3D Mystery Adventure worlds.',
    requiresRef: true,
    defaultCategory: '3D Mystery Adventure',
  },
] as const;

export interface GameLibraryRecord {
  id: number;
  slug: string;
  title: string;
  coverImageUrl: string;
  description: string;
  category: string;
  engineKey: GameEngineKey;
  engineRef: string;
  status: GameLibraryStatus;
  isSystem: boolean;
  sortOrder: number;
  assignedProductCount: number;
  assignedProductsPreview: Array<{ id: number; name: string }>;
  activeRunCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CartAssignedGameOption {
  gameId: number;
  slug: string;
  title: string;
  coverImageUrl: string;
  description: string;
  category: string;
  engineKey: GameEngineKey;
  engineRef: string;
  eligibleProductIds: number[];
  unrewardedProductIds: number[];
  alreadyRewardedProductIds: number[];
  unrewardedUnits: number;
  productNames: string[];
  unrewardedProductNames: string[];
}

export interface GameUsageDetails {
  gameId: number;
  title: string;
  assignedProducts: Array<{ id: number; name: string; slug: string; isPublished: boolean }>;
  activeRunCount: number;
  canDelete: boolean;
  blockReason: string | null;
}

export function isSafeMediaUrl(raw: string | null | undefined): boolean {
  const val = String(raw || '').trim();
  if (!val) return true;
  if (val.startsWith('/')) return !val.startsWith('//');
  try {
    const u = new URL(val);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function slugifyGameTitle(title: string): string {
  return (
    String(title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'zenze-game'
  );
}
