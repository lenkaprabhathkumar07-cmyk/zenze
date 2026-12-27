export type GameLibraryStatus = 'draft' | 'published';

export type GameEngineKey = 'dino_runner';

export const GAME_LIBRARY_CATEGORIES = [
  '3D Endless Runner',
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
    key: 'dino_runner',
    label: 'ZENZE DINO RUNNER (3D Endless Runner)',
    description:
      'Premium 3D endless-running dinosaur game with 5 dynamic difficulty tiers (Easy → Very Extreme Hard) and non-cumulative milestone rewards at scores 700, 1500, and 2500.',
    requiresRef: false,
    defaultCategory: '3D Endless Runner',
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
