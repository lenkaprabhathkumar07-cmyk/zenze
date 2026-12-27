import type { DinoMilestone } from '../../shared/dinoRunner';

export interface DinoRunResult {
  score: number;
  milestone: DinoMilestone;
  obstaclesCleared: number;
  gemsCollected: number;
  runElapsedMs: number;
  endedReason: 'collision' | 'completed' | 'exit';
}

export interface DinoMilestonePreview {
  at700: number;
  at1500: number;
  at2500: number;
  dressCount: number;
}

export interface DinoRunnerGameProps {
  /** Optional product/cart reward previews so milestone popups show exact potential savings. */
  milestonePreview?: DinoMilestonePreview;
  /** Called immediately once the 3D scene has initialized and rendered its first frame. */
  onGameReady?: () => void;
  /** Called if WebGL initialization fails fatally. */
  onLaunchError?: (message: string) => void;
  /** Called when the player finishes a run (collision) and requests to submit/return. */
  onCompleteRun: (result: DinoRunResult) => void;
  /** Called when the player clicks EXIT GAME directly (terminates run, no pause/resume). */
  onExitGame: (result: DinoRunResult) => void;
  /** Optional flag for Admin Test Play mode (no real cart rewards claimed). */
  isAdminPreview?: boolean;
}
