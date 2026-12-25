import type { MysteryDifficultyTier } from './types';

export const MYSTERY_MISSION_SLUG = 'zenze-mystery-mission';
export const MYSTERY_MISSION_TITLE = 'ZENZE MYSTERY MISSION';
export const MYSTERY_MISSION_TOTAL_LEVELS = 5;
export const MYSTERY_MISSION_DEFAULT_CATEGORY = '3D Mystery Mission';
export const MYSTERY_MISSION_DEFAULT_COVER = '/challenge-art/world-compass.svg';
export const MYSTERY_MISSION_DEFAULT_DESCRIPTION =
  'One cohesive 5-level 3D mystery investigation uniting themes, environments, clues, and puzzle ideas across all 50 ZENZE worlds. Progress from EASY through EXTREME to uncover the truth behind the Midnight Archive.';

export type MissionDifficultyLabel = 'EASY' | 'MEDIUM' | 'HARD' | 'VERY HARD' | 'EXTREME';

export interface MysteryMissionLevelDefinition {
  levelNumber: 1 | 2 | 3 | 4 | 5;
  difficultyLabel: MissionDifficultyLabel;
  difficultyTier: MysteryDifficultyTier;
  /** Maps to the underlying 3D biome/world generator from the 50-world creative archive */
  sourceGameId: number;
  /** Controls 3D architecture scale, extra wings, trap count, and puzzle complexity */
  sourceEngineLevel: number;
  defaultTitle: string;
  defaultDescription: string;
  storyIntro: string;
  storyOutro: string;
  /** The 10 source environments/themes from the original 50-game catalog combined into this level */
  inspiredByLocations: readonly string[];
}

export const MYSTERY_MISSION_LEVELS: readonly MysteryMissionLevelDefinition[] = [
  {
    levelNumber: 1,
    difficultyLabel: 'EASY',
    difficultyTier: 'Easy',
    sourceGameId: 1, // Abandoned Mansion (classic warm indoor hall, 0 traps, beginner-friendly)
    sourceEngineLevel: 1,
    defaultTitle: 'Level 1 – The Midnight Manor',
    defaultDescription:
      'Begin the investigation inside the candlelit estate archive. Search antique desks, recover the Brass Key, read the ledger clues, and open the sealed study vault.',
    storyIntro:
      'Act I: A sealed brass invitation leads you into the forgotten Midnight Manor. Inside its quiet halls, fragments of fifty vanished places point toward a single hidden conspiracy. Start by locating the first key and unlocking the estate ledger.',
    storyOutro:
      'The manor vault opens, revealing transit tickets stamped for a shuttered subterranean station beneath the city. Your trail moves underground.',
    inspiredByLocations: [
      'Abandoned Mansion',
      'Abandoned School',
      'Dark Library',
      'Old Hotel',
      'Abandoned Shopping Mall',
      'Empty City Street',
      'Abandoned Railway Station',
      'Old Warehouse',
      'Old Residential Colony',
      'Abandoned Theatre',
    ],
  },
  {
    levelNumber: 2,
    difficultyLabel: 'MEDIUM',
    difficultyTier: 'Hard',
    sourceGameId: 7, // Underground Laboratory (east concealed alcove, 1 trap, medium escalation)
    sourceEngineLevel: 6,
    defaultTitle: 'Level 2 – Echoing Transit & Lab',
    defaultDescription:
      'Trace the stamped records through deserted wards, industrial corridors, and a secret underground lab. Unlock the concealed east alcove and disarm your first snare.',
    storyIntro:
      'Act II: The manor’s coordinates drop beneath the streets into a quiet transit network tied to an abandoned research wing. Cross-check patient charts, power switches, and freight manifests to unlock the inner seal.',
    storyOutro:
      'Behind the lab barrier lies a weathered expedition compass engraved with coordinates deep inside the uncharted wilderness.',
    inspiredByLocations: [
      'Haunted Hospital',
      'Underground Prison',
      'Underground Laboratory',
      'Huge Industrial Factory',
      'Massive Vehicle Garage',
      'Underground Metro Station',
      'Abandoned Airport',
      'Destroyed Shopping Complex',
      'Empty Parking Building',
      'Abandoned Construction Site',
    ],
  },
  {
    levelNumber: 3,
    difficultyLabel: 'HARD',
    difficultyTier: 'Very Hard',
    sourceGameId: 11, // Dense Dark Forest (east + west wings, 2 traps, deeper exploration)
    sourceEngineLevel: 15,
    defaultTitle: 'Level 3 – The Forgotten Wilds',
    defaultDescription:
      'Venture beyond city walls into misty forests, isolated waterfalls, and deep cave networks. Explore both side wings, question witnesses, and decode the expedition journal.',
    storyIntro:
      'Act III: Deep in the dark wilderness, ruined outposts and echoing caves conceal the second lock. Compare witness accounts, avoid concealed traps, and align the forest relays to reveal the hidden passage.',
    storyOutro:
      'The wilderness lock snaps open, unveiling maritime charts pointing toward a stormbound research station lost at sea.',
    inspiredByLocations: [
      'Dense Dark Forest',
      'Isolated Waterfall',
      'Deep Jungle',
      'Abandoned Mountain Village',
      'Dangerous Cave System',
      'Underground Mine',
      'Snow-Covered Mountain',
      'Desert Ghost Town',
      'Swamp and Wetland',
      'Abandoned Camping Ground',
    ],
  },
  {
    levelNumber: 4,
    difficultyLabel: 'VERY HARD',
    difficultyTier: 'Extremely Hard',
    sourceGameId: 42, // Deep-Sea Research Station (east + west wings, 3 traps, complex deduction)
    sourceEngineLevel: 28,
    defaultTitle: 'Level 4 – Stormbound Relics',
    defaultDescription:
      'Infiltrate the flooded coastal outpost linking abandoned vessels, a broken lighthouse, and a deep-sea facility. Bypass three security traps and reconstruct the captain’s cipher.',
    storyIntro:
      'Act IV: Amid roaring tides and flickering beacon lights, the Syndicate’s vault operators left behind fragmented warnings. Disarm the perimeter hazards, interrogate the stranded witnesses, and breach the twin-key bulkhead.',
    storyOutro:
      'From the flooded vault you recover the Obsidian Keystone — the final piece needed to enter the ancient Underground City beneath the citadel.',
    inspiredByLocations: [
      'Underground Tunnel Network',
      'Abandoned Museum',
      'Secret Research Facility',
      'Abandoned Ship',
      'Deep-Sea Research Station',
      'Broken Lighthouse',
      'Underground Water Facility',
      'Abandoned Power Plant',
      'Massive Dam Facility',
      'Remote Island',
    ],
  },
  {
    levelNumber: 5,
    difficultyLabel: 'EXTREME',
    difficultyTier: 'Master Mystery',
    sourceGameId: 50, // Mysterious Underground City (full sanctum finale, 4 traps, master puzzle)
    sourceEngineLevel: 50,
    defaultTitle: 'Level 5 – The Underground City Finale',
    defaultDescription:
      'Confront the ultimate mystery beneath the forgotten temple and bunker complex. Navigate four active traps, solve the master sanctum cipher, and reveal the truth of the mission.',
    storyIntro:
      'Act V – Finale: Every clue across forty-nine vanished sites converges inside the vast Underground City. With the Obsidian Keystone in hand, breach the Master Sanctum, disarm the final defenses, and crack the Architect’s closing cipher.',
    storyOutro:
      'The Master Sanctum opens in golden light. You have solved the ZENZE Mystery Mission — uniting all five chapters and uncovering the archive’s secret legacy.',
    inspiredByLocations: [
      'Abandoned Graveyard',
      'Ancient Cemetery Chapel',
      'Haunted Church',
      'Abandoned Orphanage',
      'Mysterious Underground Bunker',
      'Abandoned Circus',
      'Underground Catacombs',
      'Ancient Temple',
      'Abandoned Military Base',
      'Mysterious Underground City',
    ],
  },
] as const;

export interface MysteryMissionLevelAdminRecord {
  levelNumber: number;
  title: string;
  description: string;
  difficultyLabel: MissionDifficultyLabel;
  difficultyTier: MysteryDifficultyTier;
  sourceGameId: number;
  sourceEngineLevel: number;
  storyIntro: string;
  storyOutro: string;
  inspiredByLocations: string[];
  hints: string[];
  isActive: boolean;
  updatedAt: string;
}

export interface MysteryMissionProductOption {
  id: number;
  name: string;
  slug: string;
  imageUrl: string;
  sellingPrice: number;
  isPublished: boolean;
  isAssigned: boolean;
  tasksEnabled: boolean;
  unlockDiscountUnder2m: number;
}

export interface MysteryMissionAdminOverview {
  game: {
    id: number;
    slug: string;
    title: string;
    coverImageUrl: string;
    description: string;
    category: string;
    status: 'draft' | 'published';
    totalLevels: 5;
    assignedProductCount: number;
    createdAt: string;
    updatedAt: string;
  };
  levels: MysteryMissionLevelAdminRecord[];
  products: MysteryMissionProductOption[];
  stats: {
    totalRuns: number;
    completedRuns: number;
    activeRuns: number;
    abandonedOrExpiredRuns: number;
    rewardsUnlocked: number;
    totalDiscountAmount: number;
    historicalAssignments: number;
    historicalLevelCompletions: number;
    archivedLegacyGamesCount: number;
  };
}
