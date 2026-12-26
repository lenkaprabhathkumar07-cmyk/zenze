import {
  SURVIVAL_SPRINT_THEMES,
  type SurvivalSprintLevelConfig,
} from '../../shared/survivalSprint';
import type {
  SSCodePlaqueSpec,
  SSCollectibleSpec,
  SSCourseBlueprint,
  SSDeathZoneSpec,
  SSDoorSpec,
  SSInteractableSpec,
  SSLaserSpec,
  SSMovingWallSpec,
  SSPendulumSpec,
  SSPlatformSpec,
  SSPressurePlateSpec,
  SSRotatingBeamSpec,
} from './types';

function createRng(seed: number): () => number {
  let s = (seed * 1664525 + 1013904223) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Reachability guard based on engine physics:
 * sprintSpeed = 10.0 m/s, jumpVel = 11.2 m/s, gravity = 26.5 m/s^2
 * flat air time = 0.845 s => max sprint edge-to-edge gap ≈ 8.45 m, apex = 2.36 m.
 * Clamping gaps <= 5.4 m and step-ups <= 1.45 m guarantees every single level (1..50)
 * is genuinely challenging yet mathematically completable.
 */
const MAX_SAFE_GAP = 5.4;
const MAX_SAFE_CLIMB = 1.45;

function clampGap(gap: number): number {
  return Math.max(1.8, Math.min(MAX_SAFE_GAP, gap));
}

function clampClimb(dy: number): number {
  return Math.max(-1.6, Math.min(MAX_SAFE_CLIMB, dy));
}

export function buildCourseBlueprint(
  level: SurvivalSprintLevelConfig,
  doorCode: string
): SSCourseBlueprint {
  const n = Math.max(1, Math.min(50, level.levelNumber));
  const rng = createRng(n * 9973 + 4219);
  const theme = SURVIVAL_SPRINT_THEMES[level.themeKey] || SURVIVAL_SPRINT_THEMES.obsidian_vault;
  const diffRatio = (n - 1) / 49; // 0.0 (L1) -> 1.0 (L50)
  const spd = Math.max(0.75, Math.min(2.2, level.obstacleSpeedMult || 1));

  const platforms: SSPlatformSpec[] = [];
  const beams: SSRotatingBeamSpec[] = [];
  const pendulums: SSPendulumSpec[] = [];
  const walls: SSMovingWallSpec[] = [];
  const lasers: SSLaserSpec[] = [];
  const collectibles: SSCollectibleSpec[] = [];
  const doors: SSDoorSpec[] = [];
  const plates: SSPressurePlateSpec[] = [];
  const interactables: SSInteractableSpec[] = [];
  const codePlaques: SSCodePlaqueSpec[] = [];
  const deathZones: SSDeathZoneSpec[] = [];

  const voidY = -9.5;
  const safeCode = /^\d{4}$/.test(doorCode) ? doorCode : '4829';

  // Helper to append a deck segment moving along -Z from current cursorZ
  let cursorZ = 0;
  let cursorY = 0;
  let idCounter = 0;
  const nextId = (prefix: string) => `${prefix}_${++idCounter}`;

  const addPlat = (spec: Omit<SSPlatformSpec, 'id'>): SSPlatformSpec => {
    const p: SSPlatformSpec = { id: nextId('plat'), ...spec };
    platforms.push(p);
    return p;
  };

  // =========================================================================
  // STAGE 1: EXTREME RUN (beams, moving walls, pendulums, plate + timed door)
  // =========================================================================
  const s1StartZ = 0;
  addPlat({
    kind: 'static',
    stage: 1,
    x: 0,
    y: -0.5,
    z: 0,
    w: 11,
    h: 1,
    d: 10,
    hasTrim: true,
    isCheckpoint: true,
    checkpointStage: 1,
  });
  cursorZ = -5;

  // 3 alternating run segments with unique beam / wall / pendulum combinations per level
  const s1RunSegments = 3 + (n >= 21 ? 1 : 0);
  const runWidth = Math.max(5.2, 7.6 - diffRatio * 1.9);

  for (let i = 0; i < s1RunSegments; i++) {
    const segLen = 9.5 + rng() * 2.5;
    const gap = i === 0 ? 0 : clampGap(1.9 + diffRatio * 2.1 + rng() * 0.7);
    const zCenter = cursorZ - gap - segLen / 2;
    const xJitter = i === 0 ? 0 : (rng() - 0.5) * 1.6;
    const dy = i === 0 ? 0 : clampClimb((rng() - 0.45) * 0.8);
    cursorY = Math.max(-1.0, Math.min(2.2, cursorY + dy));

    addPlat({
      kind: 'static',
      stage: 1,
      x: xJitter,
      y: cursorY - 0.5,
      z: zCenter,
      w: runWidth,
      h: 1,
      d: segLen,
      hasTrim: i === s1RunSegments - 1,
    });

    const variant = (n + i) % 3;
    if (variant === 0 || (n >= 31 && i % 2 === 1)) {
      beams.push({
        id: nextId('beam'),
        stage: 1,
        x: xJitter,
        y: cursorY + 0.82,
        z: zCenter,
        length: Math.min(runWidth + 0.8, 7.4),
        thickness: 0.42,
        speed: (1.25 + diffRatio * 1.15) * spd * (i % 2 === 0 ? 1 : -1),
        phase: rng() * Math.PI * 2,
        damage: 24 + Math.round(diffRatio * 14),
      });
    }
    if (variant === 1 || (n >= 11 && i === 1)) {
      walls.push({
        id: nextId('wall'),
        stage: 1,
        x: xJitter,
        y: cursorY + 1.45,
        z: zCenter + (variant === 0 ? 2.4 : 0),
        w: runWidth * 0.52,
        h: 2.9,
        d: 1.05,
        moveAxis: 'x',
        moveAmp: runWidth * 0.34,
        moveSpeed: (1.1 + diffRatio * 0.9) * spd,
        movePhase: rng() * Math.PI * 2,
        damage: 26 + Math.round(diffRatio * 14),
      });
    }
    if (variant === 2 || n >= 26) {
      pendulums.push({
        id: nextId('pend'),
        stage: 1,
        x: xJitter,
        pivotY: cursorY + 5.6,
        z: zCenter - (variant === 1 ? 1.8 : 0),
        armLen: 4.55,
        bobRadius: 0.68,
        maxAngle: 0.82 + diffRatio * 0.22,
        speed: (1.35 + diffRatio * 0.95) * spd,
        phase: rng() * Math.PI * 2,
        axis: 'x',
        damage: 28 + Math.round(diffRatio * 16),
      });
    }

    cursorZ = zCenter - segLen / 2;
  }

  // Stage 1 end pad with pressure plate + timed door
  const s1GatePadZ = cursorZ - 2.0 - 4.5;
  addPlat({
    kind: 'static',
    stage: 1,
    x: 0,
    y: cursorY - 0.5,
    z: s1GatePadZ,
    w: 9.5,
    h: 1,
    d: 9,
    hasTrim: true,
  });

  const s1DoorId = nextId('door');
  doors.push({
    id: s1DoorId,
    stage: 1,
    x: 0,
    y: cursorY + 2.2,
    z: s1GatePadZ - 3.6,
    w: 6.4,
    h: 4.4,
    d: 0.7,
    kind: 'plate',
    openDuration: Math.max(5.5, 9.5 - diffRatio * 3.0),
  });

  plates.push({
    id: nextId('plate'),
    stage: 1,
    x: (n % 2 === 0 ? -2.6 : 2.6),
    y: cursorY,
    z: s1GatePadZ + 1.4,
    radius: 1.25,
    targetDoorId: s1DoorId,
    label: 'Gate Plate',
  });

  cursorZ = s1GatePadZ - 4.5;

  // =========================================================================
  // STAGE 2: PRECISION PARKOUR (moving, collapsing, disappearing, falling)
  // =========================================================================
  const s2StartZ = cursorZ;
  const s2EntryZ = cursorZ - 3.5;
  addPlat({
    kind: 'static',
    stage: 2,
    x: 0,
    y: cursorY - 0.5,
    z: s2EntryZ,
    w: 8.6,
    h: 1,
    d: 6,
    hasTrim: true,
    isCheckpoint: true,
    checkpointStage: 2,
  });
  cursorZ = s2EntryZ - 3;

  const parkourCount = 6 + (n >= 16 ? 1 : 0) + (n >= 36 ? 1 : 0);
  const narrowW = Math.max(2.6, 3.9 - diffRatio * 1.1);
  let lastX = 0;

  for (let i = 0; i < parkourCount; i++) {
    const roll = (n * 3 + i) % 4;
    const isNarrow = i % 2 === 1;
    const w = isNarrow ? narrowW : Math.max(3.4, narrowW + 1.0);
    const d = isNarrow ? Math.max(3.2, 4.4 - diffRatio * 0.9) : 4.6;
    const gap = clampGap(2.4 + diffRatio * 1.9 + (roll === 0 ? -0.3 : 0.35));
    const zCenter = cursorZ - gap - d / 2;
    const xTarget = THREE_CLAMP(lastX + (rng() - 0.5) * 4.4, -4.6, 4.6);
    const dy = clampClimb((rng() - 0.42) * 1.2);
    cursorY = Math.max(-0.5, Math.min(3.5, cursorY + dy));

    if (roll === 0) {
      addPlat({
        kind: 'moving',
        stage: 2,
        x: xTarget * 0.4,
        y: cursorY - 0.5,
        z: zCenter,
        w,
        h: 0.9,
        d,
        moveAxis: i % 3 === 0 ? 'x' : 'y',
        moveAmp: i % 3 === 0 ? 2.4 + diffRatio * 1.1 : 0.75,
        moveSpeed: (0.72 + diffRatio * 0.58) * spd,
        movePhase: rng() * Math.PI * 2,
        hasTrim: true,
      });
    } else if (roll === 1) {
      addPlat({
        kind: 'collapsing',
        stage: 2,
        x: xTarget,
        y: cursorY - 0.5,
        z: zCenter,
        w,
        h: 0.85,
        d,
      });
    } else if (roll === 2) {
      addPlat({
        kind: 'disappearing',
        stage: 2,
        x: xTarget,
        y: cursorY - 0.5,
        z: zCenter,
        w: w + 0.3,
        h: 0.85,
        d: d + 0.2,
        cyclePeriod: Math.max(2.9, 4.6 - diffRatio * 1.3),
        cycleOffset: rng() * 3.0,
        visibleRatio: Math.max(0.55, 0.72 - diffRatio * 0.14),
      });
    } else {
      addPlat({
        kind: 'falling',
        stage: 2,
        x: xTarget,
        y: cursorY - 0.5,
        z: zCenter,
        w,
        h: 0.85,
        d,
      });
    }

    // Add an extra overhead rotating beam on tougher parkour levels
    if (n >= 18 && i === Math.floor(parkourCount / 2) && roll !== 0) {
      beams.push({
        id: nextId('beam'),
        stage: 2,
        x: xTarget,
        y: cursorY + 0.8,
        z: zCenter,
        length: w + 2.2,
        thickness: 0.38,
        speed: (1.1 + diffRatio * 0.9) * spd,
        phase: rng() * Math.PI * 2,
        damage: 25 + Math.round(diffRatio * 12),
      });
    }

    lastX = xTarget;
    cursorZ = zCenter - d / 2;
  }

  // Death zone floor below Stage 1 & 2 abyss for bold visual danger cues
  deathZones.push({
    id: nextId('dz'),
    x: 0,
    y: voidY + 2.4,
    z: cursorZ / 2,
    w: 44,
    h: 1.0,
    d: Math.abs(cursorZ) + 28,
  });

  // =========================================================================
  // STAGE 3: OBJECT HUNT (Multi-tier courtyard + 5 hidden relics + secret alcove)
  // =========================================================================
  const s3EntryGap = clampGap(2.6);
  const s3StartZ = cursorZ - s3EntryGap;
  const s3CenterZ = s3StartZ - 14;
  const s3Y = cursorY;

  // Main courtyard hub
  addPlat({
    kind: 'static',
    stage: 3,
    x: 0,
    y: s3Y - 0.5,
    z: s3CenterZ,
    w: 22,
    h: 1,
    d: 28,
    hasTrim: true,
    isCheckpoint: true,
    checkpointStage: 3,
  });

  // Four elevated corner platforms reachable via stepping stones
  const stepY = s3Y + 1.05;
  const highY = s3Y + 2.1;

  // West lower step + high balcony
  addPlat({ kind: 'static', stage: 3, x: -7.5, y: stepY - 0.5, z: s3CenterZ + 6.5, w: 4.5, h: 1, d: 4.5 });
  addPlat({ kind: 'static', stage: 3, x: -9.5, y: highY - 0.5, z: s3CenterZ - 1.0, w: 4.8, h: 1, d: 5.5, hasTrim: true });

  // East lower step + high balcony
  addPlat({ kind: 'static', stage: 3, x: 7.5, y: stepY - 0.5, z: s3CenterZ + 6.5, w: 4.5, h: 1, d: 4.5 });
  addPlat({ kind: 'static', stage: 3, x: 9.5, y: highY - 0.5, z: s3CenterZ - 1.0, w: 4.8, h: 1, d: 5.5, hasTrim: true });

  // Center raised dais (small rotating hazard protecting central relic)
  addPlat({ kind: 'static', stage: 3, x: 0, y: stepY - 0.5, z: s3CenterZ - 2.0, w: 5.4, h: 1, d: 5.4, hasTrim: true });
  beams.push({
    id: nextId('beam'),
    stage: 3,
    x: 0,
    y: stepY + 0.85,
    z: s3CenterZ - 2.0,
    length: 5.8,
    thickness: 0.36,
    speed: (1.05 + diffRatio * 0.8) * spd * (n % 2 === 0 ? 1 : -1),
    phase: rng() * Math.PI * 2,
    damage: 20 + Math.round(diffRatio * 10),
  });

  // Back-north stepped overlook
  addPlat({ kind: 'static', stage: 3, x: -5.5, y: stepY - 0.5, z: s3CenterZ - 9.2, w: 4.6, h: 1, d: 4.2 });
  addPlat({ kind: 'static', stage: 3, x: 5.5, y: stepY - 0.5, z: s3CenterZ - 9.2, w: 4.6, h: 1, d: 4.2 });

  // Gilded Secret Route extending laterally off the East/West flank depending on level
  const secretSide = n % 2 === 0 ? -1 : 1;
  addPlat({
    kind: 'secret',
    stage: 3,
    x: secretSide * 14.5,
    y: s3Y - 0.5,
    z: s3CenterZ - 7.5,
    w: 5.2,
    h: 1,
    d: 4.8,
    hasTrim: true,
  });
  addPlat({
    kind: 'secret',
    stage: 3,
    x: secretSide * 20.0,
    y: s3Y + 0.3 - 0.5,
    z: s3CenterZ - 7.5,
    w: 4.6,
    h: 1,
    d: 4.6,
    hasTrim: true,
  });

  // Hidden Key on the opposite high balcony
  interactables.push({
    id: nextId('key'),
    kind: 'hidden_key',
    stage: 3,
    x: -secretSide * 9.5,
    y: highY + 0.9,
    z: s3CenterZ - 1.5,
    label: 'Vault Key',
    prompt: 'Take Vault Key [E]',
  });

  // 5 Relics (positions subtly rotated per level so players actively search)
  const relicSpots: Array<{ x: number; y: number; z: number; label: string; isSecret?: boolean }> = [
    { x: -9.5, y: highY + 1.15, z: s3CenterZ - 0.6, label: 'West Balcony Relic' },
    { x: 9.5, y: highY + 1.15, z: s3CenterZ - 0.6, label: 'East Balcony Relic' },
    { x: 0, y: stepY + 1.15, z: s3CenterZ - 2.0, label: 'Central Dais Relic' },
    {
      x: n % 2 === 0 ? -5.5 : 5.5,
      y: stepY + 1.15,
      z: s3CenterZ - 9.2,
      label: 'North Overlook Relic',
    },
    {
      x: secretSide * 20.0,
      y: s3Y + 0.3 + 1.15,
      z: s3CenterZ - 7.5,
      label: 'Secret Alcove Relic',
      isSecret: true,
    },
  ];
  relicSpots.forEach((spot, idx) => {
    collectibles.push({
      id: nextId('relic'),
      index: idx,
      label: spot.label,
      x: spot.x,
      y: spot.y,
      z: spot.z,
      isSecret: spot.isSecret,
    });
  });

  // A pair of patrolling walls guarding the courtyard flanks
  walls.push({
    id: nextId('wall'),
    stage: 3,
    x: 0,
    y: s3Y + 1.45,
    z: s3CenterZ + 8.5,
    w: 4.5,
    h: 2.9,
    d: 1.0,
    moveAxis: 'x',
    moveAmp: 6.2,
    moveSpeed: (0.95 + diffRatio * 0.7) * spd,
    movePhase: rng() * Math.PI * 2,
    damage: 20 + Math.round(diffRatio * 10),
  });

  cursorZ = s3CenterZ - 14;
  cursorY = s3Y;

  // =========================================================================
  // STAGE 4: TRAP ZONE (laser corridors, crush walls, hammers, trap console)
  // =========================================================================
  const s4StartZ = cursorZ;
  const s4Len = 28 + (n >= 25 ? 6 : 0);
  const s4Width = Math.max(6.2, 8.2 - diffRatio * 1.4);
  const s4CenterZ = cursorZ - s4Len / 2 - 2.0;

  addPlat({
    kind: 'static',
    stage: 4,
    x: 0,
    y: cursorY - 0.5,
    z: s4CenterZ,
    w: s4Width,
    h: 1,
    d: s4Len,
    hasTrim: true,
    isCheckpoint: true,
    checkpointStage: 4,
  });

  // Sweeping & blinking laser corridors
  const laserCount = 3 + Math.floor(diffRatio * 4);
  for (let i = 0; i < laserCount; i++) {
    const lz = s4CenterZ + s4Len * 0.38 - (i * (s4Len * 0.72)) / Math.max(1, laserCount - 1);
    const sweeping = i % 2 === 0;
    lasers.push({
      id: nextId('laser'),
      stage: 4,
      x1: -s4Width / 2 + 0.1,
      y1: cursorY + (sweeping ? 0.9 : 1.3),
      z1: lz,
      x2: s4Width / 2 - 0.1,
      y2: cursorY + (sweeping ? 0.9 : 1.3),
      z2: lz,
      sweepAxis: sweeping ? 'y' : undefined,
      sweepAmp: sweeping ? 0.95 : 0,
      sweepSpeed: (1.5 + diffRatio * 1.0) * spd,
      sweepPhase: i * 1.1 + rng() * 0.9,
      blinkPeriod: sweeping ? 0 : Math.max(2.1, 3.3 - diffRatio * 0.9),
      blinkOffset: i * 0.65,
      damage: 32 + Math.round(diffRatio * 18),
    });
  }

  // Swinging hammer pendulum mid-corridor
  pendulums.push({
    id: nextId('pend'),
    stage: 4,
    x: 0,
    pivotY: cursorY + 5.7,
    z: s4CenterZ,
    armLen: 4.6,
    bobRadius: 0.72,
    maxAngle: 0.9,
    speed: (1.45 + diffRatio * 0.9) * spd,
    phase: rng() * Math.PI * 2,
    axis: 'x',
    damage: 30 + Math.round(diffRatio * 14),
  });

  // Oscillating crush wall near console
  walls.push({
    id: nextId('wall'),
    stage: 4,
    x: 0,
    y: cursorY + 1.5,
    z: s4CenterZ - s4Len * 0.25,
    w: s4Width * 0.44,
    h: 3.0,
    d: 1.05,
    moveAxis: 'x',
    moveAmp: s4Width * 0.34,
    moveSpeed: (1.2 + diffRatio * 0.9) * spd,
    movePhase: rng() * Math.PI * 2,
    damage: 28 + Math.round(diffRatio * 12),
  });

  // Stage 4 timed mechanism console & sealed gate
  const s4ConsoleDoorId = nextId('door');
  const s4ExitZ = s4CenterZ - s4Len / 2;
  doors.push({
    id: s4ConsoleDoorId,
    stage: 4,
    x: 0,
    y: cursorY + 2.3,
    z: s4ExitZ + 0.6,
    w: s4Width,
    h: 4.6,
    d: 0.8,
    kind: 'stage4_console',
    openDuration: Math.max(18, 28 - diffRatio * 6),
  });

  interactables.push({
    id: nextId('console'),
    kind: 'trap_console',
    stage: 4,
    x: (n % 2 === 0 ? -s4Width * 0.32 : s4Width * 0.32),
    y: cursorY,
    z: s4ExitZ + 4.4,
    label: 'Trap Console',
    prompt: 'Override Gate [E]',
  });

  cursorZ = s4ExitZ;

  // =========================================================================
  // STAGE 5: FINAL ESCAPE (4 code plaques, exit terminal, blast door, portal)
  // =========================================================================
  const s5StartZ = cursorZ;
  const s5LobbyZ = cursorZ - 11.5;

  addPlat({
    kind: 'static',
    stage: 5,
    x: 0,
    y: cursorY - 0.5,
    z: s5LobbyZ,
    w: 15,
    h: 1,
    d: 20,
    hasTrim: true,
    isCheckpoint: true,
    checkpointStage: 5,
  });

  // 4 lit code plaques placed clearly on side walls of the Stage 5 lobby
  const digits = safeCode.split('');
  const plaquePositions = [
    { x: -6.9, y: cursorY + 2.6, z: s5LobbyZ + 5.2, rotY: Math.PI / 2, label: 'Digit 1' },
    { x: 6.9, y: cursorY + 2.6, z: s5LobbyZ + 5.2, rotY: -Math.PI / 2, label: 'Digit 2' },
    { x: -6.9, y: cursorY + 2.6, z: s5LobbyZ - 2.0, rotY: Math.PI / 2, label: 'Digit 3' },
    { x: 6.9, y: cursorY + 2.6, z: s5LobbyZ - 2.0, rotY: -Math.PI / 2, label: 'Digit 4' },
  ];
  plaquePositions.forEach((p, idx) => {
    codePlaques.push({
      digitIndex: idx,
      digit: digits[idx] || '0',
      x: p.x,
      y: p.y,
      z: p.z,
      rotY: p.rotY,
      label: p.label,
    });
  });

  // Interactive Exit Code Terminal just before the blast door
  interactables.push({
    id: nextId('exit_term'),
    kind: 'exit_terminal',
    stage: 5,
    x: 2.8,
    y: cursorY,
    z: s5LobbyZ - 5.2,
    label: 'Escape Terminal',
    prompt: 'Enter Exit Code [E]',
  });

  // Final Exit Blast Door
  doors.push({
    id: nextId('exit_door'),
    stage: 5,
    x: 0,
    y: cursorY + 2.4,
    z: s5LobbyZ - 7.8,
    w: 6.8,
    h: 4.8,
    d: 0.9,
    kind: 'exit_code',
  });

  // Exit Portal landing deck behind blast door
  const exitPortalZ = s5LobbyZ - 14.2;
  addPlat({
    kind: 'static',
    stage: 5,
    x: 0,
    y: cursorY - 0.5,
    z: exitPortalZ,
    w: 11,
    h: 1,
    d: 10,
    hasTrim: true,
  });

  // Final death zone under Stage 3-5
  deathZones.push({
    id: nextId('dz'),
    x: 0,
    y: voidY + 2.4,
    z: (s3StartZ + exitPortalZ) / 2,
    w: 60,
    h: 1.0,
    d: Math.abs(exitPortalZ - s3StartZ) + 32,
  });

  return {
    levelNumber: n,
    title: level.title,
    difficulty: level.difficulty,
    theme,
    doorCode: safeCode,
    spawnPos: { x: 0, y: 0.05, z: 2.2 },
    exitPortalPos: { x: 0, y: cursorY, z: exitPortalZ - 0.6 },
    voidY,
    platforms,
    beams,
    pendulums,
    walls,
    lasers,
    collectibles,
    doors,
    plates,
    interactables,
    codePlaques,
    deathZones,
    stageZThresholds: [s1StartZ, s2StartZ, s3StartZ, s4StartZ, s5StartZ],
  };
}

function THREE_CLAMP(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
