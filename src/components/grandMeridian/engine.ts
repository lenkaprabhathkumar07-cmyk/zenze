import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  GM_AMMO_DROP_AMOUNT,
  GM_ENEMY_BULLET_DAMAGE,
  GM_ENEMY_COUNT,
  GM_ENEMY_HITS_TO_DEFEAT,
  GM_HERO_DASH_COOLDOWN_SEC,
  GM_HERO_DASH_DURATION_SEC,
  GM_HERO_FIRE_COOLDOWN_SEC,
  GM_HERO_MAX_HP,
  GM_HERO_STARTING_AMMO,
  GM_MISSION_TIME_LIMIT_SEC,
  GM_PICKUP_RANGE,
  GM_RELOAD_DURATION_SEC,
  INITIAL_ENEMY_CONFIGS,
  type GMCoverObstacle,
  type GMEnemyAIState,
  type GMEnemyArchetype,
  type GMGameOverReason,
  type GMGamePhase,
  type GMHudState,
  type GMIntroScene,
  type GMSavedEnemy,
  type GMSavedPickup,
  type GrandMeridianSnapshot,
} from './types';
import { createGrandMeridianTextures, type GMTextureSet } from './textures';
import { GrandMeridianAudio } from './audio';
import {
  buildAmmoPickupModel,
  buildEnemyModel,
  buildExteriorWorld,
  buildHeroModel,
  buildInteriorArena,
  type GMAmmoPickupRig,
  type GMEnemyRig,
  type GMExteriorRefs,
  type GMHeroRig,
  type GMInteriorRefs,
} from './models';

const INTRO_NEWS_END = 7.5;
const INTRO_ARMY_END = 14.5;
const INTRO_TOTAL_END = 22.5;

const NEWS_HEADLINE =
  'BREAKING NEWS: A major emergency has been reported at Grand Meridian Hotel. Security forces have surrounded the building.';

const ARENA_HALF_W = 20.8;
const ARENA_HALF_D = 15.8;
const HERO_RADIUS = 0.52;
const ENEMY_RADIUS = 0.48;

// Pre-allocated scratch math objects (zero GC per frame)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _camPosTarget = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _camLookCur = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();

interface EnemyRuntime {
  id: number;
  name: string;
  archetype: GMEnemyArchetype;
  rig: GMEnemyRig;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  aiState: GMEnemyAIState;
  coverIndex: number;
  targetX: number;
  targetZ: number;
  fireCooldown: number;
  stateTimer: number;
  hitFlashTimer: number;
  muzzleTimer: number;
  defeatProgress: number;
  walkPhase: number;
  detectedPlayer: boolean;
}

interface PickupRuntime {
  id: number;
  enemyId: number;
  rig: GMAmmoPickupRig;
  x: number;
  z: number;
  bullets: number;
  collected: boolean;
  bobPhase: number;
}

interface TracerFX {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  life: number;
  maxLife: number;
}

interface SparkFX {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function rayHitsAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
  maxT: number
): number | null {
  let tmin = 0;
  let tmax = maxT;

  if (Math.abs(dx) < 1e-6) {
    if (ox < minX || ox > maxX) return null;
  } else {
    let tx1 = (minX - ox) / dx;
    let tx2 = (maxX - ox) / dx;
    if (tx1 > tx2) [tx1, tx2] = [tx2, tx1];
    tmin = Math.max(tmin, tx1);
    tmax = Math.min(tmax, tx2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-6) {
    if (oy < minY || oy > maxY) return null;
  } else {
    let ty1 = (minY - oy) / dy;
    let ty2 = (maxY - oy) / dy;
    if (ty1 > ty2) [ty1, ty2] = [ty2, ty1];
    tmin = Math.max(tmin, ty1);
    tmax = Math.min(tmax, ty2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dz) < 1e-6) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    let tz1 = (minZ - oz) / dz;
    let tz2 = (maxZ - oz) / dz;
    if (tz1 > tz2) [tz1, tz2] = [tz2, tz1];
    tmin = Math.max(tmin, tz1);
    tmax = Math.min(tmax, tz2);
    if (tmin > tmax) return null;
  }

  return tmin >= 0 && tmin <= maxT ? tmin : null;
}

export class GrandMeridianEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: GMHudState) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private textures: GMTextureSet;
  private audio: GrandMeridianAudio;
  private exterior: GMExteriorRefs;
  private interior: GMInteriorRefs;
  private hero: GMHeroRig;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private nightFog: THREE.FogExp2;
  private lobbyFog: THREE.FogExp2;

  private isSoftwareGl: boolean;
  private disposed = false;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private simTime = 0;
  private hudEmitAccum = 0;

  // Game state
  private phase: GMGamePhase = 'intro';
  private previousPlayPhase: Exclude<GMGamePhase, 'paused'> = 'intro';
  private introTime = 0;
  private introScene: GMIntroScene = 'news';
  private introNewsCuePlayed = false;
  private introStopCuePlayed = false;
  private introHandleCuePlayed = false;

  private heroHp = GM_HERO_MAX_HP;
  private heroAmmo = GM_HERO_STARTING_AMMO;
  private heroX = 0;
  private heroZ = 13.4;
  private heroYaw = 0; // 0 = facing -Z (into lobby)
  private targetHeroYaw = 0;
  private cameraPitch = -0.05;
  private targetCameraPitch = -0.05;
  private heroWalkPhase = 0;
  private heroMuzzleTimer = 0;
  private heroRecoil = 0;
  private chandelierLights: THREE.PointLight[] = [];

  private isReloading = false;
  private reloadTimer = 0;
  private fireCooldown = 0;
  private isAiming = false;
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashDirX = 0;
  private dashDirZ = -1;

  private ammoCollected = 0;
  private shotsFired = 0;
  private hitsLanded = 0;
  private elapsedSec = 0;
  private remainingSec = GM_MISSION_TIME_LIMIT_SEC;
  private gameOverReason: GMGameOverReason = null;

  private hitMarkerTimer = 0;
  private hitMarkerKill = false;
  private damageFlash = 0;
  private cameraShake = 0;
  private statusBanner: string | null = null;
  private statusBannerTimer = 0;
  private enemyHitFeedback: { name: string; hp: number; maxHp: number; timer: number } | null = null;
  private victoryOrbitAngle = 0;

  private enemies: EnemyRuntime[] = [];
  private pickups: PickupRuntime[] = [];
  private nextPickupId = 1;
  private tracers: TracerFX[] = [];
  private sparks: SparkFX[] = [];
  private sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
  private sparkMatGold = new THREE.MeshBasicMaterial({ color: '#ffdf7e' });
  private sparkMatRed = new THREE.MeshBasicMaterial({ color: '#ff6454' });

  // Input state
  private keys = new Set<string>();
  private mobileMoveX = 0;
  private mobileMoveY = 0;
  private pointerLocked = false;
  private isDraggingLook = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private dragMoved = false;

  // Bound listeners for cleanup
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundResize: () => void;
  private boundPointerLockChange: () => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;

  constructor(
    container: HTMLElement,
    onHudUpdate: (hud: GMHudState) => void,
    initialSnapshot?: GrandMeridianSnapshot | null
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareGl();

    // Renderer setup (hardware vs software cost tuning ONLY)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      Math.max(1, container.clientWidth),
      Math.max(1, container.clientHeight)
    );
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // Scene & Environment reflections
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c1220');
    this.nightFog = new THREE.FogExp2('#0e1526', 0.0085);
    this.lobbyFog = new THREE.FogExp2('#1c1816', 0.018);
    this.scene.fog = this.nightFog;

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.55;

    this.camera = new THREE.PerspectiveCamera(
      58,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.15,
      240
    );

    // Lights
    this.hemiLight = new THREE.HemisphereLight('#8fb0dc', '#3b2c22', 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#ffdfb0', 2.0);
    this.keyLight.position.set(16, 26, 22);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(2048, 2048);
      this.keyLight.shadow.camera.near = 2;
      this.keyLight.shadow.camera.far = 90;
      const d = 28;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0006;
    }
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight('#7ea8e8', 0.72);
    this.fillLight.position.set(-18, 12, -16);
    this.scene.add(this.fillLight);

    // Subtle warm chandelier bounce lights (only 2 for mobile perf)
    const chLightA = new THREE.PointLight('#ffdca0', 0, 32, 1.5);
    chLightA.position.set(-8, 7.2, 1.5);
    const chLightB = new THREE.PointLight('#ffd594', 0, 32, 1.5);
    chLightB.position.set(8, 7.2, -2.0);
    this.scene.add(chLightA, chLightB);
    this.chandelierLights = [chLightA, chLightB];

    // Assets & Audio
    this.textures = createGrandMeridianTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.audio = new GrandMeridianAudio();

    // World Builders
    this.exterior = buildExteriorWorld(this.textures);
    this.scene.add(this.exterior.group);

    this.interior = buildInteriorArena(this.textures);
    this.scene.add(this.interior.group);

    // Hero
    this.hero = buildHeroModel(this.textures);
    this.scene.add(this.hero.root);

    // Spawn 10 enemies
    this.buildEnemiesFromConfigs();

    // Restore saved state or start fresh intro
    if (initialSnapshot) {
      this.restoreSnapshot(initialSnapshot);
    } else {
      this.setupFreshIntro();
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Input listeners
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundResize = this.handleResize.bind(this);
    this.boundPointerLockChange = this.handlePointerLockChange.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundContextMenu = (e: MouseEvent) => {
      if (this.phase === 'playing') e.preventDefault();
    };

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('resize', this.boundResize);
    document.addEventListener('pointerlockchange', this.boundPointerLockChange);
    window.addEventListener('mousemove', this.boundMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    this.renderer.domElement.addEventListener('contextmenu', this.boundContextMenu);

    this.emitHud();
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private buildEnemiesFromConfigs(): void {
    this.clearEnemies();
    INITIAL_ENEMY_CONFIGS.forEach((cfg) => {
      const rig = buildEnemyModel(cfg.archetype, this.textures);
      rig.root.position.set(cfg.spawn.x, 0, cfg.spawn.z);
      this.scene.add(rig.root);

      const obs = this.interior.obstacles[cfg.coverIndex % this.interior.obstacles.length];
      const slot = obs.coverSlots[0];
      this.enemies.push({
        id: cfg.id,
        name: cfg.name,
        archetype: cfg.archetype,
        rig,
        x: cfg.spawn.x,
        z: cfg.spawn.z,
        yaw: Math.PI, // facing entrance (+Z)
        hp: GM_ENEMY_HITS_TO_DEFEAT,
        aiState: 'seeking_cover',
        coverIndex: cfg.coverIndex,
        targetX: slot.x,
        targetZ: slot.z,
        fireCooldown: 1.4 + (cfg.id % 4) * 0.55,
        stateTimer: 1.2 + (cfg.id % 3) * 0.6,
        hitFlashTimer: 0,
        muzzleTimer: 0,
        defeatProgress: 0,
        walkPhase: cfg.id * 0.8,
        detectedPlayer: false,
      });
    });
  }

  private clearEnemies(): void {
    this.enemies.forEach((e) => {
      this.scene.remove(e.rig.root);
      e.rig.dispose();
    });
    this.enemies = [];
  }

  private clearPickups(): void {
    this.pickups.forEach((p) => {
      this.scene.remove(p.rig.root);
      p.rig.dispose();
    });
    this.pickups = [];
  }

  private clearFX(): void {
    this.tracers.forEach((t) => {
      this.scene.remove(t.line);
      t.line.geometry.dispose();
      t.mat.dispose();
    });
    this.tracers = [];
    this.sparks.forEach((s) => this.scene.remove(s.mesh));
    this.sparks = [];
  }

  private setupFreshIntro(): void {
    this.clearPickups();
    this.clearFX();
    this.buildEnemiesFromConfigs();

    this.phase = 'intro';
    this.previousPlayPhase = 'intro';
    this.introTime = 0;
    this.introScene = 'news';
    this.introNewsCuePlayed = false;
    this.introStopCuePlayed = false;
    this.introHandleCuePlayed = false;

    this.heroHp = GM_HERO_MAX_HP;
    this.heroAmmo = GM_HERO_STARTING_AMMO;
    this.heroX = 0;
    this.heroZ = 38.4;
    this.heroYaw = 0;
    this.targetHeroYaw = 0;
    this.cameraPitch = -0.05;
    this.targetCameraPitch = -0.05;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.isAiming = false;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.ammoCollected = 0;
    this.shotsFired = 0;
    this.hitsLanded = 0;
    this.elapsedSec = 0;
    this.remainingSec = GM_MISSION_TIME_LIMIT_SEC;
    this.gameOverReason = null;
    this.hitMarkerTimer = 0;
    this.damageFlash = 0;
    this.cameraShake = 0;
    this.statusBanner = null;
    this.enemyHitFeedback = null;
    this.nextPickupId = 1;

    this.hero.root.position.set(0, 0, 38.4);
    this.hero.root.rotation.y = 0;
    this.hero.laserLine.visible = false;
    this.applySceneLighting('exterior');
    this.audio.setMusicMode('intro');
  }

  private applySceneLighting(mode: 'exterior' | 'interior'): void {
    if (mode === 'exterior') {
      this.scene.background = new THREE.Color('#0c1220');
      this.scene.fog = this.nightFog;
      this.hemiLight.color.set('#7fa5dc');
      this.hemiLight.groundColor.set('#222733');
      this.hemiLight.intensity = 0.85;
      this.keyLight.color.set('#cfe0ff');
      this.keyLight.intensity = 1.65;
      this.keyLight.position.set(22, 34, 48);
      this.fillLight.color.set('#f5a65b');
      this.fillLight.intensity = 0.65;
      this.scene.environmentIntensity = 0.45;
      this.chandelierLights.forEach((l) => (l.intensity = 0));
    } else {
      this.scene.background = new THREE.Color('#191412');
      this.scene.fog = this.lobbyFog;
      this.hemiLight.color.set('#ffe2b8');
      this.hemiLight.groundColor.set('#3b2c22');
      this.hemiLight.intensity = 1.1;
      this.keyLight.color.set('#ffdca0');
      this.keyLight.intensity = 2.05;
      this.keyLight.position.set(14, 18, 12);
      this.fillLight.color.set('#7ca6db');
      this.fillLight.intensity = 0.85;
      this.scene.environmentIntensity = 0.68;
      this.chandelierLights.forEach((l) => (l.intensity = 28));
    }
  }

  private enterGameplayFromIntro(): void {
    this.phase = 'playing';
    this.previousPlayPhase = 'playing';
    this.heroX = 0;
    this.heroZ = 13.4;
    this.heroYaw = 0;
    this.targetHeroYaw = 0;
    this.cameraPitch = -0.04;
    this.targetCameraPitch = -0.04;
    this.hero.root.position.set(this.heroX, 0, this.heroZ);
    this.hero.root.rotation.y = this.heroYaw;
    this.hero.laserLine.visible = true;
    this.applySceneLighting('interior');

    // Initialize camera behind hero over right shoulder immediately
    _camPosTarget.set(this.heroX + 1.15, 2.25, this.heroZ + 4.4);
    this.camera.position.copy(_camPosTarget);
    _camLookCur.set(this.heroX, 1.55, this.heroZ - 8);
    this.camera.lookAt(_camLookCur);

    this.showBanner('BREACH COMPLETE — ELIMINATE ALL 10 HOSTILES');
    this.audio.setMusicMode('combat');
    this.emitHud();
  }

  public skipIntro(): void {
    this.audio.unlock();
    if (this.phase === 'intro') {
      this.enterGameplayFromIntro();
    }
  }

  public pause(): void {
    if (this.phase === 'playing' || this.phase === 'intro') {
      this.previousPlayPhase = this.phase;
      this.phase = 'paused';
      this.isAiming = false;
      this.keys.clear();
      this.mobileMoveX = 0;
      this.mobileMoveY = 0;
      this.releasePointerLock();
      this.emitHud();
    }
  }

  public resume(): void {
    this.audio.unlock();
    if (this.phase === 'paused') {
      this.phase = this.previousPlayPhase;
      this.lastTimestamp = performance.now();
      this.emitHud();
    }
  }

  public restart(): void {
    this.audio.unlock();
    this.releasePointerLock();
    this.setupFreshIntro();
    this.emitHud();
  }

  public startFreshCombat(): void {
    this.audio.unlock();
    this.setupFreshIntro();
    this.enterGameplayFromIntro();
  }

  /**
   * Revive hero inside the same mission session after reaching 0 HP.
   * Resets enemy elimination objective to 0/10 while strictly preserving
   * the session's remaining timer (elapsedSec & remainingSec are NEVER reset).
   */
  public reviveInSession(): void {
    this.audio.unlock();
    if (this.remainingSec <= 0) {
      this.triggerGameOver('timeout');
      return;
    }

    this.clearPickups();
    this.clearFX();
    this.buildEnemiesFromConfigs();

    this.heroHp = GM_HERO_MAX_HP;
    this.heroAmmo = GM_HERO_STARTING_AMMO;
    this.heroX = 0;
    this.heroZ = 13.4;
    this.heroYaw = 0;
    this.targetHeroYaw = 0;
    this.cameraPitch = -0.04;
    this.targetCameraPitch = -0.04;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.isAiming = false;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.hitMarkerTimer = 0;
    this.damageFlash = 0;
    this.cameraShake = 0;
    this.enemyHitFeedback = null;
    this.keys.clear();
    this.mobileMoveX = 0;
    this.mobileMoveY = 0;
    this.nextPickupId = 1;

    this.phase = 'playing';
    this.previousPlayPhase = 'playing';
    this.gameOverReason = null;

    this.hero.root.position.set(this.heroX, 0, this.heroZ);
    this.hero.root.rotation.y = this.heroYaw;
    this.hero.laserLine.visible = true;
    this.applySceneLighting('interior');

    _camPosTarget.set(this.heroX + 1.15, 2.25, this.heroZ + 4.4);
    this.camera.position.copy(_camPosTarget);
    _camLookCur.set(this.heroX, 1.55, this.heroZ - 8);
    this.camera.lookAt(_camLookCur);

    this.lastTimestamp = performance.now();
    this.showBanner('REVIVED — ELIMINATE ALL 10 ENEMIES (TIMER CONTINUES)');
    this.audio.setMusicMode('combat');
    this.emitHud();
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public requestPointerLock(): void {
    try {
      if (
        this.phase === 'playing' &&
        !this.isSoftwareGl &&
        typeof this.renderer.domElement.requestPointerLock === 'function'
      ) {
        const res = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch {
      // Fallback drag look remains active
    }
  }

  private releasePointerLock(): void {
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    } catch {
      // ignore
    }
  }

  // Mobile / UI control API
  public setMobileMove(x: number, y: number): void {
    this.mobileMoveX = Math.max(-1, Math.min(1, x));
    this.mobileMoveY = Math.max(-1, Math.min(1, y));
  }

  public addCameraLook(dx: number, dy: number): void {
    if (this.phase !== 'playing') return;
    // Clamp sudden pointer-lock / touch jumps for silky camera control
    const cdx = Math.max(-80, Math.min(80, dx));
    const cdy = Math.max(-80, Math.min(80, dy));
    const sens = this.isAiming ? 0.0028 : 0.0046;
    this.targetHeroYaw -= cdx * sens;
    this.targetCameraPitch = Math.max(-0.52, Math.min(0.4, this.targetCameraPitch - cdy * sens));
  }

  public resize(): void {
    this.handleResize();
  }

  public setAiming(active: boolean): void {
    this.isAiming = active;
  }

  public triggerShoot(): void {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    if (this.isReloading || this.fireCooldown > 0) return;

    if (this.heroAmmo <= 0) {
      this.audio.playEmptyClick();
      this.showBanner('OUT OF AMMO — COLLECT A CRATE (+10)');
      this.fireCooldown = 0.25;
      return;
    }

    this.heroAmmo -= 1;
    this.shotsFired += 1;
    this.fireCooldown = GM_HERO_FIRE_COOLDOWN_SEC;
    this.heroMuzzleTimer = 0.08;
    this.heroRecoil = 1.0;
    this.cameraShake = Math.max(this.cameraShake, 0.16);
    this.audio.playHeroShot();

    // Crosshair ray from camera center
    _rayOrigin.copy(this.camera.position);
    this.camera.getWorldDirection(_rayDir).normalize();
    const maxDist = 75;

    // Nearest cover obstacle blocking shot
    let nearestWallT = maxDist;
    for (let i = 0; i < this.interior.obstacles.length; i++) {
      const o = this.interior.obstacles[i];
      if (!o.blocksBullets) continue;
      const t = rayHitsAABB(
        _rayOrigin.x,
        _rayOrigin.y,
        _rayOrigin.z,
        _rayDir.x,
        _rayDir.y,
        _rayDir.z,
        o.minX,
        o.maxX,
        0,
        o.height,
        o.minZ,
        o.maxZ,
        nearestWallT
      );
      if (t !== null && t < nearestWallT) {
        nearestWallT = t;
      }
    }

    // Nearest living enemy hit box (generous tactical capsule for crisp gunplay)
    let hitEnemy: EnemyRuntime | null = null;
    let hitEnemyT = nearestWallT;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0) continue;
      const pad = 0.56;
      const topY = e.aiState === 'in_cover' ? 1.55 : 2.02;
      const t = rayHitsAABB(
        _rayOrigin.x,
        _rayOrigin.y,
        _rayOrigin.z,
        _rayDir.x,
        _rayDir.y,
        _rayDir.z,
        e.x - pad,
        e.x + pad,
        0.1,
        topY,
        e.z - pad,
        e.z + pad,
        hitEnemyT
      );
      if (t !== null && t < hitEnemyT) {
        hitEnemyT = t;
        hitEnemy = e;
      }
    }

    // Impact point for visual tracer
    _vA.copy(_rayOrigin).addScaledVector(_rayDir, hitEnemy ? hitEnemyT : nearestWallT);
    this.hero.muzzlePoint.getWorldPosition(_vB);
    this.spawnTracer(_vB, _vA, '#ffe49c', 0.14);

    if (hitEnemy) {
      this.hitsLanded += 1;
      hitEnemy.hp = Math.max(0, hitEnemy.hp - 1);
      hitEnemy.hitFlashTimer = 0.18;
      hitEnemy.detectedPlayer = true;
      this.updateEnemyHpPips(hitEnemy);
      this.spawnSparks(_vA, 6, true);

      const defeated = hitEnemy.hp === 0;
      this.hitMarkerTimer = defeated ? 0.3 : 0.18;
      this.hitMarkerKill = defeated;
      this.enemyHitFeedback = {
        name: hitEnemy.name,
        hp: hitEnemy.hp,
        maxHp: GM_ENEMY_HITS_TO_DEFEAT,
        timer: 1.5,
      };
      this.audio.playHitMarker(defeated);

      if (defeated) {
        hitEnemy.aiState = 'defeated';
        hitEnemy.rig.hpBarGroup.visible = false;
        this.spawnAmmoDrop(hitEnemy.id, hitEnemy.x, hitEnemy.z);
        this.showBanner(`${hitEnemy.name} DOWN — +10 AMMO CRATE DROPPED`);
        this.checkVictory();
      } else {
        hitEnemy.aiState = 'staggered';
        hitEnemy.stateTimer = 0.38;
      }
    } else if (nearestWallT < maxDist) {
      this.spawnSparks(_vA, 4, false);
    }

    this.emitHud();
  }

  public triggerReload(): void {
    this.audio.unlock();
    if (this.phase !== 'playing' || this.isReloading) return;
    if (this.heroAmmo <= 0) {
      this.audio.playEmptyClick();
      this.showBanner('NO RESERVE AMMO — COLLECT CRATE (+10)');
      return;
    }
    this.isReloading = true;
    this.reloadTimer = GM_RELOAD_DURATION_SEC;
    this.audio.playReload();
    this.emitHud();
  }

  public triggerCollect(): void {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    const target = this.findNearestPickup();
    if (!target) return;
    target.pickup.collected = true;
    target.pickup.rig.root.visible = false;
    this.heroAmmo += target.pickup.bullets; // exact +10 bullets
    this.ammoCollected += target.pickup.bullets;
    this.audio.playAmmoCollect();
    this.showBanner(`+${target.pickup.bullets} ROUNDS COLLECTED`);
    this.emitHud();
  }

  public triggerDash(): void {
    this.audio.unlock();
    if (this.phase !== 'playing' || this.dashCooldown > 0 || this.dashTimer > 0) return;

    const inputX =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) +
      this.mobileMoveX;
    const inputY =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
      this.mobileMoveY;

    _forward.set(-Math.sin(this.heroYaw), 0, -Math.cos(this.heroYaw));
    _right.set(Math.cos(this.heroYaw), 0, -Math.sin(this.heroYaw));

    if (Math.hypot(inputX, inputY) > 0.1) {
      _vDir.copy(_forward).multiplyScalar(inputY).addScaledVector(_right, inputX).normalize();
    } else {
      _vDir.copy(_forward);
    }

    this.dashDirX = _vDir.x;
    this.dashDirZ = _vDir.z;
    this.dashTimer = GM_HERO_DASH_DURATION_SEC;
    this.dashCooldown = GM_HERO_DASH_COOLDOWN_SEC;
    this.audio.playDash();
  }

  private spawnAmmoDrop(enemyId: number, x: number, z: number): void {
    // Nudge slightly out of obstacles so crate is always clearly visible and reachable
    const resolved = this.resolveCircleObstacles(x + 0.55, z + 0.35, 0.55);
    const rig = buildAmmoPickupModel(this.textures);
    rig.root.position.set(resolved.x, 0, resolved.z);
    this.scene.add(rig.root);
    this.pickups.push({
      id: this.nextPickupId++,
      enemyId,
      rig,
      x: resolved.x,
      z: resolved.z,
      bullets: GM_AMMO_DROP_AMOUNT,
      collected: false,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private updateEnemyHpPips(e: EnemyRuntime): void {
    e.rig.hpPips.forEach((pip, idx) => {
      pip.visible = idx < e.hp;
      const mat = pip.material as THREE.MeshBasicMaterial;
      mat.color.set(e.hp === 3 ? '#ef4444' : e.hp === 2 ? '#f59e0b' : '#fde047');
    });
  }

  private findNearestPickup(): { pickup: PickupRuntime; dist: number } | null {
    let best: PickupRuntime | null = null;
    let bestDist = GM_PICKUP_RANGE;
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (p.collected) continue;
      const d = Math.hypot(p.x - this.heroX, p.z - this.heroZ);
      if (d <= bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best ? { pickup: best, dist: bestDist } : null;
  }

  private showBanner(msg: string): void {
    this.statusBanner = msg;
    this.statusBannerTimer = 2.6;
  }

  private checkVictory(): void {
    const alive = this.enemies.filter((e) => e.hp > 0).length;
    if (alive === 0 && this.phase === 'playing') {
      this.phase = 'victory';
      this.previousPlayPhase = 'victory';
      this.victoryOrbitAngle = 0;
      this.releasePointerLock();
      this.audio.playVictoryCue();
      this.emitHud();
    }
  }

  private triggerGameOver(reason: Exclude<GMGameOverReason, null>): void {
    if (this.phase === 'gameover' || this.phase === 'victory') return;
    this.phase = 'gameover';
    this.previousPlayPhase = 'gameover';
    this.gameOverReason = reason;
    this.releasePointerLock();
    this.audio.playGameOverCue();
    this.emitHud();
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3, color: string, life: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, mat, life, maxLife: life });
  }

  private spawnSparks(pos: THREE.Vector3, count: number, hitEnemy: boolean): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        this.sparkGeo,
        hitEnemy ? this.sparkMatRed : this.sparkMatGold
      );
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 6,
          1.5 + Math.random() * 4.5,
          (Math.random() - 0.5) * 6
        ),
        life: 0.25 + Math.random() * 0.2,
        maxLife: 0.45,
      });
    }
  }

  private resolveCircleObstacles(x: number, z: number, radius: number): { x: number; z: number } {
    let rx = Math.max(-ARENA_HALF_W + radius, Math.min(ARENA_HALF_W - radius, x));
    let rz = Math.max(-ARENA_HALF_D + radius, Math.min(ARENA_HALF_D - radius, z));

    for (let i = 0; i < this.interior.obstacles.length; i++) {
      const o = this.interior.obstacles[i];
      const closestX = Math.max(o.minX, Math.min(rx, o.maxX));
      const closestZ = Math.max(o.minZ, Math.min(rz, o.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Inside box — push out nearest axis
          const dLeft = Math.abs(rx - o.minX);
          const dRight = Math.abs(o.maxX - rx);
          const dTop = Math.abs(rz - o.minZ);
          const dBottom = Math.abs(o.maxZ - rz);
          const m = Math.min(dLeft, dRight, dTop, dBottom);
          if (m === dLeft) rx = o.minX - radius;
          else if (m === dRight) rx = o.maxX + radius;
          else if (m === dTop) rz = o.minZ - radius;
          else rz = o.maxZ + radius;
        }
      }
    }
    return { x: rx, z: rz };
  }

  private hasLineOfSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.05) return true;
    const nx = dx / dist;
    const ny = dy / dist;
    const nz = dz / dist;
    for (let i = 0; i < this.interior.obstacles.length; i++) {
      const o = this.interior.obstacles[i];
      if (!o.blocksBullets) continue;
      if (rayHitsAABB(ax, ay, az, nx, ny, nz, o.minX, o.maxX, 0, o.height, o.minZ, o.maxZ, dist) !== null) {
        return false;
      }
    }
    return true;
  }

  public getSnapshot(): GrandMeridianSnapshot {
    const phaseToSave: Exclude<GMGamePhase, 'paused'> =
      this.phase === 'paused' ? this.previousPlayPhase : this.phase;
    const enemies: GMSavedEnemy[] = this.enemies.map((e) => ({
      id: e.id,
      archetype: e.archetype,
      name: e.name,
      position: { x: e.x, y: 0, z: e.z },
      yaw: e.yaw,
      hp: e.hp,
      aiState: e.aiState,
      coverIndex: e.coverIndex,
      fireCooldown: e.fireCooldown,
      stateTimer: e.stateTimer,
      defeatProgress: e.defeatProgress,
    }));
    const pickups: GMSavedPickup[] = this.pickups.map((p) => ({
      id: p.id,
      enemyId: p.enemyId,
      position: { x: p.x, y: 0, z: p.z },
      bullets: p.bullets,
      collected: p.collected,
    }));
    return {
      version: 1,
      phase: phaseToSave,
      introScene: this.introScene,
      introTime: this.introTime,
      heroHp: this.heroHp,
      heroAmmo: this.heroAmmo,
      heroPosition: { x: this.heroX, y: 0, z: this.heroZ },
      heroYaw: this.heroYaw,
      cameraPitch: this.cameraPitch,
      ammoCollected: this.ammoCollected,
      shotsFired: this.shotsFired,
      hitsLanded: this.hitsLanded,
      elapsedSec: this.elapsedSec,
      remainingSec: this.remainingSec,
      gameOverReason: this.gameOverReason,
      enemies,
      pickups,
      savedAt: new Date().toISOString(),
    };
  }

  public restoreSnapshot(snap: GrandMeridianSnapshot): void {
    this.clearPickups();
    this.clearFX();

    this.phase = snap.phase;
    this.previousPlayPhase = snap.phase;
    this.introScene = snap.introScene;
    this.introTime = snap.introTime;
    this.heroHp = Math.max(0, Math.min(GM_HERO_MAX_HP, snap.heroHp));
    this.heroAmmo = Math.max(0, snap.heroAmmo);
    this.heroX = snap.heroPosition.x;
    this.heroZ = snap.heroPosition.z;
    this.heroYaw = snap.heroYaw;
    this.targetHeroYaw = snap.heroYaw;
    this.cameraPitch = snap.cameraPitch;
    this.targetCameraPitch = snap.cameraPitch;
    this.ammoCollected = snap.ammoCollected;
    this.shotsFired = snap.shotsFired;
    this.hitsLanded = snap.hitsLanded;
    this.elapsedSec = snap.elapsedSec;
    this.remainingSec = snap.remainingSec;
    this.gameOverReason = snap.gameOverReason;

    this.hero.root.position.set(this.heroX, 0, this.heroZ);
    this.hero.root.rotation.y = this.heroYaw;

    // Restore enemies
    snap.enemies.forEach((se, idx) => {
      const target = this.enemies[idx];
      if (!target) return;
      target.x = se.position.x;
      target.z = se.position.z;
      target.yaw = se.yaw;
      target.hp = se.hp;
      target.aiState = se.aiState;
      target.coverIndex = se.coverIndex;
      target.fireCooldown = se.fireCooldown;
      target.stateTimer = se.stateTimer;
      target.defeatProgress = se.defeatProgress;
      target.rig.root.position.set(target.x, 0, target.z);
      target.rig.root.rotation.y = target.yaw;
      this.updateEnemyHpPips(target);
      if (target.hp <= 0) {
        target.rig.hpBarGroup.visible = false;
        target.rig.bodyPivot.rotation.x = Math.PI / 2;
        target.rig.bodyPivot.position.y = 0.24;
      }
    });

    // Restore pickups
    snap.pickups.forEach((sp) => {
      const rig = buildAmmoPickupModel(this.textures);
      rig.root.position.set(sp.position.x, 0, sp.position.z);
      rig.root.visible = !sp.collected;
      this.scene.add(rig.root);
      this.pickups.push({
        id: sp.id,
        enemyId: sp.enemyId,
        rig,
        x: sp.position.x,
        z: sp.position.z,
        bullets: sp.bullets,
        collected: sp.collected,
        bobPhase: sp.id,
      });
      this.nextPickupId = Math.max(this.nextPickupId, sp.id + 1);
    });

    if (snap.phase === 'playing') {
      this.applySceneLighting('interior');
      this.hero.laserLine.visible = true;
      _camLookCur.set(this.heroX, 1.55, this.heroZ - 8);
      this.camera.position.set(this.heroX + 1.15, 2.25, this.heroZ + 4.4);
      this.camera.lookAt(_camLookCur);
      this.audio.setMusicMode('combat');
    } else {
      this.applySceneLighting('exterior');
      this.hero.laserLine.visible = false;
      this.audio.setMusicMode('intro');
    }
    this.emitHud();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);

    if (e.code === 'Escape') {
      if (this.phase === 'playing' || this.phase === 'intro') this.pause();
      else if (this.phase === 'paused') this.resume();
      return;
    }
    if (this.phase === 'intro' && (e.code === 'Enter' || e.code === 'Space')) {
      this.skipIntro();
      return;
    }
    if (this.phase !== 'playing') return;

    // Single immediate fire on F press; ignore key-repeat so holding F won't auto-fire
    if (e.code === 'KeyF') {
      if (e.repeat) return;
      e.preventDefault();
      this.triggerShoot();
    } else if (e.code === 'KeyR' && !e.repeat) {
      this.triggerReload();
    } else if (e.code === 'KeyE' && !e.repeat) {
      this.triggerCollect();
    } else if (e.code === 'Space' && !e.repeat) {
      this.triggerDash();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  }

  private handlePointerLockChange(): void {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.phase !== 'playing') return;
    if (this.pointerLocked) {
      // Ignore extreme single-event pointer-lock transition spikes
      if (Math.abs(e.movementX) > 220 || Math.abs(e.movementY) > 220) return;
      this.addCameraLook(e.movementX, e.movementY);
    } else if (this.isDraggingLook) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) this.dragMoved = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.addCameraLook(dx * 1.4, dy * 1.4);
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    this.audio.unlock();
    if (this.phase !== 'playing') return;

    if (e.button === 2) {
      this.isAiming = true;
      return;
    }
    if (e.button === 0) {
      if (this.pointerLocked) {
        this.triggerShoot();
      } else {
        this.isDraggingLook = true;
        this.dragMoved = false;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this.triggerShoot();
        this.requestPointerLock();
      }
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 2) this.isAiming = false;
    if (e.button === 0) this.isDraggingLook = false;
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const afterDraw = () => {
        if (this.disposed) return;
        window.setTimeout(() => {
          if (!this.disposed) this.rafId = requestAnimationFrame((ts) => this.tick(ts));
        }, 80);
      };
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) return;
          if (!sync) return afterDraw();
          const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.SIGNALED || status === gl.UNSIGNALED) {
            if (status === gl.SIGNALED) {
              gl.deleteSync(sync);
              afterDraw();
            } else {
              window.setTimeout(poll, 16);
            }
          } else {
            gl.deleteSync(sync);
            afterDraw();
          }
        };
        window.setTimeout(poll, 16);
      } else {
        afterDraw();
      }
    } else {
      this.rafId = requestAnimationFrame((ts) => this.tick(ts));
    }
  }

  private tick(ts: number): void {
    if (this.disposed) return;
    const rawDt = (ts - this.lastTimestamp) / 1000;
    this.lastTimestamp = ts;
    const dt = Math.min(0.05, Math.max(0.001, Number.isFinite(rawDt) ? rawDt : 0.016));

    if (this.phase !== 'paused') {
      this.simTime += dt;
      this.updateAmbientEffects(dt);

      if (this.phase === 'intro') {
        this.updateIntro(dt);
      } else if (this.phase === 'playing') {
        this.updateGameplay(dt);
      } else if (this.phase === 'victory') {
        this.updateVictory(dt);
      }
      this.updateFX(dt);
    }

    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private updateAmbientEffects(dt: number): void {
    const t = this.simTime;

    // Flashing emergency lightbars on security vehicles
    for (let i = 0; i < this.exterior.vehicles.length; i++) {
      const v = this.exterior.vehicles[i];
      const strobe = Math.sin(t * 9.0 + v.phase);
      (v.redBar.material as THREE.MeshBasicMaterial).color.set(
        strobe > 0.15 ? '#ff2b2b' : '#4a1414'
      );
      (v.blueBar.material as THREE.MeshBasicMaterial).color.set(
        strobe < -0.15 ? '#35aaff' : '#122940'
      );
      (v.amberBar.material as THREE.MeshBasicMaterial).color.set(
        Math.abs(strobe) < 0.2 ? '#ffce54' : '#4d3a12'
      );
    }

    // Rooftop helipad warning beacon
    (this.exterior.helipadBeacon.material as THREE.MeshBasicMaterial).color.set(
      Math.sin(t * 4.5) > 0 ? '#ff3b30' : '#451212'
    );

    // Exterior billowing smoke
    for (let i = 0; i < this.exterior.smokePuffs.length; i++) {
      const p = this.exterior.smokePuffs[i];
      const cycle = ((t * p.speed + p.phase) % 10) / 10;
      p.sprite.position.set(
        p.baseX + Math.sin(t * 0.4 + p.phase) * 2.2,
        p.baseY + cycle * p.maxRise,
        p.baseZ + Math.cos(t * 0.35 + p.phase) * 1.4
      );
      const s = p.baseScale * (0.85 + cycle * 0.75);
      p.sprite.scale.set(s, s, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.34 * (1 - cycle * 0.65);
    }

    // Interior lobby emergency strobe & smoke
    const ePulse = Math.pow(Math.max(0, Math.sin(t * 3.8)), 3);
    this.interior.emergencyStrobe.intensity = 6 + ePulse * 26;
    (this.interior.emergencyBeaconMesh.material as THREE.MeshBasicMaterial).color.set(
      ePulse > 0.35 ? '#ff3b30' : '#4a1512'
    );
    for (let i = 0; i < this.interior.smokePuffs.length; i++) {
      const p = this.interior.smokePuffs[i];
      const cycle = ((t * p.speed + p.phase) % 10) / 10;
      p.sprite.position.set(
        p.baseX + Math.sin(t * 0.35 + p.phase) * 1.2,
        p.baseY + cycle * p.maxRise,
        p.baseZ
      );
      const s = p.baseScale * (0.8 + cycle * 0.45);
      p.sprite.scale.set(s, s, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.17 * (1 - cycle * 0.6);
    }

    // Subtle chandelier sway
    for (let i = 0; i < this.interior.chandeliers.length; i++) {
      this.interior.chandeliers[i].rotation.z = Math.sin(t * 0.55 + i) * 0.015;
    }

    // Pickup bobbing & pulse rings
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (p.collected) continue;
      p.bobPhase += dt * 3.2;
      p.rig.cratePivot.position.y = Math.sin(p.bobPhase) * 0.08 + 0.06;
      p.rig.cratePivot.rotation.y += dt * 0.7;
      const pulse = 1 + Math.sin(p.bobPhase * 1.4) * 0.14;
      p.rig.ring.scale.set(pulse, pulse, 1);
    }
  }

  private updateIntro(dt: number): void {
    this.introTime += dt;
    const t = this.introTime;

    if (t < INTRO_NEWS_END) {
      // Scene 1: Breaking News aerial drone shot zooming toward hotel
      this.introScene = 'news';
      if (!this.introNewsCuePlayed) {
        this.introNewsCuePlayed = true;
        this.audio.playNewsStinger();
      }
      const p = t / INTRO_NEWS_END;
      const ease = p * p * (3 - 2 * p);
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(
        THREE.MathUtils.lerp(42, 16, ease),
        THREE.MathUtils.lerp(44, 15.5, ease),
        THREE.MathUtils.lerp(96, 52, ease)
      );
      this.camera.lookAt(0, THREE.MathUtils.lerp(20, 12, ease), 14);
      this.hero.root.position.set(0, 0, 38.4);
      this.hero.root.rotation.y = 0;
    } else if (t < INTRO_ARMY_END) {
      // Scene 2: Army / Security force arrival sweeping past armored vehicles
      this.introScene = 'army';
      const p = (t - INTRO_NEWS_END) / (INTRO_ARMY_END - INTRO_NEWS_END);
      const ease = p * p * (3 - 2 * p);
      this.camera.fov = 50;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(
        THREE.MathUtils.lerp(-24, 21, ease),
        THREE.MathUtils.lerp(4.6, 3.8, ease),
        THREE.MathUtils.lerp(56, 48, ease)
      );
      this.camera.lookAt(0, 3.2, 24);
      this.hero.root.position.set(0, 0, 38.4);
      this.hero.root.rotation.y = 0;
    } else if (t < INTRO_TOTAL_END) {
      // Scene 3: Hero behind shot — "STOP, EVERYBODY!" ... "I WILL HANDLE THIS." -> walks to hotel
      this.introScene = 'hero';
      const localT = t - INTRO_ARMY_END;
      if (!this.introStopCuePlayed) {
        this.introStopCuePlayed = true;
        this.audio.playHeroDialogueCue();
      }
      if (localT >= 3.5 && !this.introHandleCuePlayed) {
        this.introHandleCuePlayed = true;
        this.audio.playHeroDialogueCue();
      }

      const walkStart = 3.8;
      const isWalking = localT >= walkStart;
      const walkP = isWalking ? Math.min(1, (localT - walkStart) / 4.2) : 0;
      const heroZ = THREE.MathUtils.lerp(38.4, 20.5, walkP);
      this.hero.root.position.set(0, 0, heroZ);
      this.hero.root.rotation.y = 0;

      if (isWalking) {
        this.heroWalkPhase += dt * 7.8;
        const swing = Math.sin(this.heroWalkPhase) * 0.42;
        this.hero.leftLeg.rotation.x = swing;
        this.hero.rightLeg.rotation.x = -swing;
        this.hero.leftArm.rotation.x = -swing * 0.55;
        this.hero.rightArm.rotation.x = 0.32 + swing * 0.14;
        this.hero.bodyPivot.position.y = Math.abs(Math.sin(this.heroWalkPhase)) * 0.06;
      } else {
        this.hero.leftLeg.rotation.x = 0;
        this.hero.rightLeg.rotation.x = 0;
        this.hero.leftArm.rotation.x = 0.06;
        this.hero.rightArm.rotation.x = 0.28;
        this.hero.bodyPivot.position.y = 0;
      }

      const pushEase = Math.min(1, localT / 8.0);
      this.camera.fov = THREE.MathUtils.lerp(48, 42, pushEase);
      this.camera.updateProjectionMatrix();
      this.camera.position.set(
        THREE.MathUtils.lerp(1.4, 0.9, pushEase),
        THREE.MathUtils.lerp(2.15, 1.85, pushEase),
        heroZ + THREE.MathUtils.lerp(5.8, 3.8, pushEase)
      );
      this.camera.lookAt(0, 1.8, heroZ - 6.5);
    } else {
      this.enterGameplayFromIntro();
    }
  }

  private updateGameplay(dt: number): void {
    // Timers
    this.elapsedSec += dt;
    this.remainingSec = Math.max(0, this.remainingSec - dt);
    if (this.remainingSec <= 0) {
      this.triggerGameOver('timeout');
      return;
    }

    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.heroMuzzleTimer > 0) this.heroMuzzleTimer = Math.max(0, this.heroMuzzleTimer - dt);
    if (this.heroRecoil > 0) this.heroRecoil = Math.max(0, this.heroRecoil - dt * 6.5);
    if (this.hitMarkerTimer > 0) this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.6);
    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 2.4);
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer = Math.max(0, this.statusBannerTimer - dt);
      if (this.statusBannerTimer === 0) this.statusBanner = null;
    }
    if (this.enemyHitFeedback) {
      this.enemyHitFeedback.timer -= dt;
      if (this.enemyHitFeedback.timer <= 0) this.enemyHitFeedback = null;
    }

    if (this.isReloading) {
      this.reloadTimer -= dt;
      const p = 1 - Math.max(0, this.reloadTimer / GM_RELOAD_DURATION_SEC);
      // Realistic tactical magazine drop & lock-in animation
      if (p < 0.35) {
        this.hero.magazine.position.y = -0.14 - (p / 0.35) * 0.28;
      } else if (p < 0.72) {
        this.hero.magazine.position.y = -0.42 + ((p - 0.35) / 0.37) * 0.28;
      } else {
        this.hero.magazine.position.y = -0.14;
      }
      this.hero.gunGroup.rotation.z = Math.sin(p * Math.PI) * 0.45;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this.hero.magazine.position.y = -0.14;
        this.hero.gunGroup.rotation.z = 0;
      }
    }

    // Smooth frame-rate independent camera & hero look damping
    this.heroYaw = THREE.MathUtils.damp(this.heroYaw, this.targetHeroYaw, 22, dt);
    this.cameraPitch = THREE.MathUtils.damp(this.cameraPitch, this.targetCameraPitch, 22, dt);

    // Movement (WASD / Arrow / Mobile thumbstick)
    let moveX = 0;
    let moveZ = 0;
    let strafeInput = 0;
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      const dashSpeed = 16.5;
      moveX = this.dashDirX * dashSpeed;
      moveZ = this.dashDirZ * dashSpeed;
    } else {
      const ix =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) +
        this.mobileMoveX;
      const iy =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
        this.mobileMoveY;
      strafeInput = Math.max(-1, Math.min(1, ix));

      _forward.set(-Math.sin(this.heroYaw), 0, -Math.cos(this.heroYaw));
      _right.set(Math.cos(this.heroYaw), 0, -Math.sin(this.heroYaw));
      const mag = Math.hypot(ix, iy);
      if (mag > 0.05) {
        const clamped = Math.min(1, mag);
        const speed = this.isAiming ? 4.4 : 7.4;
        _vDir.copy(_forward).multiplyScalar(iy / mag).addScaledVector(_right, ix / mag);
        moveX = _vDir.x * speed * clamped;
        moveZ = _vDir.z * speed * clamped;
      }
    }

    const nextPos = this.resolveCircleObstacles(
      this.heroX + moveX * dt,
      this.heroZ + moveZ * dt,
      HERO_RADIUS
    );
    this.heroX = nextPos.x;
    this.heroZ = nextPos.z;
    this.hero.root.position.set(this.heroX, 0, this.heroZ);
    this.hero.root.rotation.y = this.heroYaw;

    // Smooth hero limb & body lean animation
    const speedActual = Math.hypot(moveX, moveZ);
    if (speedActual > 0.25) {
      this.heroWalkPhase += dt * (this.isAiming ? 7.5 : 11.4);
      const stride = Math.min(1, speedActual / 7.2);
      const swing = Math.sin(this.heroWalkPhase) * 0.52 * stride;
      this.hero.leftLeg.rotation.x = swing;
      this.hero.rightLeg.rotation.x = -swing;
      this.hero.bodyPivot.position.y = Math.abs(Math.sin(this.heroWalkPhase)) * 0.055 * stride;
      this.hero.torso.rotation.z = THREE.MathUtils.damp(this.hero.torso.rotation.z, -strafeInput * 0.065, 10, dt);
      this.hero.torso.rotation.x = THREE.MathUtils.damp(this.hero.torso.rotation.x, 0.06 * stride, 10, dt);
    } else {
      this.hero.leftLeg.rotation.x = THREE.MathUtils.damp(this.hero.leftLeg.rotation.x, 0, 12, dt);
      this.hero.rightLeg.rotation.x = THREE.MathUtils.damp(this.hero.rightLeg.rotation.x, 0, 12, dt);
      this.hero.bodyPivot.position.y = THREE.MathUtils.damp(this.hero.bodyPivot.position.y, 0, 12, dt);
      this.hero.torso.rotation.z = THREE.MathUtils.damp(this.hero.torso.rotation.z, 0, 10, dt);
      this.hero.torso.rotation.x = THREE.MathUtils.damp(this.hero.torso.rotation.x, 0, 10, dt);
    }
    // Aim arm pose & recoil
    this.hero.rightArm.rotation.x = THREE.MathUtils.damp(
      this.hero.rightArm.rotation.x,
      Math.PI * 0.48 - this.cameraPitch * 0.65 - this.heroRecoil * 0.16,
      20,
      dt
    );
    this.hero.leftArm.rotation.x = THREE.MathUtils.damp(
      this.hero.leftArm.rotation.x,
      Math.PI * 0.42 - this.cameraPitch * 0.45,
      20,
      dt
    );
    this.hero.leftArm.rotation.y = -0.36;
    (this.hero.muzzleFlash.material as THREE.SpriteMaterial).opacity =
      this.heroMuzzleTimer > 0 ? 0.96 : 0;

    // Third-person over-the-shoulder camera with smooth damping + wall clamp
    const targetFov = this.isAiming ? 38 : 58;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 11, dt);
      this.camera.updateProjectionMatrix();
    }

    const camBack = this.isAiming ? 2.55 : 4.25;
    const camRight = this.isAiming ? 0.92 : 1.18;
    const camHeight = this.isAiming ? 1.88 : 2.28;
    _forward.set(-Math.sin(this.heroYaw), 0, -Math.cos(this.heroYaw));
    _right.set(Math.cos(this.heroYaw), 0, -Math.sin(this.heroYaw));

    _camPosTarget
      .set(this.heroX, camHeight - this.cameraPitch * 1.15, this.heroZ)
      .addScaledVector(_forward, -camBack)
      .addScaledVector(_right, camRight);

    // Clamp camera inside hotel walls
    _camPosTarget.x = Math.max(-ARENA_HALF_W + 0.6, Math.min(ARENA_HALF_W - 0.6, _camPosTarget.x));
    _camPosTarget.z = Math.max(-ARENA_HALF_D + 0.6, Math.min(ARENA_HALF_D - 0.4, _camPosTarget.z));
    _camPosTarget.y = Math.max(0.95, Math.min(9.5, _camPosTarget.y));

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camPosTarget.x, 14, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camPosTarget.y, 14, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camPosTarget.z, 14, dt);

    // Apply subtle combat shake
    if (this.cameraShake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake * 0.25;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake * 0.25;
    }

    // Look point forward along hero aim ray
    const pitchSin = Math.sin(this.cameraPitch);
    const pitchCos = Math.cos(this.cameraPitch);
    _camLookTarget.set(
      this.heroX + _right.x * (this.isAiming ? 0.55 : 0.62) + _forward.x * pitchCos * 24,
      1.58 + pitchSin * 24,
      this.heroZ + _right.z * (this.isAiming ? 0.55 : 0.62) + _forward.z * pitchCos * 24
    );
    _camLookCur.x = THREE.MathUtils.damp(_camLookCur.x, _camLookTarget.x, 20, dt);
    _camLookCur.y = THREE.MathUtils.damp(_camLookCur.y, _camLookTarget.y, 20, dt);
    _camLookCur.z = THREE.MathUtils.damp(_camLookCur.z, _camLookTarget.z, 20, dt);
    this.camera.lookAt(_camLookCur);

    // Update all 10 independent enemy AI agents
    this.updateEnemies(dt);
  }

  private updateEnemies(dt: number): void {
    const coverObsCount = this.interior.obstacles.length;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];

      // Defeated non-graphic collapse animation
      if (e.hp <= 0) {
        if (e.defeatProgress < 1) {
          e.defeatProgress = Math.min(1, e.defeatProgress + dt * 2.4);
          e.rig.bodyPivot.rotation.x = (Math.PI / 2) * e.defeatProgress;
          e.rig.bodyPivot.position.y = 0.24 * e.defeatProgress;
        }
        (e.rig.muzzleFlash.material as THREE.SpriteMaterial).opacity = 0;
        continue;
      }

      // Face overhead HP bar toward player camera
      e.rig.hpBarGroup.quaternion.copy(this.camera.quaternion);

      // Hit flash visual feedback
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
        e.rig.flashMaterials.forEach((m, mi) => {
          m.emissiveIntensity = e.hitFlashTimer > 0 ? 1.4 : e.rig.baseEmissives[mi];
        });
      }
      if (e.muzzleTimer > 0) e.muzzleTimer = Math.max(0, e.muzzleTimer - dt);
      (e.rig.muzzleFlash.material as THREE.SpriteMaterial).opacity = e.muzzleTimer > 0 ? 0.9 : 0;

      const toHeroX = this.heroX - e.x;
      const toHeroZ = this.heroZ - e.z;
      const distHero = Math.hypot(toHeroX, toHeroZ);
      if (distHero < 30) e.detectedPlayer = true;

      e.stateTimer -= dt;
      e.fireCooldown -= dt;

      // Turn smoothly toward hero
      const targetYaw = Math.atan2(-toHeroX, -toHeroZ);
      let moving = false;

      if (e.aiState === 'staggered') {
        e.rig.torso.rotation.x = -0.25;
        if (e.stateTimer <= 0) {
          e.rig.torso.rotation.x = 0;
          e.aiState = 'seeking_cover';
          e.stateTimer = 1.6;
        }
      } else if (e.aiState === 'seeking_cover' || e.aiState === 'flanking') {
        const dx = e.targetX - e.x;
        const dz = e.targetZ - e.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.45 && e.stateTimer > 0) {
          moving = true;
          const speed = e.aiState === 'flanking' ? 3.9 : 3.2;
          const res = this.resolveCircleObstacles(
            e.x + (dx / dist) * speed * dt,
            e.z + (dz / dist) * speed * dt,
            ENEMY_RADIUS
          );
          e.x = res.x;
          e.z = res.z;
          const moveYaw = Math.atan2(-dx, -dz);
          e.yaw += angleDiff(e.yaw, moveYaw) * Math.min(1, dt * 7);
        } else {
          e.aiState = Math.random() > 0.4 ? 'in_cover' : 'peeking';
          e.stateTimer = 1.4 + Math.random() * 1.4;
        }
      } else if (e.aiState === 'in_cover') {
        // Crouch down slightly behind sofa/column
        e.rig.bodyPivot.position.y = THREE.MathUtils.damp(e.rig.bodyPivot.position.y, -0.34, 8, dt);
        e.yaw += angleDiff(e.yaw, targetYaw) * Math.min(1, dt * 5);
        if (e.stateTimer <= 0) {
          e.aiState = 'peeking';
          e.stateTimer = 2.0 + Math.random() * 1.6;
        }
      } else if (e.aiState === 'peeking' || e.aiState === 'patrol') {
        e.rig.bodyPivot.position.y = THREE.MathUtils.damp(e.rig.bodyPivot.position.y, 0, 9, dt);
        e.yaw += angleDiff(e.yaw, targetYaw) * Math.min(1, dt * 8);

        // Fire at player when line-of-sight is clear (and hero is not behind solid cover)
        if (e.detectedPlayer && e.fireCooldown <= 0 && distHero < 28) {
          const canSee = this.hasLineOfSight(e.x, 1.42, e.z, this.heroX, 1.28, this.heroZ);
          if (canSee) {
            this.fireEnemyShot(e, distHero);
            e.fireCooldown = 1.65 + Math.random() * 1.15;
          } else {
            e.fireCooldown = 0.5;
          }
        }

        if (e.stateTimer <= 0) {
          // Pick a fresh cover slot behind a lobby obstacle
          const nextObsIdx = (e.coverIndex + (Math.random() > 0.55 ? 1 : 0)) % Math.min(10, coverObsCount);
          const obs = this.interior.obstacles[nextObsIdx];
          // Choose cover slot on opposite side from the hero
          let bestSlot = obs.coverSlots[0];
          let bestDist = -1;
          for (const s of obs.coverSlots) {
            const sd = Math.hypot(s.x - this.heroX, s.z - this.heroZ);
            if (sd > bestDist) {
              bestDist = sd;
              bestSlot = s;
            }
          }
          e.coverIndex = nextObsIdx;
          e.targetX = bestSlot.x;
          e.targetZ = bestSlot.z;
          e.aiState = Math.random() > 0.35 ? 'seeking_cover' : 'flanking';
          e.stateTimer = 2.6 + Math.random() * 1.4;
        }
      }

      // Enemy walk/aim pose
      e.rig.root.position.set(e.x, 0, e.z);
      e.rig.root.rotation.y = e.yaw;
      if (moving) {
        e.walkPhase += dt * 9.0;
        const sw = Math.sin(e.walkPhase) * 0.44;
        e.rig.leftLeg.rotation.x = sw;
        e.rig.rightLeg.rotation.x = -sw;
      } else {
        e.rig.leftLeg.rotation.x = THREE.MathUtils.damp(e.rig.leftLeg.rotation.x, 0, 10, dt);
        e.rig.rightLeg.rotation.x = THREE.MathUtils.damp(e.rig.rightLeg.rotation.x, 0, 10, dt);
      }
      e.rig.rightArm.rotation.x = e.aiState === 'peeking' ? Math.PI * 0.48 : 0.72;
    }
  }

  private fireEnemyShot(e: EnemyRuntime, distHero: number): void {
    e.muzzleTimer = 0.1;
    e.rig.muzzlePoint.getWorldPosition(_vC);

    // Spatial stereo pan relative to hero camera
    _right.set(Math.cos(this.heroYaw), 0, -Math.sin(this.heroYaw));
    _vD.set(e.x - this.heroX, 0, e.z - this.heroZ).normalize();
    const pan = _vD.dot(_right);
    this.audio.playEnemyShot(distHero, pan);

    // Balanced tactical accuracy so player can use cover & dashing skillfully
    const hitChance = this.dashTimer > 0 ? 0.16 : distHero < 12 ? 0.68 : 0.48;
    const hitPlayer = Math.random() < hitChance;

    if (hitPlayer) {
      _vD.set(this.heroX, 1.25, this.heroZ);
      this.spawnTracer(_vC, _vD, '#ff684f', 0.18);
      // EXACT 20 HP DAMAGE per enemy bullet hit (500 -> 480 -> 460 -> ... -> 0)
      this.heroHp = Math.max(0, this.heroHp - GM_ENEMY_BULLET_DAMAGE);
      this.damageFlash = 0.92;
      this.cameraShake = Math.max(this.cameraShake, 0.42);
      this.audio.playHeroDamaged();
      if (this.heroHp <= 0) {
        this.triggerGameOver('health');
      }
      this.emitHud();
    } else {
      _vD.set(
        this.heroX + (Math.random() - 0.5) * 3.4,
        1.1 + Math.random() * 1.1,
        this.heroZ + (Math.random() - 0.5) * 2.2
      );
      this.spawnTracer(_vC, _vD, '#ff8b5a', 0.16);
    }
  }

  private updateVictory(dt: number): void {
    this.victoryOrbitAngle += dt * 0.42;
    const r = 6.2;
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(
      this.heroX + Math.sin(this.victoryOrbitAngle) * r,
      2.65,
      this.heroZ + Math.cos(this.victoryOrbitAngle) * r
    );
    this.camera.lookAt(this.heroX, 1.35, this.heroZ);
    this.hero.rightArm.rotation.x = THREE.MathUtils.damp(this.hero.rightArm.rotation.x, 0.15, 6, dt);
    this.hero.leftArm.rotation.x = THREE.MathUtils.damp(this.hero.leftArm.rotation.x, 0.1, 6, dt);
    this.hero.laserLine.visible = false;
  }

  private updateFX(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        tr.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        tr.mat.opacity = tr.life / tr.maxLife;
      }
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.sparks.splice(i, 1);
      } else {
        s.vel.y -= 13.5 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        const sc = s.life / s.maxLife;
        s.mesh.scale.set(sc, sc, sc);
      }
    }
  }

  private computeIntroSubtitle(): string {
    if (this.introScene !== 'hero') return '';
    const localT = this.introTime - INTRO_ARMY_END;
    if (localT < 2.3) return 'STOP, EVERYBODY!';
    if (localT < 3.5) return '';
    return 'I WILL HANDLE THIS.';
  }

  private emitHud(): void {
    const enemyPips = this.enemies.map((e) => e.hp > 0);
    const enemiesRemaining = enemyPips.filter(Boolean).length;
    const nearby = this.phase === 'playing' ? this.findNearestPickup() : null;
    const activePickups = this.pickups.filter((p) => !p.collected).length;

    this.onHudUpdate({
      phase: this.phase,
      introScene: this.introScene,
      introSubtitle: this.computeIntroSubtitle(),
      introNewsHeadline: NEWS_HEADLINE,
      introProgress: Math.min(1, this.introTime / INTRO_TOTAL_END),
      heroHp: this.heroHp,
      heroMaxHp: GM_HERO_MAX_HP,
      heroAmmo: this.heroAmmo,
      isReloading: this.isReloading,
      reloadProgress: this.isReloading
        ? 1 - Math.max(0, this.reloadTimer / GM_RELOAD_DURATION_SEC)
        : 0,
      isAiming: this.isAiming,
      dashCooldownRatio: Math.min(1, this.dashCooldown / GM_HERO_DASH_COOLDOWN_SEC),
      enemiesRemaining,
      enemiesTotal: GM_ENEMY_COUNT,
      enemyPips,
      ammoCollected: this.ammoCollected,
      shotsFired: this.shotsFired,
      hitsLanded: this.hitsLanded,
      elapsedSec: this.elapsedSec,
      remainingSec: this.remainingSec,
      nearbyPickupBullets: nearby ? nearby.pickup.bullets : null,
      nearbyPickupDist: nearby ? nearby.dist : null,
      hitMarkerActive: this.hitMarkerTimer > 0,
      hitMarkerKill: this.hitMarkerKill,
      damageFlash: this.damageFlash,
      statusBanner: this.statusBanner,
      pointerLocked: this.pointerLocked,
      gameOverReason: this.gameOverReason,
      muted: this.audio.isMuted(),
      enemyHitFeedback: this.enemyHitFeedback
        ? {
            name: this.enemyHitFeedback.name,
            hp: this.enemyHitFeedback.hp,
            maxHp: this.enemyHitFeedback.maxHp,
          }
        : null,
      pickupCountActive: activePickups,
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.releasePointerLock();
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('resize', this.boundResize);
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    window.removeEventListener('mousemove', this.boundMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.boundContextMenu);

    this.clearFX();
    this.clearPickups();
    this.clearEnemies();
    this.hero.dispose();
    this.interior.dispose();
    this.exterior.dispose();
    this.textures.dispose();
    this.sparkGeo.dispose();
    this.sparkMatGold.dispose();
    this.sparkMatRed.dispose();
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
