import type {
  SurvivalSprintDifficulty,
  SurvivalSprintFailReason,
  SurvivalSprintLevelConfig,
  SurvivalSprintThemePalette,
} from '../../shared/survivalSprint';

export type SSGamePhase = 'intro' | 'playing' | 'keypad' | 'won' | 'failed';

export interface SSSessionData {
  sessionId: string;
  runToken: string | null;
  level: SurvivalSprintLevelConfig;
  doorCode: string;
  completionNonce: string;
  startedAt: string;
  expiresAt: string;
  timeLimitSec: number;
  serverNow: string;
  dailyAttemptLimit: number;
  usedToday: number;
  remainingToday: number;
  reviveCount?: number;
  maxRevives?: number;
  revivesRemaining?: number;
  isAdminPreview?: boolean;
}

export type SSPlatformKind =
  | 'static'
  | 'moving'
  | 'collapsing'
  | 'disappearing'
  | 'falling'
  | 'secret';

export interface SSPlatformSpec {
  id: string;
  kind: SSPlatformKind;
  stage: 1 | 2 | 3 | 4 | 5;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  // Moving platform motion
  moveAxis?: 'x' | 'y' | 'z';
  moveAmp?: number;
  moveSpeed?: number;
  movePhase?: number;
  // Disappearing tile timing
  cyclePeriod?: number;
  cycleOffset?: number;
  visibleRatio?: number;
  // Visual tag
  hasTrim?: boolean;
  isCheckpoint?: boolean;
  checkpointStage?: 1 | 2 | 3 | 4 | 5;
}

export interface SSRotatingBeamSpec {
  id: string;
  stage: 1 | 2 | 3 | 4 | 5;
  x: number;
  y: number;
  z: number;
  length: number;
  thickness: number;
  speed: number;
  phase: number;
  damage: number;
}

export interface SSPendulumSpec {
  id: string;
  stage: 1 | 2 | 3 | 4 | 5;
  x: number;
  pivotY: number;
  z: number;
  armLen: number;
  bobRadius: number;
  maxAngle: number;
  speed: number;
  phase: number;
  axis: 'x' | 'z';
  damage: number;
}

export interface SSMovingWallSpec {
  id: string;
  stage: 1 | 2 | 3 | 4 | 5;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  moveAxis: 'x' | 'z';
  moveAmp: number;
  moveSpeed: number;
  movePhase: number;
  damage: number;
}

export interface SSLaserSpec {
  id: string;
  stage: 1 | 2 | 3 | 4 | 5;
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  sweepAxis?: 'x' | 'y' | 'z';
  sweepAmp?: number;
  sweepSpeed?: number;
  sweepPhase?: number;
  blinkPeriod?: number;
  blinkOffset?: number;
  damage: number;
  instantKill?: boolean;
}

export interface SSCollectibleSpec {
  id: string;
  index: number;
  label: string;
  x: number;
  y: number;
  z: number;
  isSecret?: boolean;
}

export interface SSDoorSpec {
  id: string;
  stage: 1 | 2 | 3 | 4 | 5;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'timed' | 'plate' | 'stage4_console' | 'exit_code';
  openDuration?: number;
  period?: number;
  phase?: number;
}

export interface SSPressurePlateSpec {
  id: string;
  stage: 1 | 2 | 3 | 4 | 5;
  x: number;
  y: number;
  z: number;
  radius: number;
  targetDoorId: string;
  label: string;
}

export interface SSInteractableSpec {
  id: string;
  kind: 'trap_console' | 'exit_terminal' | 'hidden_key';
  stage: 1 | 2 | 3 | 4 | 5;
  x: number;
  y: number;
  z: number;
  label: string;
  prompt: string;
}

export interface SSCodePlaqueSpec {
  digitIndex: number;
  digit: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  label: string;
}

export interface SSDeathZoneSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export interface SSCourseBlueprint {
  levelNumber: number;
  title: string;
  difficulty: SurvivalSprintDifficulty;
  theme: SurvivalSprintThemePalette;
  doorCode: string;
  spawnPos: { x: number; y: number; z: number };
  exitPortalPos: { x: number; y: number; z: number };
  voidY: number;
  platforms: SSPlatformSpec[];
  beams: SSRotatingBeamSpec[];
  pendulums: SSPendulumSpec[];
  walls: SSMovingWallSpec[];
  lasers: SSLaserSpec[];
  collectibles: SSCollectibleSpec[];
  doors: SSDoorSpec[];
  plates: SSPressurePlateSpec[];
  interactables: SSInteractableSpec[];
  codePlaques: SSCodePlaqueSpec[];
  deathZones: SSDeathZoneSpec[];
  stageZThresholds: [number, number, number, number, number];
}

export interface SSHudState {
  phase: SSGamePhase;
  introProgress: number;
  levelNumber: number;
  levelTitle: string;
  difficulty: SurvivalSprintDifficulty;
  stage: 1 | 2 | 3 | 4 | 5;
  stageName: string;
  objectiveText: string;
  hp: number;
  maxHp: number;
  remainingSec: number;
  elapsedSec: number;
  collectibles: boolean[];
  collectiblesCount: number;
  hasHiddenKey: boolean;
  trapConsoleActivated: boolean;
  trapTimerSec: number;
  doorUnlocked: boolean;
  checkpointReached: number;
  completionPct: number;
  interactPrompt: string | null;
  statusBanner: string | null;
  damageFlash: number;
  failReason: SurvivalSprintFailReason | null;
  isSprinting: boolean;
  isGrounded: boolean;
  muted: boolean;
  playerZ: number;
  exitZ: number;
  discoveredDigits: Array<string | null>;
}

export interface SSInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (forward positive)
  jump: boolean;
  sprint: boolean;
  interact: boolean;
}
