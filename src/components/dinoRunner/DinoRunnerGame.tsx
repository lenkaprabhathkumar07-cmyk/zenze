import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ArrowUp, LogOut, RotateCw, Sparkles, Trophy, Volume2, VolumeX } from 'lucide-react';
import {
  DINO_GEM_BONUS_SCORE,
  DINO_MILESTONES,
  getDinoDifficulty,
  getHighestDinoMilestone,
} from '../../shared/dinoRunner';
import { DinoAudioEngine } from './dinoAudio';
import { buildDinoEnvironment } from './dinoEnvironment';
import { buildDinoModel, updateDinoAnimation, type DinoAnimState } from './dinoModel';
import { DinoObstacleFactory, type ActiveGem, type ActiveObstacle, type DinoObstacleKind } from './dinoObstacles';
import { createDinoTextures } from './dinoTextures';
import type { DinoRunnerGameProps, DinoRunResult } from './types';

const GRAVITY = 48;
const JUMP_VELOCITY = 19.6;
const DINO_WORLD_X = -7.0;
const SPAWN_X = 24.5;
const DESPAWN_X = -18.0;
const SIDE_CAMERA_FOV = 34;
const SIDE_CAMERA_LOOK_X = 0.6;
const SIDE_CAMERA_LOOK_Y = 3.25;
const SIDE_CAMERA_Y = 3.65;
const HI_SCORE_KEY = 'zenze_dino_hi_score';

function readStoredHiScore(): number {
  try {
    const raw = window.localStorage.getItem(HI_SCORE_KEY);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function saveStoredHiScore(score: number): void {
  try {
    const prev = readStoredHiScore();
    if (score > prev) {
      window.localStorage.setItem(HI_SCORE_KEY, String(Math.floor(score)));
    }
  } catch {
    // ignore storage errors
  }
}

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
  baseScale: number;
}

export const DinoRunnerGame: React.FC<DinoRunnerGameProps> = ({
  milestonePreview,
  onGameReady,
  onLaunchError,
  onCompleteRun,
  onExitGame,
  isAdminPreview = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const scoreValueRef = useRef<HTMLSpanElement | null>(null);
  const hiScoreValueRef = useRef<HTMLSpanElement | null>(null);
  const diffLabelRef = useRef<HTMLSpanElement | null>(null);

  const onGameReadyRef = useRef(onGameReady);
  const onLaunchErrorRef = useRef(onLaunchError);
  const onCompleteRunRef = useRef(onCompleteRun);
  const onExitGameRef = useRef(onExitGame);
  const previewRef = useRef(milestonePreview);

  useEffect(() => { onGameReadyRef.current = onGameReady; }, [onGameReady]);
  useEffect(() => { onLaunchErrorRef.current = onLaunchError; }, [onLaunchError]);
  useEffect(() => { onCompleteRunRef.current = onCompleteRun; }, [onCompleteRun]);
  useEffect(() => { onExitGameRef.current = onExitGame; }, [onExitGame]);
  useEffect(() => { previewRef.current = milestonePreview; }, [milestonePreview]);

  const [phase, setPhase] = useState<'ready' | 'playing' | 'gameover'>('ready');
  const [muted, setMuted] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [milestoneToast, setMilestoneToast] = useState<{
    milestone: 700 | 1500 | 2500;
    amount: number;
    key: number;
  } | null>(null);
  const [finalResult, setFinalResult] = useState<{
    result: DinoRunResult;
    difficultyLabel: string;
    estimatedOff: number;
  } | null>(null);

  const controlsRef = useRef<{
    start: () => void;
    jump: () => void;
    setMuted: (m: boolean) => void;
    getSnapshot: () => DinoRunResult;
    triggerExit: () => void;
  } | null>(null);

  // Detect narrow portrait mobile viewport to encourage landscape mode
  useEffect(() => {
    const check = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 900;
      setIsPortraitMobile(portrait);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  // Auto-dismiss milestone reward popup after 2.6s
  useEffect(() => {
    if (!milestoneToast) return;
    const t = window.setTimeout(() => setMilestoneToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [milestoneToast]);

  // Core Three.js 3D Engine Lifecycle (single isolated mount)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const testCanvas = document.createElement('canvas');
      const probeGl =
        testCanvas.getContext('webgl2') ||
        testCanvas.getContext('webgl');
      if (!probeGl) {
        onLaunchErrorRef.current?.('WebGL is not available on this device/browser.');
        return;
      }
      const isSw = detectSoftwareGl(probeGl);
      renderer = new THREE.WebGLRenderer({
        antialias: !isSw,
        powerPreference: 'high-performance',
        alpha: false,
      });
      renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = !isSw;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.touchAction = 'none';
      renderer.domElement.style.userSelect = 'none';
      renderer.domElement.style.webkitUserSelect = 'none';
      renderer.domElement.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const gl = renderer.getContext();
      const isSoftwareGl = isSw || detectSoftwareGl(gl);
      const maxAniso = renderer.capabilities.getMaxAnisotropy();

      // Scene & Bright Daytime Horizon Fog
      const scene = new THREE.Scene();
      const fog = new THREE.Fog(0xcff2fc, 30, 96);
      scene.fog = fog;
      scene.background = new THREE.Color(0xcff2fc);

      // RoomEnvironment + PMREMGenerator for crisp PBR reflections on every device
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.52;
      roomEnv.dispose();
      pmrem.dispose();

      // Fixed Classic Chrome Dino SIDE-VIEW Camera (NO rotation, NO chase/third-person view!)
      const w = Math.max(1, container.clientWidth || window.innerWidth);
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      const camera = new THREE.PerspectiveCamera(SIDE_CAMERA_FOV, w / h, 0.5, 220);

      const computeSideCamZ = (aspect: number): number => {
        const halfV = Math.tan(THREE.MathUtils.degToRad(SIDE_CAMERA_FOV * 0.5));
        const neededHalfWidth = 11.4; // Guarantees dino on left (-7) + generous reaction runway on right!
        const minZ = neededHalfWidth / Math.max(0.55, aspect * halfV);
        return THREE.MathUtils.clamp(minZ, 20.5, 36.0);
      };

      const fixedCamZ = { value: computeSideCamZ(w / h) };
      camera.position.set(SIDE_CAMERA_LOOK_X, SIDE_CAMERA_Y, fixedCamZ.value);
      camera.lookAt(SIDE_CAMERA_LOOK_X, SIDE_CAMERA_LOOK_Y, 0);

      // Bright Warm Sun Key Light + Cool Sky/Meadow HemisphereLight + Subtle Rim Light
      const hemiLight = new THREE.HemisphereLight(0xdff6ff, 0x5f9e4c, 1.08);
      scene.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xfff3d1, 2.35);
      sunLight.position.set(12, 22, 16);
      sunLight.castShadow = !isSoftwareGl;
      if (!isSoftwareGl) {
        sunLight.shadow.mapSize.set(1024, 1024);
        sunLight.shadow.camera.near = 2;
        sunLight.shadow.camera.far = 75;
        sunLight.shadow.camera.left = -22;
        sunLight.shadow.camera.right = 24;
        sunLight.shadow.camera.top = 18;
        sunLight.shadow.camera.bottom = -14;
        sunLight.shadow.bias = -0.0005;
        sunLight.shadow.normalBias = 0.02;
      }
      scene.add(sunLight);

      const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.5);
      rimLight.position.set(-14, 12, -16);
      scene.add(rimLight);

      // Assets & Modules
      const audio = new DinoAudioEngine();
      const textures = createDinoTextures(maxAniso);
      const env = buildDinoEnvironment(textures, fog, sunLight);
      scene.add(env.group);

      const dinoRig = buildDinoModel(textures);
      dinoRig.root.position.set(DINO_WORLD_X, 0, 0);
      scene.add(dinoRig.root);

      const obstacleFactory = new DinoObstacleFactory(textures);
      const obstacles: ActiveObstacle[] = [];
      const gems: ActiveGem[] = [];

      // Fixed pre-allocated particle pool (zero runtime allocations / scene graph churn)
      const PARTICLE_POOL_SIZE = 64;
      const dustGeo = new THREE.DodecahedronGeometry(0.16, 0);
      const dustMat = new THREE.MeshBasicMaterial({
        color: 0xfde6ba,
        transparent: true,
        opacity: 0.78,
      });
      const sparkleMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.95,
      });
      const confettiMats = [
        new THREE.MeshBasicMaterial({ color: 0x34d399 }),
        new THREE.MeshBasicMaterial({ color: 0xf472b6 }),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
        sparkleMat,
      ];
      const particles: BurstParticle[] = [];
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const mesh = new THREE.Mesh(dustGeo, dustMat);
        mesh.visible = false;
        mesh.frustumCulled = false;
        scene.add(mesh);
        particles.push({
          mesh,
          vel: new THREE.Vector3(),
          life: 0,
          maxLife: 0.4,
          active: false,
          baseScale: 1,
        });
      }

      const spawnBurst = (pos: THREE.Vector3, count: number, isCelebration: boolean, spread: number) => {
        let spawned = 0;
        for (let i = 0; i < particles.length && spawned < count; i++) {
          const p = particles[i];
          if (p.active) continue;
          const mat = isCelebration ? confettiMats[spawned % confettiMats.length] : dustMat;
          p.mesh.material = mat;
          p.mesh.position.copy(pos);
          p.baseScale = isCelebration ? 0.6 + Math.random() * 0.75 : 0.7 + Math.random() * 0.85;
          p.mesh.scale.setScalar(p.baseScale);
          p.mesh.visible = true;
          p.vel.set(
            (Math.random() - 0.55) * spread,
            (isCelebration ? 3.8 : 1.3) + Math.random() * (isCelebration ? 4.4 : 2.1),
            (Math.random() - 0.5) * (spread * 0.35)
          );
          p.life = 0;
          p.maxLife = isCelebration ? 0.58 + Math.random() * 0.28 : 0.32 + Math.random() * 0.2;
          p.active = true;
          spawned++;
        }
      };

      const _burstOrigin = new THREE.Vector3();

      // Mutable game simulation state
      let started = false;
      let isDead = false;
      let exited = false;
      let disposed = false;
      let simTime = 0;
      let runElapsedMs = 0;
      let runStartMs = 0;
      let distanceScore = 0;
      let bonusScore = 0;
      let hiScore = readStoredHiScore();
      let lastShownScore = -1;
      let lastShownHi = -1;
      let lastShownDiffKey = '';
      let obstaclesCleared = 0;
      let gemsCollected = 0;
      const reachedMilestones = new Set<number>();

      // Dino physics state
      let dinoY = 0;
      let dinoVelY = 0;
      let isGrounded = true;
      let landingImpact = 0;
      let smoothScrollSpeed = getDinoDifficulty(0).speed * 0.64;
      let stepSoundTimer = 0;
      let animPhase = 0;
      let shakeIntensity = 0;
      let wasShaking = false;
      let spawnTimer = 1.5;
      let lastFrameTs = performance.now();

      const getCurrentScore = (): number => Math.floor(distanceScore + bonusScore);

      const buildRunResult = (reason: 'collision' | 'completed' | 'exit'): DinoRunResult => {
        const score = getCurrentScore();
        return {
          score,
          milestone: getHighestDinoMilestone(score),
          obstaclesCleared,
          gemsCollected,
          runElapsedMs: Math.round(runElapsedMs),
          endedReason: reason,
        };
      };

      const startGame = () => {
        if (started || disposed) return;
        audio.unlock();
        started = true;
        isDead = false;
        const now = performance.now();
        runStartMs = now;
        lastFrameTs = now;
        runElapsedMs = 0;
        smoothScrollSpeed = getDinoDifficulty(0).speed * 0.64;
        setPhase('playing');
      };

      const triggerJump = () => {
        if (isDead || !started || !isGrounded) return;
        audio.unlock();
        dinoVelY = JUMP_VELOCITY;
        isGrounded = false;
        landingImpact = 0;
        audio.playJump();
        _burstOrigin.set(DINO_WORLD_X, 0.14, 0);
        spawnBurst(_burstOrigin, 7, false, 3.8);
      };

      controlsRef.current = {
        start: startGame,
        jump: triggerJump,
        setMuted: (m: boolean) => audio.setMuted(m),
        getSnapshot: () => buildRunResult('exit'),
        triggerExit: () => {
          if (exited) return;
          exited = true;
          onExitGameRef.current(buildRunResult('exit'));
        },
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement ||
          (e.target instanceof HTMLElement && e.target.isContentEditable)
        ) {
          return;
        }
        const code = e.code;
        if (code === 'Space' || code === 'ArrowUp') {
          e.preventDefault();
          if (e.repeat) return;
          if (!started && !isDead) startGame();
          else triggerJump();
        }
      };

      const handleContainerPointerDown = (e: PointerEvent) => {
        if (!started || isDead) return;
        if (!e.isPrimary) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        triggerJump();
      };

      const handleContainerTouchStart = (e: TouchEvent) => {
        if (started && !isDead) {
          e.preventDefault();
        }
      };

      const handleContainerContextMenu = (e: Event) => {
        e.preventDefault();
      };

      const handleVisibilityChange = () => {
        lastFrameTs = performance.now();
      };

      window.addEventListener('keydown', handleKeyDown, { passive: false });
      document.addEventListener('visibilitychange', handleVisibilityChange);
      container.addEventListener('pointerdown', handleContainerPointerDown, { passive: false });
      container.addEventListener('touchstart', handleContainerTouchStart, { passive: false });
      container.addEventListener('contextmenu', handleContainerContextMenu);

      let lastW = 0;
      let lastH = 0;
      const handleResize = () => {
        if (disposed || !container) return;
        const cw = Math.max(1, Math.round(container.clientWidth || window.innerWidth));
        const ch = Math.max(1, Math.round(container.clientHeight || window.innerHeight));
        if (cw === lastW && ch === lastH) return;
        lastW = cw;
        lastH = ch;
        camera.aspect = cw / ch;
        fixedCamZ.value = computeSideCamZ(camera.aspect);
        camera.position.set(SIDE_CAMERA_LOOK_X, SIDE_CAMERA_Y, fixedCamZ.value);
        camera.lookAt(SIDE_CAMERA_LOOK_X, SIDE_CAMERA_LOOK_Y, 0);
        camera.updateProjectionMatrix();
        renderer.setSize(cw, ch);
      };
      handleResize();
      window.addEventListener('resize', handleResize);

      // Fair side-scrolling wave spawner (ground cacti/trees/rocks + flying birds)
      const spawnWave = (
        scrollSpeed: number,
        doubleChance: number,
        birdChance: number,
        gemChance: number
      ) => {
        const roll = Math.random();
        let kind: DinoObstacleKind;
        if (roll < birdChance) {
          kind = 'bird';
        } else {
          const groundKinds: DinoObstacleKind[] = ['cactus_small', 'cactus_cluster', 'tree', 'rock'];
          kind = groundKinds[Math.floor(Math.random() * groundKinds.length)];
        }

        const obs = obstacleFactory.spawnObstacle(kind, SPAWN_X);
        obstacles.push(obs);
        scene.add(obs.mesh);

        // Optional bonus golden gem along jump arc (over ground obstacle) or low lane (under bird)
        if (Math.random() < gemChance) {
          const gemY = kind === 'bird' ? 0.88 : 3.05;
          const gem = obstacleFactory.spawnGem(gemY, SPAWN_X);
          gems.push(gem);
          scene.add(gem.mesh);
        }

        // Fairly spaced double ground obstacle at higher difficulties
        if (Math.random() < doubleChance && kind !== 'bird') {
          const gap = Math.max(9.5, scrollSpeed * 0.56);
          const secondKind: DinoObstacleKind = Math.random() < 0.4 ? 'rock' : 'cactus_small';
          const obs2 = obstacleFactory.spawnObstacle(secondKind, SPAWN_X + gap);
          obstacles.push(obs2);
          scene.add(obs2.mesh);
        }
      };

      const checkMilestones = (score: number) => {
        const preview = previewRef.current;
        for (const ms of DINO_MILESTONES) {
          if (score >= ms && !reachedMilestones.has(ms)) {
            reachedMilestones.add(ms);
            audio.playMilestone();
            _burstOrigin.set(DINO_WORLD_X, dinoY + 2.4, 0);
            spawnBurst(_burstOrigin, 20, true, 8.5);
            shakeIntensity = 0.22;
            const amount =
              ms === 2500
                ? (preview?.at2500 ?? 250)
                : ms === 1500
                  ? (preview?.at1500 ?? 150)
                  : (preview?.at700 ?? 70);
            setMilestoneToast({ milestone: ms, amount, key: Date.now() });
          }
        }
      };

      const updateHud = (score: number, diffLabel: string, diffAccent: string) => {
        if (scoreValueRef.current && score !== lastShownScore) {
          lastShownScore = score;
          scoreValueRef.current.textContent = String(score).padStart(5, '0');
        }
        if (score > hiScore) {
          hiScore = score;
        }
        if (hiScoreValueRef.current && hiScore !== lastShownHi) {
          lastShownHi = hiScore;
          hiScoreValueRef.current.textContent = `HI ${String(hiScore).padStart(5, '0')}`;
        }
        if (diffLabelRef.current && diffLabel !== lastShownDiffKey) {
          lastShownDiffKey = diffLabel;
          diffLabelRef.current.textContent = diffLabel;
          diffLabelRef.current.style.color = diffAccent;
        }
      };

      // Scheduling helper honoring Three.js software WebGL guard
      let rafId = 0;
      let pendingTimerId: number | null = null;
      let readyFired = false;

      const afterDraw = (cb: (frameTs?: number) => void) => {
        if (disposed) return;
        if (isSoftwareGl && typeof (gl as WebGL2RenderingContext).fenceSync === 'function') {
          const gl2 = gl as WebGL2RenderingContext;
          const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl2.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl2.deleteSync(sync);
              return;
            }
            if (sync && gl2.getSyncParameter(sync, gl2.SYNC_STATUS) === gl2.UNSIGNALED) {
              pendingTimerId = window.setTimeout(poll, 12);
              return;
            }
            if (sync) gl2.deleteSync(sync);
            pendingTimerId = window.setTimeout(() => cb(), 80);
          };
          pendingTimerId = window.setTimeout(poll, 12);
          return;
        }
        rafId = window.requestAnimationFrame(cb);
      };

      const tick = (frameTs?: number) => {
        if (disposed) return;
        const now = typeof frameTs === 'number' ? frameTs : performance.now();
        const rawDelta = (now - lastFrameTs) / 1000;
        lastFrameTs = now;
        // Guard against background tab stalls while keeping normal frames refresh-rate independent
        const dt = rawDelta > 0.25 ? 0.016 : Math.min(0.05, Math.max(0.001, rawDelta));
        simTime += dt;

        const score = getCurrentScore();
        const diff = getDinoDifficulty(score);
        // Smooth visual scroll speed transitions while keeping diff.speed score pacing exact
        const targetScrollSpeed = diff.speed * 0.64;
        smoothScrollSpeed = THREE.MathUtils.damp(smoothScrollSpeed, targetScrollSpeed, 3.2, dt);

        if (started && !isDead) {
          runElapsedMs = Math.max(0, performance.now() - runStartMs);
          distanceScore += dt * (diff.speed * 0.72);
          const nextScore = getCurrentScore();
          checkMilestones(nextScore);

          // Velocity Verlet (midpoint) vertical jump physics for consistent height across refresh rates
          if (!isGrounded) {
            const prevVelY = dinoVelY;
            dinoVelY -= GRAVITY * dt;
            dinoY += (prevVelY + dinoVelY) * 0.5 * dt;
            if (dinoY <= 0) {
              dinoY = 0;
              dinoVelY = 0;
              isGrounded = true;
              landingImpact = 1.0;
              audio.playLand();
              _burstOrigin.set(DINO_WORLD_X, 0.14, 0);
              spawnBurst(_burstOrigin, 8, false, 4.2);
            }
          } else if (landingImpact > 0) {
            landingImpact = Math.max(0, landingImpact - dt * 5.2);
          }

          // Footstep audio & dust cadence when grounded
          animPhase += dt * (smoothScrollSpeed * 0.78);
          if (isGrounded) {
            stepSoundTimer -= dt;
            if (stepSoundTimer <= 0) {
              stepSoundTimer = Math.max(0.16, 0.32 - (smoothScrollSpeed - 12) * 0.01);
              audio.playStep();
              _burstOrigin.set(DINO_WORLD_X - 0.35, 0.08, (Math.random() - 0.5) * 0.3);
              spawnBurst(_burstOrigin, 2, false, 1.8);
            }
          }

          // Spawn waves based on live difficulty band
          spawnTimer -= dt;
          if (spawnTimer <= 0) {
            const combinedBirdChance = Math.min(0.46, diff.flyingChance + diff.overheadChance * 0.38);
            spawnWave(smoothScrollSpeed, diff.doubleObstacleChance, combinedBirdChance, diff.gemChance);
            spawnTimer =
              diff.spawnIntervalMin +
              Math.random() * (diff.spawnIntervalMax - diff.spawnIntervalMin);
          }

          // Advance & collide obstacles (right -> left along X axis)
          const dinoMinY = dinoY + 0.12;
          const dinoMaxY = dinoY + 2.38;
          const dinoHalfX = 0.68;

          for (let i = obstacles.length - 1; i >= 0; i--) {
            const obs = obstacles[i];
            obs.x -= smoothScrollSpeed * dt;
            obs.mesh.position.x = obs.x;

            // Animate vivid bird wing flapping (UP/DOWN along X-axis profile)
            if (obs.wingNear && obs.wingFar) {
              obs.flapPhase += dt * 13.0;
              const flap = Math.sin(obs.flapPhase) * 0.72;
              obs.wingNear.rotation.x = flap;
              obs.wingFar.rotation.x = -flap;
            }

            if (!obs.cleared && obs.x < DINO_WORLD_X - 1.6) {
              obs.cleared = true;
              obstaclesCleared += 1;
            }

            // Fair, accurate side-view AABB collision check
            if (Math.abs(obs.x - DINO_WORLD_X) < obs.halfX + dinoHalfX - 0.22) {
              const overlapY = dinoMaxY > obs.hitMinY + 0.12 && dinoMinY < obs.hitMaxY - 0.12;
              if (overlapY) {
                isDead = true;
                shakeIntensity = 0.45;
                audio.playHit();
                _burstOrigin.set(DINO_WORLD_X, dinoY + 1.35, 0);
                spawnBurst(_burstOrigin, 16, false, 7.2);
                const result = buildRunResult('collision');
                saveStoredHiScore(result.score);
                const highest = getHighestDinoMilestone(result.score);
                const preview = previewRef.current;
                const estOff =
                  highest === 2500
                    ? (preview?.at2500 ?? 250)
                    : highest === 1500
                      ? (preview?.at1500 ?? 150)
                      : highest === 700
                        ? (preview?.at700 ?? 70)
                        : 0;
                setFinalResult({ result, difficultyLabel: diff.label, estimatedOff: estOff });
                setPhase('gameover');
              }
            }

            if (obs.x < DESPAWN_X) {
              scene.remove(obs.mesh);
              obstacleFactory.releaseObjectGeometries(obs.mesh);
              obstacles.splice(i, 1);
            }
          }

          // Advance & collect golden bonus gems
          for (let i = gems.length - 1; i >= 0; i--) {
            const gem = gems[i];
            gem.x -= smoothScrollSpeed * dt;
            gem.spinPhase += dt * 4.0;
            gem.mesh.position.x = gem.x;
            gem.mesh.position.y = gem.y + Math.sin(gem.spinPhase) * 0.18;
            gem.mesh.rotation.y = gem.spinPhase;

            if (!gem.collected && Math.abs(gem.x - DINO_WORLD_X) < 1.15) {
              if (dinoMaxY > gem.y - 0.72 && dinoMinY < gem.y + 0.78) {
                gem.collected = true;
                gemsCollected += 1;
                bonusScore += DINO_GEM_BONUS_SCORE;
                audio.playGem();
                _burstOrigin.set(gem.x, gem.y, 0);
                spawnBurst(_burstOrigin, 12, true, 6.2);
                scene.remove(gem.mesh);
                obstacleFactory.releaseObjectGeometries(gem.mesh);
                gems.splice(i, 1);
                continue;
              }
            }

            if (gem.x < DESPAWN_X) {
              scene.remove(gem.mesh);
              obstacleFactory.releaseObjectGeometries(gem.mesh);
              gems.splice(i, 1);
            }
          }
        }

        // Update pre-allocated particle pool (no scene graph churn)
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          if (!p.active) continue;
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
            p.mesh.visible = false;
            continue;
          }
          p.vel.y -= 9.8 * dt;
          p.mesh.position.addScaledVector(p.vel, dt);
          const s = p.baseScale * Math.max(0.01, 1 - p.life / p.maxLife);
          p.mesh.scale.setScalar(s);
        }

        // Update parallax environment & dinosaur rig
        const envSpeed = started && !isDead ? smoothScrollSpeed : isDead ? 0 : 6.2;
        env.update(dt, envSpeed, diff, simTime);

        dinoRig.root.position.y = dinoY;
        const animState: DinoAnimState = {
          phase: animPhase,
          isGrounded,
          isDead,
          verticalVel: dinoVelY,
          speedRatio: THREE.MathUtils.clamp((smoothScrollSpeed - 12) / 14, 0, 1),
          time: simTime,
          heightOffset: dinoY,
          landingImpact,
          started,
        };
        updateDinoAnimation(dinoRig, animState, dt);

        // Strictly FIXED Side Camera (only subtle shake on impact/milestone — zero rotation!)
        if (shakeIntensity > 0.004) {
          const sx = (Math.random() - 0.5) * shakeIntensity;
          const sy = (Math.random() - 0.5) * shakeIntensity;
          shakeIntensity = Math.max(0, shakeIntensity - dt * 1.9);
          camera.position.set(SIDE_CAMERA_LOOK_X + sx, SIDE_CAMERA_Y + sy, fixedCamZ.value);
          camera.lookAt(SIDE_CAMERA_LOOK_X, SIDE_CAMERA_LOOK_Y, 0);
          wasShaking = true;
        } else if (wasShaking) {
          wasShaking = false;
          shakeIntensity = 0;
          camera.position.set(SIDE_CAMERA_LOOK_X, SIDE_CAMERA_Y, fixedCamZ.value);
          camera.lookAt(SIDE_CAMERA_LOOK_X, SIDE_CAMERA_LOOK_Y, 0);
        }

        renderer.render(scene, camera);
        updateHud(getCurrentScore(), diff.label, diff.accentHex);

        if (!readyFired) {
          readyFired = true;
          onGameReadyRef.current?.();
        }
        afterDraw(tick);
      };

      afterDraw(tick);

      return () => {
        disposed = true;
        if (rafId) window.cancelAnimationFrame(rafId);
        if (pendingTimerId !== null) window.clearTimeout(pendingTimerId);
        window.removeEventListener('keydown', handleKeyDown);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        container.removeEventListener('pointerdown', handleContainerPointerDown);
        container.removeEventListener('touchstart', handleContainerTouchStart);
        container.removeEventListener('contextmenu', handleContainerContextMenu);
        window.removeEventListener('resize', handleResize);
        controlsRef.current = null;

        for (const p of particles) scene.remove(p.mesh);
        for (const o of obstacles) {
          scene.remove(o.mesh);
          obstacleFactory.releaseObjectGeometries(o.mesh);
        }
        for (const g of gems) {
          scene.remove(g.mesh);
          obstacleFactory.releaseObjectGeometries(g.mesh);
        }
        dustGeo.dispose();
        dustMat.dispose();
        confettiMats.forEach((m) => m.dispose());
        obstacleFactory.dispose();
        env.dispose();
        textures.dispose();
        envRT.dispose();
        audio.dispose();

        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material?.dispose();
          }
        });
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start 3D Dino Runner.';
      onLaunchErrorRef.current?.(message);
    }
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    controlsRef.current?.setMuted(next);
  };

  return (
    <div
      className="fixed inset-0 z-[120] overflow-hidden bg-[#bae6fd] select-none touch-none overscroll-none"
      role="application"
      aria-label="ZENZE DINO RUNNER 3D Game"
    >
      {/* Isolated empty WebGL mount container (tap anywhere inside to jump) */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full touch-none select-none overscroll-none" />

      {/* Top Bar: Minimal Brand (Left) + Classic Scoreboard, Mute & Direct Exit (Right) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between px-4 py-3 sm:px-6 sm:py-4">
        <div className="pointer-events-auto flex items-center gap-2">
          <span className="rounded-lg bg-slate-900/75 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-white border border-white/25 shadow-sm">
            ZENZE DINO RUNNER
          </span>
          {isAdminPreview && (
            <span className="rounded-lg bg-amber-500 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-950 shadow-sm">
              Admin Preview
            </span>
          )}
        </div>

        {/* Score at TOP-RIGHT + Audio & Direct EXIT GAME ONLY */}
        <div className="pointer-events-auto flex items-center gap-2.5">
          <div
            data-testid="dino-scoreboard"
            className="flex flex-col items-end rounded-xl bg-slate-900/80 px-3.5 py-1.5 border border-white/25 shadow-md"
          >
            <div className="flex items-baseline gap-2.5 font-mono tabular-nums">
              <span
                ref={hiScoreValueRef}
                className="text-xs sm:text-sm font-semibold tracking-[0.12em] text-slate-300"
              >
                HI 00000
              </span>
              <span
                ref={scoreValueRef}
                className="text-lg sm:text-2xl font-extrabold tracking-[0.14em] text-amber-300"
              >
                00000
              </span>
            </div>
            <span
              ref={diffLabelRef}
              className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-300 leading-none"
            >
              Easy
            </span>
          </div>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute game audio' : 'Mute game audio'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/80 text-white border border-white/25 hover:bg-slate-900 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => controlsRef.current?.triggerExit()}
            data-testid="dino-exit-btn"
            className="flex h-10 items-center gap-1.5 rounded-full bg-red-600 px-4 text-xs font-bold uppercase tracking-[0.14em] text-white shadow-md border border-red-300/60 hover:bg-red-500 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit Game</span>
          </button>
        </div>
      </div>

      {/* Animated Milestone Reward Popup */}
      {milestoneToast && (
        <div
          key={milestoneToast.key}
          className="pointer-events-none fixed left-1/2 top-20 sm:top-24 z-40 -translate-x-1/2 animate-bounce"
        >
          <div className="flex flex-col items-center rounded-2xl bg-slate-950/92 px-6 py-3.5 text-center shadow-2xl border-2 border-amber-400">
            <div className="flex items-center gap-1.5 text-amber-300">
              <Sparkles className="h-4 w-4" />
              <span className="text-[11px] font-bold uppercase tracking-[0.2em]">
                Score {milestoneToast.milestone} Reached
              </span>
              <Sparkles className="h-4 w-4" />
            </div>
            <p className="mt-0.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              YOU GOT ₹{milestoneToast.amount} OFF!
            </p>
            <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-amber-200/85">
              {isAdminPreview
                ? 'Preview milestone reached'
                : 'Verified & applied at checkout'}
            </p>
          </div>
        </div>
      )}

      {/* Single Right-Aligned UP Control (tap anywhere inside game area also jumps) */}
      {phase === 'playing' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-end px-4 pb-4 sm:px-8 sm:pb-6">
          <button
            type="button"
            data-testid="dino-up-btn"
            aria-label="UP - Jump"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              controlsRef.current?.jump();
            }}
            className="pointer-events-auto flex h-20 w-32 sm:h-20 sm:w-36 items-center justify-center gap-2 rounded-2xl bg-emerald-600 text-white border-2 border-emerald-200/85 shadow-xl active:scale-95 active:bg-emerald-500 transition-transform cursor-pointer select-none touch-none"
          >
            <ArrowUp className="h-7 w-7" />
            <span className="text-sm font-extrabold uppercase tracking-[0.16em]">Up</span>
          </button>
        </div>
      )}

      {/* Clean Start Overlay */}
      {phase === 'ready' && !isPortraitMobile && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-end pb-8 sm:pb-12 px-4">
          <div className="pointer-events-auto flex flex-col items-center gap-3 rounded-2xl bg-slate-950/84 px-6 py-5 text-center border border-white/25 shadow-2xl max-w-md w-full">
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold tracking-[0.06em] text-white">
              ZENZE DINO RUNNER
            </h2>
            <p className="text-xs text-slate-200">
              <strong className="text-emerald-300">Tap anywhere, UP or Space</strong> to Jump
            </p>
            {milestonePreview && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold">
                <span className="rounded bg-white/10 px-2.5 py-0.5 text-amber-200">
                  700 → ₹{milestonePreview.at700} OFF
                </span>
                <span className="rounded bg-white/10 px-2.5 py-0.5 text-amber-200">
                  1500 → ₹{milestonePreview.at1500} OFF
                </span>
                <span className="rounded bg-amber-500/25 px-2.5 py-0.5 text-amber-300 border border-amber-400/50">
                  2500 → ₹{milestonePreview.at2500} OFF
                </span>
              </div>
            )}
            <button
              type="button"
              data-testid="dino-play-btn"
              onClick={() => controlsRef.current?.start()}
              className="mt-1 w-full rounded-xl bg-emerald-500 py-3 text-sm font-extrabold uppercase tracking-[0.2em] text-slate-950 shadow-lg hover:bg-emerald-400 transition-colors cursor-pointer"
            >
              Play
            </button>
          </div>
        </div>
      )}

      {/* Mobile Landscape Rotate-Screen Prompt */}
      {isPortraitMobile && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/96 px-8 text-center text-white">
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/15">
            <RotateCw className="h-8 w-8 text-emerald-300 animate-spin" style={{ animationDuration: '3.2s' }} />
          </div>
          <h3 className="font-serif text-xl font-semibold tracking-wide">Rotate Your Screen</h3>
          <p className="mt-2 max-w-xs text-xs leading-relaxed text-slate-300">
            ZENZE DINO RUNNER plays in landscape mode. Turn your phone sideways for the classic side-view run.
          </p>
          <button
            type="button"
            onClick={() => controlsRef.current?.triggerExit()}
            className="mt-6 flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-5 py-2 text-xs font-semibold uppercase tracking-widest text-white cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Exit Game
          </button>
        </div>
      )}

      {/* Clean Game Over Summary Overlay */}
      {phase === 'gameover' && finalResult && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 px-4">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 p-6 text-center text-white border border-white/20 shadow-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40">
              <Trophy className="h-6 w-6" />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-300">
              Run Finished · {finalResult.difficultyLabel}
            </p>
            <p className="mt-2 font-mono text-4xl font-extrabold tracking-[0.08em] text-white tabular-nums">
              {finalResult.result.score}
            </p>
            <p className="mt-1 text-xs text-slate-300">
              Obstacles Cleared: {finalResult.result.obstaclesCleared} · Gems: {finalResult.result.gemsCollected}
            </p>

            <div className="mt-4 rounded-xl bg-slate-950/60 p-3.5 border border-white/10">
              {finalResult.result.milestone > 0 ? (
                <>
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                    Milestone {finalResult.result.milestone} Reached
                  </p>
                  <p className="mt-1 text-lg font-extrabold text-amber-300">
                    Potential: ₹{finalResult.estimatedOff} OFF
                  </p>
                  <p className="mt-1 text-[10px] text-slate-300">
                    {isAdminPreview
                      ? 'Admin test preview — no real reward issued.'
                      : 'Final reward applies once verified at checkout.'}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xs font-semibold text-slate-200">
                    Reach score 700 to unlock your first reward!
                  </p>
                  <p className="mt-1 text-[10px] text-slate-400">
                    Milestones: 700 · 1500 · 2500
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => onCompleteRunRef.current(finalResult.result)}
              className="mt-5 w-full rounded-xl bg-emerald-500 py-3 text-xs font-extrabold uppercase tracking-[0.2em] text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
            >
              {isAdminPreview ? 'Close Preview' : 'Return to Cart'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DinoRunnerGame;
